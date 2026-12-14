import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Cpu, Wrench, Code2, Sparkles, Swords } from 'lucide-react';
import { APPEARANCE_PRESETS, PlacedComponent } from '@doombot/shared';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { Robot3DViewport } from '../components/Robot3DViewport';
import { Button, Badge, Panel } from '../components/ui/Primitives';
import { api } from '../services/api';

const HERO_COMPONENTS: PlacedComponent[] = [
  { instanceId: 'h1', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
  { instanceId: 'h2', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
  { instanceId: 'h3', componentId: 'sensor_ultrasonic', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
  { instanceId: 'h4', componentId: 'sensor_camera', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
  { instanceId: 'h5', componentId: 'add_gyro_fin', slotId: 'slot_rear', x: 0, y: 66, rotation: 0 },
];

const DEMO_PROGRAMS = [
  {
    id: 'brawler',
    label: 'Battle AI',
    code: `onStart(() => {
  while (running) {
    chaseEnemy(95);
    if (enemyWithin(170)) {
      firePrimaryWeapon();
      if (abilityReady()) activateAbility();
    }
  }
});`,
  },
  {
    id: 'strafer',
    label: 'Circle Strafer',
    code: `onStart(() => {
  while (running) {
    circleStrafeEnemy('RIGHT');
    if (enemyWithin(230)) {
      firePrimaryWeapon();
    }
  }
});`,
  },
  {
    id: 'avoid',
    label: 'Obstacle Patrol',
    code: `onStart(() => {
  while (running) {
    if (obstacleDetected()) {
      turnRight(55);
    } else {
      moveForward(82);
    }
  }
});`,
  },
];

export const LandingPage: React.FC = () => {
  const [presetIdx, setPresetIdx] = useState(0);
  const [heroView, setHeroView] = useState<'3d' | '2d'>('3d');
  const [demoProgramIdx, setDemoProgramIdx] = useState(0);
  const [communityRobots, setCommunityRobots] = useState<any[]>([]);

  useEffect(() => {
    api
      .get('/robots/explore')
      .then((res) => setCommunityRobots((res.data.robots || []).slice(0, 3)))
      .catch(() => {});
  }, []);

  const currentAppearance = APPEARANCE_PRESETS[presetIdx].appearance;

  return (
    <div className="min-h-screen app-canvas text-[var(--text-primary)]">
      {/* Floating Pill Header */}
      <header className="sticky top-0 z-40 pt-3 px-6">
        <div className="max-w-6xl mx-auto px-4 h-13 rounded-full glass-pill flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-2xl bg-[var(--squircle-bg)] text-[var(--squircle-fg)] flex items-center justify-center shadow-sm">
              <Cpu className="h-4 w-4 stroke-[2.2]" />
            </div>
            <span className="font-display font-semibold tracking-tight text-sm">DOOMBOT</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs text-[var(--text-secondary)]">
            <a href="#workflow" className="hover:text-[var(--text-primary)] transition-colors">Workflow</a>
            <a href="#programming" className="hover:text-[var(--text-primary)] transition-colors">Studio</a>
            <a href="#community" className="hover:text-[var(--text-primary)] transition-colors">Explore</a>
          </nav>

          <div className="flex items-center gap-2">
            <Link to="/login">
              <Button variant="ghost" size="sm">Sign in</Button>
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm">Start Building</Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero — Flagship 3D Robotics Studio */}
      <section className="border-b border-[var(--border-subtle)]">
        <div className="max-w-6xl mx-auto px-6 py-16 grid lg:grid-cols-12 gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-5 space-y-5"
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass-pill font-mono-tech text-[10px] text-[#16A34A] dark:text-[#A3E635] tracking-wider">
              <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
              3D PHYSICS ARENA • QUICK-AI • PVP
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-[1.08]">
              Build your robot.
              <br />
              <span className="bg-gradient-to-r from-[#22C55E] via-[#3B82F6] to-[#8B5CF6] bg-clip-text text-transparent">
                Rule the 3D Arena.
              </span>
            </h1>

            <p className="text-sm text-[var(--text-secondary)] max-w-md leading-relaxed">
              Engineer modular combat rigs in 3D, craft autonomous logic with Quick-AI blocks or plain English, and fight in the full-screen BattleBox.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link to="/register">
                <Button variant="primary" size="md">
                  Start Building <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <Link to="/explore">
                <Button variant="secondary" size="md">
                  Explore Hangar
                </Button>
              </Link>
            </div>
          </motion.div>

          {/* 3D Studio Preview Window */}
          <div className="lg:col-span-7 relative">
            <div className="absolute -inset-2 rounded-[28px] bg-gradient-to-tr from-[#38BDF8]/15 via-[#8B5CF6]/15 to-transparent blur-2xl pointer-events-none" />
            <Panel className="relative p-4 rounded-[26px] shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
                  <span className="font-mono-tech text-[11px] text-[var(--text-primary)] font-semibold">
                    APEX-04.BOT
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setHeroView((v) => (v === '3d' ? '2d' : '3d'))}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-mono-tech border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] cursor-pointer"
                  >
                    {heroView.toUpperCase()}
                  </button>
                  {APPEARANCE_PRESETS.map((p, idx) => (
                    <button
                      key={p.name}
                      onClick={() => setPresetIdx(idx)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] border cursor-pointer transition-colors ${
                        presetIdx === idx
                          ? 'border-[var(--pill-active-bg)] bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)]'
                          : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {p.name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative h-72 rounded-2xl bg-[#E8EEF7] dark:bg-[#090B0F] transition-colors duration-200 border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center">
                {heroView === '3d' ? (
                  <Robot3DViewport
                    chassisType="body_racing"
                    components={HERO_COMPONENTS}
                    appearance={currentAppearance}
                    autoRotate
                  />
                ) : (
                  <RobotPreviewSvg
                    chassisType="body_racing"
                    components={HERO_COMPONENTS}
                    appearance={currentAppearance}
                    size={210}
                    showForwardIndicator
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 mt-3 font-mono-tech text-[10px]">
                <div className="rounded-full bg-[var(--bg-elevated)] px-3 py-1.5 border border-[var(--border-subtle)] flex justify-between">
                  <span className="text-[var(--text-secondary)]">CHASSIS</span>
                  <span className="text-[var(--text-primary)]">APEX RACING</span>
                </div>
                <div className="rounded-full bg-[var(--bg-elevated)] px-3 py-1.5 border border-[var(--border-subtle)] flex justify-between">
                  <span className="text-[var(--text-secondary)]">DRIVE</span>
                  <span className="text-[#0284C7] dark:text-[#38BDF8]">TURBO DUAL</span>
                </div>
                <div className="rounded-full bg-[var(--bg-elevated)] px-3 py-1.5 border border-[var(--border-subtle)] flex justify-between">
                  <span className="text-[var(--text-secondary)]">FINISH</span>
                  <span className="text-[#16A34A] dark:text-[#A3E635] uppercase">{APPEARANCE_PRESETS[presetIdx].name.split(' ')[0]}</span>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      </section>

      {/* Workflow — Minimal 4-Step Strip */}
      <section id="workflow" className="max-w-6xl mx-auto px-6 py-12 border-b border-[var(--border-subtle)]">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            { icon: Wrench, title: '3D Workshop', desc: 'Snap chassis, drives & weapons' },
            { icon: Code2, title: 'Quick-AI Studio', desc: 'Visual AST logic & live code' },
            { icon: Sparkles, title: 'Text to Blocks', desc: 'Describe bot AI in plain English' },
            { icon: Swords, title: '3D Battle Arena', desc: 'AI bouts & Socket.IO PvP' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Panel key={item.title} className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-[var(--squircle-bg)] text-[var(--squircle-fg)] flex items-center justify-center shrink-0">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{item.title}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">{item.desc}</div>
                </div>
              </Panel>
            );
          })}
        </div>
      </section>

      {/* Interactive Studio Rule Preview + Challenges */}
      <section id="programming" className="max-w-6xl mx-auto px-6 py-12 border-b border-[var(--border-subtle)] grid lg:grid-cols-2 gap-6">
        <Panel className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Blockly AST Compiler</span>
            <div className="flex items-center gap-1">
              {DEMO_PROGRAMS.map((dp, idx) => (
                <button
                  key={dp.id}
                  onClick={() => setDemoProgramIdx(idx)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] border cursor-pointer transition-colors ${
                    demoProgramIdx === idx
                      ? 'border-[var(--pill-active-bg)] bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)]'
                      : 'border-transparent text-[var(--text-secondary)]'
                  }`}
                >
                  {dp.label}
                </button>
              ))}
            </div>
          </div>
          <pre className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 font-mono-tech text-xs text-[var(--text-primary)] overflow-x-auto leading-relaxed">
            {DEMO_PROGRAMS[demoProgramIdx].code}
          </pre>
        </Panel>

        <Panel id="arena-modes" className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">4 3D Combat Modes</span>
            <Link to="/register" className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              Enter Arena →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { name: 'Last Robot Standing', tag: 'KO Pit' },
              { name: 'Robot Sumo', tag: 'Shrinking Ring' },
              { name: 'King of the Arena', tag: 'Zone Control' },
              { name: 'Capture the Flag', tag: 'Energy Core' },
            ].map((m) => (
              <div
                key={m.name}
                className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3.5 py-2.5 flex items-center justify-between text-xs"
              >
                <span className="truncate">{m.name}</span>
                <span className="font-mono-tech text-[10px] text-[#16A34A] dark:text-[#A3E635]">{m.tag}</span>
              </div>
            ))}
          </div>
        </Panel>
      </section>

      {/* Community Blueprints */}
      <section id="community" className="max-w-6xl mx-auto px-6 py-12">
        <div className="flex items-center justify-between mb-4">
          <span className="text-sm font-semibold">Community Blueprints</span>
          <Link to="/explore">
            <Button variant="secondary" size="sm">Browse All</Button>
          </Link>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {communityRobots.map((bot) => (
            <Panel key={bot.id} className="p-4 flex items-center gap-3.5">
              <div className="h-16 w-16 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                <RobotPreviewSvg
                  chassisType={bot.chassisType}
                  components={bot.components}
                  appearance={bot.appearance}
                  size={54}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">{bot.name}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">@{bot.ownerUsername}</div>
                <Badge tone="neutral" className="mt-1 font-mono-tech">{bot.stats?.performanceScore || 0} PTS</Badge>
              </div>
            </Panel>
          ))}
        </div>
      </section>

      <footer className="border-t border-[var(--border-subtle)] py-6">
        <div className="max-w-6xl mx-auto px-6 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <span>DOOMBOT</span>
          <div className="flex items-center gap-4">
            <Link to="/explore" className="hover:text-[var(--text-primary)]">Explore</Link>
            <Link to="/login" className="hover:text-[var(--text-primary)]">Sign in</Link>
            <Link to="/register" className="hover:text-[var(--text-primary)]">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
