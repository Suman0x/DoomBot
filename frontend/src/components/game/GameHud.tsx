import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

interface GameHpBarProps {
  label: string;
  hp: number;
  energy: number;
  side: 'left' | 'right';
  accentColor: string;
  energyColor: string;
  lowHpPulse?: boolean;
}

/**
 * Chamfered game-style HP bar with delayed damage ghost-drain trail & segmented ticks.
 */
export const GameHpBar: React.FC<GameHpBarProps> = ({
  label,
  hp,
  energy,
  side,
  accentColor,
  energyColor,
  lowHpPulse = false,
}) => {
  const clampedHp = Math.max(0, Math.min(100, hp));
  const clampedEn = Math.max(0, Math.min(100, energy));
  const [ghostHp, setGhostHp] = useState(clampedHp);

  useEffect(() => {
    if (clampedHp >= ghostHp) {
      setGhostHp(clampedHp);
      return;
    }
    const timer = window.setTimeout(() => {
      setGhostHp(clampedHp);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [clampedHp, ghostHp]);

  const isLeft = side === 'left';
  const clip = isLeft
    ? 'polygon(0 0, calc(100% - 8px) 0, 100% 100%, 0 100%)'
    : 'polygon(8px 0, 100% 0, 100% 100%, 0 100%)';

  return (
    <div className={`flex flex-col gap-1 min-w-[132px] md:min-w-[172px] ${isLeft ? 'items-end' : 'items-start'}`}>
      <div className={`flex items-baseline gap-2 w-full ${isLeft ? 'justify-end' : 'justify-start'}`}>
        {isLeft ? (
          <>
            <span className="text-[10px] font-mono-tech uppercase tracking-[0.14em] text-zinc-400 truncate max-w-[110px] hidden sm:inline">
              {label}
            </span>
            <span
              className={`font-mono-tech text-sm font-bold leading-none tabular-nums ${lowHpPulse ? 'text-rose-400 animate-pulse' : ''}`}
              style={!lowHpPulse ? { color: accentColor } : undefined}
            >
              {Math.round(clampedHp)}
            </span>
          </>
        ) : (
          <>
            <span
              className="font-mono-tech text-sm font-bold leading-none tabular-nums"
              style={{ color: accentColor }}
            >
              {Math.round(clampedHp)}
            </span>
            <span className="text-[10px] font-mono-tech uppercase tracking-[0.14em] text-zinc-400 truncate max-w-[110px] hidden sm:inline">
              {label}
            </span>
          </>
        )}
      </div>

      {/* Main HP Track with Delayed Ghost Damage Drain */}
      <div
        className="relative w-full h-3 bg-zinc-900/95 border border-white/15 overflow-hidden"
        style={{ clipPath: clip }}
      >
        {/* Ghost trail bar */}
        <div
          className={`absolute inset-y-0 ${isLeft ? 'right-0' : 'left-0'} bg-white/75 transition-all duration-500 ease-out`}
          style={{ width: `${ghostHp}%` }}
        />
        {/* Live HP bar */}
        <div
          className={`absolute inset-y-0 ${isLeft ? 'right-0' : 'left-0'} transition-all duration-100 ${lowHpPulse ? 'animate-pulse' : ''}`}
          style={{
            width: `${clampedHp}%`,
            backgroundColor: lowHpPulse ? '#FF3B47' : accentColor,
            boxShadow: `0 0 12px ${lowHpPulse ? '#FF3B47' : accentColor}80`,
          }}
        />
        {/* Crisp 25% tick markers */}
        <div className="absolute inset-0 pointer-events-none flex justify-evenly">
          <span className="w-px h-full bg-black/45" />
          <span className="w-px h-full bg-black/45" />
          <span className="w-px h-full bg-black/45" />
        </div>
      </div>

      {/* Slim Energy Rail */}
      <div
        className={`relative w-[84%] h-1.5 bg-zinc-900/90 border border-white/10 overflow-hidden`}
        style={{ clipPath: clip }}
      >
        <div
          className={`absolute inset-y-0 ${isLeft ? 'right-0' : 'left-0'} transition-all duration-100`}
          style={{ width: `${clampedEn}%`, backgroundColor: energyColor }}
        />
      </div>
    </div>
  );
};

interface AbilityTileProps {
  hotkey: string;
  label: string;
  readyPct: number;
  cooldownSec: number;
  accentColor: string;
  icon: React.ReactNode;
  onClick: () => void;
  dataTour?: string;
}

/**
 * Chamfered tactical ability/weapon tile with animated charge sweep, ready pulse flash,
 * diagonal recharge hatch, hotkey badge, and spring press physics.
 */
export const AbilityTile: React.FC<AbilityTileProps> = ({
  hotkey,
  label,
  readyPct,
  cooldownSec,
  accentColor,
  icon,
  onClick,
  dataTour,
}) => {
  const ready = cooldownSec <= 0.05;
  const fillPct = Math.max(0, Math.min(100, readyPct));
  const wasReadyRef = useRef(ready);
  const [flashKey, setFlashKey] = useState(0);

  useEffect(() => {
    if (ready && !wasReadyRef.current) {
      setFlashKey((k) => k + 1);
    }
    wasReadyRef.current = ready;
  }, [ready]);

  return (
    <motion.button
      type="button"
      data-tour={dataTour}
      onClick={onClick}
      whileHover={{ y: -2, scale: 1.02 }}
      whileTap={{ scale: 0.94, y: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 28 }}
      className="group relative overflow-hidden h-9 min-w-[104px] px-2.5 bg-zinc-950/90 hover:bg-zinc-900/95 border transition-colors duration-150 cursor-pointer flex items-center gap-2 select-none shadow-[0_4px_16px_rgba(0,0,0,0.45)]"
      style={{
        clipPath: 'polygon(5px 0, 100% 0, 100% calc(100% - 5px), calc(100% - 5px) 100%, 0 100%, 0 5px)',
        borderColor: ready ? `${accentColor}CC` : 'rgba(255,255,255,0.14)',
        boxShadow: ready
          ? `0 6px 24px rgba(0,0,0,0.5), inset 0 0 18px ${accentColor}2A, 0 0 14px ${accentColor}28`
          : '0 6px 18px rgba(0,0,0,0.4)',
      }}
    >
      {/* Subtle diagonal hatch while recharging */}
      {!ready && (
        <span
          aria-hidden
          className="absolute inset-0 opacity-[0.14] pointer-events-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(-45deg, rgba(255,255,255,0.35) 0px, rgba(255,255,255,0.35) 1px, transparent 1px, transparent 7px)',
          }}
        />
      )}

      {/* Vertical cooldown progress fill */}
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 transition-all duration-100 pointer-events-none"
        style={{
          height: `${fillPct}%`,
          background: ready
            ? `linear-gradient(180deg, ${accentColor}16 0%, ${accentColor}38 100%)`
            : `linear-gradient(180deg, ${accentColor}14 0%, ${accentColor}28 100%)`,
        }}
      />

      {/* Glowing top accent rail */}
      <motion.span
        aria-hidden
        animate={ready ? { opacity: [0.55, 1, 0.55], scaleX: [0.92, 1, 0.92] } : { opacity: 0.15, scaleX: fillPct / 100 }}
        transition={ready ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.12 }}
        className="absolute top-0 inset-x-0 h-[2px] origin-left pointer-events-none"
        style={{ backgroundColor: accentColor, boxShadow: ready ? `0 0 10px ${accentColor}` : undefined }}
      />

      {/* Bottom energy glow line */}
      <span
        aria-hidden
        className="absolute bottom-0 left-0 h-[2px] transition-all duration-100 pointer-events-none"
        style={{
          width: `${fillPct}%`,
          backgroundColor: accentColor,
          boxShadow: ready ? `0 0 8px ${accentColor}` : undefined,
        }}
      />

      {/* Ready sheen sweep on recharge complete & on hover */}
      {ready && (
        <motion.span
          key={flashKey}
          aria-hidden
          initial={{ x: '-140%', opacity: 0.9 }}
          animate={{ x: '240%', opacity: 0 }}
          transition={{ duration: 0.72, ease: 'easeInOut' }}
          className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent skew-x-[-20deg] pointer-events-none"
        />
      )}
      <span
        aria-hidden
        className="absolute inset-y-0 -left-full group-hover:left-[140%] w-1/2 bg-gradient-to-r from-transparent via-white/15 to-transparent skew-x-[-20deg] transition-all duration-500 ease-out pointer-events-none"
      />

      {/* Tactical Icon Frame */}
      <motion.div
        animate={ready ? { scale: [1, 1.07, 1] } : { scale: 0.95 }}
        transition={ready ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.15 }}
        className="relative z-10 h-5.5 w-5.5 flex items-center justify-center shrink-0 border bg-black/55 transition-transform duration-150 group-hover:rotate-[-6deg]"
        style={{
          color: ready ? accentColor : '#71717A',
          borderColor: ready ? `${accentColor}77` : 'rgba(255,255,255,0.12)',
          boxShadow: ready ? `0 0 10px ${accentColor}40` : undefined,
          clipPath: 'polygon(3px 0, 100% 0, 100% calc(100% - 3px), calc(100% - 3px) 100%, 0 100%, 0 3px)',
        }}
      >
        {icon}
      </motion.div>

      {/* Label + Animated Status/Hotkey Row */}
      <div className="relative z-10 flex flex-col items-start leading-none gap-0.5">
        <span className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-white whitespace-nowrap">
          {label}
        </span>
        <span
          className="inline-flex items-center gap-1 font-mono-tech text-[8.5px] font-semibold uppercase tracking-[0.08em]"
          style={{ color: ready ? accentColor : '#A1A1AA' }}
        >
          {ready && (
            <motion.span
              animate={{ opacity: [1, 0.25, 1], scale: [1, 0.75, 1] }}
              transition={{ duration: 1.0, repeat: Infinity }}
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: accentColor, boxShadow: `0 0 6px ${accentColor}` }}
            />
          )}
          {ready ? hotkey : `${cooldownSec.toFixed(1)}S`}
        </span>
      </div>
    </motion.button>
  );
};
