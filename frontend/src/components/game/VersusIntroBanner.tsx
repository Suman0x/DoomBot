import React from 'react';
import { motion } from 'framer-motion';

interface VersusIntroBannerProps {
  levelNum: number;
  levelTitle: string;
  playerName: string;
  playerPower: number;
  playerWeapon: string;
  opponentName: string;
  opponentRole: string;
  opponentLoadout: string;
  isBoss?: boolean;
  isFinalBoss?: boolean;
}

/**
 * AAA-style pre-fight "VERSUS" split intro with letterbox bars, diagonal shock slash,
 * spring-slammed plates, light sheen sweeps, pulsing VS emblem, and kinetic exit.
 */
export const VersusIntroBanner: React.FC<VersusIntroBannerProps> = ({
  levelNum,
  levelTitle,
  playerName,
  playerPower,
  playerWeapon,
  opponentName,
  opponentRole,
  opponentLoadout,
  isBoss = false,
  isFinalBoss = false,
}) => {
  const accent = isFinalBoss ? '#C084FC' : isBoss ? '#F5A623' : '#38BDF8';
  const encounterTag = isFinalBoss
    ? 'FINAL BOSS'
    : isBoss
      ? 'BOSS BOUT'
      : `STAGE ${String(levelNum).padStart(2, '0')}`;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/78 backdrop-blur-sm pointer-events-none overflow-hidden px-4"
    >
      {/* Subtle tactical scanlines */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.6) 0px, rgba(255,255,255,0.6) 1px, transparent 1px, transparent 4px)',
        }}
      />

      {/* Top & bottom cinema letterbox bars */}
      <motion.div
        aria-hidden
        initial={{ y: '-100%' }}
        animate={{ y: 0 }}
        exit={{ y: '-100%' }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="absolute top-0 inset-x-0 h-10 md:h-12 bg-black border-b border-white/10"
      />
      <motion.div
        aria-hidden
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="absolute bottom-0 inset-x-0 h-10 md:h-12 bg-black border-t border-white/10"
      />

      {/* Split ambient energy glows (Player Emerald left, Hostile Red right) */}
      <motion.div
        aria-hidden
        initial={{ x: '-35%', opacity: 0 }}
        animate={{ x: '-18%', opacity: 0.24 }}
        exit={{ x: '-50%', opacity: 0 }}
        transition={{ duration: 0.45 }}
        className="absolute left-1/2 -translate-x-1/2 h-80 w-80 rounded-full blur-3xl bg-emerald-500"
      />
      <motion.div
        aria-hidden
        initial={{ x: '35%', opacity: 0 }}
        animate={{ x: '18%', opacity: 0.24 }}
        exit={{ x: '50%', opacity: 0 }}
        transition={{ duration: 0.45 }}
        className="absolute left-1/2 -translate-x-1/2 h-80 w-80 rounded-full blur-3xl bg-rose-500"
      />

      {/* Diagonal energy slash lines */}
      <motion.div
        aria-hidden
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: 1, opacity: 1 }}
        exit={{ scaleX: 0, opacity: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-x-0 h-[2px] -rotate-6 origin-center"
        style={{
          background: `linear-gradient(90deg, transparent, #34D399, ${accent}, #FF3B47, transparent)`,
          boxShadow: `0 0 18px ${accent}`,
        }}
      />
      <motion.div
        aria-hidden
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: 1, opacity: 0.55 }}
        exit={{ scaleX: 0, opacity: 0 }}
        transition={{ duration: 0.38, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-x-0 h-px -rotate-6 translate-y-2.5 origin-center"
        style={{
          background: `linear-gradient(90deg, transparent, #FFFFFF, transparent)`,
        }}
      />

      {/* Brief center impact flash when VS slams in */}
      <motion.div
        aria-hidden
        initial={{ opacity: 0, scale: 0.4 }}
        animate={{ opacity: [0, 0.55, 0], scale: [0.4, 2.4, 3.2] }}
        transition={{ delay: 0.14, duration: 0.48, ease: 'easeOut' }}
        className="absolute h-44 w-44 rounded-full pointer-events-none"
        style={{ background: `radial-gradient(circle, rgba(255,255,255,0.9), ${accent}44 45%, transparent 72%)` }}
      />

      {/* Animated tactical corner brackets */}
      <motion.span
        aria-hidden
        initial={{ opacity: 0, scale: 1.15 }}
        animate={{ opacity: 0.55, scale: 1 }}
        exit={{ opacity: 0, scale: 1.1 }}
        transition={{ duration: 0.3 }}
        className="hidden md:block absolute top-16 left-8 w-8 h-8 border-t-2 border-l-2 border-white/40"
      />
      <motion.span
        aria-hidden
        initial={{ opacity: 0, scale: 1.15 }}
        animate={{ opacity: 0.55, scale: 1 }}
        exit={{ opacity: 0, scale: 1.1 }}
        transition={{ duration: 0.3 }}
        className="hidden md:block absolute top-16 right-8 w-8 h-8 border-t-2 border-r-2 border-white/40"
      />
      <motion.span
        aria-hidden
        initial={{ opacity: 0, scale: 1.15 }}
        animate={{ opacity: 0.55, scale: 1 }}
        exit={{ opacity: 0, scale: 1.1 }}
        transition={{ duration: 0.3 }}
        className="hidden md:block absolute bottom-16 left-8 w-8 h-8 border-b-2 border-l-2 border-white/40"
      />
      <motion.span
        aria-hidden
        initial={{ opacity: 0, scale: 1.15 }}
        animate={{ opacity: 0.55, scale: 1 }}
        exit={{ opacity: 0, scale: 1.1 }}
        transition={{ duration: 0.3 }}
        className="hidden md:block absolute bottom-16 right-8 w-8 h-8 border-b-2 border-r-2 border-white/40"
      />

      <div className="relative z-10 w-full max-w-3xl flex flex-col items-center gap-5">
        {/* Encounter eyebrow with pulse pip */}
        <motion.div
          initial={{ opacity: 0, y: -18, letterSpacing: '0.45em' }}
          animate={{ opacity: 1, y: 0, letterSpacing: '0.26em' }}
          exit={{ opacity: 0, y: -14 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex items-center gap-2 px-4 py-1 border bg-zinc-950/90 font-mono-tech text-[10px] font-bold uppercase shadow-lg"
          style={{
            borderColor: `${accent}88`,
            color: accent,
            clipPath: 'polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)',
          }}
        >
          <motion.span
            animate={{ opacity: [1, 0.25, 1], scale: [1, 0.75, 1] }}
            transition={{ duration: 0.7, repeat: Infinity }}
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: accent }}
          />
          {encounterTag} // {levelTitle}
        </motion.div>

        {/* Split Versus Plates */}
        <div className="w-full grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3 md:gap-5">
          {/* Player Plate */}
          <motion.div
            initial={{ opacity: 0, x: -120, skewX: -8 }}
            animate={{ opacity: 1, x: 0, skewX: 0 }}
            exit={{ opacity: 0, x: -140, skewX: -6 }}
            transition={{ type: 'spring', stiffness: 280, damping: 24, delay: 0.04 }}
            className="relative overflow-hidden p-4 bg-zinc-950/92 border-l-4 border-emerald-400 border-y border-r border-y-white/12 border-r-white/12 text-left md:text-right shadow-[0_12px_40px_rgba(0,0,0,0.6)]"
            style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 16px) 100%, 0 100%)' }}
          >
            {/* Light sheen sweep */}
            <motion.span
              aria-hidden
              initial={{ x: '-140%' }}
              animate={{ x: '220%' }}
              transition={{ delay: 0.26, duration: 0.65, ease: 'easeInOut' }}
              className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-emerald-300/20 to-transparent skew-x-[-20deg] pointer-events-none"
            />
            <motion.div
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.16, duration: 0.26 }}
              className="relative z-10 font-mono-tech text-[9.5px] font-semibold uppercase tracking-[0.2em] text-emerald-400"
            >
              CHALLENGER // {playerPower} PWR
            </motion.div>
            <motion.div
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2, duration: 0.28 }}
              className="relative z-10 font-display text-xl md:text-2xl font-extrabold uppercase tracking-tight text-white mt-0.5 truncate"
            >
              {playerName}
            </motion.div>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.28, duration: 0.24 }}
              className="relative z-10 font-mono-tech text-[10px] text-zinc-400 uppercase tracking-[0.08em] mt-1 truncate"
            >
              {playerWeapon}
            </motion.div>
          </motion.div>

          {/* Center VS Diamond with shockwave ring */}
          <div className="relative mx-auto flex items-center justify-center">
            <motion.span
              aria-hidden
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: [0.6, 1.9], opacity: [0.85, 0] }}
              transition={{ delay: 0.18, duration: 0.55, ease: 'easeOut' }}
              className="absolute h-16 w-16 border-2"
              style={{
                borderColor: accent,
                clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
              }}
            />
            <motion.span
              aria-hidden
              animate={{ rotate: [0, 360] }}
              transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
              className="absolute h-[70px] w-[70px] border border-dashed border-white/25 rounded-full"
            />
            <motion.div
              initial={{ scale: 2.2, opacity: 0, rotate: -22 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={{ scale: 1.8, opacity: 0, rotate: 18 }}
              transition={{ type: 'spring', stiffness: 460, damping: 20, delay: 0.14 }}
              className="relative h-16 w-16 flex items-center justify-center bg-zinc-950 border-2 border-white shadow-[0_0_32px_rgba(255,255,255,0.3)]"
              style={{ clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
            >
              <span className="font-display text-lg font-black tracking-tighter text-white">VS</span>
            </motion.div>
          </div>

          {/* Opponent Plate */}
          <motion.div
            initial={{ opacity: 0, x: 120, skewX: 8 }}
            animate={{ opacity: 1, x: 0, skewX: 0 }}
            exit={{ opacity: 0, x: 140, skewX: 6 }}
            transition={{ type: 'spring', stiffness: 280, damping: 24, delay: 0.04 }}
            className="relative overflow-hidden p-4 bg-zinc-950/92 border-r-4 border-rose-500 border-y border-l border-y-white/12 border-l-white/12 text-left shadow-[0_12px_40px_rgba(0,0,0,0.6)]"
            style={{ clipPath: 'polygon(16px 0, 100% 0, 100% 100%, 0 100%)' }}
          >
            {/* Light sheen sweep */}
            <motion.span
              aria-hidden
              initial={{ x: '220%' }}
              animate={{ x: '-140%' }}
              transition={{ delay: 0.26, duration: 0.65, ease: 'easeInOut' }}
              className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-rose-400/20 to-transparent skew-x-[20deg] pointer-events-none"
            />
            <motion.div
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.16, duration: 0.26 }}
              className="relative z-10 font-mono-tech text-[9.5px] font-semibold uppercase tracking-[0.2em] text-rose-400"
            >
              {opponentRole}
            </motion.div>
            <motion.div
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2, duration: 0.28 }}
              className="relative z-10 font-display text-xl md:text-2xl font-extrabold uppercase tracking-tight text-white mt-0.5 truncate"
            >
              {opponentName}
            </motion.div>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.28, duration: 0.24 }}
              className="relative z-10 font-mono-tech text-[10px] text-zinc-400 uppercase tracking-[0.08em] mt-1 truncate"
            >
              {opponentLoadout}
            </motion.div>
          </motion.div>
        </div>

        {/* Arming progress rail + ticker */}
        <div className="flex flex-col items-center gap-2 w-56">
          <div className="relative w-full h-[2px] bg-white/15 overflow-hidden">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 1.55, ease: [0.22, 1, 0.36, 1] }}
              className="h-full w-full origin-left"
              style={{
                background: `linear-gradient(90deg, #34D399, ${accent}, #FF3B47)`,
              }}
            />
          </div>
          <motion.div
            initial={{ opacity: 0, letterSpacing: '0.45em' }}
            animate={{ opacity: [0.55, 1, 0.55], letterSpacing: '0.32em' }}
            transition={{
              letterSpacing: { delay: 0.18, duration: 0.35 },
              opacity: { duration: 0.9, repeat: Infinity, ease: 'easeInOut' },
            }}
            className="font-mono-tech text-[10px] uppercase text-zinc-200"
          >
            SYSTEMS ARMED • ENGAGING
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
};
