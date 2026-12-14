import React from 'react';
import { RobotStats } from '@doombot/shared';

interface RobotRadarChartProps {
  stats: RobotStats;
  compareStats?: RobotStats | null;
  primaryColor?: string;
  compareColor?: string;
  size?: number;
  primaryLabel?: string;
  compareLabel?: string;
}

const AXES = [
  { key: 'speed', label: 'SPD', max: 100 },
  { key: 'acceleration', label: 'ACC', max: 100 },
  { key: 'durability', label: 'DUR', max: 100 },
  { key: 'stability', label: 'STB', max: 100 },
  { key: 'sensorRange', label: 'SNS', max: 350 },
  { key: 'batteryCapacity', label: 'BAT', max: 400 },
] as const;

export const RobotRadarChart: React.FC<RobotRadarChartProps> = ({
  stats,
  compareStats = null,
  primaryColor = 'var(--tone-lime)',
  compareColor = 'var(--tone-blue)',
  size = 200,
  primaryLabel,
  compareLabel,
}) => {
  const cx = 100;
  const cy = 100;
  const radius = 66;

  const getPoint = (idx: number, ratio: number) => {
    const angle = (Math.PI * 2 * idx) / AXES.length - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * radius * ratio,
      y: cy + Math.sin(angle) * radius * ratio,
    };
  };

  const buildPolygon = (s: RobotStats) =>
    AXES.map((ax, i) => {
      const val = Number(s[ax.key] || 0);
      const ratio = Math.min(1, Math.max(0.08, val / ax.max));
      const p = getPoint(i, ratio);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(' ');

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox="0 0 200 200" aria-label="Robot capability radar chart">
        {/* Concentric rings */}
        {[0.33, 0.66, 1].map((r) => (
          <polygon
            key={r}
            points={AXES.map((_, i) => {
              const p = getPoint(i, r);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            }).join(' ')}
            fill="none"
            stroke="rgba(100,116,139,0.28)"
            strokeWidth="1"
          />
        ))}

        {/* Axis spokes & labels */}
        {AXES.map((ax, i) => {
          const edge = getPoint(i, 1);
          const lbl = getPoint(i, 1.24);
          return (
            <g key={ax.key}>
              <line x1={cx} y1={cy} x2={edge.x} y2={edge.y} stroke="rgba(100,116,139,0.26)" strokeWidth="1" />
              <text
                x={lbl.x}
                y={lbl.y + 3}
                textAnchor="middle"
                className="fill-[var(--text-secondary)] font-mono-tech font-medium"
                fontSize="9"
              >
                {ax.label}
              </text>
            </g>
          );
        })}

        {/* Optional comparison polygon */}
        {compareStats && (
          <polygon
            points={buildPolygon(compareStats)}
            fill={compareColor}
            fillOpacity="0.16"
            stroke={compareColor}
            strokeWidth="1.5"
            strokeDasharray="3 2"
          />
        )}

        {/* Primary polygon */}
        <polygon
          points={buildPolygon(stats)}
          fill={primaryColor}
          fillOpacity="0.22"
          stroke={primaryColor}
          strokeWidth="2"
        />

        {/* Primary vertices */}
        {AXES.map((ax, i) => {
          const val = Number(stats[ax.key] || 0);
          const ratio = Math.min(1, Math.max(0.08, val / ax.max));
          const p = getPoint(i, ratio);
          return <circle key={ax.key} cx={p.x} cy={p.y} r="2.6" fill={primaryColor} />;
        })}
      </svg>

      {(primaryLabel || compareLabel) && (
        <div className="flex items-center gap-3 text-[10px] font-mono-tech text-[var(--text-secondary)]">
          {primaryLabel && (
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: primaryColor }} />
              {primaryLabel}
            </span>
          )}
          {compareLabel && (
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: compareColor }} />
              {compareLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
