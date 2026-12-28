import React from 'react';
import { ComponentDefinition } from '@doombot/shared';

interface Props {
  component: ComponentDefinition;
  size?: number;
}

export const ComponentThumbnailSvg: React.FC<Props> = ({ component, size = 40 }) => {
  const { id, defaultColor } = component;

  const renderShape = () => {
    switch (id) {
      case 'body_basic':
        return (
          <g>
            <rect x="-15" y="-19" width="30" height="38" rx="6" fill="#2D3748" stroke="#64748B" strokeWidth="2" />
            <rect x="-9" y="-9" width="18" height="20" rx="3" fill="#475569" opacity="0.7" />
            <circle cx="0" cy="2" r="3.5" fill="#A3E635" />
          </g>
        );
      case 'body_heavy':
        return (
          <g>
            <polygon
              points="-12,-20 12,-20 18,-9 18,11 12,20 -12,20 -18,11 -18,-9"
              fill="#374151"
              stroke="#9CA3AF"
              strokeWidth="2"
            />
            <line x1="-11" y1="-10" x2="11" y2="-10" stroke="#F87171" strokeWidth="2" />
            <rect x="-10" y="-4" width="20" height="16" rx="2" fill="#1F2937" />
          </g>
        );
      case 'body_lightweight':
        return (
          <g>
            <polygon points="-9,-20 9,-20 15,12 10,20 -10,20 -15,12" fill="#1F2937" stroke="#A3E635" strokeWidth="1.6" />
            <line x1="0" y1="-14" x2="0" y2="14" stroke="#4ADE80" strokeWidth="1.5" strokeDasharray="3 2" />
          </g>
        );
      case 'body_racing':
        return (
          <g>
            <polygon points="-8,-21 8,-21 16,14 11,21 -11,21 -16,14" fill="#1E293B" stroke="#60A5FA" strokeWidth="2" />
            <polygon points="-5,-13 5,-13 8,8 -8,8" fill="#334155" />
            <rect x="-12" y="16" width="24" height="4" rx="1" fill="#60A5FA" />
          </g>
        );
      case 'body_spider':
        return (
          <g>
            <polygon points="0,-19 16,-9 16,9 0,19 -16,9 -16,-9" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.8" />
            <circle cx="0" cy="0" r="6" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.5" />
          </g>
        );
      case 'body_stealth':
        return (
          <g>
            <polygon points="0,-21 15,8 10,19 -10,19 -15,8" fill="#18181B" stroke="#A3E635" strokeWidth="1.6" />
            <polygon points="0,-12 7,6 -7,6" fill="#27272A" />
          </g>
        );
      case 'body_juggernaut':
        return (
          <g>
            <polygon points="-14,-21 14,-21 20,-10 20,12 14,21 -14,21 -20,12 -20,-10" fill="#27272A" stroke="#F59E0B" strokeWidth="2" />
            <rect x="-12" y="-12" width="24" height="24" rx="2" fill="#3F3F46" />
            <circle cx="0" cy="0" r="4" fill="#F59E0B" />
          </g>
        );
      case 'move_standard_wheel':
        return (
          <g>
            <rect x="-8" y="-18" width="16" height="36" rx="4" fill="#111827" stroke="#64748B" strokeWidth="2" />
            {[-11, -4, 3, 10].map((y) => (
              <line key={y} x1="-6" y1={y} x2="6" y2={y} stroke="#475569" strokeWidth="2" />
            ))}
            <circle cx="0" cy="0" r="3" fill="#94A3B8" />
          </g>
        );
      case 'move_turbo_motor':
        return (
          <g>
            <rect x="-9" y="-18" width="18" height="36" rx="5" fill="#1E3A8A" stroke="#60A5FA" strokeWidth="2" />
            <circle cx="0" cy="0" r="7" fill="#0F172A" stroke="#60A5FA" strokeWidth="1.5" />
            <circle cx="0" cy="0" r="2.5" fill="#A3E635" />
          </g>
        );
      case 'move_tank_tracks':
        return (
          <g>
            <rect x="-10" y="-21" width="20" height="42" rx="5" fill="#374151" stroke="#9CA3AF" strokeWidth="2" />
            {[-15, -9, -3, 3, 9, 15].map((y) => (
              <line key={y} x1="-9" y1={y} x2="9" y2={y} stroke="#111827" strokeWidth="2.2" />
            ))}
            <circle cx="0" cy="-11" r="3" fill="#64748B" />
            <circle cx="0" cy="11" r="3" fill="#64748B" />
          </g>
        );
      case 'move_mecanum':
        return (
          <g>
            <rect x="-9" y="-18" width="18" height="36" rx="4" fill="#1F2937" stroke="#F59E0B" strokeWidth="2" />
            {[-12, -4, 4, 12].map((y) => (
              <line key={y} x1="-7" y1={y - 3} x2="7" y2={y + 3} stroke="#F59E0B" strokeWidth="2.2" />
            ))}
          </g>
        );
      case 'move_omni_drive':
        return (
          <g>
            <circle cx="0" cy="0" r="15" fill="#111827" stroke="#10B981" strokeWidth="2" />
            <circle cx="0" cy="0" r="6" fill="#065F46" stroke="#10B981" strokeWidth="1.5" />
            {[0, 60, 120, 180, 240, 300].map((a) => (
              <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 14} cy={Math.sin((a * Math.PI) / 180) * 14} r="2.2" fill="#94A3B8" />
            ))}
          </g>
        );
      case 'move_hover_thruster':
        return (
          <g>
            <circle cx="0" cy="0" r="16" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.2" />
            <circle cx="0" cy="0" r="5" fill="#38BDF8" />
            {[0, 72, 144, 216, 288].map((a) => (
              <line key={a} x1="0" y1="0" x2={Math.cos((a * Math.PI) / 180) * 12} y2={Math.sin((a * Math.PI) / 180) * 12} stroke="#94A3B8" strokeWidth="2" />
            ))}
          </g>
        );
      case 'move_hydraulic_leg':
        return (
          <g>
            <line x1="-8" y1="-14" x2="6" y2="-2" stroke="#94A3B8" strokeWidth="4" strokeLinecap="round" />
            <line x1="6" y1="-2" x2="-4" y2="14" stroke="#6366F1" strokeWidth="4" strokeLinecap="round" />
            <rect x="-12" y="13" width="16" height="5" rx="2" fill="#1F2937" stroke="#6366F1" strokeWidth="1.2" />
          </g>
        );
      case 'move_maglev_skid':
        return (
          <g>
            <rect x="-10" y="-19" width="20" height="38" rx="4" fill="#1E1B4B" stroke="#EC4899" strokeWidth="2" />
            <rect x="-6" y="-11" width="12" height="6" fill="#B45309" />
            <rect x="-6" y="5" width="12" height="6" fill="#B45309" />
          </g>
        );
      case 'sensor_ultrasonic':
        return (
          <g>
            <rect x="-18" y="-8" width="36" height="16" rx="3" fill="#1E293B" stroke="#60A5FA" strokeWidth="1.8" />
            <circle cx="-8" cy="0" r="5" fill="#0F172A" stroke="#60A5FA" strokeWidth="1.5" />
            <circle cx="8" cy="0" r="5" fill="#0F172A" stroke="#60A5FA" strokeWidth="1.5" />
            <path d="M -5 -13 Q 0 -17 5 -13" fill="none" stroke="#60A5FA" strokeWidth="1.5" />
          </g>
        );
      case 'sensor_infrared':
        return (
          <g>
            <rect x="-15" y="-7" width="30" height="14" rx="3" fill="#1F2937" stroke="#F87171" strokeWidth="1.8" />
            <circle cx="-6" cy="0" r="3.5" fill="#F87171" />
            <circle cx="6" cy="0" r="3.5" fill="#7F1D1D" stroke="#F87171" strokeWidth="1" />
            <line x1="-6" y1="-8" x2="-6" y2="-16" stroke="#F87171" strokeWidth="1.5" strokeDasharray="2 2" />
          </g>
        );
      case 'sensor_touch':
        return (
          <g>
            <polygon points="-19,6 -15,-5 15,-5 19,6" fill="#FBBF24" stroke="#78350F" strokeWidth="1.5" />
            <rect x="-10" y="6" width="5" height="6" fill="#475569" />
            <rect x="5" y="6" width="5" height="6" fill="#475569" />
          </g>
        );
      case 'sensor_light':
        return (
          <g>
            <circle cx="0" cy="0" r="12" fill="#1E293B" stroke="#A3E635" strokeWidth="2" />
            <circle cx="0" cy="0" r="5" fill="#A3E635" />
            {[0, 60, 120, 180, 240, 300].map((a) => (
              <line
                key={a}
                x1={Math.cos((a * Math.PI) / 180) * 14}
                y1={Math.sin((a * Math.PI) / 180) * 14}
                x2={Math.cos((a * Math.PI) / 180) * 18}
                y2={Math.sin((a * Math.PI) / 180) * 18}
                stroke="#A3E635"
                strokeWidth="1.5"
              />
            ))}
          </g>
        );
      case 'sensor_camera':
        return (
          <g>
            <circle cx="0" cy="0" r="14" fill="#0F172A" stroke="#38BDF8" strokeWidth="2" />
            <circle cx="0" cy="0" r="8" fill="#1E293B" stroke="#38BDF8" strokeWidth="1" />
            <circle cx="0" cy="0" r="3.5" fill="#38BDF8" />
            <circle cx="-3" cy="-3" r="1.2" fill="#FFFFFF" />
          </g>
        );
      case 'sensor_radar_dish':
        return (
          <g>
            <path d="M -14 4 Q 0 -16 14 4 Z" fill="#1E293B" stroke="#0EA5E9" strokeWidth="2" />
            <line x1="0" y1="-6" x2="0" y2="-16" stroke="#FBBF24" strokeWidth="2" />
            <circle cx="0" cy="-16" r="2.5" fill="#0EA5E9" />
            <rect x="-6" y="5" width="12" height="8" rx="2" fill="#475569" />
          </g>
        );
      case 'sensor_thermal':
        return (
          <g>
            <rect x="-17" y="-9" width="34" height="18" rx="3" fill="#1E293B" stroke="#FB923C" strokeWidth="1.8" />
            <circle cx="-7" cy="0" r="5" fill="#7C2D12" stroke="#FB923C" strokeWidth="1.5" />
            <circle cx="7" cy="0" r="4" fill="#0F172A" stroke="#94A3B8" strokeWidth="1.5" />
          </g>
        );
      case 'sensor_imu':
        return (
          <g>
            <rect x="-13" y="-13" width="26" height="26" rx="3" fill="#064E3B" stroke="#14B8A6" strokeWidth="1.8" />
            <rect x="-6" y="-6" width="12" height="12" rx="1" fill="#1E293B" stroke="#94A3B8" strokeWidth="1" />
            <circle cx="0" cy="0" r="2.5" fill="#14B8A6" />
          </g>
        );
      case 'sensor_laser_range':
        return (
          <g>
            <rect x="-16" y="-8" width="32" height="16" rx="3" fill="#18181B" stroke="#EF4444" strokeWidth="1.8" />
            <circle cx="-7" cy="0" r="3.5" fill="#EF4444" />
            <circle cx="7" cy="0" r="3.5" fill="#0F172A" stroke="#94A3B8" strokeWidth="1.2" />
            <line x1="-7" y1="-8" x2="-7" y2="-18" stroke="#EF4444" strokeWidth="1.8" />
          </g>
        );
      case 'add_battery_lipo':
        return (
          <g>
            <rect x="-16" y="-11" width="32" height="22" rx="3" fill="#1E293B" stroke="#A3E635" strokeWidth="1.8" />
            <rect x="-12" y="-7" width="16" height="14" rx="1" fill="#A3E635" opacity="0.8" />
            <polygon points="0,-5 -3,1 1,1 -1,6 4,0 0,0" fill="#111318" />
            <rect x="16" y="-5" width="3" height="10" rx="1" fill="#FBBF24" />
          </g>
        );
      case 'add_armor_plate':
        return (
          <g>
            <polygon points="-20,7 -14,-8 14,-8 20,7" fill="#64748B" stroke="#CBD5E1" strokeWidth="1.8" />
            <line x1="-10" y1="-3" x2="10" y2="-3" stroke="#1E293B" strokeWidth="2" />
            <circle cx="-11" cy="2" r="1.5" fill="#0F172A" />
            <circle cx="11" cy="2" r="1.5" fill="#0F172A" />
          </g>
        );
      case 'add_led_bar':
        return (
          <g>
            <rect x="-18" y="-6" width="36" height="12" rx="3" fill="#111827" stroke="#475569" strokeWidth="1.5" />
            {[-11, -4, 3, 10].map((x, idx) => (
              <rect
                key={x}
                x={x}
                y="-3"
                width="4"
                height="6"
                rx="1"
                fill={idx % 2 === 0 ? '#A3E635' : '#60A5FA'}
              />
            ))}
          </g>
        );
      case 'add_gyro_fin':
        return (
          <g>
            <polygon points="-16,10 -6,-12 6,-12 16,10" fill="#312E81" stroke="#818CF8" strokeWidth="1.8" />
            <circle cx="0" cy="2" r="5" fill="none" stroke="#A5B4FC" strokeWidth="1.5" />
            <circle cx="0" cy="2" r="1.8" fill="#A5B4FC" />
          </g>
        );
      case 'add_plasma_shield':
        return (
          <g>
            <polygon points="-18,8 -12,-9 12,-9 18,8" fill="#334155" stroke="#94A3B8" strokeWidth="1.8" />
            <line x1="-10" y1="0" x2="10" y2="0" stroke="#38BDF8" strokeWidth="2" />
          </g>
        );
      case 'add_solar_array':
        return (
          <g>
            <rect x="-17" y="-12" width="34" height="24" rx="2" fill="#1E3A8A" stroke="#94A3B8" strokeWidth="1.8" />
            <line x1="-17" y1="0" x2="17" y2="0" stroke="#93C5FD" strokeWidth="1" />
            <line x1="-6" y1="-12" x2="-6" y2="12" stroke="#93C5FD" strokeWidth="1" />
            <line x1="6" y1="-12" x2="6" y2="12" stroke="#93C5FD" strokeWidth="1" />
          </g>
        );
      case 'add_cooling_fan':
        return (
          <g>
            <rect x="-17" y="-10" width="34" height="20" rx="3" fill="#0F172A" stroke="#0284C7" strokeWidth="1.8" />
            <circle cx="-8" cy="0" r="6" fill="none" stroke="#38BDF8" strokeWidth="1.5" />
            <circle cx="8" cy="0" r="6" fill="none" stroke="#38BDF8" strokeWidth="1.5" />
          </g>
        );
      case 'add_nitro_thruster':
        return (
          <g>
            <rect x="-14" y="-10" width="28" height="12" rx="2" fill="#475569" stroke="#F97316" strokeWidth="1.6" />
            <polygon points="-10,2 -4,2 -7,16" fill="#F97316" />
            <polygon points="4,2 10,2 7,16" fill="#F97316" />
          </g>
        );
      case 'add_hydraulic_ram':
        return (
          <g>
            <polygon points="-18,6 -12,-6 12,-6 18,6" fill="#64748B" stroke="#E2E8F0" strokeWidth="1.8" />
            <polygon points="-5,-6 0,-18 5,-6" fill="#CBD5E1" />
            <rect x="-12" y="6" width="5" height="8" fill="#D97706" />
            <rect x="7" y="6" width="5" height="8" fill="#D97706" />
          </g>
        );
      case 'add_emp_coil':
        return (
          <g>
            <circle cx="0" cy="0" r="13" fill="#1E1B4B" stroke="#A855F7" strokeWidth="2" />
            <circle cx="0" cy="0" r="6" fill="#B45309" stroke="#F59E0B" strokeWidth="1.5" />
            <circle cx="0" cy="0" r="2.5" fill="#E9D5FF" />
          </g>
        );
      case 'add_supercap_bank':
        return (
          <g>
            <rect x="-15" y="-12" width="30" height="24" rx="2" fill="#064E3B" stroke="#22C55E" strokeWidth="1.5" />
            <circle cx="-6" cy="-4" r="4" fill="#22C55E" />
            <circle cx="6" cy="-4" r="4" fill="#22C55E" />
            <circle cx="-6" cy="5" r="4" fill="#22C55E" />
            <circle cx="6" cy="5" r="4" fill="#22C55E" />
          </g>
        );
      case 'weapon_saw_blade':
        return (
          <g>
            <circle cx="0" cy="-2" r="14" fill="#334155" stroke="#FBBF24" strokeWidth="2.2" strokeDasharray="5 3" />
            <circle cx="0" cy="-2" r="5" fill="#FBBF24" />
            <rect x="-6" y="10" width="12" height="7" rx="2" fill="#475569" />
          </g>
        );
      case 'weapon_piston_ram':
        return (
          <g>
            <polygon points="-18,6 -12,-6 12,-6 18,6" fill="#64748B" stroke="#E2E8F0" strokeWidth="1.8" />
            <polygon points="-5,-6 0,-18 5,-6" fill="#FBBF24" />
            <rect x="-12" y="6" width="5" height="8" fill="#D97706" />
            <rect x="7" y="6" width="5" height="8" fill="#D97706" />
          </g>
        );
      case 'weapon_plasma_cannon':
        return (
          <g>
            <rect x="-13" y="-6" width="26" height="16" rx="3" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.8" />
            <rect x="-9" y="-18" width="5" height="14" rx="1" fill="#38BDF8" />
            <rect x="4" y="-18" width="5" height="14" rx="1" fill="#38BDF8" />
            <circle cx="0" cy="2" r="4" fill="#38BDF8" />
          </g>
        );
      case 'weapon_flamethrower':
        return (
          <g>
            <rect x="-12" y="-4" width="24" height="15" rx="3" fill="#431407" stroke="#F97316" strokeWidth="1.8" />
            <rect x="-8" y="-13" width="5" height="10" fill="#FB923C" />
            <rect x="3" y="-13" width="5" height="10" fill="#FB923C" />
            <polygon points="-11,-13 0,-21 11,-13" fill="#FBBF24" opacity="0.85" />
          </g>
        );
      case 'weapon_railgun':
        return (
          <g>
            <rect x="-10" y="2" width="20" height="14" rx="3" fill="#1E1B4B" stroke="#E879F9" strokeWidth="1.8" />
            <rect x="-5" y="-20" width="3.5" height="24" fill="#E2E8F0" />
            <rect x="1.5" y="-20" width="3.5" height="24" fill="#E2E8F0" />
            <line x1="-1.7" y1="-19" x2="1.7" y2="-19" stroke="#E879F9" strokeWidth="3" />
          </g>
        );
      case 'weapon_missile_pod':
        return (
          <g>
            <rect x="-16" y="-10" width="32" height="20" rx="3" fill="#3F3F46" stroke="#FB7185" strokeWidth="1.8" />
            <circle cx="-8" cy="-3" r="3.5" fill="#FB7185" />
            <circle cx="0" cy="-3" r="3.5" fill="#FB7185" />
            <circle cx="8" cy="-3" r="3.5" fill="#FB7185" />
            <circle cx="-4" cy="5" r="3.5" fill="#FB7185" />
            <circle cx="4" cy="5" r="3.5" fill="#FB7185" />
          </g>
        );
      case 'weapon_pneumatic_hammer':
        return (
          <g>
            <rect x="-3" y="-8" width="6" height="24" rx="2" fill="#64748B" />
            <rect x="-16" y="-18" width="32" height="13" rx="3" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="1.6" />
          </g>
        );
      case 'weapon_arc_taser':
        return (
          <g>
            <circle cx="0" cy="4" r="11" fill="#083344" stroke="#22D3EE" strokeWidth="1.8" />
            <line x1="-7" y1="-4" x2="-10" y2="-16" stroke="#67E8F9" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="7" y1="-4" x2="10" y2="-16" stroke="#67E8F9" strokeWidth="2.5" strokeLinecap="round" />
            <polyline points="-8,-14 0,-10 8,-14" fill="none" stroke="#E0F2FE" strokeWidth="1.8" />
          </g>
        );
      case 'body_interceptor':
        return (
          <g>
            <polygon points="0,-21 17,6 11,20 -11,20 -17,6" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
            <polygon points="0,-13 6,8 -6,8" fill="#1E293B" />
            <line x1="-15" y1="6" x2="15" y2="6" stroke="#38BDF8" strokeWidth="1.4" />
          </g>
        );
      case 'body_brawler':
        return (
          <g>
            <polygon points="-14,-18 14,-18 19,-6 19,12 13,19 -13,19 -19,12 -19,-6" fill="#3F3F46" stroke="#F87171" strokeWidth="2" />
            <rect x="-11" y="-8" width="22" height="16" rx="2" fill="#18181B" />
            <rect x="-14" y="-16" width="28" height="4" rx="1" fill="#F87171" />
          </g>
        );
      case 'body_orbital':
        return (
          <g>
            <polygon points="0,-20 15,-10 15,10 0,20 -15,10 -15,-10" fill="#1E1B4B" stroke="#A78BFA" strokeWidth="2" />
            <circle cx="0" cy="0" r="7" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
            <circle cx="0" cy="0" r="3" fill="#7DD3FC" />
          </g>
        );
      case 'move_quad_tracks':
        return (
          <g>
            <rect x="-12" y="-20" width="24" height="40" rx="5" fill="#1E293B" stroke="#94A3B8" strokeWidth="2" />
            {[-14, -7, 0, 7, 14].map((y) => (
              <line key={y} x1="-10" y1={y} x2="10" y2={y} stroke="#475569" strokeWidth="2.4" />
            ))}
          </g>
        );
      case 'move_vector_jets':
        return (
          <g>
            <rect x="-10" y="-16" width="20" height="24" rx="5" fill="#0F172A" stroke="#06B6D4" strokeWidth="2" />
            <polygon points="-7,8 7,8 4,20 -4,20" fill="#22D3EE" opacity="0.85" />
            <circle cx="0" cy="-4" r="4" fill="#67E8F9" />
          </g>
        );
      case 'move_gyro_spheres':
        return (
          <g>
            <circle cx="0" cy="0" r="14" fill="#2E1065" stroke="#A78BFA" strokeWidth="2" />
            <ellipse cx="0" cy="0" rx="14" ry="5" fill="none" stroke="#C4B5FD" strokeWidth="1.4" />
            <circle cx="0" cy="0" r="4" fill="#DDD6FE" />
          </g>
        );
      case 'sensor_quantum_lidar':
        return (
          <g>
            <circle cx="0" cy="0" r="14" fill="#3B0764" stroke="#C084FC" strokeWidth="2" />
            <circle cx="0" cy="0" r="8" fill="none" stroke="#E879F9" strokeWidth="1.4" strokeDasharray="3 2" />
            <circle cx="0" cy="0" r="3" fill="#F0ABFC" />
          </g>
        );
      case 'sensor_ballistic_cpu':
        return (
          <g>
            <rect x="-14" y="-12" width="28" height="24" rx="3" fill="#18181B" stroke="#FACC15" strokeWidth="1.8" />
            <line x1="0" y1="-8" x2="0" y2="8" stroke="#FACC15" strokeWidth="1.4" />
            <line x1="-8" y1="0" x2="8" y2="0" stroke="#FACC15" strokeWidth="1.4" />
            <circle cx="0" cy="0" r="4" fill="none" stroke="#FEF08A" strokeWidth="1.4" />
          </g>
        );
      case 'add_nano_repair':
        return (
          <g>
            <rect x="-15" y="-12" width="30" height="24" rx="4" fill="#064E3B" stroke="#34D399" strokeWidth="1.8" />
            <rect x="-3" y="-8" width="6" height="16" rx="1" fill="#6EE7B7" />
            <rect x="-8" y="-3" width="16" height="6" rx="1" fill="#6EE7B7" />
          </g>
        );
      case 'add_overclock_core':
        return (
          <g>
            <circle cx="0" cy="0" r="13" fill="#451A03" stroke="#F59E0B" strokeWidth="2" />
            <polygon points="-2,-10 5,-1 0,-1 2,10 -5,1 0,1" fill="#FDE047" />
          </g>
        );
      case 'add_reactive_thorns':
        return (
          <g>
            <rect x="-16" y="-2" width="32" height="12" rx="2" fill="#4C0519" stroke="#F43F5E" strokeWidth="1.6" />
            <polygon points="-12,-2 -8,-14 -4,-2" fill="#FB7185" />
            <polygon points="-4,-2 0,-16 4,-2" fill="#FB7185" />
            <polygon points="4,-2 8,-14 12,-2" fill="#FB7185" />
          </g>
        );
      case 'add_phase_capacitor':
        return (
          <g>
            <circle cx="0" cy="0" r="13" fill="#042F2E" stroke="#2DD4BF" strokeWidth="2" />
            <circle cx="0" cy="0" r="7" fill="none" stroke="#5EEAD4" strokeWidth="1.8" strokeDasharray="4 2" />
            <circle cx="0" cy="0" r="3" fill="#99F6E4" />
          </g>
        );
      case 'weapon_cryo_beam':
        return (
          <g>
            <rect x="-11" y="-2" width="22" height="16" rx="3" fill="#0C4A6E" stroke="#7DD3FC" strokeWidth="1.8" />
            <rect x="-5" y="-17" width="10" height="16" rx="2" fill="#BAE6FD" />
            <line x1="0" y1="-15" x2="0" y2="-5" stroke="#0284C7" strokeWidth="1.8" />
          </g>
        );
      case 'weapon_scatter_flak':
        return (
          <g>
            <rect x="-15" y="0" width="30" height="14" rx="3" fill="#27272A" stroke="#FDBA74" strokeWidth="1.8" />
            {[-10, -3.3, 3.3, 10].map((bx) => (
              <rect key={bx} x={bx - 2} y="-14" width="4" height="14" rx="1" fill="#FDBA74" />
            ))}
          </g>
        );
      case 'weapon_harpoon_winch':
        return (
          <g>
            <rect x="-11" y="4" width="22" height="12" rx="3" fill="#064E3B" stroke="#34D399" strokeWidth="1.8" />
            <line x1="0" y1="4" x2="0" y2="-10" stroke="#6EE7B7" strokeWidth="2.5" />
            <polygon points="0,-19 -7,-8 0,-11 7,-8" fill="#34D399" />
          </g>
        );
      case 'weapon_cluster_mortar':
        return (
          <g>
            <circle cx="0" cy="6" r="11" fill="#431407" stroke="#FB923C" strokeWidth="2" />
            <circle cx="0" cy="6" r="6" fill="#0F172A" stroke="#FDBA74" strokeWidth="1.4" />
            <line x1="0" y1="-5" x2="0" y2="-16" stroke="#FB923C" strokeWidth="4" strokeLinecap="round" />
          </g>
        );
      case 'weapon_vulcan_gatling':
        return (
          <g>
            <rect x="-9" y="4" width="18" height="12" rx="3" fill="#27272A" stroke="#FDE047" strokeWidth="1.6" />
            {[-6, -2, 2, 6].map((bx) => (
              <rect key={bx} x={bx - 1.2} y="-18" width="2.4" height="22" rx="1" fill="#FDE047" />
            ))}
            <rect x="-9" y="-12" width="18" height="3" rx="1" fill="#CA8A04" />
          </g>
        );
      case 'weapon_sonic_repulsor':
        return (
          <g>
            <polygon points="-13,6 13,6 16,-4 -16,-4" fill="#2E1065" stroke="#A78BFA" strokeWidth="1.8" />
            <path d="M -10 -10 Q 0 -18 10 -10" fill="none" stroke="#C4B5FD" strokeWidth="2" strokeLinecap="round" />
            <path d="M -6 -14 Q 0 -20 6 -14" fill="none" stroke="#DDD6FE" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        );
      case 'body_apex_sovereign':
        return (
          <g>
            <polygon points="0,-20 16,-8 14,14 0,20 -14,14 -16,-8" fill="#1D1829" stroke="#E8BC4A" strokeWidth="2" />
            <polygon points="0,-9 6,0 0,9 -6,0" fill="#C084FC" stroke="#FDE68A" strokeWidth="1.2" />
            <path d="M -16 -8 L -21 -16 M 16 -8 L 21 -16" stroke="#E8BC4A" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case 'body_void_phantom':
        return (
          <g>
            <polygon points="0,-21 15,8 0,18 -15,8" fill="#181226" stroke="#A855F7" strokeWidth="2" />
            <line x1="0" y1="-15" x2="0" y2="12" stroke="#E879F9" strokeWidth="2" />
            <circle cx="0" cy="2" r="4" fill="#FDE047" />
          </g>
        );
      case 'move_quantum_treads':
        return (
          <g>
            <rect x="-11" y="-19" width="22" height="38" rx="6" fill="#15111F" stroke="#E8BC4A" strokeWidth="2" />
            {[-12, -4, 4, 12].map((y) => (
              <line key={y} x1="-10" y1={y} x2="10" y2={y} stroke="#A855F7" strokeWidth="2.2" />
            ))}
            <circle cx="0" cy="0" r="3.5" fill="#E8BC4A" />
          </g>
        );
      case 'move_warp_thrusters':
        return (
          <g>
            <rect x="-10" y="-16" width="20" height="24" rx="5" fill="#0F172A" stroke="#38BDF8" strokeWidth="2" />
            <polygon points="-7,8 7,8 0,21" fill="#38BDF8" />
            <circle cx="0" cy="-4" r="4.5" fill="#E8BC4A" />
          </g>
        );
      case 'sensor_quantum_eye':
        return (
          <g>
            <circle cx="0" cy="0" r="14" fill="#1E1B2E" stroke="#E8BC4A" strokeWidth="2" />
            <circle cx="0" cy="0" r="8" fill="#A855F7" stroke="#F5D0FE" strokeWidth="1.5" />
            <circle cx="0" cy="0" r="3" fill="#09090B" />
          </g>
        );
      case 'sensor_chronos_lidar':
        return (
          <g>
            <circle cx="0" cy="0" r="14" fill="none" stroke="#F59E0B" strokeWidth="1.8" strokeDasharray="5 3" />
            <circle cx="0" cy="0" r="9" fill="#1E1B2E" stroke="#38BDF8" strokeWidth="1.8" />
            <circle cx="0" cy="0" r="3.5" fill="#FACC15" />
          </g>
        );
      case 'weapon_singularity_cannon':
        return (
          <g>
            <rect x="-10" y="-18" width="5" height="30" rx="2" fill="#211B30" stroke="#E8BC4A" strokeWidth="1.4" />
            <rect x="5" y="-18" width="5" height="30" rx="2" fill="#211B30" stroke="#E8BC4A" strokeWidth="1.4" />
            <circle cx="0" cy="-4" r="6" fill="#09090B" stroke="#C084FC" strokeWidth="2" />
            <rect x="-12" y="10" width="24" height="8" rx="2" fill="#15111F" stroke="#E8BC4A" strokeWidth="1.4" />
          </g>
        );
      case 'weapon_nova_lance':
        return (
          <g>
            <polygon points="0,-21 -5,2 0,18 5,2" fill="#E8BC4A" stroke="#FEF08A" strokeWidth="1.2" />
            <circle cx="0" cy="-2" r="4" fill="#FFFBEB" />
            <path d="M -11 4 L 11 4" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );
      case 'add_aegis_core':
        return (
          <g>
            <polygon points="0,-16 14,-8 14,8 0,16 -14,8 -14,-8" fill="#0F172A" stroke="#E8BC4A" strokeWidth="2" />
            <polygon points="0,-9 8,-4.5 8,4.5 0,9 -8,4.5 -8,-4.5" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="1.2" />
          </g>
        );
      case 'add_infinity_reactor':
        return (
          <g>
            <ellipse cx="0" cy="0" rx="15" ry="7" fill="none" stroke="#E8BC4A" strokeWidth="2" transform="rotate(35)" />
            <ellipse cx="0" cy="0" rx="15" ry="7" fill="none" stroke="#C084FC" strokeWidth="2" transform="rotate(-35)" />
            <circle cx="0" cy="0" r="5" fill="#FDE047" />
          </g>
        );
      default:
        return <rect x="-14" y="-14" width="28" height="28" rx="4" fill={defaultColor} />;
    }
  };

  return (
    <div
      className="rounded-md bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size - 6} height={size - 6} viewBox="-24 -24 48 48" aria-hidden="true">
        {renderShape()}
      </svg>
    </div>
  );
};
