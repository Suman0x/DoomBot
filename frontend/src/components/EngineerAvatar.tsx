import React, { useEffect, useState } from 'react';
import { Bot, Check, Cpu, Crown, Shield, Swords, Zap } from 'lucide-react';
import { AvatarIconStyle, PROFILE_AVATAR_MAP, PROFILE_AVATARS } from '@doombot/shared';

export const AVATAR_ICON_OPTIONS: Array<{ id: AvatarIconStyle; label: string }> = [
  { id: 'initials', label: 'Initials' },
  { id: 'cpu', label: 'Core' },
  { id: 'bot', label: 'Bot' },
  { id: 'swords', label: 'Combat' },
  { id: 'zap', label: 'Surge' },
  { id: 'shield', label: 'Aegis' },
  { id: 'crown', label: 'Apex' },
];

interface EngineerAvatarProps {
  username: string;
  color?: string;
  icon?: AvatarIconStyle | string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-xs',
  lg: 'h-14 w-14 text-base',
};

const ICON_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-4.5 w-4.5',
  lg: 'h-6 w-6',
};

export const EngineerAvatar: React.FC<EngineerAvatarProps> = ({
  username,
  color = '#648CFF',
  icon = 'initials',
  size = 'md',
  className = '',
}) => {
  const iconCls = ICON_CLASSES[size];
  const imgAvatar = icon ? PROFILE_AVATAR_MAP[icon] : undefined;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imgAvatar?.src]);

  if (imgAvatar && !imgFailed) {
    return (
      <div
        className={`rounded-full flex items-center justify-center overflow-hidden shrink-0 ${SIZE_CLASSES[size]} ${className}`}
      >
        <img
          src={imgAvatar.src}
          alt={username}
          draggable={false}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain rounded-full select-none"
        />
      </div>
    );
  }

  const renderGlyph = () => {
    switch (icon) {
      case 'cpu':
        return <Cpu className={iconCls} />;
      case 'bot':
        return <Bot className={iconCls} />;
      case 'swords':
        return <Swords className={iconCls} />;
      case 'zap':
        return <Zap className={iconCls} />;
      case 'shield':
        return <Shield className={iconCls} />;
      case 'crown':
        return <Crown className={iconCls} />;
      default:
        return <span>{username.slice(0, 2).toUpperCase()}</span>;
    }
  };

  return (
    <div
      className={`rounded-full flex items-center justify-center font-bold text-[#0A0A0B] shrink-0 shadow-sm ${SIZE_CLASSES[size]} ${className}`}
      style={{ backgroundColor: color }}
    >
      {renderGlyph()}
    </div>
  );
};

interface AvatarPickerProps {
  value: AvatarIconStyle;
  onChange: (value: AvatarIconStyle) => void;
  label?: string;
  hint?: string;
}

export const AvatarPicker: React.FC<AvatarPickerProps> = ({
  value,
  onChange,
  label = 'Choose avatar',
  hint,
}) => {
  const selected = PROFILE_AVATAR_MAP[value];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-[var(--text-primary)]">{label}</span>
        <span className="text-[11px] font-mono-tech text-[var(--text-secondary)]">
          {selected ? selected.label : hint || '16 pilots'}
        </span>
      </div>
      <div className="grid grid-cols-8 gap-1.5">
        {PROFILE_AVATARS.map((av) => {
          const active = value === av.id;
          return (
            <button
              key={av.id}
              type="button"
              onClick={() => onChange(av.id)}
              title={av.label}
              aria-label={`Select ${av.label} avatar`}
              aria-pressed={active}
              className={`relative aspect-square rounded-full p-1 transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                active
                  ? 'bg-transparent ring-2 ring-[var(--accent-primary)] scale-105'
                  : 'bg-transparent border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] hover:scale-105'
              }`}
            >
              <img
                src={av.src}
                alt={av.label}
                draggable={false}
                className="h-full w-full object-contain select-none"
              />
              {active && (
                <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-[var(--accent-primary)] text-white flex items-center justify-center ring-1 ring-[var(--bg-panel)]">
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
