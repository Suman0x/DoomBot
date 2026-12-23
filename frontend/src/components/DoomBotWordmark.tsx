import React from 'react';
import { motion } from 'framer-motion';

export const DoomBotEmblem: React.FC<{ className?: string; inverted?: boolean }> = ({
  className = 'w-8 h-8',
  inverted = false,
}) => (
  <span className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}>
    <img
      src="/img/doombot-mark-dark.png"
      alt="DoomBot"
      draggable={false}
      className={`${inverted ? 'hidden dark:block' : 'block dark:hidden'} h-full w-full object-contain`}
    />
    <img
      src="/img/doombot-mark-light.png"
      alt="DoomBot"
      draggable={false}
      className={`${inverted ? 'block dark:hidden' : 'hidden dark:block'} h-full w-full object-contain`}
    />
  </span>
);

export const DoomBotWordmark: React.FC<{
  className?: string;
  dark?: boolean;
  animated?: boolean;
}> = ({ className = 'w-full h-auto', dark = false, animated = false }) => {
  return <DoomBotStencilText className={className} dark={dark} animated={animated} />;
};

const LETTER_PATHS = [
  // D
  'M12 12H86L108 34V82L86 104H12V12ZM36 34V82H76L84 74V42L76 34H36Z',
  // O
  'M124 34L146 12H208L230 34V82L208 104H146L124 82V34ZM148 40V76L156 82H198L206 76V40L198 34H156L148 40Z',
  // O
  'M246 34L268 12H330L352 34V82L330 104H268L246 82V34ZM270 40V76L278 82H320L328 76V40L320 34H278L270 40Z',
  // M
  'M368 104V12H400L428 58L456 12H488V104H462V52L436 92H420L394 52V104H368Z',
  // B
  'M506 12H586L604 28V48L592 58L606 70V88L588 104H506V12ZM530 32V48H574L580 43V37L574 32H530ZM530 68V84H576L582 79V73L576 68H530Z',
  // O
  'M622 34L644 12H706L728 34V82L706 104H644L622 82V34ZM646 40V76L654 82H696L704 76V40L696 34H654L646 40Z',
  // T
  'M740 12H814V34H789V104H765V34H740V12Z',
];

export const DoomBotStencilText: React.FC<{
  className?: string;
  dark?: boolean;
  animated?: boolean;
}> = ({ className = 'w-full h-auto', dark = false, animated = false }) => {
  const fill = dark ? 'currentColor' : '#FFFFFF';
  const maskId = dark ? 'doombot-stencil-mask-dark' : 'doombot-stencil-mask-light';

  return (
    <svg
      viewBox="0 0 826 116"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="DOOMBOT"
      className={className}
      style={
        dark
          ? undefined
          : { filter: 'drop-shadow(0 10px 26px rgba(15, 27, 36, 0.28))' }
      }
    >
      <title>DOOMBOT</title>
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="826" height="116" fill="white" />
          <polygon points="33,10 38,10 21,106 16,106" fill="black" />
          <polygon points="177,10 181,10 165,106 161,106" fill="black" />
          <polygon points="299,10 303,10 287,106 283,106" fill="black" />
          <polygon points="428,10 433,10 417,106 412,106" fill="black" />
          <polygon points="556,10 560,10 544,106 540,106" fill="black" />
          <polygon points="675,10 679,10 663,106 659,106" fill="black" />
        </mask>
      </defs>

      {animated &&
        LETTER_PATHS.map((d, i) => (
          <motion.path
            key={`stroke-${i}`}
            d={d}
            stroke={fill}
            strokeWidth="2"
            strokeLinejoin="round"
            initial={{ opacity: 0.45 }}
            animate={{ opacity: 0 }}
            transition={{
              duration: 0.28,
              delay: i * 0.015,
              ease: [0.2, 0.7, 0.2, 1],
            }}
          />
        ))}

      <g mask={`url(#${maskId})`}>
        {LETTER_PATHS.map((d, i) =>
          animated ? (
            <motion.path
              key={`fill-${i}`}
              d={d}
              fill={fill}
              initial={{ opacity: 0.85, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: i * 0.018, ease: [0.2, 0.7, 0.2, 1] }}
            />
          ) : (
            <path key={`fill-${i}`} d={d} fill={fill} />
          )
        )}
      </g>
    </svg>
  );
};
