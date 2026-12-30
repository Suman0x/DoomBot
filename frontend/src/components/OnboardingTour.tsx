import React, { useEffect, useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Play,
  Rocket,
  Sparkles,
  Swords,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { OnboardingStep, useOnboardingStore } from '../store/onboardingStore';
import { Button } from './ui/Primitives';

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

interface StepConfig {
  selector: string;
  routePrefix: string;
  stepNum: number;
  totalSteps: number;
  title: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}

const CATEGORY_TOUR_COPY: Record<string, { label: string; title: string; description: string }> = {
  body: {
    label: 'Body',
    title: 'Choose a Chassis',
    description: 'Pick an unlocked chassis body below to set your robot’s frame and armor.',
  },
  movement: {
    label: 'Drive',
    title: 'Pick Drivetrain / Wheels',
    description: 'Select an unlocked drive system below to control speed and traction.',
  },
  weapon: {
    label: 'Weapons',
    title: 'Mount a Weapon',
    description: 'Click an unlocked weapon below to arm your robot for Story Mode.',
  },
  sensor: {
    label: 'Sensor',
    title: 'Add a Sensor',
    description: 'Pick an unlocked sensor below to help your robot detect targets.',
  },
  additional: {
    label: 'Extra',
    title: 'Add an Extra Module',
    description: 'Click an unlocked extra module below to boost performance or utility.',
  },
};

export const OnboardingTour: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const {
    step,
    workshopQueue,
    workshopCatIndex,
    hydrateForUser,
    beginTour,
    advanceWorkshopCategory,
    completeTour,
    dismissCompletion,
    skipTour,
  } = useOnboardingStore();

  const [rect, setRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Hydrate onboarding state once user is available
  useEffect(() => {
    if (!user?.id) return;
    const isLikelyNew =
      (user.stats?.battleVictories ?? 0) === 0 && (user.stats?.challengesCompleted ?? 0) === 0;
    hydrateForUser(user.id, isLikelyNew);
  }, [user?.id, user?.stats?.battleVictories, user?.stats?.challengesCompleted, hydrateForUser]);

  const queueLen = Math.max(1, workshopQueue.length);
  const currentCat = workshopQueue[workshopCatIndex] || 'body';
  const totalSteps = 1 + queueLen + 3; // workshop btn + categories + save + battle + story fight

  const activeConfig: StepConfig | null = (() => {
    if (step === 'go_workshop') {
      return {
        selector: '[data-tour="dashboard-empty-build"], [data-tour="dashboard-workshop"]',
        routePrefix: '/app/overview',
        stepNum: 1,
        totalSteps,
        title: 'Build Your First Robot',
        description: 'Click Build First Robot or Workshop in the Hangar to design your custom combat bot.',
        icon: Wrench,
      };
    }
    if (step === 'attach_part') {
      const copy = CATEGORY_TOUR_COPY[currentCat] || CATEGORY_TOUR_COPY.body;
      return {
        selector: '[data-tour="workshop-parts"]',
        routePrefix: '/app/workshop',
        stepNum: 2 + workshopCatIndex,
        totalSteps,
        title: `${copy.title} (${workshopCatIndex + 1}/${queueLen})`,
        description: `${copy.description} Or click Next to keep your current one.`,
        icon: Wrench,
      };
    }
    if (step === 'create_robot') {
      return {
        selector: '[data-tour="workshop-save"]',
        routePrefix: '/app/workshop',
        stepNum: 2 + queueLen,
        totalSteps,
        title: 'Save Your Blueprint',
        description: 'All categories checked! Click Save to lock in your custom robot.',
        icon: Sparkles,
      };
    }
    if (step === 'go_battle') {
      return {
        selector: '[data-tour="workshop-battle"]',
        routePrefix: '/app/workshop',
        stepNum: 3 + queueLen,
        totalSteps,
        title: 'Head to Story Mode',
        description: 'Your robot is saved! Click Battle to enter Story Mode and take on Level 1.',
        icon: Swords,
      };
    }
    if (step === 'start_fight') {
      return {
        selector: '[data-tour="story-launch"], [data-tour="arena-fight"]',
        routePrefix: '/app/arena',
        stepNum: 4 + queueLen,
        totalSteps,
        title: 'Launch Your First Fight',
        description: 'Click Play to launch Story Mode Level 1 and start your first battle!',
        icon: Play,
      };
    }
    return null;
  })();
  const onMatchingRoute = activeConfig ? location.pathname.startsWith(activeConfig.routePrefix) : false;

  // Track viewport dimensions
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Track targeted element bounding rect in real time
  useLayoutEffect(() => {
    if (!activeConfig || !onMatchingRoute) {
      setRect(null);
      return;
    }

    let rafId = 0;
    let disposed = false;

    const measure = () => {
      if (disposed) return;
      const el = document.querySelector(activeConfig.selector) as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setRect({
            top: r.top,
            left: r.left,
            width: r.width,
            height: r.height,
            right: r.right,
            bottom: r.bottom,
          });
        } else {
          setRect(null);
        }
      } else {
        setRect(null);
      }
      rafId = window.requestAnimationFrame(measure);
    };

    rafId = window.requestAnimationFrame(measure);
    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [activeConfig, onMatchingRoute, location.pathname]);

  // Auto-redirect user back to overview if they click welcome while somewhere else
  const handleStart = () => {
    beginTour();
    if (!location.pathname.startsWith('/app/overview')) {
      navigate('/app/overview');
    }
  };

  // Compute safe tooltip placement (side for tall sidebar panels, above/below for buttons)
  const tooltipStyle = (() => {
    if (!rect) return { top: 24, left: 16, cardW: 300, placement: 'below' as const, arrowX: 140, arrowY: 40 };
    const cardW = Math.min(300, viewport.w - 24);
    const spaceRight = viewport.w - rect.right;

    // Place tooltip beside tall panels (like the Workshop parts sidebar) so parts stay completely clickable
    if (rect.height > 260 && spaceRight > cardW + 32) {
      const top = Math.max(76, Math.min(viewport.h - 210, rect.top + 48));
      const left = rect.right + 22;
      return { top, left, cardW, placement: 'right' as const, arrowX: 0, arrowY: 44 };
    }

    const spaceBelow = viewport.h - rect.bottom;
    const placeAbove = spaceBelow < 190 && rect.top > 190;
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(12, Math.min(viewport.w - cardW - 12, centerX - cardW / 2));
    const top = placeAbove ? Math.max(12, rect.top - 16) : Math.min(viewport.h - 170, rect.bottom + 18);
    const arrowX = Math.max(24, Math.min(cardW - 24, centerX - left));
    return {
      top,
      left,
      cardW,
      placement: placeAbove ? ('above' as const) : ('below' as const),
      arrowX,
      arrowY: 0,
    };
  })();

  const pad = 6;
  const spotX = rect ? Math.max(0, rect.left - pad) : 0;
  const spotY = rect ? Math.max(0, rect.top - pad) : 0;
  const spotW = rect ? rect.width + pad * 2 : 0;
  const spotH = rect ? rect.height + pad * 2 : 0;

  return (
    <>
      {/* 1. WELCOME INTRO MODAL */}
      <AnimatePresence>
        {step === 'welcome' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] bg-black/60 light:bg-slate-900/40 backdrop-blur-[5px] flex items-center justify-center p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Welcome to DoomBot"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="h-11 w-11 rounded-2xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/30 text-[var(--tone-blue)] flex items-center justify-center shrink-0">
                  <Rocket className="h-5 w-5" />
                </div>
                <button
                  type="button"
                  onClick={skipTour}
                  aria-label="Skip onboarding tour"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[var(--tone-blue)]">
                  Quick Start Guide
                </div>
                <h2 className="font-display text-xl font-semibold tracking-tight">
                  Welcome to DoomBot, @{user?.username || 'Engineer'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Let’s take a quick 5-step walkthrough: build a robot in the Workshop, save it, and launch your first fight in Story Mode.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { icon: Wrench, label: 'Build', sub: 'Workshop' },
                  { icon: Sparkles, label: 'Save', sub: 'Blueprint' },
                  { icon: Swords, label: 'Fight', sub: '3D Arena' },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 px-2 space-y-1"
                    >
                      <Icon className="h-4 w-4 mx-auto text-[var(--tone-blue)]" />
                      <div className="text-[11px] font-semibold">{item.label}</div>
                      <div className="text-[10px] text-[var(--text-secondary)]">{item.sub}</div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <Button variant="ghost" size="sm" onClick={skipTour}>
                  Skip Tour
                </Button>
                <Button variant="primary" size="sm" onClick={handleStart}>
                  Start Tour <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. SPOTLIGHT + ANIMATED ARROW + CONTEXTUAL TOOLTIP */}
      {activeConfig && onMatchingRoute && rect && (
        <div
          key={`spotlight-${step}`}
          className="fixed inset-0 z-[75] pointer-events-none"
          aria-live="polite"
        >
          {/* Subtle Dimmed Overlay with Cutout Hole (non-blocking so user can click target!) */}
          <svg
            className="w-full h-full fixed inset-0 pointer-events-none"
            width={viewport.w}
            height={viewport.h}
          >
            <defs>
              <mask id="doombot-tour-spotlight">
                <rect width="100%" height="100%" fill="white" />
                <rect
                  x={spotX}
                  y={spotY}
                  width={spotW}
                  height={spotH}
                  rx={Math.min(18, spotH / 2)}
                  ry={Math.min(18, spotH / 2)}
                  fill="black"
                />
              </mask>
            </defs>
            <rect
              width="100%"
              height="100%"
              fill="rgba(0, 0, 0, 0.52)"
              mask="url(#doombot-tour-spotlight)"
            />
          </svg>

          {/* Animated Pulsing Highlight Ring around Target */}
          <motion.div
            animate={{
              boxShadow: [
                '0 0 0 0px rgba(100,140,255,0.65), 0 0 24px rgba(100,140,255,0.35)',
                '0 0 0 6px rgba(100,140,255,0.18), 0 0 32px rgba(100,140,255,0.5)',
                '0 0 0 0px rgba(100,140,255,0.65), 0 0 24px rgba(100,140,255,0.35)',
              ],
            }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            className="fixed border-2 border-[var(--accent-primary)] pointer-events-none"
            style={{
              top: spotY,
              left: spotX,
              width: spotW,
              height: spotH,
              borderRadius: Math.min(18, spotH / 2),
            }}
          />

          {/* Floating Contextual Tooltip Card + Animated Directional Arrow */}
          <motion.div
            initial={{ opacity: 0, y: tooltipStyle.placement === 'above' ? 8 : -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="fixed pointer-events-auto"
            style={{
              width: tooltipStyle.cardW,
              left: tooltipStyle.left,
              top: tooltipStyle.placement === 'above' ? undefined : tooltipStyle.top,
              bottom:
                tooltipStyle.placement === 'above'
                  ? viewport.h - tooltipStyle.top
                  : undefined,
            }}
          >
              {/* Animated directional arrow pointing straight at target */}
              {tooltipStyle.placement === 'right' && (
                <motion.div
                  animate={{ x: [-3, 3, -3] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute -left-6 text-[var(--accent-primary)] drop-shadow rotate-180"
                  style={{ top: tooltipStyle.arrowY }}
                >
                  <ArrowRight className="h-5 w-5 stroke-[2.5]" />
                </motion.div>
              )}

              {tooltipStyle.placement === 'below' && (
                <motion.div
                  animate={{ y: [-3, 3, -3] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute -top-5 -translate-x-1/2 text-[var(--accent-primary)] drop-shadow"
                  style={{ left: tooltipStyle.arrowX }}
                >
                  <ArrowUp className="h-5 w-5 stroke-[2.5]" />
                </motion.div>
              )}

              <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-4 shadow-2xl space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-7 w-7 rounded-lg bg-[var(--accent-primary)]/15 text-[var(--tone-blue)] flex items-center justify-center shrink-0">
                      <activeConfig.icon className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--tone-blue)] tabular-nums">
                        Step {activeConfig.stepNum} of {activeConfig.totalSteps}
                      </div>
                      <h3 className="text-xs font-semibold tracking-tight leading-snug">
                        {activeConfig.title}
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={skipTour}
                    aria-label="Skip tour"
                    className="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  {activeConfig.description}
                </p>

                {/* Progress dots + Skip */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1">
                    {Array.from({ length: activeConfig.totalSteps }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-1.5 rounded-full transition-all ${
                          i + 1 === activeConfig.stepNum
                            ? 'w-4 bg-[var(--accent-primary)]'
                            : i + 1 < activeConfig.stepNum
                              ? 'w-1.5 bg-[var(--tone-green)]'
                              : 'w-1.5 bg-[var(--border-strong)]'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-3">
                    {step === 'attach_part' && (
                      <button
                        type="button"
                        onClick={advanceWorkshopCategory}
                        className="text-[11px] font-semibold text-[var(--tone-blue)] hover:opacity-80 cursor-pointer transition-opacity"
                      >
                        Next
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (step === 'start_fight') {
                          completeTour();
                        } else {
                          skipTour();
                        }
                      }}
                      className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                    >
                      Skip tour
                    </button>
                  </div>
                </div>
              </div>

              {tooltipStyle.placement === 'above' && (
                <motion.div
                  animate={{ y: [3, -3, 3] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute -bottom-5 -translate-x-1/2 text-[var(--accent-primary)] drop-shadow"
                  style={{ left: tooltipStyle.arrowX }}
                >
                  <ArrowDown className="h-5 w-5 stroke-[2.5]" />
                </motion.div>
              )}
            </motion.div>
          </div>
      )}

      {/* 3. COMPLETION CELEBRATION MODAL */}
      <AnimatePresence>
        {step === 'completed' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] bg-black/55 light:bg-slate-900/40 backdrop-blur-[5px] flex items-center justify-center p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Onboarding complete"
              initial={{ opacity: 0, scale: 0.9, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 24 }}
              className="w-full max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-6 text-center shadow-2xl space-y-4"
            >
              <motion.div
                initial={{ scale: 0.6, rotate: -15 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 16, delay: 0.1 }}
                className="mx-auto h-12 w-12 rounded-2xl bg-[var(--tone-green)]/15 border border-[var(--tone-green)]/35 text-[var(--tone-green)] flex items-center justify-center"
              >
                <Trophy className="h-6 w-6" />
              </motion.div>

              <div className="space-y-1">
                <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[var(--tone-green)]">
                  Tour Complete
                </div>
                <h2 className="font-display text-lg font-semibold tracking-tight">
                  You’re Ready to Compete!
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  You built your first robot and kicked off your first battle. You can restart this tour anytime from the Dashboard.
                </p>
              </div>

              <Button variant="primary" size="sm" className="w-full" onClick={dismissCompletion}>
                Let’s Fight!
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
