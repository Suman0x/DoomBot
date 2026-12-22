import React from 'react';
import { motion } from 'framer-motion';

export const DoomBotEmblem: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <img
    src="/img/doombot-favicon.png"
    alt="DoomBot"
    className={`object-contain select-none ${className}`}
    draggable={false}
  />
);

export const DoomBotWordmark: React.FC<{
  className?: string;
  dark?: boolean;
  animated?: boolean;
}> = ({ className = 'w-full h-auto', dark = false, animated = false }) => {
  const style = dark
    ? { filter: 'drop-shadow(0 6px 18px rgba(8, 8, 10, 0.16))' }
    : { filter: 'drop-shadow(0 12px 28px rgba(8, 8, 10, 0.42))' };

  if (animated) {
    return (
      <motion.img
        src="/img/doombot-logo.png"
        alt="DOOMBOT"
        draggable={false}
        className={`block object-contain select-none ${className}`}
        style={style}
        initial={{ opacity: 0, scale: 0.92, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 0.12, ease: [0.2, 0.7, 0.2, 1] }}
      />
    );
  }

  return (
    <img
      src="/img/doombot-logo.png"
      alt="DOOMBOT"
      draggable={false}
      className={`block object-contain select-none ${className}`}
      style={style}
    />
  );
};
