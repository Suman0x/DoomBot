import React from 'react';
import { Bot, Cpu, Crown, Shield, Swords, Zap } from 'lucide-react';
import { AvatarIconStyle } from '@doombot/shared';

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
