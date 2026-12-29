import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';

type LogTone = 'danger' | 'ability' | 'info' | 'neutral';

function getLogTone(line: string): LogTone {
  const lower = line.toLowerCase();
  if (
    lower.includes('sudden death') ||
    lower.includes('k.o') ||
    lower.includes('eliminated') ||
    lower.includes('destroyed') ||
    lower.includes('critical') ||
    lower.includes('overload')
  ) {
    return 'danger';
  }
  if (
    lower.includes('emp') ||
    lower.includes('pulse') ||
    lower.includes('activated') ||
    lower.includes('shield') ||
    lower.includes('brace') ||
    lower.includes('ability') ||
    lower.includes('surge') ||
    lower.includes('vortex')
  ) {
    return 'ability';
  }
  if (lower.includes('engaged') || lower.includes('ready') || lower.includes('victory')) {
    return 'info';
  }
  return 'neutral';
}

const TONE_RAIL: Record<LogTone, string> = {
  danger: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.7)]',
  ability: 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.6)]',
  info: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]',
  neutral: 'bg-white/45',
};

const TONE_TEXT: Record<LogTone, string> = {
  danger: 'text-rose-200',
  ability: 'text-sky-100',
  info: 'text-emerald-100/95',
  neutral: 'text-zinc-100',
};

interface CombatLogFeedProps {
  logs: string[];
  maxItems?: number;
  align?: 'left' | 'right';
  className?: string;
}

export const CombatLogFeed: React.FC<CombatLogFeedProps> = ({
  logs,
  maxItems = 3,
  align = 'left',
  className = '',
}) => {
  const startIdx = Math.max(0, logs.length - maxItems);
  const visible = logs.slice(startIdx).map((line, i) => ({
    key: `${startIdx + i}-${line.slice(0, 18)}`,
    line,
    tone: getLogTone(line),
    age: logs.length - 1 - (startIdx + i), // 0 = newest
  }));

  if (visible.length === 0) return null;

  const isRight = align === 'right';

  return (
    <div
      className={`pointer-events-none flex flex-col gap-1.5 ${
        isRight ? 'items-end' : 'items-start'
      } ${className}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {visible.map(({ key, line, tone, age }) => {
          const isLatest = age === 0;
          const opacity = isLatest ? 1 : age === 1 ? 0.58 : 0.34;
          const scale = isLatest ? 1 : age === 1 ? 0.98 : 0.955;

          return (
            <motion.div
              key={key}
              layout
              initial={{ opacity: 0, x: isRight ? 14 : -14, y: 6, filter: 'blur(3px)' }}
              animate={{ opacity, x: 0, y: 0, scale, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -8, scale: 0.94, filter: 'blur(2px)' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: isRight ? 'right center' : 'left center' }}
              className={`relative flex items-center gap-2 max-w-xs sm:max-w-sm py-0.5 ${
                isRight
                  ? 'flex-row-reverse pr-2.5 pl-3 text-right'
                  : 'pl-2.5 pr-3 text-left'
              }`}
            >
              {/* Soft directional fade backdrop (no hard border box) */}
              <span
                aria-hidden
                className={`absolute inset-0 rounded-sm bg-gradient-to-r ${
                  isRight
                    ? 'from-transparent via-black/25 to-black/45'
                    : 'from-black/45 via-black/25 to-transparent'
                }`}
              />

              {/* Accent rail */}
              <span
                aria-hidden
                className={`relative z-10 h-3 w-[2px] rounded-full shrink-0 ${
                  isLatest ? TONE_RAIL[tone] : 'bg-white/25'
                }`}
              />

              {/* Text */}
              <span
                className={`relative z-10 font-mono-tech text-[10.5px] leading-snug tracking-[0.015em] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] ${
                  isLatest
                    ? `${TONE_TEXT[tone]} font-medium`
                    : 'text-zinc-300/90'
                } ${isLatest && tone === 'danger' ? 'animate-pulse' : ''}`}
              >
                {line}
              </span>

              {/* Tiny live pulse dot on the newest message */}
              {isLatest && (
                <motion.span
                  aria-hidden
                  animate={{ opacity: [0.35, 1, 0.35], scale: [0.85, 1.15, 0.85] }}
                  transition={{
                    duration: tone === 'danger' ? 0.9 : 1.8,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  className={`relative z-10 h-1.5 w-1.5 rounded-full shrink-0 ${TONE_RAIL[tone]}`}
                />
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
