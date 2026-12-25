import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Copy, ExternalLink, Plus } from 'lucide-react';
import { DoomBotEmblem } from './DoomBotWordmark';
import type { SponsorPartner } from '../data/sponsors';

interface SponsorCardProps {
  sponsor: SponsorPartner;
  index?: number;
}

const PartnerLogoMark: React.FC<{
  mark?: SponsorPartner['logoMark'];
  name: string;
  inverted?: boolean;
}> = ({ mark, name, inverted = false }) => {
  if (mark === 'doombot') {
    return (
      <div className="flex items-center gap-3 select-none">
        <DoomBotEmblem
          inverted={inverted}
          className="h-10 w-10 shrink-0 transition-transform duration-300 group-hover:rotate-[-6deg]"
        />
        <div className="leading-none">
          <div
            className={`font-display font-bold text-[19px] tracking-[0.04em] ${
              inverted ? 'text-[var(--pill-active-fg)]' : 'text-[var(--text-primary)]'
            }`}
          >
            DOOMBOT
          </div>
          <div
            className={`font-mono-tech text-[10px] tracking-[0.2em] mt-0.5 uppercase ${
              inverted ? 'text-[var(--pill-active-fg)]/60' : 'text-[var(--text-secondary)]'
            }`}
          >
            Robotics
          </div>
        </div>
      </div>
    );
  }

  return (
    <span className="font-display font-bold text-lg tracking-tight select-none text-center">
      {name}
    </span>
  );
};

export const SponsorCard: React.FC<SponsorCardProps> = ({ sponsor, index = 0 }) => {
  const cardRef = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const isFeatured = Boolean(sponsor.featured);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const handleCopyLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!navigator?.clipboard) return;
    navigator.clipboard.writeText(sponsor.websiteUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const hasDrawer = Boolean(sponsor.highlights && sponsor.highlights.length > 0);

  return (
    <motion.article
      ref={cardRef}
      layout
      initial={{ opacity: 1, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{
        duration: 0.18,
        delay: Math.min(index * 0.03, 0.12),
        ease: [0.22, 1, 0.36, 1],
      }}
      onMouseMove={handleMouseMove}
      onClick={() => hasDrawer && setExpanded((prev) => !prev)}
      style={
        {
          '--mx': '50%',
          '--my': '50%',
        } as Record<string, string>
      }
      className={`group relative rounded-2xl overflow-hidden transition-all duration-300 ease-out hover:-translate-y-0.5 ${
        hasDrawer ? 'cursor-pointer' : ''
      } ${
        isFeatured
          ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] border border-transparent shadow-[0_22px_50px_-24px_rgba(0,0,0,0.65)]'
          : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] surface-elevated'
      }`}
    >
      {/* Traveling hairline border beam on hover (GPU conic rotation masked to 1px border) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 overflow-hidden"
        style={{
          padding: '1.5px',
          WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        }}
      >
        <div
          className="partner-beam-rotor absolute top-1/2 left-1/2 w-[160%] aspect-square"
          style={{
            background: isFeatured
              ? 'conic-gradient(from 0deg, transparent 0deg, transparent 275deg, rgba(251,191,36,0.75) 315deg, transparent 350deg)'
              : sponsor.tier === 'Technology'
              ? 'conic-gradient(from 0deg, transparent 0deg, transparent 275deg, rgba(56,189,248,0.75) 315deg, transparent 350deg)'
              : sponsor.tier === 'Community'
              ? 'conic-gradient(from 0deg, transparent 0deg, transparent 275deg, rgba(52,211,153,0.75) 315deg, transparent 350deg)'
              : 'conic-gradient(from 0deg, transparent 0deg, transparent 275deg, var(--text-primary) 315deg, transparent 350deg)',
          }}
        />
      </div>

      {/* Stronger cursor-following spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{
          background: isFeatured
            ? 'radial-gradient(480px circle at var(--mx) var(--my), rgba(15, 23, 42, 0.08), transparent 60%)'
            : 'radial-gradient(480px circle at var(--mx) var(--my), rgba(255, 255, 255, 0.095), transparent 60%)',
        }}
      />

      {/* Horizontal Content Row */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-center gap-5 md:gap-7 p-5 sm:p-6">
        {/* Crafted Logo Showcase Tile with subtle dot grid + sheen sweep */}
        <div
          className={`relative w-full md:w-[236px] lg:w-[258px] h-[112px] shrink-0 rounded-xl border flex items-center justify-center px-5 overflow-hidden transition-colors duration-300 ${
            isFeatured
              ? 'bg-[var(--pill-active-fg)]/[0.045] border-[var(--pill-active-fg)]/12 group-hover:border-[var(--pill-active-fg)]/25'
              : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] group-hover:border-[var(--border-strong)]'
          }`}
        >
          {/* Subtle architectural dot grid texture */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 partner-dot-grid opacity-[0.08] ${
              isFeatured ? 'text-[var(--pill-active-fg)]' : 'text-[var(--text-primary)]'
            }`}
          />

          {/* Diagonal sheen sweep on hover */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -left-full w-2/3 skew-x-[-20deg] transition-transform duration-700 ease-out group-hover:translate-x-[320%]"
            style={{
              background: isFeatured
                ? 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)'
                : 'linear-gradient(90deg, transparent, rgba(255,255,255,0.09), transparent)',
            }}
          />

          <div className="relative z-10 transition-transform duration-300 ease-out group-hover:scale-[1.05]">
            {sponsor.logoUrl ? (
              <img
                src={sponsor.logoUrl}
                alt={`${sponsor.name} logo`}
                className="max-h-12 max-w-[180px] w-auto object-contain"
                loading="lazy"
              />
            ) : (
              <PartnerLogoMark mark={sponsor.logoMark} name={sponsor.name} inverted={isFeatured} />
            )}
          </div>
        </div>

        {/* Brand Details */}
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-xl sm:text-[22px] font-semibold tracking-tight">
              {sponsor.name}
            </h2>
            <span
              className={`h-5 px-2.5 rounded-full font-mono-tech text-[10px] font-semibold uppercase tracking-wider inline-flex items-center ${
                isFeatured
                  ? 'bg-[var(--pill-active-fg)] text-[var(--pill-active-bg)]'
                  : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {sponsor.tier}
            </span>
          </div>

          <p
            className={`text-[13px] leading-relaxed ${
              isFeatured ? 'text-[var(--pill-active-fg)]/72' : 'text-[var(--text-secondary)]'
            }`}
          >
            {sponsor.tagline}
          </p>

          {sponsor.description && (
            <p
              className={`text-[13px] leading-relaxed max-w-2xl ${
                isFeatured ? 'text-[var(--pill-active-fg)]/68' : 'text-[var(--text-secondary)]'
              }`}
            >
              {sponsor.description}
            </p>
          )}
        </div>

        {/* Right Controls: Expand Details + Wipe-Hover Visit Website CTA */}
        <div
          className="shrink-0 flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-2.5 pt-1 md:pt-0"
          onClick={(e) => e.stopPropagation()}
        >
          <motion.a
            href={sponsor.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 30 }}
            className={`group/btn relative h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap overflow-hidden border transition-colors duration-200 ${
              isFeatured
                ? 'bg-[var(--pill-active-fg)] text-[var(--pill-active-bg)] border-transparent hover:opacity-92'
                : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-transparent'
            }`}
          >
            {!isFeatured && (
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-[var(--pill-active-bg)] origin-left scale-x-0 group-hover/btn:scale-x-100 transition-transform duration-300 ease-out"
              />
            )}
            <span
              className={`relative z-10 transition-colors duration-200 ${
                !isFeatured ? 'group-hover/btn:text-[var(--pill-active-fg)]' : ''
              }`}
            >
              {sponsor.ctaLabel || 'Visit Website'}
            </span>
            <ExternalLink
              className={`relative z-10 h-3.5 w-3.5 transition-all duration-200 ease-out group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 ${
                !isFeatured ? 'group-hover/btn:text-[var(--pill-active-fg)]' : ''
              }`}
            />
          </motion.a>

          {hasDrawer && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className={`inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
                isFeatured
                  ? 'text-[var(--pill-active-fg)]/65 hover:text-[var(--pill-active-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{expanded ? 'Close' : 'Details'}</span>
              <motion.span
                animate={{ rotate: expanded ? 180 : 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="inline-flex"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </motion.span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Partner Spotlight Drawer */}
      <AnimatePresence initial={false}>
        {expanded && hasDrawer && (
          <motion.div
            key="spotlight-drawer"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`relative z-10 px-5 sm:px-6 py-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                isFeatured
                  ? 'border-[var(--pill-active-fg)]/12 bg-[var(--pill-active-fg)]/[0.035]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60'
              }`}
            >
              <div className="flex flex-wrap gap-2 min-w-0">
                {sponsor.highlights?.map((item, i) => (
                  <motion.span
                    key={item}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04, duration: 0.2 }}
                    className={`h-7 px-3 rounded-lg text-[11px] font-medium inline-flex items-center border ${
                      isFeatured
                        ? 'bg-[var(--pill-active-fg)]/[0.06] border-[var(--pill-active-fg)]/15 text-[var(--pill-active-fg)]'
                        : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    {item}
                  </motion.span>
                ))}
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleCopyLink}
                className={`h-8 px-3.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer border transition-colors ${
                  isFeatured
                    ? 'border-[var(--pill-active-fg)]/20 text-[var(--pill-active-fg)] hover:bg-[var(--pill-active-fg)]/10'
                    : 'border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-panel)]'
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {copied ? (
                    <motion.span
                      key="copied"
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      className="inline-flex items-center gap-1.5"
                    >
                      <Check className="h-3.5 w-3.5" /> Link copied
                    </motion.span>
                  ) : (
                    <motion.span
                      key="copy"
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      className="inline-flex items-center gap-1.5"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy link
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
};

interface AddSponsorSlotProps {
  index?: number;
  disabled?: boolean;
  onClick?: () => void;
}

/** Minimal dashed card displaying only a plus icon (intentionally disabled for now). */
export const AddSponsorSlot: React.FC<AddSponsorSlotProps> = ({
  index = 0,
  disabled = true,
  onClick,
}) => {
  const slotRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = slotRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <motion.div
      ref={slotRef}
      initial={{ opacity: 1, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.18,
        delay: Math.min(index * 0.03, 0.12),
        ease: [0.22, 1, 0.36, 1],
      }}
      onMouseMove={handleMouseMove}
      onClick={disabled ? undefined : onClick}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label="Add sponsor or partner"
      style={
        {
          '--mx': '50%',
          '--my': '50%',
        } as Record<string, string>
      }
      className={`group relative rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)] h-[136px] flex items-center justify-center overflow-hidden transition-colors duration-300 ${
        disabled
          ? 'cursor-not-allowed hover:border-[var(--text-secondary)]'
          : 'cursor-pointer hover:border-[var(--text-primary)]/50'
      }`}
    >
      {/* Blueprint corner ticks */}
      <span className="pointer-events-none absolute top-3 left-3 h-2.5 w-2.5 border-t border-l border-[var(--border-strong)] group-hover:border-[var(--text-primary)]/60 transition-colors" />
      <span className="pointer-events-none absolute top-3 right-3 h-2.5 w-2.5 border-t border-r border-[var(--border-strong)] group-hover:border-[var(--text-primary)]/60 transition-colors" />
      <span className="pointer-events-none absolute bottom-3 left-3 h-2.5 w-2.5 border-b border-l border-[var(--border-strong)] group-hover:border-[var(--text-primary)]/60 transition-colors" />
      <span className="pointer-events-none absolute bottom-3 right-3 h-2.5 w-2.5 border-b border-r border-[var(--border-strong)] group-hover:border-[var(--text-primary)]/60 transition-colors" />

      {/* Subtle cursor-following glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 light:hidden"
        style={{
          background:
            'radial-gradient(360px circle at var(--mx) var(--my), rgba(255, 255, 255, 0.065), transparent 65%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none hidden light:block absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{
          background:
            'radial-gradient(360px circle at var(--mx) var(--my), rgba(15, 23, 42, 0.045), transparent 65%)',
        }}
      />

      {/* Centered Plus Icon */}
      <div className="relative z-10">
        <div className="h-12 w-12 rounded-2xl bg-[var(--bg-elevated)] border border-dashed border-[var(--border-strong)] group-hover:border-[var(--text-primary)]/45 flex items-center justify-center text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-all duration-300 group-hover:scale-105">
          <Plus className="h-5 w-5 transition-transform duration-300 group-hover:rotate-90" strokeWidth={1.8} />
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1.5 rounded-[18px] border border-dashed border-[var(--text-secondary)]/30 opacity-0 group-hover:opacity-100 group-hover:animate-pulse transition-opacity"
        />
      </div>
    </motion.div>
  );
};
