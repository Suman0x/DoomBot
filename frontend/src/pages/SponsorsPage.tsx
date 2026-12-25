import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowUpRight, Check, Copy, Mail, Moon, Sun } from 'lucide-react';
import { DoomBotEmblem } from '../components/DoomBotWordmark';
import { AddSponsorSlot, SponsorCard } from '../components/SponsorCard';
import { SPONSOR_PARTNERS, SponsorTier } from '../data/sponsors';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';

type TierFilter = 'All' | SponsorTier;

const CONTACT_EMAIL = 'oneaboveall00100@gmail.com';

export const SponsorsPage: React.FC = () => {
  const { theme, toggleTheme } = useUiStore();
  const { user, token } = useAuthStore();
  const isSignedIn = Boolean(user || token);
  const homePath = isSignedIn ? '/app/overview' : '/';
  const homeLabel = isSignedIn ? 'Dashboard' : 'Home';
  const explorePath = isSignedIn ? '/app/explore' : '/explore';
  const [activeTier, setActiveTier] = useState<TierFilter>('All');
  const [emailCopied, setEmailCopied] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const tierFilters = useMemo<TierFilter[]>(() => {
    const present = Array.from(new Set(SPONSOR_PARTNERS.map((s) => s.tier)));
    return ['All', ...present];
  }, []);

  const visibleSponsors = useMemo(() => {
    if (activeTier === 'All') return SPONSOR_PARTNERS;
    return SPONSOR_PARTNERS.filter((s) => s.tier === activeTier);
  }, [activeTier]);

  const counts = useMemo(() => {
    const map: Record<TierFilter, number> = {
      All: SPONSOR_PARTNERS.length,
      Premier: 0,
      Technology: 0,
      Community: 0,
    };
    for (const s of SPONSOR_PARTNERS) map[s.tier] += 1;
    return map;
  }, []);

  const handleCopyEmail = () => {
    if (!navigator?.clipboard) return;
    navigator.clipboard.writeText(CONTACT_EMAIL).catch(() => {});
    setEmailCopied(true);
    window.setTimeout(() => setEmailCopied(false), 1800);
  };

  return (
    <div className="min-h-screen app-canvas text-[var(--text-primary)] flex flex-col">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to={homePath}
              className="group inline-flex items-center gap-2 text-[var(--text-primary)] hover:opacity-85 transition-opacity shrink-0"
              aria-label={`DoomBot ${homeLabel}`}
            >
              <DoomBotEmblem className="h-6 w-6" />
              <span className="font-display font-bold text-sm tracking-tight hidden sm:inline">
                DoomBot
              </span>
            </Link>
            <span className="h-4 w-px bg-[var(--border-strong)] shrink-0" />
            <Link
              to={homePath}
              className="group inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors truncate"
            >
              <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
              <span>Back to {homeLabel}</span>
            </Link>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="h-9 w-9 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </motion.button>
            <Link
              to={explorePath}
              className="h-9 px-4 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center transition-colors"
            >
              Explore
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl mx-auto w-full px-5 sm:px-8 pt-10 sm:pt-12 pb-16 space-y-8">
        {/* Clean Hero Header (kept minimal per request) */}
        <motion.section
          initial={{ opacity: 1, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-6"
        >
          <div className="space-y-2">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-[var(--text-primary)]">
              Sponsored Partners
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Brands backing DoomBot.
            </p>
          </div>

          {/* Tier Filter Pills with Shared layoutId Indicator */}
          <div className="flex flex-wrap items-center pt-2 border-t border-[var(--border-subtle)]">
            <div
              role="tablist"
              aria-label="Filter partners by tier"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)]"
            >
              {tierFilters.map((tier) => {
                const active = activeTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTier(tier)}
                    className={`relative h-8 px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? 'text-[var(--pill-active-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="partnerTierPill"
                        transition={{ type: 'spring', stiffness: 480, damping: 35 }}
                        className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)]"
                      />
                    )}
                    <span
                      className={`relative z-10 h-1.5 w-1.5 rounded-full ${
                        tier === 'Premier'
                          ? 'bg-amber-400'
                          : tier === 'Technology'
                          ? 'bg-sky-400'
                          : tier === 'Community'
                          ? 'bg-emerald-400'
                          : active
                          ? 'bg-[var(--pill-active-fg)]/70'
                          : 'bg-[var(--text-secondary)]/50'
                      }`}
                    />
                    <span className="relative z-10">{tier}</span>
                    <span
                      className={`relative z-10 font-mono-tech text-[10px] tabular-nums ${
                        active ? 'opacity-70' : 'opacity-55'
                      }`}
                    >
                      {counts[tier]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.section>

        {/* Active Sponsor Cards + Single Plus Slot */}
        <section aria-label="Active sponsors" className="space-y-4">
          <AnimatePresence mode="popLayout">
            {visibleSponsors.map((sponsor, idx) => (
              <SponsorCard key={sponsor.id} sponsor={sponsor} index={idx} />
            ))}
          </AnimatePresence>

          <AddSponsorSlot index={visibleSponsors.length} disabled />
        </section>

        {/* High-Contrast Inverted "Partner with us" Callout */}
        <motion.section
          initial={{ opacity: 1, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-2xl bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] px-6 py-5 sm:px-7 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_22px_50px_-24px_rgba(0,0,0,0.55)]"
        >
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">
              Partner with us
            </h2>
            <p className="text-xs opacity-70 mt-0.5">Tournaments, tools &amp; STEM.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={handleCopyEmail}
              className="h-9 px-4 rounded-full border border-[var(--pill-active-fg)]/22 hover:bg-[var(--pill-active-fg)]/8 text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <AnimatePresence mode="wait" initial={false}>
                {emailCopied ? (
                  <motion.span
                    key="email-copied"
                    initial={{ opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.88 }}
                    className="inline-flex items-center gap-1.5"
                  >
                    <Check className="h-3.5 w-3.5" /> Copied
                  </motion.span>
                ) : (
                  <motion.span
                    key="email-copy"
                    initial={{ opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.88 }}
                    className="inline-flex items-center gap-1.5"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Email
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>

            <motion.a
              href={`mailto:${CONTACT_EMAIL}?subject=DoomBot%20Sponsorship%20Inquiry`}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30 }}
              className="group h-9 px-5 rounded-full bg-sky-400 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-sky-300 transition-colors shadow-[0_8px_24px_-10px_rgba(56,189,248,0.6)]"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Contact</span>
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </motion.a>
          </div>
        </motion.section>
      </main>

      {/* Compact Footer Strip */}
      <footer className="border-t border-[var(--border-subtle)]">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
          <span>© {new Date().getFullYear()} DoomBot. All rights reserved.</span>
          <div className="flex items-center gap-5">
            <Link to={homePath} className="hover:text-[var(--text-primary)] transition-colors">
              {homeLabel}
            </Link>
            <Link to={explorePath} className="hover:text-[var(--text-primary)] transition-colors">
              Explore
            </Link>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="hover:text-[var(--text-primary)] transition-colors"
            >
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
