import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

type HintKeyId = 'move' | 'defense' | 'ability' | 'camera' | 'exit';

interface HintItem {
  id: HintKeyId;
  keyLabel: string;
  action: string;
  codes: string[];
  activeClasses: string;
}

const HINT_ITEMS: HintItem[] = [
  {
    id: 'move',
    keyLabel: 'WASD',
    action: 'Move',
    codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
    activeClasses: 'bg-white/25 border-white/60 text-white shadow-[0_0_12px_rgba(255,255,255,0.35)]',
  },
  {
    id: 'defense',
    keyLabel: 'Space',
    action: 'Defense',
    codes: ['Space'],
    activeClasses: 'bg-sky-400/25 border-sky-300/70 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.45)]',
  },
  {
    id: 'ability',
    keyLabel: 'F',
    action: 'Ability',
    codes: ['KeyF'],
    activeClasses: 'bg-amber-400/25 border-amber-300/70 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.45)]',
  },
  {
    id: 'camera',
    keyLabel: '1/2/3',
    action: 'Camera',
    codes: ['Digit1', 'Digit2', 'Digit3'],
    activeClasses: 'bg-emerald-400/25 border-emerald-300/70 text-emerald-100 shadow-[0_0_12px_rgba(52,211,153,0.45)]',
  },
  {
    id: 'exit',
    keyLabel: 'Esc',
    action: 'Exit',
    codes: ['Escape'],
    activeClasses: 'bg-rose-400/25 border-rose-300/70 text-rose-100 shadow-[0_0_12px_rgba(251,113,133,0.45)]',
  },
];

interface ArenaControlsHintProps {
  className?: string;
}

export const ArenaControlsHint: React.FC<ArenaControlsHintProps> = ({ className = '' }) => {
  const [pressedIds, setPressedIds] = useState<Partial<Record<HintKeyId, boolean>>>({});

  useEffect(() => {
    const codeToId = new Map<string, HintKeyId>();
    for (const item of HINT_ITEMS) {
      for (const code of item.codes) codeToId.set(code, item.id);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const id = codeToId.get(e.code);
      if (!id) return;
      setPressedIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const id = codeToId.get(e.code);
      if (!id) return;
      setPressedIds((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
    };

    const onBlur = () => setPressedIds({});

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className={`pointer-events-none hidden sm:flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-black/30 backdrop-blur-md border border-white/[0.08] overflow-hidden select-none shadow-[0_6px_24px_rgba(0,0,0,0.28)] whitespace-nowrap ${className}`}
    >
      {/* Subtle animated top hairline sheen */}
      <motion.span
        aria-hidden
        initial={{ x: '-120%' }}
        animate={{ x: '240%' }}
        transition={{ duration: 2.6, repeat: Infinity, repeatDelay: 3.4, ease: 'easeInOut' }}
        className="absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent"
      />

      {HINT_ITEMS.map((item, idx) => {
        const active = Boolean(pressedIds[item.id]);
        return (
          <React.Fragment key={item.id}>
            {idx > 0 && <span className="h-2.5 w-px bg-white/[0.09]" aria-hidden />}
            <motion.span
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 + idx * 0.045, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="inline-flex items-center gap-1.5"
            >
              <motion.kbd
                animate={
                  active
                    ? { scale: 0.9, y: 1 }
                    : { scale: 1, y: 0 }
                }
                transition={{ type: 'spring', stiffness: 650, damping: 32 }}
                className={`inline-flex items-center justify-center min-w-[20px] px-1.5 py-[2px] rounded-[5px] border font-mono-tech text-[9.5px] font-medium tracking-[0.04em] leading-none transition-colors duration-150 ${
                  active
                    ? item.activeClasses
                    : 'bg-white/[0.045] border-white/[0.14] border-b-white/[0.24] text-zinc-100/90'
                }`}
              >
                {item.keyLabel}
              </motion.kbd>
              <span
                className={`font-mono-tech text-[9.5px] tracking-[0.04em] transition-colors duration-150 ${
                  active ? 'text-white' : 'text-zinc-400/85'
                }`}
              >
                {item.action}
              </span>
            </motion.span>
          </React.Fragment>
        );
      })}
    </motion.div>
  );
};
