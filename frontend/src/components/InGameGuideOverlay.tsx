import React, { useEffect, useLayoutEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Camera,
  Compass,
  Gamepad2,
  RotateCcw,
  Shield,
  Swords,
  X,
  Zap,
} from 'lucide-react';

interface GuideStep {
  id: string;
  title: string;
  keys: string[];
  description: string;
  tip?: string;
  selector?: string;
  icon: React.FC<{ className?: string }>;
  accent: string;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'hud',
    title: 'Health, Energy & Timer',
    keys: ['HP', 'ENERGY', 'SEC'],
    description:
      'Your emerald HP bar (left) and enemy crimson bar (right) sit dead-center at the top. White ghost trails show recent damage taken, and the slim rails underneath track energy.',
    tip: 'If the timer hits Sudden Death, walls close in — press your advantage before time runs out.',
    selector: '[data-tour="story-hud"]',
    icon: Activity,
    accent: '#34D399',
  },
  {
    id: 'move',
    title: 'Move Your Robot',
    keys: ['W', 'A', 'S', 'D'],
    description:
      'Use W / S to drive forward and reverse, and A / D (or Arrow keys) to turn across the arena.',
    tip: 'Keep moving to dodge attacks and circle behind enemies for extra flanking damage.',
    selector: '[data-tour="story-controls"]',
    icon: Gamepad2,
    accent: '#FFFFFF',
  },
  {
    id: 'camera',
    title: 'Camera & Mouse Look',
    keys: ['Mouse', '1', '2', '3'],
    description:
      'Move your mouse left or right to rotate both the camera and your robot in Chase Cam. Press 1, 2, or 3 — or click this button — to switch Pit, Chase, and Top cameras.',
    tip: 'Tune rotation speed anytime in Settings → 3D, Arena & Motion → Mouse Look Sensitivity.',
    selector: '[data-tour="story-camera"]',
    icon: Camera,
    accent: '#38BDF8',
  },
  {
    id: 'fire',
    title: 'Fire Primary Weapon',
    keys: ['Right-Click', 'F'],
    description:
      'Right-Click (or hold Right-Click / press F) to fire along your live laser sightline. The sightline turns red when locked onto an enemy.',
    tip: 'The tile flashes bright with a glowing rail the instant your weapon finishes recharging.',
    selector: '[data-tour="story-fire"]',
    icon: Swords,
    accent: '#FB7185',
  },
  {
    id: 'defense',
    title: 'Defense & Special Ability',
    keys: ['Space'],
    description:
      'Press Space to activate your defense/ability tile (like Kinetic Brace, Overdrive Dash, or EMP Pulse) to counter heavy incoming hits.',
    tip: 'Watch the vertical fill bar and pulsing status dot to see when your ability is ready.',
    selector: '[data-tour="story-ability"]',
    icon: Shield,
    accent: '#38BDF8',
  },
  {
    id: 'boost',
    title: 'Boost & Alt Fire',
    keys: ['Shift', 'G'],
    description:
      'Hold Shift while moving to burst speed and evade enemy beams. Press G (or Middle-Click) to fire a secondary weapon if equipped.',
    tip: 'Boosting drains the slim blue energy rail — release Shift to recharge faster.',
    selector: '[data-tour="story-controls"]',
    icon: Zap,
    accent: '#A78BFA',
  },
  {
    id: 'retry',
    title: 'Retry Anytime',
    keys: ['RETRY'],
    description:
      'Want another shot at Level 1 or to test a different tactic? Hit Retry anytime for an instant fresh bout.',
    tip: 'Systems armed! Click Start Fighting to take on Volt-01 Scout.',
    selector: '[data-tour="story-restart"]',
    icon: RotateCcw,
    accent: '#34D399',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

interface InGameGuideOverlayProps {
  open: boolean;
  onFinish: () => void;
  onSkip: () => void;
}

export const InGameGuideOverlay: React.FC<InGameGuideOverlayProps> = ({ open, onFinish, onSkip }) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const current = GUIDE_STEPS[stepIdx] || GUIDE_STEPS[0];

  useLayoutEffect(() => {
    setRect(null);
    if (!open || !current.selector) return;

    let rafId = 0;
    let disposed = false;
    const measure = () => {
      if (disposed) return;
      const el = document.querySelector(current.selector!) as HTMLElement | null;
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
      rafId = requestAnimationFrame(measure);
    };
    rafId = requestAnimationFrame(measure);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, [open, current.selector]);

  if (!open) return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx === GUIDE_STEPS.length - 1;
  const Icon = current.icon;

  // Smart placement: below top HUD elements, above bottom HUD elements
  const cardW = Math.min(350, viewport.w - 28);
  let cardStyle: { left: number; width: number; top?: number; bottom?: number };
  if (rect) {
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(14, Math.min(viewport.w - cardW - 14, centerX - cardW / 2));
    const placeAbove = rect.top > viewport.h * 0.45;
    cardStyle = placeAbove
      ? { left, width: cardW, bottom: viewport.h - rect.top + 16 }
      : { left, width: cardW, top: Math.min(viewport.h - 240, rect.bottom + 16) };
  } else {
    cardStyle = {
      width: cardW,
      left: Math.max(14, (viewport.w - cardW) / 2),
      top: Math.max(64, (viewport.h - 230) / 2),
    };
  }

  const pad = 6;

  return (
    <div className="fixed inset-0 z-[70] pointer-events-auto" role="dialog" aria-label="How to Play Guide">
      {/* Dark backdrop with cutout spotlight */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
        <defs>
          <mask id="guide-spotlight-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={Math.max(0, rect.left - pad)}
                y={Math.max(0, rect.top - pad)}
                width={rect.width + pad * 2}
                height={rect.height + pad * 2}
                rx="8"
                ry="8"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(5, 7, 12, 0.62)"
          mask="url(#guide-spotlight-mask)"
        />
      </svg>

      {/* Single active chamfered highlight ring */}
      {rect && (
        <div
          className="pointer-events-none fixed border-2 transition-[top,left,width,height,border-color,box-shadow] duration-200 ease-out"
          style={{
            top: Math.max(0, rect.top - pad),
            left: Math.max(0, rect.left - pad),
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            borderColor: current.accent,
            boxShadow: `0 0 0 4px rgba(56,189,248,0.14), 0 0 24px ${current.accent}88`,
            clipPath: 'polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px)',
          }}
        />
      )}

      {/* Tactical Chamfered Guide Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          style={{
            ...cardStyle,
            clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
          }}
          className="fixed overflow-hidden bg-zinc-950/94 backdrop-blur-xl border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.7)] p-4 text-white"
        >
          {/* Glowing top edge accent bar */}
          <span
            aria-hidden
            className="absolute top-0 inset-x-0 h-[2px]"
            style={{ backgroundColor: current.accent, boxShadow: `0 0 12px ${current.accent}` }}
          />

          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="h-8 w-8 flex items-center justify-center shrink-0 border bg-black/60"
                style={{
                  borderColor: `${current.accent}66`,
                  color: current.accent,
                  clipPath: 'polygon(4px 0, 100% 0, 100% calc(100% - 4px), calc(100% - 4px) 100%, 0 100%, 0 4px)',
                }}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-[9.5px] font-mono-tech uppercase tracking-[0.16em] text-zinc-400">
                  <Compass className="h-3 w-3" style={{ color: current.accent }} />
                  GUIDE // {String(stepIdx + 1).padStart(2, '0')}-{String(GUIDE_STEPS.length).padStart(2, '0')}
                </div>
                <h3 className="font-display text-sm font-bold uppercase tracking-tight text-white">
                  {current.title}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onSkip}
              className="h-6 w-6 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Skip guide"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Keycap chips */}
          <div className="flex flex-wrap items-center gap-1.5 mt-3">
            {current.keys.map((k) => (
              <kbd
                key={k}
                className="px-2 py-0.5 bg-white/8 border font-mono-tech text-[10px] font-bold uppercase tracking-[0.06em]"
                style={{
                  borderColor: `${current.accent}55`,
                  color: current.accent,
                  clipPath: 'polygon(3px 0, 100% 0, 100% calc(100% - 3px), calc(100% - 3px) 100%, 0 100%, 0 3px)',
                }}
              >
                {k}
              </kbd>
            ))}
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-zinc-200">{current.description}</p>
          {current.tip && (
            <p
              className="mt-2 text-[10.5px] leading-snug border-l-2 bg-white/[0.04] px-2.5 py-1.5 text-zinc-300"
              style={{ borderColor: current.accent }}
            >
              {current.tip}
            </p>
          )}

          {/* Progress Dots + Navigation */}
          <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-white/10">
            <div className="flex items-center gap-1">
              {GUIDE_STEPS.map((s, i) => (
                <span
                  key={s.id}
                  className="h-1 transition-all"
                  style={{
                    width: i === stepIdx ? 18 : 6,
                    backgroundColor: i <= stepIdx ? current.accent : 'rgba(255,255,255,0.18)',
                  }}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="h-7 px-2.5 bg-white/5 hover:bg-white/12 border border-white/15 text-[10.5px] font-mono-tech uppercase tracking-[0.06em] text-zinc-200 flex items-center gap-1 cursor-pointer transition-colors"
                  style={{ clipPath: 'polygon(4px 0, 100% 0, 100% calc(100% - 4px), calc(100% - 4px) 100%, 0 100%, 0 4px)' }}
                >
                  <ArrowLeft className="h-3 w-3" /> Back
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isLast) onFinish();
                  else setStepIdx((i) => Math.min(GUIDE_STEPS.length - 1, i + 1));
                }}
                className="h-7 px-3 text-zinc-950 text-[10.5px] font-mono-tech font-bold uppercase tracking-[0.06em] flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: current.accent,
                  clipPath: 'polygon(4px 0, 100% 0, 100% calc(100% - 4px), calc(100% - 4px) 100%, 0 100%, 0 4px)',
                }}
              >
                {isLast ? 'Fight!' : 'Next'}
                {!isLast && <ArrowRight className="h-3 w-3" />}
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
