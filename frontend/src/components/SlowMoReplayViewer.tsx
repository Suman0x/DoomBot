import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, SkipForward } from 'lucide-react';
import {
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  ARENA_HEIGHT,
  ARENA_WIDTH,
  ArenaLayoutPreset,
  BattleMode,
  BattleReplayFrame,
  CTF_LEFT_BASE_X,
  CTF_RIGHT_BASE_X,
  getArenaLayoutGeometry,
  KING_ZONE_RADIUS,
  SUMO_INITIAL_RADIUS,
} from '@doombot/shared';

interface SlowMoReplayViewerProps {
  frames: BattleReplayFrame[];
  p1Name: string;
  p2Name: string;
  mode: BattleMode;
  layout?: ArenaLayoutPreset;
}

const SPEEDS = [0.25, 0.5, 1, 2] as const;

export const SlowMoReplayViewer: React.FC<SlowMoReplayViewerProps> = ({
  frames,
  p1Name,
  p2Name,
  mode,
  layout = 'standard',
}) => {
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(0.5);

  const geom = useMemo(() => getArenaLayoutGeometry(mode, layout), [mode, layout]);

  useEffect(() => {
    if (frames.length === 0) return;
    // Start near the final 5s climax when match is long, while allowing scrubbing from 0s
    const startIdx = frames.length > 50 ? frames.length - 45 : 0;
    setIdx(startIdx);
    setPlaying(true);
  }, [frames]);

  useEffect(() => {
    if (!playing || frames.length === 0) return;
    const intervalMs = Math.max(25, Math.round(100 / speed));
    const timer = window.setInterval(() => {
      setIdx((cur) => (cur + 1 >= frames.length ? 0 : cur + 1));
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playing, speed, frames.length]);

  const f = frames[idx] || frames[0];
  if (!f) return null;

  const sumoR = f.sumoRadius ?? SUMO_INITIAL_RADIUS;

  return (
    <div className="space-y-2 text-left">
      <div className="flex justify-between items-center text-[10px] font-mono-tech text-[var(--text-secondary)]">
        <span className="text-[#6CE99E] font-semibold truncate max-w-[35%]">
          {p1Name}: {f.p1hp}%
        </span>
        <span>
          REPLAY • {f.t.toFixed(1)}s / {(frames[frames.length - 1]?.t ?? 0).toFixed(1)}s
        </span>
        <span className="text-[#ED6A60] font-semibold truncate max-w-[35%] text-right">
          {p2Name}: {f.p2hp}%
        </span>
      </div>

      <svg
        viewBox={`0 0 ${ARENA_WIDTH} ${ARENA_HEIGHT}`}
        className="w-full h-44 rounded-lg border border-[var(--border-subtle)] bg-[#08080A]"
      >
        <rect x="8" y="8" width={ARENA_WIDTH - 16} height={ARENA_HEIGHT - 16} fill="none" stroke="#24242B" strokeWidth="6" />

        {mode === 'sumo' && (
          <circle
            cx={ARENA_CENTER_X}
            cy={ARENA_CENTER_Y}
            r={sumoR}
            fill="rgba(30,41,59,0.45)"
            stroke="#F87171"
            strokeWidth="5"
          />
        )}
        {mode === 'king_of_arena' && (
          <circle
            cx={ARENA_CENTER_X}
            cy={ARENA_CENTER_Y}
            r={KING_ZONE_RADIUS}
            fill="rgba(163,230,53,0.08)"
            stroke="#A3E635"
            strokeWidth="4"
            strokeDasharray="14 10"
          />
        )}
        {mode === 'capture_flag' && (
          <>
            <rect x={CTF_LEFT_BASE_X - 45} y={ARENA_CENTER_Y - 85} width="90" height="170" fill="rgba(163,230,53,0.16)" stroke="#A3E635" strokeWidth="3" />
            <rect x={CTF_RIGHT_BASE_X - 45} y={ARENA_CENTER_Y - 85} width="90" height="170" fill="rgba(248,113,113,0.16)" stroke="#F87171" strokeWidth="3" />
            {typeof f.flagX === 'number' && typeof f.flagY === 'number' && (
              <polygon
                points={`${f.flagX},${f.flagY - 16} ${f.flagX + 16},${f.flagY} ${f.flagX},${f.flagY + 16} ${f.flagX - 16},${f.flagY}`}
                fill="#FBBF24"
              />
            )}
          </>
        )}

        {geom.pads.map((pad, i) => (
          <circle
            key={`pad-${i}`}
            cx={pad.x}
            cy={pad.y}
            r={pad.r}
            fill="none"
            stroke={pad.kind === 'boost' ? '#38BDF8' : '#A855F7'}
            strokeWidth="4"
            strokeOpacity="0.65"
          />
        ))}
        {geom.saws.map((sw, i) => (
          <circle key={`saw-${i}`} cx={sw.x} cy={sw.y} r={sw.r} fill="rgba(239,68,68,0.25)" stroke="#EF4444" strokeWidth="3" />
        ))}
        {geom.pulverizers.map((pv, i) => (
          <circle key={`pv-${i}`} cx={pv.x} cy={pv.y} r={pv.r} fill="rgba(245,158,11,0.15)" stroke="#F59E0B" strokeWidth="3" strokeDasharray="8 6" />
        ))}
        {geom.pillars.map((pil, i) => (
          <circle key={`pil-${i}`} cx={pil.x} cy={pil.y} r={pil.r} fill="#1E2430" stroke="#F59E0B" strokeWidth="4" />
        ))}

        {f.p1hp > 0 && (
          <g transform={`translate(${f.p1x},${f.p1y}) rotate(${f.p1a})`}>
            <rect x="-24" y="-19" width="48" height="38" rx="6" fill="#131317" stroke="#6CE99E" strokeWidth="4" />
            <rect x="14" y="-10" width="8" height="20" fill="#6CE99E" />
          </g>
        )}
        {f.p2hp > 0 && (
          <g transform={`translate(${f.p2x},${f.p2y}) rotate(${f.p2a})`}>
            <rect x="-24" y="-19" width="48" height="38" rx="6" fill="#27272A" stroke="#F87171" strokeWidth="4" />
            <rect x="14" y="-10" width="8" height="20" fill="#F87171" />
          </g>
        )}
      </svg>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="h-7 px-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] text-xs flex items-center gap-1 cursor-pointer"
          title={playing ? 'Pause Replay' : 'Play Replay'}
        >
          {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(0, frames.length - 1)}
          value={idx}
          onChange={(e) => {
            setPlaying(false);
            setIdx(Number(e.target.value));
          }}
          className="flex-1 accent-[#648CFF] cursor-pointer"
          aria-label="Replay timeline scrubber"
        />

        <button
          type="button"
          onClick={() => {
            const curI = SPEEDS.indexOf(speed);
            setSpeed(SPEEDS[(curI + 1) % SPEEDS.length]);
          }}
          className="h-7 px-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] font-mono-tech text-[10px] cursor-pointer"
          title="Cycle Replay Speed"
        >
          {speed}x
        </button>

        <button
          type="button"
          onClick={() => {
            const koIdx = Math.max(0, frames.length - 25);
            setIdx(koIdx);
            setPlaying(true);
          }}
          className="h-7 px-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-main)] font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
          title="Jump to Finish"
        >
          <SkipForward className="h-3 w-3" /> KO
        </button>
      </div>
    </div>
  );
};
