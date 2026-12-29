import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

type HintKeyId = 'move' | 'shoot' | 'secondary' | 'defense' | 'boost' | 'camera' | 'exit';

interface HintItem {
  id: HintKeyId;
  keyLabel: string;
  action: string;
  codes: string[];
  mouseButton?: number;
  activeClasses: string;
}

const HINT_ITEMS: HintItem[] = [
  {
    id: 'move',
    keyLabel: 'WASD',
    action: 'Move',
    codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
    activeClasses: 'bg-white/25 border-white/60 text-white shadow-[0_0_10px_rgba(255,255,255,0.3)]',
  },
  {
    id: 'shoot',
    keyLabel: 'RMB',
    action: 'Fire',
    codes: ['KeyF', 'KeyJ', 'KeyK'],
    mouseButton: 2,
    activeClasses: 'bg-rose-500/25 border-rose-400/70 text-rose-100 shadow-[0_0_10px_rgba(244,63,94,0.35)]',
  },
  {
    id: 'secondary',
    keyLabel: 'G',
    action: 'Alt',
    codes: ['KeyG'],
    mouseButton: 1,
    activeClasses: 'bg-amber-500/25 border-amber-400/70 text-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.35)]',
  },
  {
    id: 'defense',
    keyLabel: 'Space',
    action: 'Defense',
    codes: ['Space'],
    activeClasses: 'bg-sky-500/25 border-sky-400/70 text-sky-100 shadow-[0_0_10px_rgba(56,189,248,0.35)]',
  },
  {
    id: 'boost',
    keyLabel: 'Shift',
    action: 'Boost',
    codes: ['ShiftLeft', 'ShiftRight'],
    activeClasses: 'bg-violet-500/25 border-violet-400/70 text-violet-100 shadow-[0_0_10px_rgba(167,139,250,0.35)]',
  },
  {
    id: 'camera',
    keyLabel: '1-3',
    action: 'Cam',
    codes: ['Digit1', 'Digit2', 'Digit3'],
    activeClasses: 'bg-emerald-500/25 border-emerald-400/70 text-emerald-100 shadow-[0_0_10px_rgba(52,211,153,0.35)]',
  },
  {
    id: 'exit',
    keyLabel: 'Esc',
    action: 'Exit',
    codes: ['Escape'],
    activeClasses: 'bg-rose-500/25 border-rose-400/70 text-rose-100 shadow-[0_0_10px_rgba(251,113,133,0.35)]',
  },
];

interface ArenaControlsHintProps {
  className?: string;
}

export const ArenaControlsHint: React.FC<ArenaControlsHintProps> = ({ className = '' }) => {
  const [pressedIds, setPressedIds] = useState<Partial<Record<HintKeyId, boolean>>>({});

  useEffect(() => {
    const codeToId = new Map<string, HintKeyId>();
    const mouseToId = new Map<number, HintKeyId>();
    for (const item of HINT_ITEMS) {
      for (const code of item.codes) codeToId.set(code, item.id);
      if (item.mouseButton !== undefined) mouseToId.set(item.mouseButton, item.id);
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

    const onMouseDown = (e: MouseEvent) => {
      const id = mouseToId.get(e.button);
      if (!id) return;
      setPressedIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    };

    const onMouseUp = (e: MouseEvent) => {
      const id = mouseToId.get(e.button);
      if (!id) return;
      setPressedIds((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
    };

    const onBlur = () => setPressedIds({});

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={`relative pointer-events-none hidden sm:flex items-center gap-2 px-2.5 h-8 rounded-full bg-zinc-950/65 backdrop-blur-md border border-white/[0.08] overflow-hidden select-none shadow-[0_4px_16px_rgba(0,0,0,0.3)] whitespace-nowrap ${className}`}
    >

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
