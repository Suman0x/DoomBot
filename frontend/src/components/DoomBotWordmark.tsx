import React from 'react';
import { motion } from 'framer-motion';

export const DoomBotEmblem: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path d="M7 4H33L37 8V22L20 37L3 22V8L7 4Z" fill="#131317" />
    <path d="M11 14H29L31 19H9L11 14Z" fill="#FFFFFF" />
    <rect x="13" y="15.5" width="4.5" height="2" rx="1" fill="#09090B" />
    <rect x="22.5" y="15.5" width="4.5" height="2" rx="1" fill="#09090B" />
    <motion.path
      d="M16 23H24L20 29L16 23Z"
      fill="#648CFF"
      animate={{ opacity: [0.7, 1, 0.7] }}
      transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
    />
  </svg>
);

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

export const DoomBotWordmark: React.FC<{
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
        {/* Clean internal stencil cuts — never bleed past letter edges */}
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

      {/* Initial stencil outline draw pass when animated on hero */}
      {animated &&
        LETTER_PATHS.map((d, i) => (
          <motion.path
            key={`stroke-${i}`}
            d={d}
            stroke={fill}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeDasharray={900}
            initial={{ strokeDashoffset: 900, opacity: 0.9 }}
            animate={{ strokeDashoffset: 0, opacity: 0 }}
            transition={{
              strokeDashoffset: { duration: 0.75, delay: 0.08 + i * 0.05, ease: [0.2, 0.7, 0.2, 1] },
              opacity: { duration: 0.35, delay: 0.7 + i * 0.04 },
            }}
          />
        ))}

      {/* Crisp Masked Stencil Wordmark Fill */}
      <g mask={`url(#${maskId})`}>
        {LETTER_PATHS.map((d, i) =>
          animated ? (
            <motion.path
              key={`fill-${i}`}
              d={d}
              fill={fill}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.32 + i * 0.045, ease: [0.2, 0.7, 0.2, 1] }}
            />
          ) : (
            <path key={`fill-${i}`} d={d} fill={fill} />
          )
        )}
      </g>
    </svg>
  );
};
