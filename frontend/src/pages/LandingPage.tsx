import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AnimatePresence,
  MotionValue,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  Crosshair,
  Crown,
  Flame,
  Layers,
  Moon,
  Play,
  Plus,
  Shield,
  Star,
  Sun,
  Swords,
  Trophy,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  APPEARANCE_PRESETS,
  calculateRobotStats,
  COMPONENT_MAP,
  PlacedComponent,
  resolveRobotWeapon,
  STORY_LEVELS,
} from '@doombot/shared';
import { DoomBotEmblem, DoomBotStencilText } from '../components/DoomBotWordmark';
import { LandingFeatureCard } from '../components/LandingFeatureCard';
import { LandingFooter } from '../components/LandingFooter';
import { SPONSOR_PARTNERS } from '../data/sponsors';
import type { CombatMoveTrigger } from '../components/IsometricBattleDiorama';

const IsometricBattleDiorama = React.lazy(() =>
  import('../components/IsometricBattleDiorama').then((m) => ({ default: m.IsometricBattleDiorama }))
);
const Robot3DViewport = React.lazy(() =>
  import('../components/Robot3DViewport').then((m) => ({ default: m.Robot3DViewport }))
);
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { ComponentThumbnailSvg } from '../components/ComponentThumbnailSvg';
import { getChamferedClipPath, getHeroClipPath } from '../lib/heroPath';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';

const FEATURE_APPEARANCES = [
  {
    primaryColor: '#E2E8F0',
    secondaryColor: '#334155',
    ledColor: '#38BDF8',
    eyeStyle: 'cyclops' as const,
    skin: 'brushed_titanium' as const,
    accessory: 'none' as const,
    visualEffect: 'none' as const,
  },
  {
    primaryColor: '#2563EB',
    secondaryColor: '#E2E8F0',
    ledColor: '#7DD3FC',
    eyeStyle: 'tactical' as const,
    skin: 'matte_carbon' as const,
    accessory: 'spoiler' as const,
    visualEffect: 'thruster_trail' as const,
  },
  {
    primaryColor: '#DC2626',
    secondaryColor: '#1E293B',
    ledColor: '#FBBF24',
    eyeStyle: 'dual_optics' as const,
    skin: 'matte_carbon' as const,
    accessory: 'roll_cage' as const,
    visualEffect: 'overdrive_glow' as const,
  },
];

const FEATURE_CARDS: Array<{
  title: string;
  description: string;
  chassisType: string;
  components: PlacedComponent[];
  appearanceIdx: number;
}> = [
  {
    title: 'Build Your Bot',
    description: 'Snap chassis, wheels, saws, and plasma cannons onto your 3D rig.',
    chassisType: 'body_racing',
    appearanceIdx: 0,
    components: [
      { instanceId: 'f1_wl', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
      { instanceId: 'f1_wr', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
      { instanceId: 'f1_wpn', componentId: 'weapon_flamethrower', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
      { instanceId: 'f1_top', componentId: 'sensor_camera', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
    ],
  },
  {
    title: 'Battle Live',
    description: 'Step into the physics BattleBox and duel rival engineers 1v1.',
    chassisType: 'body_juggernaut',
    appearanceIdx: 1,
    components: [
      { instanceId: 'f2_wl', componentId: 'move_tank_tracks', slotId: 'slot_wl', x: -70, y: 4, rotation: 0 },
      { instanceId: 'f2_wr', componentId: 'move_tank_tracks', slotId: 'slot_wr', x: 70, y: 4, rotation: 0 },
      { instanceId: 'f2_wpn', componentId: 'weapon_plasma_cannon', slotId: 'slot_front', x: 0, y: -78, rotation: 0 },
      { instanceId: 'f2_mod', componentId: 'add_plasma_shield', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
    ],
  },
  {
    title: 'Climb the Ranks',
    description: 'Score arena knockouts, unlock rare hardware, and top the board.',
    chassisType: 'body_interceptor',
    appearanceIdx: 2,
    components: [
      { instanceId: 'f3_wl', componentId: 'move_hover_thruster', slotId: 'slot_wl', x: -52, y: 10, rotation: 0 },
      { instanceId: 'f3_wr', componentId: 'move_hover_thruster', slotId: 'slot_wr', x: 52, y: 10, rotation: 0 },
      { instanceId: 'f3_wpn', componentId: 'weapon_railgun', slotId: 'slot_front', x: 0, y: -70, rotation: 0 },
      { instanceId: 'f3_mod', componentId: 'add_nitro_thruster', slotId: 'slot_rear', x: 0, y: 64, rotation: 0 },
    ],
  },
];

const FALLBACK_MARQUEE_BOTS = [
  {
    id: 'mk_volt',
    name: 'VOLT STRIKER',
    ownerUsername: 'kael_robotics',
    chassisType: 'body_racing',
    components: FEATURE_CARDS[0].components,
    appearance: APPEARANCE_PRESETS[0].appearance,
    stats: { speed: 88, durability: 74 },
  },
  {
    id: 'mk_pyro',
    name: 'PYRO TITAN',
    ownerUsername: 'nova_forge',
    chassisType: 'body_juggernaut',
    components: FEATURE_CARDS[1].components,
    appearance: APPEARANCE_PRESETS[1].appearance,
    stats: { speed: 62, durability: 96 },
  },
  {
    id: 'mk_ghost',
    name: 'SPECTRE MK-II',
    ownerUsername: 'zenith_ops',
    chassisType: 'body_stealth',
    components: FEATURE_CARDS[2].components,
    appearance: APPEARANCE_PRESETS[2].appearance,
    stats: { speed: 94, durability: 68 },
  },
];

const REVEAL_LINES = [
  ['THE', 'MODULAR,'],
  ['ACTION-PACKED'],
  ['3D', 'ROBOT', 'ARENA!'],
];

const CHASSIS_CHOICES = [
  { id: 'body_racing', label: 'Aero Striker' },
  { id: 'body_juggernaut', label: 'Fortress Titan' },
  { id: 'body_interceptor', label: 'Interceptor' },
] as const;

const WORKSHOP_WEAPON_IDS = [
  'weapon_flamethrower',
  'weapon_plasma_cannon',
  'weapon_railgun',
  'weapon_missile_pod',
] as const;

const MagneticTile: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 320, damping: 24 });
  const springY = useSpring(y, { stiffness: 320, damping: 24 });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 8;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 8;
    x.set(dx);
    y.set(dy);
  };

  const handleLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={prefersReduced ? undefined : { x: springX, y: springY }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

const ScrollInkWord: React.FC<{
  word: string;
  index: number;
  total: number;
  progress: MotionValue<number>;
  reduced: boolean | null;
  isDark: boolean;
}> = ({ word, index, total, progress, reduced, isDark }) => {
  const start = Math.max(0, (index / total) * 0.55);
  const end = Math.min(1, start + 0.35);
  const color = useTransform(
    progress,
    [start, end],
    isDark ? ['#24242B', '#FFFFFF'] : ['#E8E8E8', '#0F1B24']
  );

  return (
    <motion.span className="inline-block" style={{ color: reduced ? (isDark ? '#FFFFFF' : '#0F1B24') : color }}>
      {word}
    </motion.span>
  );
};

const MaskedHeading: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div className="overflow-hidden">
    <motion.div
      initial={{ y: '100%', opacity: 0.2 }}
      whileInView={{ y: '0%', opacity: 1 }}
      viewport={{ once: true, amount: 0.4 }}
      transition={{ duration: 0.65, ease: [0.2, 0.7, 0.2, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  </div>
);

export const LandingPage: React.FC = () => {
  const { user } = useAuthStore();
  const { theme, toggleTheme } = useUiStore();
  const isDark = theme === 'dark';
  const prefersReduced = useReducedMotion();

  const heroWrapRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const arenaShowcaseRef = useRef<HTMLDivElement>(null);
  const revealSectionRef = useRef<HTMLElement>(null);
  const ctaBtnRef = useRef<HTMLAnchorElement>(null);

  const [heroClip, setHeroClip] = useState<string>('none');
  const [arenaClip, setArenaClip] = useState<string>('none');
  const [menuClip, setMenuClip] = useState<string>('none');
  const [ctaClip, setCtaClip] = useState<string>('none');
  const [heroLoaded, setHeroLoaded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [moveTrigger, setMoveTrigger] = useState<{ id: number; move: CombatMoveTrigger } | null>(null);
  const [chassisId, setChassisId] = useState<string>('body_racing');
  const [weaponId, setWeaponId] = useState<string>('weapon_plasma_cannon');
  const [presetIdx, setPresetIdx] = useState<number>(0);
  const [explodedView, setExplodedView] = useState<boolean>(false);
  const [storyActFilter, setStoryActFilter] = useState<0 | 1 | 2 | 3>(0);
  const [communityRobots, setCommunityRobots] = useState<any[]>(FALLBACK_MARQUEE_BOTS);

  // Global top progress bar + Hero scroll parallax & bottom tab tuck (#1, #6, #8)
  const { scrollYProgress: pageProgress } = useScroll();
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroWrapRef,
    offset: ['start start', 'end start'],
  });
  const { scrollYProgress: headlineProgress } = useScroll({
    target: revealSectionRef,
    offset: ['start 85%', 'center 42%'],
  });

  const sceneY = useTransform(heroScrollProgress, [0, 1], ['0px', '56px']);
  const wordmarkY = useTransform(heroScrollProgress, [0, 1], ['0px', '-22px']);
  const headerOpacity = useTransform(heroScrollProgress, [0, 0.45], [1, 0]);
  const badgesY = useTransform(heroScrollProgress, [0, 1], ['0px', '18px']);

  useEffect(() => {
    api
      .get('/robots/explore')
      .then((res) => {
        const rows = res.data?.robots || [];
        if (rows.length >= 2) {
          setCommunityRobots(rows.slice(0, 6));
        }
      })
      .catch(() => {});
  }, []);

  // Proportional clip-paths + scroll-linked hero bottom tab tuck (#8)
  useEffect(() => {
    setMenuClip(getChamferedClipPath(56, 56, 'top-left', 12));

    let currentTabOverride: number | undefined;
    const paintClips = () => {
      const mobile = window.innerWidth < 600;
      if (heroRef.current) {
        setHeroClip(
          getHeroClipPath(
            heroRef.current.clientWidth,
            heroRef.current.clientHeight,
            mobile,
            currentTabOverride
          )
        );
      }
      if (arenaShowcaseRef.current) {
        setArenaClip(
          getHeroClipPath(
            arenaShowcaseRef.current.clientWidth,
            arenaShowcaseRef.current.clientHeight,
            mobile
          )
        );
      }
      if (ctaBtnRef.current) {
        setCtaClip(
          getChamferedClipPath(ctaBtnRef.current.clientWidth, ctaBtnRef.current.clientHeight, 'top-right', 12)
        );
      }
    };

    paintClips();
    const unsubScroll = heroScrollProgress.on('change', (v) => {
      if (prefersReduced) return;
      const mobile = window.innerWidth < 600;
      const baseTab = mobile ? 26 : 38;
      const minTab = mobile ? 12 : 16;
      currentTabOverride = baseTab - (baseTab - minTab) * Math.min(1, v * 1.4);
      if (heroRef.current) {
        setHeroClip(
          getHeroClipPath(
            heroRef.current.clientWidth,
            heroRef.current.clientHeight,
            mobile,
            currentTabOverride
          )
        );
      }
    });

    const ro = new ResizeObserver(paintClips);
    if (heroRef.current) ro.observe(heroRef.current);
    if (arenaShowcaseRef.current) ro.observe(arenaShowcaseRef.current);
    if (ctaBtnRef.current) ro.observe(ctaBtnRef.current);
    window.addEventListener('resize', paintClips);

    const timer = window.setTimeout(() => setHeroLoaded(true), 40);
    return () => {
      unsubScroll();
      ro.disconnect();
      window.removeEventListener('resize', paintClips);
      window.clearTimeout(timer);
    };
  }, [user, heroScrollProgress, prefersReduced]);

  const workshopComponents = useMemo<PlacedComponent[]>(() => {
    const isHeavy = chassisId === 'body_juggernaut';
    return [
      {
        instanceId: 'w_l',
        componentId: isHeavy ? 'move_tank_tracks' : 'move_turbo_motor',
        slotId: 'slot_wl',
        x: isHeavy ? -70 : -54,
        y: isHeavy ? 4 : 12,
        rotation: 0,
      },
      {
        instanceId: 'w_r',
        componentId: isHeavy ? 'move_tank_tracks' : 'move_turbo_motor',
        slotId: 'slot_wr',
        x: isHeavy ? 70 : 54,
        y: isHeavy ? 4 : 12,
        rotation: 0,
      },
      {
        instanceId: 'w_wpn',
        componentId: weaponId,
        slotId: 'slot_front',
        x: 0,
        y: isHeavy ? -78 : -72,
        rotation: 0,
      },
      {
        instanceId: 'w_mod',
        componentId: 'add_plasma_shield',
        slotId: 'slot_rear',
        x: 0,
        y: isHeavy ? 76 : 66,
        rotation: 0,
      },
      {
        instanceId: 'w_sen',
        componentId: 'sensor_radar_dish',
        slotId: 'slot_top',
        x: 0,
        y: -8,
        rotation: 0,
      },
    ];
  }, [chassisId, weaponId]);

  const workshopStats = useMemo(
    () => calculateRobotStats(chassisId, workshopComponents),
    [chassisId, workshopComponents]
  );
  const workshopWeapon = useMemo(
    () => resolveRobotWeapon(chassisId, workshopComponents),
    [chassisId, workshopComponents]
  );

  const finalBossLevel = STORY_LEVELS[STORY_LEVELS.length - 1];
  const filteredStoryLevels = useMemo(() => {
    if (storyActFilter === 0) return STORY_LEVELS.slice(0, 10);
    return STORY_LEVELS.filter((lvl) => lvl.act === storyActFilter && !lvl.isFinalBoss);
  }, [storyActFilter]);

  const scrollToSection = (id: string) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  const totalWords = REVEAL_LINES.flat().length;
  let wordCounter = 0;

  return (
    <div className="min-h-screen bg-[#FFFFFF] dark:bg-[#08080A] text-[#0F1B24] dark:text-[#FFFFFF] font-bai selection:bg-[#6EC9F1]/30 dark:selection:bg-[#648CFF]/30 dark:selection:text-[#FFFFFF] transition-colors duration-200">
      {/* Hairline Viewport Top Scroll Progress Bar */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: pageProgress }}
        className="fixed top-0 inset-x-0 h-[3px] bg-[#0F1B24] dark:bg-[#FFFFFF] origin-left z-50 pointer-events-none"
      />

      {/* HERO SECTION WITH DESIGN.md NOTCH + PARALLAX + LIVE HUD ELEMENTS */}
      <div ref={heroWrapRef} className="p-[var(--design-inset)]">
        <div className="relative max-w-[1360px] mx-auto">
          {/* Top-center white notch overlay holds the DoomBot emblem */}
          <Link
            to="/"
            aria-label="DoomBot Home"
            className="absolute top-0 left-1/2 -translate-x-1/2 z-30 h-[34px] sm:h-[40px] flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#0F1B24] focus-visible:outline-offset-2 rounded"
          >
            <DoomBotEmblem className="w-7 h-7 sm:w-8 sm:h-8 transition-transform duration-200 hover:scale-110" />
          </Link>

          <section
            ref={heroRef}
            className="relative isolate w-full h-[clamp(560px,calc(100svh-var(--design-inset)*2),860px)] overflow-hidden"
            style={{ clipPath: heroClip }}
          >
            {/* Full-Color Sunny Low-Poly 3D Scene with Scroll Parallax (#1) */}
            <motion.picture
              style={prefersReduced ? undefined : { y: sceneY }}
              className="absolute inset-0 -z-20 block w-full h-full will-change-transform"
            >
              <source media="(max-width: 599px)" srcSet="/img/hero-mobile.jpg" />
              <img
                src="/img/hero-desktop.jpg"
                alt="DoomBot low-poly 3D combat robots dueling in a sunlit arena"
                className="w-full h-full object-cover transition-transform duration-[1200ms]"
                style={{
                  transitionTimingFunction: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
                  transform: heroLoaded ? 'scale(1)' : 'scale(1.06)',
                }}
              />
            </motion.picture>

            {/* Top legibility scrim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -z-10"
              style={{
                background: 'linear-gradient(to bottom, rgba(15, 27, 36, 0.34), rgba(15, 27, 36, 0) 32%)',
              }}
            />

            {/* Extra Hero Visual Element 1: Animated Sun-Flare Glow (Top-Left Sky) */}
            {!prefersReduced && (
              <motion.div
                aria-hidden="true"
                animate={{ opacity: [0.3, 0.6, 0.3], scale: [1, 1.12, 1] }}
                transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute -top-12 -left-12 w-72 h-72 rounded-full -z-10"
                style={{
                  background: 'radial-gradient(circle, rgba(255,244,200,0.65) 0%, rgba(255,244,200,0) 70%)',
                }}
              />
            )}

            {/* Extra Hero Visual Element 2: Animated Battle Clash Crosshair & Spark Embers */}
            {!prefersReduced && (
              <div
                aria-hidden="true"
                className="pointer-events-none hidden sm:flex absolute left-[52%] top-[62%] -translate-x-1/2 -translate-y-1/2 z-10 items-center justify-center"
              >
                <motion.div
                  animate={{ scale: [0.9, 1.25, 0.9], opacity: [0.25, 0.65, 0.25], rotate: [0, 90, 180] }}
                  transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-16 h-16 rounded-full border border-white/50 flex items-center justify-center"
                >
                  <Crosshair className="w-4 h-4 text-white/80" />
                </motion.div>
                <motion.span
                  animate={{ y: [0, -26], x: [0, -10], opacity: [0, 1, 0], scale: [0.6, 1.2, 0.3] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
                  className="absolute w-1.5 h-1.5 rounded-full bg-[#FFC83D]"
                />
                <motion.span
                  animate={{ y: [0, -30], x: [0, 14], opacity: [0, 1, 0], scale: [0.6, 1.1, 0.2] }}
                  transition={{ duration: 1.7, repeat: Infinity, delay: 0.45, ease: 'easeOut' }}
                  className="absolute w-1.5 h-1.5 rounded-full bg-[#6EC9F1]"
                />
              </div>
            )}

            {/* Extra Hero Visual Element 3: Subtle Corner HUD Frame Brackets */}
            <div aria-hidden="true" className="pointer-events-none hidden sm:block absolute bottom-8 left-7 w-5 h-5 border-b-2 border-l-2 border-white/55 rounded-bl-sm z-10" />
            <div aria-hidden="true" className="pointer-events-none hidden sm:block absolute bottom-8 right-7 w-5 h-5 border-b-2 border-r-2 border-white/55 rounded-br-sm z-10" />

            {/* HEADER CONTROLS INSIDE HERO (20px from edges) */}
            <motion.header
              style={prefersReduced ? undefined : { opacity: headerOpacity }}
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.35, ease: [0.2, 0.7, 0.2, 1] }}
              className="absolute top-5 inset-x-5 z-20 flex items-center justify-between"
            >
              {/* Top-left Magnetic Chamfered Menu Button with Morphing Bars (#3, #9) */}
              <MagneticTile>
                <button
                  type="button"
                  aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                  aria-expanded={menuOpen}
                  aria-controls="landing-nav-drawer"
                  onClick={() => setMenuOpen((v) => !v)}
                  className="w-14 h-14 bg-[#FFFFFF] border border-[#CBD5E1] shadow-md dark:bg-[#131317] dark:border-[#202026] flex items-center justify-center cursor-pointer transition-transform duration-200 hover:scale-[1.04] focus-visible:outline-2 focus-visible:outline-[#648CFF] focus-visible:outline-offset-3"
                  style={{ clipPath: menuClip }}
                >
                  <span className="relative w-5 h-4 flex flex-col justify-between">
                    <motion.span
                      animate={menuOpen ? { rotate: 45, y: 7, width: 20 } : { rotate: 0, y: 0, width: 20 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                      className="block h-[2px] bg-[#0F1B24] dark:bg-[#FFFFFF] rounded-full origin-center"
                    />
                    <motion.span
                      animate={menuOpen ? { opacity: 0, x: -6 } : { opacity: 1, x: 0 }}
                      transition={{ duration: 0.16 }}
                      className="block h-[2px] w-3.5 bg-[#0F1B24] dark:bg-[#FFFFFF] rounded-full"
                    />
                    <motion.span
                      animate={menuOpen ? { rotate: -45, y: -7, width: 20 } : { rotate: 0, y: 0, width: 16 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                      className="block h-[2px] bg-[#0F1B24] dark:bg-[#FFFFFF] rounded-full origin-center"
                    />
                  </span>
                </button>
              </MagneticTile>

              {/* Top-right Auth Links + Theme Toggle + Magnetic Chamfered CTA Button (#9) */}
              <div className="flex items-center gap-4 sm:gap-6">
                <nav className="hidden sm:flex items-center gap-6">
                  <Link
                    to="/partners"
                    className="text-[15px] font-medium text-white hover:text-[#648CFF] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#648CFF] focus-visible:outline-offset-3 rounded"
                  >
                    Partners
                  </Link>
                  {!user && (
                    <>
                      <Link
                        to="/login"
                        className="text-[15px] font-medium text-white hover:text-[#648CFF] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#648CFF] focus-visible:outline-offset-3 rounded"
                      >
                        Log in
                      </Link>
                      <Link
                        to="/register"
                        className="text-[15px] font-medium text-white hover:text-[#648CFF] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#648CFF] focus-visible:outline-offset-3 rounded"
                      >
                        Sign up
                      </Link>
                    </>
                  )}
                </nav>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  title={isDark ? 'Light Mode' : 'Dark Mode'}
                  className="h-10 w-10 rounded-xl bg-[#0F1B24]/80 hover:bg-[#0F1B24] dark:bg-[#131317]/90 dark:border dark:border-[#202026] text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>

                <MagneticTile>
                  <Link
                    ref={ctaBtnRef}
                    to={user ? '/app/overview' : '/register'}
                    aria-label={user ? 'Enter DoomBot Studio' : 'Play DoomBot Now'}
                    className="h-14 sm:h-[51px] w-14 sm:w-auto sm:px-6 bg-[#0F1B24] hover:bg-[#1A2B38] dark:bg-[#FFFFFF] dark:hover:brightness-95 text-white dark:text-[#09090B] text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-[#648CFF] focus-visible:outline-offset-3"
                    style={{ clipPath: ctaClip }}
                  >
                    <span className="hidden sm:inline">{user ? 'Open Studio' : 'Play Now'}</span>
                    <Play className="w-4 h-4 fill-current shrink-0" />
                  </Link>
                </MagneticTile>
              </div>
            </motion.header>

            {/* Animated Dropdown Drawer (#3) */}
            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  id="landing-nav-drawer"
                  initial={{ opacity: 0, y: -10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
                  className="absolute top-[86px] left-5 z-30 w-60 bg-[#FFFFFF] dark:bg-[#131317] border border-[#0F1B24]/15 dark:border-[#202026] rounded-2xl p-3 shadow-xl flex flex-col gap-1 origin-top-left"
                >
                  {[
                    { label: 'Overview', id: 'features' },
                    { label: 'Story Mode', id: 'story' },
                    { label: 'Battle Simulation', id: 'arena' },
                    { label: 'Community Fighters', id: 'marquee' },
                    { label: '3D Workshop', id: 'workshop' },
                  ].map((item, idx) => (
                    <motion.button
                      key={item.id}
                      type="button"
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.04 * idx }}
                      onClick={() => scrollToSection(item.id)}
                      className="text-left px-3.5 py-2.5 rounded-xl text-[15px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] hover:bg-[#F6F6F6] dark:hover:bg-[#1B1B20] cursor-pointer transition-colors"
                    >
                      {item.label}
                    </motion.button>
                  ))}
                  <Link
                    to="/partners"
                    onClick={() => setMenuOpen(false)}
                    className="text-left px-3.5 py-2.5 rounded-xl text-[15px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] hover:bg-[#F6F6F6] dark:hover:bg-[#1B1B20] transition-colors"
                  >
                    Sponsored Partners
                  </Link>
                  <div className="h-px bg-[#E8E8E8] dark:bg-[#202026] my-1" />
                  {user ? (
                    <Link
                      to="/app/overview"
                      onClick={() => setMenuOpen(false)}
                      className="px-3.5 py-2.5 rounded-xl text-[15px] font-bold bg-[#0F1B24] dark:bg-[#FFFFFF] text-white dark:text-[#09090B] text-center"
                    >
                      Open Studio
                    </Link>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        onClick={() => setMenuOpen(false)}
                        className="px-3.5 py-2.5 rounded-xl text-[15px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] hover:bg-[#F6F6F6] dark:hover:bg-[#1B1B20]"
                      >
                        Log in
                      </Link>
                      <Link
                        to="/register"
                        onClick={() => setMenuOpen(false)}
                        className="px-3.5 py-2.5 rounded-xl text-[15px] font-bold bg-[#0F1B24] dark:bg-[#FFFFFF] text-white dark:text-[#09090B] text-center"
                      >
                        Create Account
                      </Link>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* HERO WORDMARK WITH PARALLAX + STENCIL DRAW-IN */}
            <motion.div
              style={prefersReduced ? undefined : { y: wordmarkY }}
              className="absolute inset-x-0 top-[34%] sm:top-[31%] -translate-y-1/2 px-6 flex flex-col items-center pointer-events-none"
            >
              <h1 className="w-[82%] sm:w-[59%] max-w-[820px]">
                <DoomBotStencilText animated={!prefersReduced} />
              </h1>
              <motion.p
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.08, ease: [0.2, 0.7, 0.2, 1] }}
                className="mt-3 px-3.5 py-1 rounded-full bg-[#0F1B24]/75 text-white text-[11px] sm:text-xs font-medium uppercase tracking-[0.2em]"
              >
                Build • Story Mode • 1v1 PvP
              </motion.p>
            </motion.div>

            {/* Extra Hero Visual Element 4: Staggered Interactive Bottom Tactical HUD Chips */}
            <motion.div
              style={prefersReduced ? undefined : { y: badgesY }}
              className="hidden md:flex absolute bottom-12 inset-x-8 z-20 items-center justify-between pointer-events-none"
            >
              <motion.button
                type="button"
                initial={{ opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.45, delay: 0.75 }}
                onClick={() => scrollToSection('arena')}
                className="pointer-events-auto px-3.5 py-2 rounded-[10px] bg-[#FFFFFF]/95 hover:bg-[#FFFFFF] dark:bg-[#131317]/95 dark:border dark:border-[#202026] text-[#0F1B24] dark:text-[#FFFFFF] text-xs font-medium inline-flex items-center gap-2 shadow-md cursor-pointer transition-transform hover:-translate-y-0.5"
              >
                <span className="h-2 w-2 rounded-full bg-[#4CE04A] dark:bg-[#6CE99E] animate-pulse" />
                <span>LIVE 1V1 ARENA</span>
              </motion.button>

              <motion.button
                type="button"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.45, delay: 0.85 }}
                onClick={() => scrollToSection('workshop')}
                className="pointer-events-auto px-3.5 py-2 rounded-[10px] bg-[#0F1B24]/90 hover:bg-[#0F1B24] dark:bg-[#FFFFFF] dark:text-[#09090B] text-white text-xs font-semibold inline-flex items-center gap-2 shadow-md cursor-pointer transition-transform hover:-translate-y-0.5"
              >
                <Wrench className="w-3.5 h-3.5 text-[#6EC9F1] dark:text-[#0B4EFF]" />
                <span>40+ MODULAR PARTS</span>
              </motion.button>
            </motion.div>

            {/* SCROLL DOWN INDICATOR INSIDE BOTTOM TAB */}
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              aria-label="Scroll down to features"
              className="absolute bottom-1 sm:bottom-2 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-[#6EC9F1] focus-visible:outline-offset-3 rounded px-4"
            >
              <span className="text-[13px] sm:text-[14px] font-medium tracking-wide drop-shadow">
                Scroll Down
              </span>
              <ChevronDown className="w-5 h-5 text-[#0F1B24] bg-white/95 rounded-full p-0.5 chevron-bob" />
            </button>
          </section>
        </div>
      </div>

      {/* SECTION 2: CONTINUOUS WORD-BY-WORD GHOST-TO-INK REVEAL (#2) */}
      <section ref={revealSectionRef} id="features" className="px-[var(--design-inset)] pt-20 sm:pt-28">
        <div className="max-w-[1360px] mx-auto">
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.45 }}
            className="text-center text-[14px] sm:text-[15px] font-medium text-[#0F1B24] dark:text-[#648CFF] mb-4"
          >
            Join the arena
          </motion.p>

          <h2 className="font-display text-center font-bold uppercase leading-none tracking-[-0.025em] max-w-[13em] mx-auto text-[clamp(36px,5.6vw,88px)]">
            {REVEAL_LINES.map((line, lIdx) => (
              <span key={lIdx} className="block">
                {line.map((word) => {
                  const idx = wordCounter++;
                  return (
                    <React.Fragment key={word + idx}>
                      <ScrollInkWord
                        word={word}
                        index={idx}
                        total={totalWords}
                        progress={headlineProgress}
                        reduced={prefersReduced}
                        isDark={isDark}
                      />{' '}
                    </React.Fragment>
                  );
                })}
              </span>
            ))}
          </h2>

          {/* THREE CHAMFERED FEATURE CARDS WITH OVERFLOWING 3D RENDERS */}
          <div className="mt-24 sm:mt-32 grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 max-w-[520px] md:max-w-none mx-auto">
            {FEATURE_CARDS.map((card, idx) => (
              <LandingFeatureCard
                key={card.title}
                index={idx}
                title={card.title}
                description={card.description}
                chassisType={card.chassisType}
                components={card.components}
                appearance={FEATURE_APPEARANCES[idx]}
              />
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 2.5: STORY MODE CAMPAIGN SHOWCASE */}
      <section id="story" className="px-[var(--design-inset)] pt-24 sm:pt-32">
        <div className="max-w-[1360px] mx-auto">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
            <div className="max-w-2xl">
              <p className="text-[14px] font-medium text-[#0F1B24]/70 dark:text-[#648CFF] mb-2">
                Single-player campaign • 11 levels
              </p>
              <MaskedHeading>
                <h2 className="font-display text-[36px] sm:text-[52px] font-bold uppercase leading-none tracking-[-0.025em] text-[#0F1B24] dark:text-[#FFFFFF]">
                  CONQUER STORY MODE
                </h2>
              </MaskedHeading>
              <p className="mt-3 text-[15px] leading-relaxed text-[#334155] dark:text-[#A1A1AA]">
                Fight through 3 escalating acts against 11 unique opponent robots with custom 3D rigs,
                scaling combat AI, and earn up to 3 stars per bout before facing Omega Overlord inside
                The Obsidian Core.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to={user ? '/app/arena' : '/register'}
                className="px-5 py-2.5 rounded-[10px] bg-[#0F1B24] hover:bg-[#1A2B38] dark:bg-[#FFFFFF] dark:hover:brightness-95 text-white dark:text-[#09090B] text-[14px] font-semibold inline-flex items-center gap-2 transition-all"
              >
                Play Story Mode <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Final Boss Spotlight Card */}
          {finalBossLevel && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.55, ease: [0.2, 0.7, 0.2, 1] }}
              className="relative rounded-[24px] overflow-hidden border border-[#CBD5E1] dark:border-[#2A2038] bg-[#0B0912] min-h-[280px] sm:min-h-[340px] flex items-end mb-6 group"
            >
              <img
                src={`/story/level-${finalBossLevel.level}.jpg`}
                alt={`${finalBossLevel.opponent.name} — Level ${finalBossLevel.level} Final Boss`}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#09080E]/95 via-[#09080E]/55 to-transparent"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#09080E]/90 via-[#09080E]/35 to-transparent"
              />

              <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div className="max-w-xl">
                  <div className="inline-flex flex-wrap items-center gap-2 mb-3">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-mono-tech font-semibold uppercase tracking-wider">
                      <Crown className="w-3.5 h-3.5" /> Level {finalBossLevel.level} • Final Boss
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/20 text-white/90 text-[11px] font-mono-tech uppercase tracking-wider">
                      The Obsidian Core
                    </span>
                  </div>
                  <h3 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white">
                    {finalBossLevel.opponent.name}
                  </h3>
                  <p className="mt-2 text-sm sm:text-[15px] text-white/80 leading-relaxed">
                    {finalBossLevel.briefing}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                  {[
                    { icon: Trophy, label: 'Reward', value: `${finalBossLevel.xpReward} XP` },
                    { icon: Star, label: 'Mastery', value: '3 Stars' },
                    { icon: Shield, label: 'Acts', value: '3 Acts' },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-center"
                    >
                      <item.icon className="w-4 h-4 text-amber-300 mx-auto mb-1" />
                      <div className="text-xs sm:text-sm font-mono-tech font-bold text-white whitespace-nowrap">
                        {item.value}
                      </div>
                      <div className="text-[10px] uppercase tracking-wider text-white/60">
                        {item.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* Act Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-[12px] bg-[#EEF2F7] border border-[#CBD5E1] dark:bg-[#131317] dark:border-[#202026]">
              {[
                { id: 0 as const, label: 'All Acts' },
                { id: 1 as const, label: 'Act I — The Pit' },
                { id: 2 as const, label: 'Act II — Proving Grounds' },
                { id: 3 as const, label: 'Act III — Core Breach' },
              ].map((tab) => {
                const active = storyActFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStoryActFilter(tab.id)}
                    className={`relative px-3.5 py-1.5 rounded-[9px] text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? 'text-white dark:text-[#09090B] font-semibold'
                        : 'text-[#334155] dark:text-[#8A8A94] hover:text-[#0F1B24] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="landing-story-act-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-[9px] bg-[#0F1B24] dark:bg-[#FFFFFF]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="text-xs font-mono-tech text-[#334155] dark:text-[#8A8A94]">
              Plus live <span className="font-semibold text-[#0F1B24] dark:text-[#FFFFFF]">1v1 PvP Multiplayer</span> in the same Arena Hub
            </div>
          </div>

          {/* Campaign Roster Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            {filteredStoryLevels.map((lvl) => (
              <motion.div
                key={lvl.level}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="group relative rounded-[16px] overflow-hidden border border-[#CBD5E1] dark:border-[#202026] bg-[#F1F5F9] dark:bg-[#131317] flex flex-col transition-transform duration-200 hover:-translate-y-1"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-[#0D1117]">
                  <img
                    src={`/story/level-${lvl.level}.jpg`}
                    alt={`${lvl.opponent.name} — Level ${lvl.level}`}
                    loading="lazy"
                    className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25"
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/65 border border-white/15 text-[10px] font-mono-tech font-semibold text-white">
                    LVL {lvl.level}
                  </span>
                  {lvl.isBoss && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-amber-500/85 text-[10px] font-mono-tech font-bold uppercase text-black">
                      Boss
                    </span>
                  )}
                </div>
                <div className="p-3 flex flex-col gap-1 flex-1">
                  <div className="text-[13px] font-semibold text-[#0F1B24] dark:text-[#FFFFFF] truncate">
                    {lvl.opponent.name}
                  </div>
                  <div className="text-[11px] text-[#475569] dark:text-[#8A8A94] truncate">
                    {lvl.opponent.role}
                  </div>
                  <div className="mt-auto pt-2 flex items-center justify-between text-[10px] font-mono-tech">
                    <span className="px-1.5 py-0.5 rounded bg-[#E2E8F0] dark:bg-[#1E1E24] text-[#0F1B24] dark:text-[#D4D4D8] font-medium">
                      {lvl.opponent.difficulty}
                    </span>
                    <span className="text-[#0F1B24]/75 dark:text-[#6CE99E] font-semibold">
                      +{lvl.xpReward} XP
                    </span>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 3: NOTCHED LIVE BATTLE ARENA SIMULATION */}
      <section id="arena" className="px-[var(--design-inset)] pt-24 sm:pt-32">
        <div className="max-w-[1360px] mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-[14px] font-medium text-[#0F1B24]/70 dark:text-[#648CFF] mb-2">Live combat physics</p>
              <MaskedHeading>
                <h2 className="font-display text-[36px] sm:text-[52px] font-bold uppercase leading-none tracking-[-0.025em] text-[#0F1B24] dark:text-[#FFFFFF]">
                  TEST EVERY WEAPON LIVE
                </h2>
              </MaskedHeading>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMoveTrigger({ id: Date.now(), move: 'saw' })}
                className="px-4 py-2.5 rounded-[10px] bg-[#F1F5F9] hover:bg-[#0F1B24] border border-[#CBD5E1] hover:border-[#0F1B24] text-[#0B1220] hover:text-white dark:bg-[#131317] dark:text-[#FFFFFF] dark:border-[#202026] dark:hover:bg-[#FFFFFF] dark:hover:text-[#09090B] text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Swords className="w-4 h-4" /> Sawblade Dash
              </button>
              <button
                type="button"
                onClick={() => setMoveTrigger({ id: Date.now(), move: 'laser' })}
                className="px-4 py-2.5 rounded-[10px] bg-[#F1F5F9] hover:bg-[#0F1B24] border border-[#CBD5E1] hover:border-[#0F1B24] text-[#0B1220] hover:text-white dark:bg-[#131317] dark:text-[#FFFFFF] dark:border-[#202026] dark:hover:bg-[#FFFFFF] dark:hover:text-[#09090B] text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Flame className="w-4 h-4" /> Plasma Fire
              </button>
              <button
                type="button"
                onClick={() => setMoveTrigger({ id: Date.now(), move: 'slam' })}
                className="px-4 py-2.5 rounded-[10px] bg-[#F1F5F9] hover:bg-[#0F1B24] border border-[#CBD5E1] hover:border-[#0F1B24] text-[#0B1220] hover:text-white dark:bg-[#131317] dark:text-[#FFFFFF] dark:border-[#202026] dark:hover:bg-[#FFFFFF] dark:hover:text-[#09090B] text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Zap className="w-4 h-4" /> EMP Clash
              </button>
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }}
            className="relative"
          >
            <div
              aria-hidden="true"
              className="absolute top-0 left-1/2 -translate-x-1/2 z-20 h-[34px] sm:h-[40px] flex items-center justify-center pointer-events-none"
            >
              <DoomBotEmblem className="w-7 h-7" />
            </div>
            <div
              ref={arenaShowcaseRef}
              className="w-full h-[380px] sm:h-[480px] bg-[#E8EFF6] dark:bg-[#101013] border border-[#C2CEDD] dark:border-[#202026] pt-8 pb-6 px-4"
              style={{ clipPath: arenaClip }}
            >
              <Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center text-xs font-mono-tech text-[#334155] dark:text-[#8A8A94]">
                    Loading 3D BattleBox...
                  </div>
                }
              >
                <IsometricBattleDiorama
                  theme={theme}
                  moveTrigger={moveTrigger}
                  className="w-full h-full"
                />
              </Suspense>
            </div>
          </motion.div>
        </div>
      </section>

      {/* SECTION 4: CONTINUOUS HOVER-PAUSABLE COMMUNITY FIGHTER MARQUEE (#16) */}
      <section id="marquee" className="pt-20 overflow-hidden">
        <div className="px-[var(--design-inset)] max-w-[1360px] mx-auto mb-6 flex items-end justify-between">
          <div>
            <p className="text-[14px] font-medium text-[#0F1B24]/70 dark:text-[#648CFF] mb-1">Active roster</p>
            <MaskedHeading>
              <h2 className="font-display text-[28px] sm:text-[36px] font-bold uppercase leading-none tracking-[-0.025em] text-[#0F1B24] dark:text-[#FFFFFF]">
                COMMUNITY FIGHTERS
              </h2>
            </MaskedHeading>
          </div>
          <Link
            to="/explore"
            className="text-[14px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] hover:underline inline-flex items-center gap-1"
          >
            Explore all <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="marquee-wrapper py-2">
          <div className="marquee-track gap-4 px-4">
            {[...communityRobots, ...communityRobots].map((bot, idx) => (
              <div
                key={`${bot.id}-${idx}`}
                className="w-[270px] shrink-0 rounded-[18px] bg-[#F1F5F9] dark:bg-[#131317] p-3.5 flex items-center gap-3.5 border border-[#CBD5E1] shadow-xs dark:border-[#202026] dark:shadow-none transition-transform duration-200 hover:-translate-y-1"
              >
                <div className="w-16 h-16 rounded-[12px] bg-[#FFFFFF] dark:bg-[#1B1B20] flex items-center justify-center shrink-0">
                  <RobotPreviewSvg
                    chassisType={bot.chassisType}
                    components={bot.components}
                    appearance={bot.appearance}
                    size={58}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold truncate text-[#0F1B24] dark:text-[#FFFFFF]">{bot.name}</div>
                  <div className="text-[12px] font-medium text-[#334155] dark:text-[#8A8A94] truncate">
                    @{bot.ownerUsername}
                  </div>
                  <div className="flex items-center gap-3 mt-1 font-mono-tech text-[11px] font-semibold text-[#0F1B24]/80 dark:text-[#6CE99E]">
                    <span className="inline-flex items-center gap-1">
                      <Swords className="w-3 h-3" /> {bot.stats?.speed ?? 72}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Shield className="w-3 h-3" /> {bot.stats?.durability ?? 80}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SPONSORED PARTNERS */}
      <section
        id="sponsors"
        className="px-[var(--design-inset)] pt-16 sm:pt-24"
      >
        <div className="max-w-[1360px] mx-auto border-t border-[var(--border-subtle)] pt-12 sm:pt-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-[11px] font-mono-tech uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                <span>Sponsored Partners</span>
              </div>
              <MaskedHeading>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
                  Backed by Builders &amp; Labs
                </h2>
              </MaskedHeading>
            </div>

            <Link
              to="/partners"
              className="group inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors self-start sm:self-auto"
            >
              <span>View all partners</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SPONSOR_PARTNERS.map((partner) => (
              <a
                key={partner.id}
                href={partner.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={partner.name}
                className="group relative h-28 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] flex items-center justify-center px-6 overflow-hidden transition-all duration-200 hover:-translate-y-0.5 surface-elevated"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 partner-dot-grid opacity-[0.06] text-[var(--text-primary)]"
                />
                <div className="relative z-10 flex items-center gap-3 transition-transform duration-200 group-hover:scale-[1.04]">
                  {partner.logoUrl ? (
                    <img
                      src={partner.logoUrl}
                      alt={`${partner.name} logo`}
                      loading="lazy"
                      className="max-h-10 max-w-[160px] w-auto object-contain"
                    />
                  ) : partner.logoMark === 'doombot' ? (
                    <>
                      <DoomBotEmblem className="h-9 w-9 shrink-0" />
                      <div className="leading-none">
                        <div className="font-display font-bold text-base tracking-[0.05em] text-[var(--text-primary)]">
                          DOOMBOT
                        </div>
                        <div className="font-mono-tech text-[9px] tracking-[0.2em] mt-0.5 uppercase text-[var(--text-secondary)]">
                          Demo Partner
                        </div>
                      </div>
                    </>
                  ) : (
                    <span className="font-display font-bold text-base tracking-tight text-[var(--text-primary)]">
                      {partner.name}
                    </span>
                  )}
                </div>
              </a>
            ))}

            <Link
              to="/partners"
              aria-label="Become a sponsored partner"
              className="group h-28 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/50 hover:bg-[var(--bg-elevated)] hover:border-[var(--text-primary)]/40 flex flex-col items-center justify-center gap-2 transition-all duration-200 hover:-translate-y-0.5"
            >
              <span className="h-10 w-10 rounded-full border border-[var(--border-strong)] bg-[var(--bg-panel)] group-hover:scale-105 group-hover:border-[var(--text-primary)]/40 flex items-center justify-center text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-all">
                <Plus className="h-4.5 w-4.5" />
              </span>
              <span className="text-[11px] font-mono-tech uppercase tracking-[0.14em] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                Your Logo Here
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 5: INTERACTIVE 3D WORKSHOP WITH SPRING layoutId PILLS (#4, #11) */}
      <section id="workshop" className="px-[var(--design-inset)] pt-20 sm:pt-28">
        <div className="max-w-[1360px] mx-auto bg-[#F1F5F9] border border-[#CBD5E1] shadow-[0_12px_32px_-16px_rgba(15,23,42,0.14)] dark:bg-[#131317] dark:border-[#202026] dark:shadow-none rounded-[24px] p-6 sm:p-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-[14px] font-medium text-[#0F1B24]/70 dark:text-[#648CFF] mb-2">Interactive 3D hangar</p>
              <MaskedHeading>
                <h2 className="font-display text-[36px] sm:text-[52px] font-bold uppercase leading-none tracking-[-0.025em] text-[#0F1B24] dark:text-[#FFFFFF]">
                  CUSTOMIZE YOUR BUILD
                </h2>
              </MaskedHeading>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setExplodedView((v) => !v)}
                className={`px-4 py-2.5 rounded-[10px] text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
                  explodedView
                    ? 'bg-[#0F1B24] text-white dark:bg-[#FFFFFF] dark:text-[#09090B]'
                    : 'bg-[#FFFFFF] border border-[#CBD5E1] text-[#0B1220] hover:bg-[#E2E8F0] dark:bg-[#1B1B20] dark:text-[#FFFFFF] dark:border-[#2E2E36]'
                }`}
              >
                <Layers className="w-4 h-4" />
                {explodedView ? 'Assembled View' : 'Exploded View'}
              </button>
              <Link
                to={user ? '/app/workshop' : '/register'}
                className="px-5 py-2.5 rounded-[10px] bg-[#0F1B24] hover:bg-[#1A2B38] dark:bg-[#FFFFFF] dark:hover:brightness-95 text-white dark:text-[#09090B] text-[14px] font-semibold inline-flex items-center gap-2 transition-all"
              >
                Open Workshop <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-6 rounded-[20px] bg-[#FFFFFF] border border-[#C2CEDD] shadow-[0_8px_24px_-12px_rgba(15,23,42,0.14)] dark:bg-[#08080A] dark:border-[#202026] dark:shadow-none overflow-hidden flex flex-col">
              <div className="h-[340px] sm:h-[380px] relative">
                <Suspense
                  fallback={
                    <div className="w-full h-full flex items-center justify-center text-xs font-mono-tech text-[#334155] dark:text-[#8A8A94]">
                      Loading 3D Viewport...
                    </div>
                  }
                >
                  <Robot3DViewport
                    chassisType={chassisId}
                    components={workshopComponents}
                    appearance={APPEARANCE_PRESETS[presetIdx].appearance}
                    autoRotate
                    interactive
                    explodedView={explodedView}
                    showGrid
                    forceTheme={theme}
                  />
                </Suspense>
                <AnimatePresence mode="wait">
                  <motion.span
                    key={workshopWeapon.label}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.2 }}
                    className="absolute top-3 left-3 px-3 py-1 rounded-[8px] bg-[#0F1B24] dark:bg-[#FFFFFF] text-white dark:text-[#09090B] text-xs font-semibold"
                  >
                    {workshopWeapon.label}
                  </motion.span>
                </AnimatePresence>
              </div>

                <div className="p-4 border-t border-[#CBD5E1] dark:border-[#202026] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1 p-1 rounded-[10px] bg-[#EEF2F7] border border-[#CBD5E1] dark:bg-[#131317] dark:border-[#202026]">
                  {CHASSIS_CHOICES.map((ch) => {
                    const active = chassisId === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setChassisId(ch.id)}
                        className={`relative px-3 py-1.5 rounded-[8px] text-xs font-medium cursor-pointer transition-colors ${
                          active ? 'text-white dark:text-[#09090B] dark:font-semibold' : 'text-[#0F1B24]/75 dark:text-[#8A8A94] hover:text-[#0F1B24] dark:hover:text-[#FFFFFF]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="workshop-chassis-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-[8px] bg-[#0F1B24] dark:bg-[#FFFFFF]"
                          />
                        )}
                        <span className="relative z-10">{ch.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  {APPEARANCE_PRESETS.map((preset, idx) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => setPresetIdx(idx)}
                      title={preset.name}
                      aria-label={preset.name}
                      style={{ backgroundColor: preset.appearance.primaryColor }}
                      className={`h-6 w-6 rounded-full cursor-pointer border-2 transition-transform ${
                        presetIdx === idx ? 'scale-110 border-[#0F1B24] dark:border-[#FFFFFF]' : 'border-[#E8E8E8] dark:border-[#2E2E36]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col justify-between gap-4">
              <div className="rounded-[20px] bg-[#FFFFFF] border border-[#CBD5E1] shadow-xs dark:bg-[#08080A] dark:border-[#202026] dark:shadow-none p-5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-[#648CFF] mb-3">
                  <Wrench className="w-3.5 h-3.5" />
                  Primary Weapon
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {WORKSHOP_WEAPON_IDS.map((id) => {
                    const comp = COMPONENT_MAP[id];
                    if (!comp) return null;
                    const active = weaponId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setWeaponId(id)}
                        className="relative p-3 rounded-[14px] border border-[#CBD5E1] dark:border-[#202026] bg-[#FFFFFF] dark:bg-[#131317] cursor-pointer flex flex-col items-center gap-2 transition-colors hover:bg-[#F1F5F9] dark:hover:bg-[#1B1B20]"
                      >
                        {active && (
                          <motion.span
                            layoutId="workshop-weapon-ring"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-[14px] border-2 border-[#0F1B24] dark:border-[#648CFF] bg-[#F6F6F6]/60 dark:bg-[#648CFF]/10 pointer-events-none"
                          />
                        )}
                        <span className="relative z-10 flex flex-col items-center gap-2">
                          <ComponentThumbnailSvg component={comp} size={40} />
                          <span className="text-xs font-medium text-center leading-tight text-[#0F1B24] dark:text-[#FFFFFF]">
                            {comp.name}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-[20px] bg-[#FFFFFF] border border-[#CBD5E1] shadow-xs dark:bg-[#08080A] dark:border-[#202026] dark:shadow-none p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Attack', val: Math.min(100, workshopWeapon.baseDamage * 3), col: 'bg-[#648CFF]' },
                  { label: 'Speed', val: workshopStats.speed, col: 'bg-[#6CE99E]' },
                  { label: 'Armor', val: workshopStats.durability, col: 'bg-[#F39A6F]' },
                  { label: 'Power', val: Math.min(100, Math.round(workshopStats.batteryCapacity / 8)), col: 'bg-[#FBE178]' },
                ].map((stat) => (
                  <div key={stat.label} className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-[#0F1B24] dark:text-[#FFFFFF]">
                      <span className="font-medium opacity-75">{stat.label}</span>
                      <span className="font-mono-tech font-semibold">{stat.val}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E8E8E8] dark:bg-[#1B1B20] overflow-hidden">
                      <motion.div
                        animate={{ width: `${Math.min(100, stat.val)}%` }}
                        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
                        className={`h-full rounded-full bg-[#0F1B24] dark:${stat.col}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: EDITORIAL DOOMBOT FOOTER */}
      <LandingFooter isAuthenticated={Boolean(user)} />
    </div>
  );
};
