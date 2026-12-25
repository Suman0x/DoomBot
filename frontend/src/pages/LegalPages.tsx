import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowUpRight, Check, Copy, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { DoomBotEmblem } from '../components/DoomBotWordmark';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';

const CONTACT_EMAIL = 'oneaboveall00100@gmail.com';
const LAST_UPDATED = 'December 25, 2026';

const LEGAL_NAV = [
  { to: '/terms', label: 'Terms' },
  { to: '/privacy', label: 'Privacy' },
  { to: '/refunds', label: 'Refunds' },
  { to: '/contact', label: 'Contact' },
] as const;

interface LegalSection {
  id: string;
  heading: string;
  content: React.ReactNode;
}

interface LegalLayoutProps {
  activePath: '/terms' | '/privacy' | '/refunds' | '/contact';
  eyebrow: string;
  title: string;
  summary: string;
  sections?: LegalSection[];
  children?: React.ReactNode;
}

const LegalLayout: React.FC<LegalLayoutProps> = ({
  activePath,
  eyebrow,
  title,
  summary,
  sections,
  children,
}) => {
  const { theme, toggleTheme } = useUiStore();
  const { user, token } = useAuthStore();
  const isSignedIn = Boolean(user || token);
  const homePath = isSignedIn ? '/app/overview' : '/';
  const homeLabel = isSignedIn ? 'Dashboard' : 'Home';

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activePath]);

  return (
    <div className="min-h-screen app-canvas text-zinc-950 dark:text-white flex flex-col">
      {/* Minimal Monochrome Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-zinc-800 bg-[var(--bg-main)]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to={homePath}
              className="inline-flex items-center gap-2 text-zinc-950 dark:text-white hover:opacity-80 transition-opacity shrink-0"
              aria-label={`DoomBot ${homeLabel}`}
            >
              <DoomBotEmblem className="h-6 w-6" />
              <span className="font-display font-bold text-sm tracking-tight hidden sm:inline">
                DoomBot
              </span>
            </Link>
            <span className="h-4 w-px bg-zinc-300 dark:bg-zinc-700 shrink-0" />
            <Link
              to={homePath}
              className="group inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors truncate"
            >
              <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
              <span>Back to {homeLabel}</span>
            </Link>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <nav aria-label="Legal navigation" className="hidden md:flex items-center gap-1 p-1 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              {LEGAL_NAV.map((item) => {
                const active = activePath === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`h-7 px-3 rounded-full text-xs font-medium inline-flex items-center transition-colors ${
                      active
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="h-9 w-9 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-400 dark:hover:border-zinc-600 flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl mx-auto w-full px-5 sm:px-8 pt-10 sm:pt-14 pb-20 space-y-10">
        {/* Hero */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-4 border-b border-zinc-200 dark:border-zinc-800 pb-8"
        >
          <div className="inline-flex items-center gap-2 text-[11px] font-mono-tech uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5 text-zinc-950 dark:text-white" />
            <span>{eyebrow}</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {title}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
            {summary}
          </p>
          <p className="text-xs font-mono-tech text-zinc-400 dark:text-zinc-500">
            Last updated: {LAST_UPDATED}
          </p>

          {/* Mobile Legal Tabs */}
          <div className="flex md:hidden flex-wrap gap-1.5 pt-2">
            {LEGAL_NAV.map((item) => {
              const active = activePath === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`h-8 px-3.5 rounded-full text-xs font-medium inline-flex items-center border transition-colors ${
                    active
                      ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-zinc-950 dark:border-white'
                      : 'border-zinc-300 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </motion.section>

        {sections ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Sticky Table of Contents */}
            <aside className="hidden lg:block lg:col-span-3 sticky top-24 space-y-2">
              <p className="text-[11px] font-mono-tech uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-3">
                On this page
              </p>
              <ul className="space-y-1.5">
                {sections.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors leading-snug block py-0.5"
                    >
                      {s.heading}
                    </a>
                  </li>
                ))}
              </ul>
            </aside>

            {/* Policy Body */}
            <article className="lg:col-span-9 space-y-8">
              {sections.map((s, idx) => (
                <motion.section
                  key={s.id}
                  id={s.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: Math.min(idx * 0.03, 0.2) }}
                  className="scroll-mt-24 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 sm:p-7 space-y-3"
                >
                  <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
                    {s.heading}
                  </h2>
                  <div className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 space-y-3">
                    {s.content}
                  </div>
                </motion.section>
              ))}
            </article>
          </div>
        ) : (
          children
        )}
      </main>

      {/* Compact Monochrome Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
          <span>© {new Date().getFullYear()} DoomBot. All rights reserved.</span>
          <div className="flex flex-wrap items-center gap-5">
            {LEGAL_NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`hover:text-zinc-950 dark:hover:text-white transition-colors ${
                  activePath === item.to ? 'text-zinc-950 dark:text-white font-medium' : ''
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
};

export const TermsPage: React.FC = () => (
  <LegalLayout
    activePath="/terms"
    eyebrow="DoomBot Legal"
    title="Terms of Service"
    summary="DoomBot (doombot.in) is a free, community-supported 3D robotics platform. By creating an account or using the service, you agree to these terms."
    sections={[
      {
        id: 'acceptance',
        heading: '1. Acceptance of Terms',
        content: (
          <p>
            DoomBot is a free online 3D robotics design, visual programming, and multiplayer battle platform operated by Suman Bera. By accessing doombot.in or creating an account, you agree to these Terms of Service and all applicable laws.
          </p>
        ),
      },
      {
        id: 'accounts',
        heading: '2. Accounts & Security',
        content: (
          <>
            <p>
              You are responsible for keeping your login credentials confidential and for all activity under your account. Please provide accurate account details and let us know promptly if you suspect unauthorized access.
            </p>
            <p>
              We may suspend or terminate accounts that violate fair-play rules, exploit bugs, abuse API rate limits, impersonate others, or publish harmful or unlawful content.
            </p>
          </>
        ),
      },
      {
        id: 'content',
        heading: '3. User Designs, Remixes & Community Content',
        content: (
          <>
            <p>
              You retain ownership of the robot designs, names, and Blockly programs you create. When you publish a blueprint to Explore, you grant DoomBot and other users a non-exclusive, worldwide, royalty-free license to display, like, inspect, and remix that design inside the platform.
            </p>
            <p>
              We may remove published blueprints or profile content that violates these terms or infringes someone else&apos;s rights.
            </p>
          </>
        ),
      },
      {
        id: 'fair-play',
        heading: '4. Fair Play & Acceptable Use',
        content: (
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Do not use automated cheats, bots, scripts, or exploits to manipulate matches, XP, or ELO rankings.</li>
            <li>Do not attempt to disrupt, overload, scrape, or reverse-engineer DoomBot servers, APIs, or multiplayer rooms.</li>
            <li>Do not harass, threaten, or impersonate other engineers in usernames, bios, or robot descriptions.</li>
          </ul>
        ),
      },
      {
        id: 'support',
        heading: '5. Free Access & Voluntary Support',
        content: (
          <>
            <p>
              All core DoomBot features — including the 3D Workshop, Blockly Programming Studio, AI tools, Explore, and multiplayer Battle Arena — are <strong>free to use</strong>. DoomBot does not charge recurring subscriptions or require a paid pass.
            </p>
            <p>
              Optional one-time <strong>Support DoomBot</strong> contributions and sponsorships are processed securely via <strong>Razorpay</strong> in INR. Voluntary contributions help fund hosting and development and do not create a subscription or auto-renewal. See our{' '}
              <Link to="/refunds" className="text-zinc-950 dark:text-white underline underline-offset-4">
                Refund Policy
              </Link>{' '}
              for details on duplicate or failed charges.
            </p>
          </>
        ),
      },
      {
        id: 'ai-tools',
        heading: '6. AI-Assisted Features',
        content: (
          <p>
            DoomBot includes optional AI engineering helpers that suggest robot builds and Blockly logic. Suggestions are generated automatically and may occasionally be imperfect or unbalanced — please review any recommended build before applying it or entering a match.
          </p>
        ),
      },
      {
        id: 'liability',
        heading: '7. Availability & Limitation of Liability',
        content: (
          <p>
            DoomBot is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis. While we aim to keep the platform reliable, we do not guarantee uninterrupted uptime, permanent retention of match history, or error-free gameplay. To the maximum extent permitted by law, DoomBot and its operator are not liable for indirect, incidental, or consequential damages arising from your use of the service.
          </p>
        ),
      },
      {
        id: 'contact',
        heading: '8. Updates & Contact',
        content: (
          <p>
            We may revise these Terms of Service as DoomBot evolves. Continued use of the platform after an update takes effect means you accept the revised terms. For questions, contact{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-zinc-950 dark:text-white underline underline-offset-4">
              {CONTACT_EMAIL}
            </a>.
          </p>
        ),
      },
    ]}
  />
);

export const PrivacyPage: React.FC = () => (
  <LegalLayout
    activePath="/privacy"
    eyebrow="DoomBot Legal"
    title="Privacy Policy"
    summary="We respect your privacy and collect only the data required to run your DoomBot hangar, multiplayer battles, AI tools, and Razorpay billing securely."
    sections={[
      {
        id: 'data-collected',
        heading: '1. Information We Collect',
        content: (
          <ul className="list-disc pl-5 space-y-1.5">
            <li><strong>Account data:</strong> Username, email address, securely hashed password (PBKDF2-SHA256), and optional Google OAuth identifier.</li>
            <li><strong>Gameplay data:</strong> Robot designs, Blockly programs, battle results, XP, ELO rankings, and achievements.</li>
            <li><strong>Billing metadata:</strong> Razorpay order ID, payment ID, subscription ID, amount, status, and optional supporter note. We <strong>never</strong> receive or store your credit/debit card numbers, CVV, or bank credentials.</li>
            <li><strong>Technical logs:</strong> Basic request metadata used for security, rate limiting, and debugging.</li>
          </ul>
        ),
      },
      {
        id: 'how-used',
        heading: '2. How We Use Your Data',
        content: (
          <p>
            Your information is used strictly to authenticate your account, save and share robot builds, run real-time multiplayer matches, power the AI assistant &amp; studio block generator, verify voluntary Razorpay contributions, and prevent abuse. We do not sell your personal information to third parties.
          </p>
        ),
      },
      {
        id: 'third-parties',
        heading: '3. Third-Party Services',
        content: (
          <ul className="list-disc pl-5 space-y-1.5">
            <li><strong>Cloudflare Pages &amp; Workers:</strong> Hosting, CDN, serverless API, and real-time Durable Objects multiplayer.</li>
            <li><strong>MongoDB Atlas:</strong> Primary encrypted database storage.</li>
            <li><strong>Razorpay:</strong> Payment processing, subscriptions, and webhook verification.</li>
            <li><strong>Google OAuth:</strong> Optional Sign-In authentication.</li>
            <li><strong>Gemini / OpenAI APIs:</strong> Used only when you invoke the AI assistant, NL-to-blocks, or match analysis tools.</li>
          </ul>
        ),
      },
      {
        id: 'storage',
        heading: '4. Local Storage & Security',
        content: (
          <p>
            Your browser stores your authentication token (<code className="font-mono-tech text-xs">doombot_token</code>) and UI preferences (theme, audio, graphics settings) in localStorage. All API traffic uses HTTPS, and payment callbacks/webhooks are verified with HMAC-SHA256 signatures.
          </p>
        ),
      },
      {
        id: 'deletion',
        heading: '5. Your Rights & Data Deletion',
        content: (
          <p>
            You may request a copy of your account data or permanent deletion of your account at any time by emailing{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-zinc-950 dark:text-white underline underline-offset-4">
              {CONTACT_EMAIL}
            </a>{' '}
            from your registered email address. Minimal payment records may be retained as required for tax and accounting compliance.
          </p>
        ),
      },
    ]}
  />
);

export const RefundsPage: React.FC = () => (
  <LegalLayout
    activePath="/refunds"
    eyebrow="Support & Contributions Policy"
    title="Refund Policy"
    summary="DoomBot is free to play with no recurring subscriptions. Here is how refunds work for voluntary one-time Razorpay support contributions."
    sections={[
      {
        id: 'no-subscriptions',
        heading: '1. No Recurring Subscriptions',
        content: (
          <p>
            DoomBot does not offer paid monthly plans, yearly plans, or recurring subscriptions. Voluntary one-time contributions made on{' '}
            <Link to="/support" className="text-zinc-950 dark:text-white underline underline-offset-4">
              /support
            </Link>{' '}
            do not renew automatically.
          </p>
        ),
      },
      {
        id: 'eligibility',
        heading: '2. Refund Eligibility',
        content: (
          <ul className="list-disc pl-5 space-y-1.5">
            <li><strong>Duplicate or failed charges:</strong> If you were charged more than once or charged due to a technical billing error, you are eligible for a 100% refund.</li>
            <li><strong>Voluntary Support Contributions:</strong> One-time &ldquo;Support DoomBot&rdquo; contributions and sponsorships are generally non-refundable unless caused by an accidental duplicate charge or technical billing error.</li>
          </ul>
        ),
      },
      {
        id: 'processing',
        heading: '3. How to Request a Refund',
        content: (
          <>
            <p>
              Email{' '}
              <a href={`mailto:${CONTACT_EMAIL}?subject=DoomBot%20Refund%20Request`} className="text-zinc-950 dark:text-white underline underline-offset-4">
                {CONTACT_EMAIL}
              </a>{' '}
              with your registered email address, Razorpay Order ID or Payment ID (found in Payment History on{' '}
              <Link to="/support" className="text-zinc-950 dark:text-white underline underline-offset-4">
                /support
              </Link>
              ), and a brief reason for your request.
            </p>
            <p>
              Approved refunds are issued back to your original payment method via Razorpay within <strong>5–7 business days</strong> depending on your bank or card issuer.
            </p>
          </>
        ),
      },
    ]}
  />
);

export const ContactPage: React.FC = () => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(CONTACT_EMAIL).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <LegalLayout
      activePath="/contact"
      eyebrow="Support & Inquiries"
      title="Contact Us"
      summary="Have a question about DoomBot, billing, refunds, bug reports, or sponsorships? Reach out directly and we'll reply as soon as possible."
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Direct Email Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 p-7 sm:p-8 flex flex-col justify-between gap-8"
        >
          <div className="space-y-2">
            <span className="text-[11px] font-mono-tech uppercase tracking-wider opacity-60">
              Primary Support Email
            </span>
            <h2 className="font-display text-2xl font-semibold tracking-tight break-all">
              {CONTACT_EMAIL}
            </h2>
            <p className="text-xs opacity-70 leading-relaxed pt-1">
              Typical response time: within 24–48 hours. Include your username or Razorpay Order ID for faster billing help.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={`mailto:${CONTACT_EMAIL}?subject=DoomBot%20Support`}
              className="group h-10 px-5 rounded-full bg-white text-zinc-950 dark:bg-zinc-950 dark:text-white text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Send Email</span>
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>

            <button
              type="button"
              onClick={handleCopy}
              className="h-10 px-4 rounded-full border border-white/25 dark:border-zinc-950/25 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/10 dark:hover:bg-zinc-950/10 transition-colors"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </motion.div>

        {/* Billing & Community Info Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06 }}
          className="rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-7 sm:p-8 flex flex-col justify-between gap-6"
        >
          <div className="space-y-4">
            <div>
              <span className="text-[11px] font-mono-tech uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Operator
              </span>
              <p className="text-sm font-semibold text-zinc-950 dark:text-white mt-0.5">
                DoomBot · Suman Bera
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Web Platform: https://doombot.in (India)
              </p>
            </div>

            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
              <p className="font-semibold text-zinc-950 dark:text-white">Common Topics</p>
              <ul className="space-y-1.5">
                <li>• Support contribution receipts or payment errors</li>
                <li>• Refund requests for duplicate/failed charges</li>
                <li>• Bug reports &amp; multiplayer connection issues</li>
                <li>• Event sponsorships &amp; partnerships</li>
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/refunds"
              className="h-8 px-3.5 rounded-full border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-950 dark:hover:border-white inline-flex items-center transition-colors"
            >
              Refund Policy
            </Link>
            <Link
              to="/partners"
              className="h-8 px-3.5 rounded-full border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-950 dark:hover:border-white inline-flex items-center transition-colors"
            >
              Partners
            </Link>
          </div>
        </motion.div>
      </div>
    </LegalLayout>
  );
};
