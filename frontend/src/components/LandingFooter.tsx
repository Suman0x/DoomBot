import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Mail, X } from 'lucide-react';

interface LandingFooterProps {
  isAuthenticated: boolean;
}

const SOCIAL_LINKS = [
  {
    label: 'X (TWITTER)',
    href: 'https://x.com/ONEABOVEALL0X0',
    external: true,
  },
  {
    label: 'LINKEDIN',
    href: 'https://www.linkedin.com/in/suman-bera-0b0884368/',
    external: true,
  },
  {
    label: 'REDDIT',
    href: 'https://www.reddit.com/u/ONEABOVEALL0/s/1o8s6HkZBv',
    external: true,
  },
  {
    label: 'GITHUB',
    href: 'https://github.com/Suman0x',
    external: true,
  },
  {
    label: 'EMAIL',
    href: 'mailto:oneaboveall00100@gmail.com',
    external: false,
  },
] as const;

const CONDENSED_FONT = "'Anton', Impact, 'Arial Narrow', 'Space Grotesk', sans-serif";

export const LandingFooter: React.FC<LandingFooterProps> = ({ isAuthenticated }) => {
  const [privacyOpen, setPrivacyOpen] = useState(false);

  useEffect(() => {
    if (!privacyOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrivacyOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [privacyOpen]);

  const scrollToSection = (id?: string) => {
    if (!id) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <footer className="px-[var(--design-inset)] pt-16 sm:pt-24 pb-8 sm:pb-12">
      <div className="max-w-[1360px] mx-auto">
        {/* Matte Charcoal Architectural Footer Frame */}
        <div className="relative rounded-[24px] sm:rounded-[30px] bg-[#181818] text-[#F5F5F7] border border-white/12 overflow-hidden shadow-[0_28px_70px_-28px_rgba(0,0,0,0.72)]">
          {/* Subtle top sheen hairline (solid neutral, matches architectural frame) */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/18" />

          {/* Vertical blueprint guide lines */}
          <div className="pointer-events-none hidden sm:block absolute top-0 bottom-0 left-7 lg:left-10 w-px bg-white/12" />
          <div className="pointer-events-none hidden sm:block absolute top-0 bottom-0 right-7 lg:right-10 w-px bg-white/12" />

          {/* UPPER CONTENT ROW */}
          <div className="px-6 sm:px-14 lg:px-20 pt-12 sm:pt-16 pb-12 sm:pb-16">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-12 lg:gap-16">
              {/* Left Condensed Display Statement */}
              <div className="max-w-[600px]">
                <p
                  className="uppercase text-[#B2B2B5] text-[28px] sm:text-[38px] lg:text-[42px] leading-[0.98] tracking-[0.005em] select-none"
                  style={{ fontFamily: CONDENSED_FONT }}
                >
                  DOOMBOT IS A 3D ROBOTICS
                  <br />
                  COMBAT PLATFORM FOR
                  <br />
                  ENGINEERS WHO BUILD, CODE,
                  <br />
                  AND COMPETE IN REAL TIME.
                </p>
              </div>

              {/* Right Navigation & Social Columns */}
              <div className="grid grid-cols-2 gap-10 sm:gap-16 lg:gap-20 shrink-0">
                {/* Links Column */}
                <div>
                  <h3 className="text-[12px] font-medium text-[#8C8C91] mb-3.5 tracking-[0.01em]">
                    Links
                  </h3>
                  <ul className="space-y-1.5" style={{ fontFamily: CONDENSED_FONT }}>
                    <li>
                      <button
                        type="button"
                        onClick={() => scrollToSection()}
                        className="text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors cursor-pointer uppercase"
                      >
                        HOME
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => scrollToSection('features')}
                        className="text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors cursor-pointer uppercase"
                      >
                        FEATURES
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => scrollToSection('arena')}
                        className="text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors cursor-pointer uppercase"
                      >
                        BATTLE ARENA
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => scrollToSection('workshop')}
                        className="text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors cursor-pointer uppercase"
                      >
                        3D WORKSHOP
                      </button>
                    </li>
                    <li>
                      <Link
                        to="/explore"
                        className="inline-block text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors uppercase"
                      >
                        EXPLORE
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/support"
                        className="inline-block text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors uppercase"
                      >
                        SUPPORT
                      </Link>
                    </li>
                    <li>
                      <Link
                        to="/partners"
                        className="inline-block text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors uppercase"
                      >
                        PARTNERS
                      </Link>
                    </li>
                    <li>
                      <Link
                        to={isAuthenticated ? '/app/overview' : '/login'}
                        className="inline-block text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors uppercase"
                      >
                        {isAuthenticated ? 'DASHBOARD' : 'LOG IN'}
                      </Link>
                    </li>
                    <li>
                      <Link
                        to={isAuthenticated ? '/app/arena' : '/register'}
                        className="inline-block text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors uppercase"
                      >
                        {isAuthenticated ? 'PLAY NOW' : 'CREATE ACCOUNT'}
                      </Link>
                    </li>
                  </ul>
                </div>

                {/* Social Media Column (from user-provided links) */}
                <div>
                  <h3 className="text-[12px] font-medium text-[#8C8C91] mb-3.5 tracking-[0.01em]">
                    Social Media
                  </h3>
                  <ul className="space-y-1.5" style={{ fontFamily: CONDENSED_FONT }}>
                    {SOCIAL_LINKS.map((item) => (
                      <li key={item.label}>
                        <a
                          href={item.href}
                          target={item.external ? '_blank' : undefined}
                          rel={item.external ? 'noopener noreferrer' : undefined}
                          className="group inline-flex items-center gap-1 text-[19px] sm:text-[21px] leading-[1.18] tracking-[0.015em] text-[#D4D4D8] hover:text-[#FFFFFF] transition-colors uppercase"
                        >
                          <span>{item.label}</span>
                          {item.external ? (
                            <ArrowUpRight className="h-3.5 w-3.5 opacity-0 -translate-x-0.5 translate-y-0.5 group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 transition-all text-[#FFFFFF]" />
                          ) : (
                            <Mail className="h-3 w-3 opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-[#FFFFFF]" />
                          )}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* MIDDLE COPYRIGHT STRIP with Blueprint Corner Markers */}
          <div className="relative border-y border-white/12">
            {/* 4 crisp white corner intersection squares */}
            <span className="pointer-events-none hidden sm:block absolute -top-[2.5px] left-[25.5px] lg:left-[37.5px] h-[5px] w-[5px] bg-white" />
            <span className="pointer-events-none hidden sm:block absolute -top-[2.5px] right-[25.5px] lg:right-[37.5px] h-[5px] w-[5px] bg-white" />
            <span className="pointer-events-none hidden sm:block absolute -bottom-[2.5px] left-[25.5px] lg:left-[37.5px] h-[5px] w-[5px] bg-white" />
            <span className="pointer-events-none hidden sm:block absolute -bottom-[2.5px] right-[25.5px] lg:right-[37.5px] h-[5px] w-[5px] bg-white" />

            <div className="px-6 sm:px-14 lg:px-20 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[12px] text-[#9A9AA0]">
              <span>
                © {new Date().getFullYear()} Designed &amp; Developed by{' '}
                <a
                  href="https://github.com/Suman0x"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#D4D4D8] underline underline-offset-4 decoration-white/35 hover:text-[#FFFFFF] hover:decoration-white transition-colors"
                >
                  Suman Bera
                </a>
              </span>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <Link
                  to="/terms"
                  className="text-[#D4D4D8] underline underline-offset-4 decoration-white/35 hover:text-[#FFFFFF] hover:decoration-white transition-colors"
                >
                  Terms
                </Link>
                <Link
                  to="/privacy"
                  className="text-[#D4D4D8] underline underline-offset-4 decoration-white/35 hover:text-[#FFFFFF] hover:decoration-white transition-colors"
                >
                  Privacy
                </Link>
                <Link
                  to="/refunds"
                  className="text-[#D4D4D8] underline underline-offset-4 decoration-white/35 hover:text-[#FFFFFF] hover:decoration-white transition-colors"
                >
                  Refunds
                </Link>
                <Link
                  to="/contact"
                  className="text-[#D4D4D8] underline underline-offset-4 decoration-white/35 hover:text-[#FFFFFF] hover:decoration-white transition-colors"
                >
                  Contact
                </Link>
              </div>
            </div>
          </div>

          {/* BOTTOM MONUMENTAL WORDMARK: DOOMBOT© with Diagonal Charcoal/Orange Split */}
          <div className="relative pt-4 sm:pt-6 px-3 sm:px-10 lg:px-14 leading-none select-none overflow-hidden">
            <svg
              viewBox="0 0 1200 218"
              className="w-full h-auto block"
              role="img"
              aria-label="DOOMBOT"
            >
              <defs>
                {/* Left-to-right metallic silver -> dark charcoal gradient matching reference */}
                <linearGradient id="doombotWordmarkMetal" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#D4D4D8" />
                  <stop offset="18%" stopColor="#8E8E93" />
                  <stop offset="45%" stopColor="#4A4A4F" />
                  <stop offset="100%" stopColor="#38383C" />
                </linearGradient>

                {/* Diagonal slice: pure white bottom-right wedge against monochrome charcoal */}
                <clipPath id="doombotWhiteSlice">
                  <polygon points="88,218 1200,32 1200,218" />
                </clipPath>
              </defs>

              {/* Base Metallic Charcoal Layer */}
              <g fill="url(#doombotWordmarkMetal)">
                <text
                  x="505"
                  y="214"
                  textAnchor="middle"
                  fontFamily={CONDENSED_FONT}
                  fontWeight="400"
                  fontSize="248"
                  letterSpacing="-4"
                  textLength="965"
                  lengthAdjust="spacingAndGlyphs"
                >
                  DOOMBOT
                </text>
                {/* Oversized Geometric © Emblem */}
                <g transform="translate(1092, 122)">
                  <circle cx="0" cy="0" r="88" fill="none" stroke="url(#doombotWordmarkMetal)" strokeWidth="26" />
                  <text
                    x="0"
                    y="38"
                    textAnchor="middle"
                    fontFamily={CONDENSED_FONT}
                    fontWeight="400"
                    fontSize="120"
                  >
                    C
                  </text>
                </g>
              </g>

              {/* Diagonal Crisp White Layer */}
              <g clipPath="url(#doombotWhiteSlice)" fill="#FFFFFF">
                <text
                  x="505"
                  y="214"
                  textAnchor="middle"
                  fontFamily={CONDENSED_FONT}
                  fontWeight="400"
                  fontSize="248"
                  letterSpacing="-4"
                  textLength="965"
                  lengthAdjust="spacingAndGlyphs"
                >
                  DOOMBOT
                </text>
                <g transform="translate(1092, 122)">
                  <circle cx="0" cy="0" r="88" fill="none" stroke="#FFFFFF" strokeWidth="26" />
                  <text
                    x="0"
                    y="38"
                    textAnchor="middle"
                    fontFamily={CONDENSED_FONT}
                    fontWeight="400"
                    fontSize="120"
                  >
                    C
                  </text>
                </g>
              </g>
            </svg>
          </div>
        </div>
      </div>

      {/* Privacy Policy Modal */}
      <AnimatePresence>
        {privacyOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setPrivacyOpen(false)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl bg-[#181818] border border-white/15 text-[#F5F5F7] p-6 space-y-4 shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label="Privacy Policy"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="font-display text-base font-semibold tracking-tight">Privacy Policy</h2>
                <button
                  type="button"
                  onClick={() => setPrivacyOpen(false)}
                  className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#A1A1AA] hover:text-white cursor-pointer transition-colors"
                  aria-label="Close Privacy Policy"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs leading-relaxed text-[#B2B2B5]">
                <p>
                  <strong className="text-[#F5F5F7]">Account &amp; Robot Data:</strong> DoomBot stores your
                  account credentials (hashed), profile details, saved robot blueprints, Blockly AI programs,
                  and match history to power the Workshop, Studio, and Multiplayer Arena.
                </p>
                <p>
                  <strong className="text-[#F5F5F7]">Local Storage:</strong> Session tokens, theme preferences,
                  and audio/graphics settings are stored in your browser so your workspace stays configured
                  between visits.
                </p>
                <p>
                  <strong className="text-[#F5F5F7]">Multiplayer &amp; AI Tools:</strong> Real-time match inputs
                  are relayed through our authoritative game servers. Prompts sent to the AI Robot Builder are
                  processed solely to generate robot blueprints and are not sold to third parties.
                </p>
                <p>
                  <strong className="text-[#F5F5F7]">Contact:</strong> For data removal or privacy questions,
                  email{' '}
                  <a
                    href="mailto:oneaboveall00100@gmail.com"
                    className="text-[#FFFFFF] underline underline-offset-2 hover:opacity-80"
                  >
                    oneaboveall00100@gmail.com
                  </a>
                  .
                </p>
              </div>

              <div className="flex justify-end pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setPrivacyOpen(false)}
                  className="h-9 px-5 rounded-full bg-white text-[#09090B] text-xs font-semibold hover:brightness-95 cursor-pointer transition-all"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </footer>
  );
};
