import React, { useEffect, useLayoutEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Gamepad2,
  MousePointer2,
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
    id: 'move',
    title: 'Move Your Robot',
    keys: ['W', 'A', 'S', 'D'],
    description: 'Use W / S to drive forward and reverse, and A / D (or Arrow keys) to turn left and right across the arena.',
    tip: 'Keep moving to avoid enemy attacks and flank behind them for extra damage.',
    selector: '[data-tour="story-controls"]',
    icon: Gamepad2,
    accent: '#FFFFFF',
  },
  {
    id: 'camera',
    title: 'Move Mouse to Rotate Camera',
    keys: ['Mouse', '1', '2', '3'],
    description: 'Slide your mouse left or right to smoothly rotate the camera angle and your robot in Chase Cam. Press 1, 2, or 3 to switch between Pit, Chase, and Top cameras.',
    tip: 'Adjust turn speed anytime in Settings → 3D, Arena & Motion → Mouse Look Sensitivity.',
    icon: MousePointer2,
    accent: '#38BDF8',
  },
  {
    id: 'fire',
    title: 'Fire Primary Weapon',
    keys: ['Right-Click', 'F'],
    description: 'Right-Click (or hold Right-Click / press F) to fire straight along your live laser sightline. The sightline turns red when locked onto the enemy.',
    tip: 'Wait for the cooldown bar on this button to refill, or hold Right-Click to auto-fire when ready.',
    selector: '[data-tour="story-fire"]',
    icon: Swords,
    accent: '#FB7185',
  },
  {
    id: 'defense',
    title: 'Defense & Special Ability',
    keys: ['Space'],
    description: 'Press Space to trigger your robot’s defense/ability (like Kinetic Brace, Overdrive Dash, or EMP Pulse) right when an enemy attacks.',
    tip: 'Watch this button’s fill bar to time your defense during heavy hits.',
    selector: '[data-tour="story-ability"]',
    icon: Shield,
    accent: '#38BDF8',
  },
  {
    id: 'boost',
    title: 'Boost & Alt Fire',
    keys: ['Shift', 'G'],
    description: 'Hold Shift while moving to boost speed and dodge incoming shots. Press G (or Middle-Click) to fire a secondary weapon if equipped.',
    tip: 'Boosting consumes energy — release Shift when low to recharge faster.',
    selector: '[data-tour="story-controls"]',
    icon: Zap,
    accent: '#A78BFA',
  },
  {
    id: 'restart',
    title: 'Restart Anytime',
    keys: ['Click'],
    description: 'Want to retry Level 1 or test a different approach? Click Restart here anytime for an instant fresh bout.',
    tip: 'You’re ready! Click Start Fighting to take on Volt-01 Scout.',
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
    // Clear previous rect immediately so old spotlight/glow never lingers on step change
    setRect(null);
    if (!open || !current.selector) {
      return;
    }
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

  // Position tooltip neatly above the highlighted bottom control (or centered when no selector)
  const cardW = Math.min(360, viewport.w - 28);
  let cardStyle: { left: number; width: number; top?: number; bottom?: number };
  if (rect) {
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(14, Math.min(viewport.w - cardW - 14, centerX - cardW / 2));
    const placeAbove = rect.top > 240;
    cardStyle = placeAbove
      ? { left, width: cardW, bottom: viewport.h - rect.top + 18 }
      : { left, width: cardW, top: Math.min(viewport.h - 230, rect.bottom + 18) };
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
        {/* Subtle dark backdrop with cutout spotlight over highlighted control */}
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
                  rx="18"
                  ry="18"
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
            fill="rgba(5, 7, 12, 0.58)"
            mask="url(#guide-spotlight-mask)"
          />
        </svg>

        {/* Single active glowing highlight ring (replaced immediately on step change) */}
        {rect && (
          <div
            className="pointer-events-none fixed rounded-[18px] border-2 transition-[top,left,width,height,border-color,box-shadow] duration-200 ease-out"
            style={{
              top: Math.max(0, rect.top - pad),
              left: Math.max(0, rect.left - pad),
              width: rect.width + pad * 2,
              height: rect.height + pad * 2,
              borderColor: current.accent,
              boxShadow: `0 0 0 4px rgba(56,189,248,0.16), 0 0 24px ${current.accent}88`,
            }}
          />
        )}

        {/* Guide Card */}
        <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          style={cardStyle}
          className="fixed rounded-2xl bg-zinc-950/92 backdrop-blur-xl border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-4 text-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border border-white/10"
                style={{ backgroundColor: `${current.accent}20`, color: current.accent }}
              >
                <Icon className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono-tech uppercase tracking-[0.12em] text-zinc-400">
                  <Compass className="h-3 w-3 text-sky-400" />
                  How to Play • {stepIdx + 1}/{GUIDE_STEPS.length}
                </div>
                <h3 className="text-sm font-semibold tracking-tight text-white">{current.title}</h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onSkip}
              className="h-7 w-7 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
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
                className="px-2 py-0.5 rounded-md bg-white/10 border border-white/20 font-mono-tech text-[10.5px] font-semibold text-white"
              >
                {k}
              </kbd>
            ))}
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-zinc-200">{current.description}</p>
          {current.tip && (
            <p className="mt-2 text-[11px] leading-snug text-sky-300/90 bg-sky-500/10 border border-sky-400/20 rounded-lg px-2.5 py-1.5">
              {current.tip}
            </p>
          )}

          {/* Progress Dots + Navigation */}
          <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-white/10">
            <div className="flex items-center gap-1">
              {GUIDE_STEPS.map((s, i) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all ${
                    i === stepIdx ? 'w-5 bg-sky-400' : i < stepIdx ? 'w-1.5 bg-sky-400/50' : 'w-1.5 bg-white/20'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="h-8 px-2.5 rounded-full bg-white/5 hover:bg-white/12 border border-white/15 text-xs font-medium text-zinc-200 flex items-center gap-1 cursor-pointer transition-colors"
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
                className="h-8 px-3.5 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                {isLast ? 'Start Fighting!' : 'Next'}
                {!isLast && <ArrowRight className="h-3 w-3" />}
              </button>
            </div>
          </div>
        </motion.div>
        </AnimatePresence>
      </div>
  );
};
