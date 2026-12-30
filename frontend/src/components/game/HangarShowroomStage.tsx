import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Cpu,
  Plus,
  Swords,
  Wrench,
} from 'lucide-react';
import {
  resolveRobotAbility,
  resolveRobotWeapon,
  RobotDesign,
} from '@doombot/shared';
import { Robot3DViewport } from '../Robot3DViewport';
import { GridScan } from '../GridScan';
import { Button } from '../ui/Primitives';
import { useUiStore } from '../../store/uiStore';
import { soundEngine } from '../../utils/sound';

interface HangarShowroomStageProps {
  robots: RobotDesign[];
  selectedIdx: number;
  currentBot: RobotDesign | null;
  loading: boolean;
  onSelectBot: (index: number) => void;
  onCycleBot: (dir: -1 | 1) => void;
  onOpenWorkshop: () => void;
  onNewRobot: () => void;
  onPlay: () => void;
}

function buildArcTicks(side: 'left' | 'right', count = 32) {
  const cx = side === 'left' ? 140 : -20;
  const cy = 190;
  const rOuter = 132;
  const startDeg = side === 'left' ? 132 : -48;
  const endDeg = side === 'left' ? 228 : 48;
  const ticks: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];

  for (let i = 0; i <= count; i++) {
    const frac = i / count;
    const deg = startDeg + (endDeg - startDeg) * frac;
    const rad = (deg * Math.PI) / 180;
    const major = i % 8 === 0;
    const rInner = major ? rOuter - 10 : rOuter - 5;
    ticks.push({
      x1: cx + Math.cos(rad) * rInner,
      y1: cy + Math.sin(rad) * rInner,
      x2: cx + Math.cos(rad) * rOuter,
      y2: cy + Math.sin(rad) * rOuter,
      major,
    });
  }
  return ticks;
}

const LEFT_TICKS = buildArcTicks('left');
const RIGHT_TICKS = buildArcTicks('right');

/** Ensure strong foreground contrast in Light Mode even if a robot's LED color is bright/white */
function resolveShowroomAccent(ledColor: string | undefined, isLight: boolean): string {
  const raw = (ledColor || '').trim();
  if (!isLight) return raw || '#F5A623';
  const hex = raw.toLowerCase();
  if (
    !hex ||
    hex === '#f4f4f5' ||
    hex === '#ffffff' ||
    hex === '#fbbf24' ||
    hex === '#4ade80' ||
    hex === '#6ce99e' ||
    hex === '#60a5fa'
  ) {
    return '#1D4ED8';
  }
  return raw;
}

export const HangarShowroomStage: React.FC<HangarShowroomStageProps> = ({
  robots,
  selectedIdx,
  currentBot,
  loading,
  onSelectBot,
  onCycleBot,
  onOpenWorkshop,
  onNewRobot,
  onPlay,
}) => {
  const isLight = useUiStore((s) => s.theme === 'light');
  const accent = resolveShowroomAccent(currentBot?.appearance?.ledColor, isLight);
  const weapon = currentBot ? resolveRobotWeapon(currentBot.chassisType, currentBot.components) : null;
  const ability = currentBot ? resolveRobotAbility(currentBot.chassisType, currentBot.components) : null;

  const prevBot = robots.length > 1 ? robots[(selectedIdx - 1 + robots.length) % robots.length] : null;
  const nextBot = robots.length > 1 ? robots[(selectedIdx + 1) % robots.length] : null;

  const arcLineStroke = isLight ? 'rgba(15,23,42,0.28)' : 'rgba(255,255,255,0.16)';
  const arcTickStroke = isLight ? 'rgba(15,23,42,0.42)' : 'rgba(255,255,255,0.25)';
  const pointerStroke = isLight ? '#0F172A' : '#FFFFFF';
  const bracketClass = isLight ? 'border-slate-900/60' : 'border-white/50';

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.988 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className={`lg:col-span-8 relative rounded-xl border overflow-hidden min-h-[420px] lg:min-h-[490px] w-full max-w-full flex flex-col select-none transition-colors duration-300 ${
        isLight
          ? 'border-slate-300 bg-[#F8FAFC]'
          : 'border-white/[0.12] bg-[#040507]'
      }`}
    >
      {/* GridScan 3D Room Background */}
      <div className="pointer-events-auto absolute inset-0 z-0">
        <GridScan
          lightMode={isLight}
          linesColor={isLight ? '#cbd5e1' : '#534c61'}
          scanColor={isLight ? '#0284c7' : accent}
          cells={7}
          depth={3.2}
          depthFade={0.72}
          shading={0.75}
          reflection={0.45}
          scanDuration={2.8}
          scanDelay={1.2}
          scanWidth={1.15}
          trail={0.55}
          glow={0.7}
          clickEffect="ping"
          parallax={0.55}
          points
          autoScan
          interactive
        />
      </div>

      {/* Outer crisp corner brackets */}
      <span aria-hidden className={`pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t-2 border-l-2 ${bracketClass} z-20`} />
      <span aria-hidden className={`pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t-2 border-r-2 ${bracketClass} z-20`} />
      <span aria-hidden className={`pointer-events-none absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b-2 border-l-2 ${bracketClass} z-20`} />
      <span aria-hidden className={`pointer-events-none absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b-2 border-r-2 ${bracketClass} z-20`} />

      {/* Minimal Top Bay Pill */}
      <div className="pointer-events-none relative z-20 flex justify-center pt-4 px-4">
        <span
          className={`px-3 py-0.5 rounded-full text-[10px] font-mono-tech font-semibold uppercase tracking-[0.22em] border ${
            isLight
              ? 'bg-white/85 border-slate-300 text-slate-800'
              : 'bg-zinc-950/70 border-white/15 text-white/70'
          }`}
        >
          BAY {String(selectedIdx + 1).padStart(2, '0')} / {String(Math.max(1, robots.length)).padStart(2, '0')}
        </span>
      </div>

      {/* Hero Title Floating Over Open Space */}
      {currentBot && (
        <div className="pointer-events-none relative z-20 text-center mt-2 px-6 max-w-full overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentBot.id}
              initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center"
            >
              <h2
                className={`font-display text-2xl sm:text-4xl font-bold tracking-[0.05em] uppercase leading-none truncate max-w-full ${
                  isLight ? 'text-slate-950' : 'text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.8)]'
                }`}
              >
                {currentBot.name}
              </h2>
              <span
                aria-hidden
                className="mt-2 h-[2px] w-12 rounded-full"
                style={{ backgroundColor: accent }}
              />
              <p
                className={`mt-1.5 text-xs font-medium tracking-wide truncate max-w-full ${
                  isLight ? 'text-slate-700' : 'text-zinc-300/80'
                }`}
              >
                {weapon?.label || 'Unarmed'}
                {ability ? ` — ${ability.label}` : ''}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {/* Center 3D Robot Stage */}
      <div className="relative flex-1 w-full min-h-[270px] overflow-hidden pt-2">
        {/* Subtle floor grounding shadow to seat robot inside the GridScan room */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-28 z-10"
          style={{
            background: isLight
              ? 'radial-gradient(ellipse 46% 70% at 50% 88%, rgba(15,23,42,0.14), transparent 72%)'
              : 'radial-gradient(ellipse 46% 70% at 50% 88%, rgba(0,0,0,0.45), transparent 72%)',
          }}
        />
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div
              className={`h-8 w-8 rounded-full border-2 animate-spin ${
                isLight ? 'border-slate-300 border-t-slate-900' : 'border-white/15 border-t-white'
              }`}
            />
          </div>
        ) : currentBot ? (
          <>
            <div className="absolute inset-0">
              <Robot3DViewport
                chassisType={currentBot.chassisType}
                components={currentBot.components}
                appearance={currentBot.appearance}
                cameraView="hero"
                autoRotate
                poweredOn
                showGrid={false}
                showCones={false}
                interactive
              />
            </div>

            {/* Clean Left Radial Tick Arc (clipped safely inside stage, shown on xl+ so zero overlap) */}
            <div className="hidden xl:flex items-center pointer-events-none absolute inset-y-0 left-2 z-20">
              <div className="relative h-[280px] w-[160px] overflow-hidden">
                <svg viewBox="0 0 120 380" className="h-full w-[100px]">
                  <path
                    d="M 52 92 A 132 132 0 0 0 52 288"
                    fill="none"
                    stroke={arcLineStroke}
                    strokeWidth="1"
                  />
                  <path
                    d="M 48 118 A 128 128 0 0 0 48 262"
                    fill="none"
                    stroke={accent}
                    strokeWidth="1.5"
                    strokeOpacity="0.85"
                  />
                  {LEFT_TICKS.map((tk, i) => (
                    <line
                      key={i}
                      x1={tk.x1}
                      y1={tk.y1}
                      x2={tk.x2}
                      y2={tk.y2}
                      stroke={tk.major ? accent : arcTickStroke}
                      strokeWidth={tk.major ? 1.4 : 0.8}
                      strokeOpacity={tk.major ? 0.95 : 0.65}
                    />
                  ))}
                  <line x1="2" y1="190" x2="34" y2="190" stroke={pointerStroke} strokeWidth="1.5" />
                  <circle cx="8" cy="190" r="2.8" fill={accent} />
                </svg>

                {prevBot && (
                  <button
                    type="button"
                    onClick={() => onCycleBot(-1)}
                    className={`pointer-events-auto absolute top-[21%] left-11 max-w-[110px] truncate font-mono-tech text-[9.5px] font-medium uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                      isLight ? 'text-slate-600 hover:text-slate-950' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {prevBot.name}
                  </button>
                )}
                <div
                  className={`absolute top-1/2 -translate-y-1/2 left-9 max-w-[118px] flex items-center gap-1.5 font-mono-tech text-[10px] font-bold uppercase tracking-[0.1em] ${
                    isLight ? 'text-slate-950' : 'text-white'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: accent }} />
                  <span className="truncate">{currentBot.name}</span>
                </div>
                {nextBot && (
                  <button
                    type="button"
                    onClick={() => onCycleBot(1)}
                    className={`pointer-events-auto absolute bottom-[21%] left-11 max-w-[110px] truncate font-mono-tech text-[9.5px] font-medium uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                      isLight ? 'text-slate-600 hover:text-slate-950' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {nextBot.name}
                  </button>
                )}
              </div>
            </div>

            {/* Clean Right Radial Tick Arc (clipped safely inside stage) */}
            <div className="hidden xl:flex items-center pointer-events-none absolute inset-y-0 right-2 z-20">
              <div className="relative h-[280px] w-[160px] overflow-hidden flex justify-end">
                <svg viewBox="0 0 120 380" className="h-full w-[100px]">
                  <path
                    d="M 68 92 A 132 132 0 0 1 68 288"
                    fill="none"
                    stroke={arcLineStroke}
                    strokeWidth="1"
                  />
                  <path
                    d="M 72 118 A 128 128 0 0 1 72 262"
                    fill="none"
                    stroke={accent}
                    strokeWidth="1.5"
                    strokeOpacity="0.85"
                  />
                  {RIGHT_TICKS.map((tk, i) => (
                    <line
                      key={i}
                      x1={tk.x1}
                      y1={tk.y1}
                      x2={tk.x2}
                      y2={tk.y2}
                      stroke={tk.major ? accent : arcTickStroke}
                      strokeWidth={tk.major ? 1.4 : 0.8}
                      strokeOpacity={tk.major ? 0.95 : 0.65}
                    />
                  ))}
                  <line x1="86" y1="190" x2="118" y2="190" stroke={pointerStroke} strokeWidth="1.5" />
                  <circle cx="112" cy="190" r="2.8" fill={accent} />
                </svg>

                <span
                  className={`absolute top-1/2 -translate-y-1/2 right-9 flex items-center gap-1.5 font-mono-tech text-[10px] font-bold uppercase tracking-[0.12em] whitespace-nowrap ${
                    isLight ? 'text-slate-950' : 'text-white'
                  }`}
                >
                  {Math.round(currentBot.stats?.performanceScore ?? 0)} PWR
                  <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: accent }} />
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center">
            <Cpu className={`h-10 w-10 ${isLight ? 'text-slate-400' : 'text-zinc-500'}`} />
            <div className={`font-display text-lg font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>
              No Robots in Hangar
            </div>
            <p className={`text-xs max-w-xs ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
              Build your first custom combat robot to enter the arena.
            </p>
            <Button variant="primary" size="md" data-tour="dashboard-empty-build" onClick={onNewRobot}>
              <Plus className="h-4 w-4" /> Build First Robot
            </Button>
          </div>
        )}
      </div>

      {/* Minimal Bottom Center Square Icon Dock */}
      {currentBot && (
        <div className="relative z-20 flex justify-center pb-4 pt-1 px-4">
          <div
            className={`flex items-center gap-1.5 p-1 rounded-lg border backdrop-blur-md ${
              isLight
                ? 'bg-white/85 border-slate-300'
                : 'bg-zinc-950/75 border-white/[0.12]'
            }`}
          >
            {robots.length > 1 && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => onCycleBot(-1)}
                title="Previous Robot"
                aria-label="Previous robot"
                className={`h-8 w-8 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                  isLight
                    ? 'hover:bg-slate-200/80 text-slate-800'
                    : 'hover:bg-white/[0.12] text-zinc-200'
                }`}
              >
                <ChevronLeft className="h-4 w-4" />
              </motion.button>
            )}

            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.92 }}
              onClick={onPlay}
              title="Deploy to Arena"
              aria-label="Deploy to Arena"
              className="h-8 w-8 rounded-md flex items-center justify-center cursor-pointer text-white transition-opacity hover:opacity-90"
              style={{
                backgroundColor: accent,
                color: isLight ? '#FFFFFF' : '#09090B',
              }}
            >
              <Swords className="h-4 w-4" />
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => {
                soundEngine.playUiClick();
                onOpenWorkshop();
              }}
              title="Edit in Workshop"
              aria-label="Edit in Workshop"
              className={`h-8 w-8 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                isLight
                  ? 'hover:bg-slate-200/80 text-slate-800'
                  : 'hover:bg-white/[0.12] text-zinc-200'
              }`}
            >
              <Wrench className="h-4 w-4" />
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => {
                soundEngine.playUiClick();
                onNewRobot();
              }}
              title="New Robot"
              aria-label="Create new robot"
              className={`h-8 w-8 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                isLight
                  ? 'hover:bg-slate-200/80 text-slate-800'
                  : 'hover:bg-white/[0.12] text-zinc-200'
              }`}
            >
              <Plus className="h-4 w-4" />
            </motion.button>

            {robots.length > 1 && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => onCycleBot(1)}
                title="Next Robot"
                aria-label="Next robot"
                className={`h-8 w-8 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                  isLight
                    ? 'hover:bg-slate-200/80 text-slate-800'
                    : 'hover:bg-white/[0.12] text-zinc-200'
                }`}
              >
                <ChevronRight className="h-4 w-4" />
              </motion.button>
            )}
          </div>
        </div>
      )}

      {robots.length > 1 && (
        <div className="sr-only">
          {robots.map((b, i) => (
            <button key={b.id} type="button" onClick={() => onSelectBot(i)}>
              {b.name}
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
};
