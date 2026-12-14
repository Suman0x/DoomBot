import React from 'react';

interface TelemetrySparklineProps {
  label: string;
  values: number[];
  max?: number;
  color?: string;
  unit?: string;
}

export const TelemetrySparkline: React.FC<TelemetrySparklineProps> = ({
  label,
  values,
  max = 100,
  color = '#60A5FA',
  unit = '',
}) => {
  const width = 180;
  const height = 34;
  const latest = values.length > 0 ? values[values.length - 1] : 0;

  const points =
    values.length > 1
      ? values
          .map((v, i) => {
            const x = (i / (values.length - 1)) * width;
            const y = height - Math.min(1, Math.max(0, v / Math.max(1, max))) * (height - 6) - 3;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : `0,${height / 2} ${width},${height / 2}`;

  return (
    <div className="rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] px-2.5 py-2 space-y-1">
      <div className="flex items-center justify-between text-[10px] font-mono-tech">
        <span className="text-[var(--text-secondary)] uppercase">{label}</span>
        <span className="font-semibold tabular-nums" style={{ color }}>
          {Math.round(latest)}
          {unit}
        </span>
      </div>
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <polyline fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" points={points} />
      </svg>
    </div>
  );
};
