import React from 'react';
import { COMPONENT_MAP, PlacedComponent, RobotAppearance } from '@doombot/shared';

interface RobotPreviewSvgProps {
  chassisType: string;
  components: PlacedComponent[];
  appearance: RobotAppearance;
  size?: number;
  className?: string;
  showForwardIndicator?: boolean;
}

export const RobotPreviewSvg: React.FC<RobotPreviewSvgProps> = ({
  chassisType,
  components,
  appearance,
  size = 180,
  className = '',
  showForwardIndicator = false,
}) => {
  const chassis = COMPONENT_MAP[chassisType] || COMPONENT_MAP['body_basic'];
  const cw = chassis.width;
  const ch = chassis.height;
  const primary = appearance?.primaryColor || '#242A35';
  const secondary = appearance?.secondaryColor || '#374151';
  const led = appearance?.ledColor || '#A3E635';
  const eyeStyle = appearance?.eyeStyle || 'visor';
  const skin = appearance?.skin || 'matte_carbon';
  const accessory = appearance?.accessory || 'none';

  return (
    <svg
      width={size}
      height={size}
      viewBox="-115 -115 230 230"
      className={className}
      aria-label="Robot schematic preview"
    >
      <defs>
        <pattern id={`grid-${chassisType}`} width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M 12 0 L 0 0 0 12" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        </pattern>
        <pattern id={`hazard-${chassisType}`} width="10" height="10" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
          <rect width="5" height="10" fill={secondary} opacity="0.55" />
        </pattern>
      </defs>

      {showForwardIndicator && (
        <g opacity="0.55">
          <line x1="0" y1="-82" x2="0" y2="-104" stroke={led} strokeWidth="2" strokeDasharray="3 3" />
          <polygon points="0,-110 -5,-100 5,-100" fill={led} />
        </g>
      )}

      {/* Movement components rendered underneath chassis edges */}
      {components
        .filter((c) => COMPONENT_MAP[c.componentId]?.category === 'movement')
        .map((c) => {
          const def = COMPONENT_MAP[c.componentId]!;
          const fill = c.colorOverride || def.defaultColor;
          return (
            <g key={c.instanceId} transform={`translate(${c.x}, ${c.y}) rotate(${c.rotation})`}>
              <rect
                x={-def.width / 2}
                y={-def.height / 2}
                width={def.width}
                height={def.height}
                rx={def.shape === 'track' ? 4 : 6}
                fill={fill}
                stroke="#0F172A"
                strokeWidth="2"
              />
              {/* Tread / tire grooves */}
              {[-14, -5, 5, 14].map((gy) => (
                <line
                  key={gy}
                  x1={-def.width / 2 + 3}
                  y1={gy}
                  x2={def.width / 2 - 3}
                  y2={gy}
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth="1.5"
                />
              ))}
            </g>
          );
        })}

      {/* Chassis Body */}
      <g>
        {chassis.shape === 'hex' ? (
          <polygon
            points={`${-cw * 0.36},${-ch / 2} ${cw * 0.36},${-ch / 2} ${cw / 2},${-ch * 0.2} ${cw / 2},${ch * 0.25} ${cw * 0.36},${ch / 2} ${-cw * 0.36},${ch / 2} ${-cw / 2},${ch * 0.25} ${-cw / 2},${-ch * 0.2}`}
            fill={primary}
            stroke={secondary}
            strokeWidth="3"
          />
        ) : chassis.shape === 'wedge' ? (
          <polygon
            points={`${-cw * 0.3},${-ch / 2} ${cw * 0.3},${-ch / 2} ${cw / 2},${ch * 0.35} ${cw * 0.36},${ch / 2} ${-cw * 0.36},${ch / 2} ${-cw / 2},${ch * 0.35}`}
            fill={primary}
            stroke={secondary}
            strokeWidth="3"
          />
        ) : (
          <rect
            x={-cw / 2}
            y={-ch / 2}
            width={cw}
            height={ch}
            rx={14}
            fill={primary}
            stroke={secondary}
            strokeWidth="3"
          />
        )}

        {/* Skin overlay */}
        {skin === 'cyber_grid' && (
          <rect x={-cw / 2 + 4} y={-ch / 2 + 4} width={cw - 8} height={ch - 8} rx={10} fill={`url(#grid-${chassisType})`} />
        )}
        {skin === 'hazard_stripe' && (
          <rect x={-cw / 2 + 6} y={ch / 2 - 20} width={cw - 12} height={12} rx={3} fill={`url(#hazard-${chassisType})`} />
        )}

        {/* Inner Chassis Plate */}
        <rect
          x={-cw * 0.32}
          y={-ch * 0.22}
          width={cw * 0.64}
          height={ch * 0.52}
          rx={6}
          fill={secondary}
          opacity="0.45"
        />

        {/* Eyes / Optical Module */}
        <g transform={`translate(0, ${-ch * 0.26})`}>
          {eyeStyle === 'visor' && (
            <rect x="-20" y="-5" width="40" height="9" rx="4.5" fill={led} />
          )}
          {eyeStyle === 'dual_optics' && (
            <>
              <circle cx="-11" cy="0" r="5" fill={led} />
              <circle cx="11" cy="0" r="5" fill={led} />
            </>
          )}
          {eyeStyle === 'cyclops' && <circle cx="0" cy="0" r="7" fill={led} />}
          {eyeStyle === 'tactical' && (
            <>
              <polygon points="-18,-3 -4,-1 -6,4 -18,3" fill={led} />
              <polygon points="18,-3 4,-1 6,4 18,3" fill={led} />
            </>
          )}
          {eyeStyle === 'matrix' && (
            <g fill={led}>
              <rect x="-15" y="-3" width="5" height="5" rx="1" />
              <rect x="-7" y="-3" width="5" height="5" rx="1" />
              <rect x="2" y="-3" width="5" height="5" rx="1" />
              <rect x="10" y="-3" width="5" height="5" rx="1" />
            </g>
          )}
        </g>

        {/* Core LED Accent */}
        <circle cx="0" cy="8" r="6" fill={led} opacity="0.85" />
        <circle cx="0" cy="8" r="10" fill="none" stroke={led} strokeWidth="1" opacity="0.35" />
      </g>

      {/* Accessories */}
      {accessory === 'antenna' && (
        <g transform={`translate(${cw * 0.28}, ${ch * 0.25})`}>
          <line x1="0" y1="0" x2="10" y2="-18" stroke="#9CA3AF" strokeWidth="2" />
          <circle cx="10" cy="-18" r="3" fill={led} />
        </g>
      )}
      {accessory === 'spoiler' && (
        <rect x={-cw * 0.44} y={ch / 2 - 4} width={cw * 0.88} height="8" rx="2" fill={secondary} stroke={led} strokeWidth="1" />
      )}
      {accessory === 'roll_cage' && (
        <rect
          x={-cw * 0.4}
          y={-ch * 0.38}
          width={cw * 0.8}
          height={ch * 0.76}
          rx="10"
          fill="none"
          stroke="#94A3B8"
          strokeWidth="2.5"
          strokeDasharray="6 3"
        />
      )}
      {accessory === 'beacon' && (
        <circle cx="0" cy="24" r="5" fill={led} stroke="#111318" strokeWidth="1.5" />
      )}

      {/* Sensors, Weapons & Additional components */}
      {components
        .filter((c) => COMPONENT_MAP[c.componentId]?.category !== 'movement')
        .map((c) => {
          const def = COMPONENT_MAP[c.componentId];
          if (!def) return null;
          const color = c.colorOverride || def.defaultColor;
          return (
            <g key={c.instanceId} transform={`translate(${c.x}, ${c.y}) rotate(${c.rotation})`}>
              {def.id === 'weapon_saw_blade' ? (
                <g>
                  <circle cx="0" cy="0" r={def.width * 0.36} fill="#334155" stroke={color} strokeWidth="2.4" strokeDasharray="5 3" />
                  <circle cx="0" cy="0" r="5" fill={color} />
                </g>
              ) : def.id === 'weapon_railgun' ? (
                <g>
                  <rect x="-10" y="-4" width="20" height="18" rx="3" fill="#1E1B4B" stroke={color} strokeWidth="1.5" />
                  <rect x="-4" y="-26" width="3" height="26" fill="#E2E8F0" />
                  <rect x="1" y="-26" width="3" height="26" fill="#E2E8F0" />
                </g>
              ) : def.id === 'weapon_plasma_cannon' || def.id === 'weapon_flamethrower' ? (
                <g>
                  <rect x={-def.width * 0.35} y="-6" width={def.width * 0.7} height="16" rx="3" fill="#1E293B" stroke={color} strokeWidth="1.6" />
                  <rect x="-10" y="-18" width="5" height="14" rx="1" fill={color} />
                  <rect x="5" y="-18" width="5" height="14" rx="1" fill={color} />
                </g>
              ) : def.id === 'weapon_missile_pod' ? (
                <g>
                  <rect x={-def.width / 2} y={-def.height / 2} width={def.width} height={def.height} rx="4" fill="#27272A" stroke={color} strokeWidth="1.6" />
                  {[-12, 0, 12].map((rx) => (
                    <circle key={rx} cx={rx} cy="-2" r="4" fill={color} />
                  ))}
                </g>
              ) : def.id === 'weapon_pneumatic_hammer' ? (
                <g>
                  <rect x="-4" y="-10" width="8" height="26" rx="2" fill="#475569" />
                  <rect x="-18" y="-22" width="36" height="14" rx="3" fill={color} stroke="#0F172A" strokeWidth="1.5" />
                </g>
              ) : def.id === 'weapon_cryo_beam' ? (
                <g>
                  <rect x="-12" y="-4" width="24" height="16" rx="3" fill="#0C4A6E" stroke={color} strokeWidth="1.6" />
                  <rect x="-5" y="-20" width="10" height="16" rx="2" fill={color} />
                </g>
              ) : def.id === 'weapon_scatter_flak' ? (
                <g>
                  <rect x="-18" y="-4" width="36" height="14" rx="3" fill="#27272A" stroke={color} strokeWidth="1.6" />
                  {[-12, -4, 4, 12].map((bx) => (
                    <rect key={bx} x={bx - 2} y="-16" width="4" height="12" rx="1" fill={color} />
                  ))}
                </g>
              ) : def.id === 'weapon_harpoon_winch' ? (
                <g>
                  <rect x="-10" y="-2" width="20" height="14" rx="3" fill="#064E3B" stroke={color} strokeWidth="1.5" />
                  <line x1="0" y1="-2" x2="0" y2="-16" stroke={color} strokeWidth="2.5" />
                  <polygon points="0,-24 -7,-14 7,-14" fill={color} />
                </g>
              ) : def.id === 'weapon_vulcan_gatling' ? (
                <g>
                  <rect x="-10" y="0" width="20" height="14" rx="3" fill="#27272A" stroke={color} strokeWidth="1.5" />
                  {[-6, -2, 2, 6].map((bx) => (
                    <rect key={bx} x={bx - 1.2} y="-22" width="2.4" height="22" rx="1" fill={color} />
                  ))}
                </g>
              ) : def.shape === 'dome' ? (
                <>
                  <circle cx="0" cy="0" r={def.width / 2} fill={color} stroke="#111318" strokeWidth="2" />
                  <circle cx="0" cy="0" r={def.width / 4} fill={led} opacity="0.9" />
                </>
              ) : def.shape === 'blade' ? (
                <polygon
                  points={`${-def.width / 2},${def.height / 2} ${-def.width * 0.42},${-def.height / 2} ${def.width * 0.42},${-def.height / 2} ${def.width / 2},${def.height / 2}`}
                  fill={color}
                  stroke="#0F172A"
                  strokeWidth="1.5"
                />
              ) : def.shape === 'sensor' ? (
                <g>
                  <rect x={-def.width / 2} y={-def.height / 2} width={def.width} height={def.height} rx="4" fill="#1E293B" stroke={color} strokeWidth="1.8" />
                  <circle cx={-def.width * 0.22} cy="0" r="3.2" fill={color} />
                  <circle cx={def.width * 0.22} cy="0" r="3.2" fill={color} />
                </g>
              ) : (
                <rect
                  x={-def.width / 2}
                  y={-def.height / 2}
                  width={def.width}
                  height={def.height}
                  rx="4"
                  fill={color}
                  stroke="#0F172A"
                  strokeWidth="1.5"
                />
              )}
            </g>
          );
        })}
    </svg>
  );
};
