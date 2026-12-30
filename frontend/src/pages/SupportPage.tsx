import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useMotionValue, useSpring } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Coffee,
  Copy,
  Heart,
  Loader2,
  Mail,
  Moon,
  Server,
  ShieldCheck,
  Sparkles,
  Sun,
  Wrench,
} from 'lucide-react';
import { SUPPORT_MAX_AMOUNT_INR, SUPPORT_MIN_AMOUNT_INR } from '@doombot/shared';
import { DoomBotEmblem } from '../components/DoomBotWordmark';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { openRazorpayCheckout } from '../utils/razorpay';

const CONTACT_EMAIL = 'oneaboveall00100@gmail.com';
const PRESET_AMOUNTS = [49, 99, 199, 499] as const;

type PaymentState =
  | { kind: 'idle' }
  | {
      kind: 'success';
      amountInr: number;
      orderId: string;
      paymentId: string;
    }
  | {
      kind: 'error';
      message: string;
    };

const HATCH_STYLE_DARK = {
  backgroundImage:
    'repeating-linear-gradient(-45deg, rgba(245,158,11,0.38) 0px, rgba(245,158,11,0.38) 2px, transparent 2px, transparent 9px)',
};

const HATCH_STYLE_LIGHT = {
  backgroundImage:
    'repeating-linear-gradient(-45deg, rgba(217,119,6,0.28) 0px, rgba(217,119,6,0.28) 2px, transparent 2px, transparent 9px)',
};

const FUNDING_AREAS = [
  {
    num: '01',
    tag: 'INFRASTRUCTURE',
    title: 'Hosting & Servers',
    accent: '#38BDF8',
    description:
      'Keeps Cloudflare edge functions, MongoDB Atlas, and low-latency 1v1 multiplayer battle rooms running smoothly.',
  },
  {
    num: '02',
    tag: 'RELIABILITY',
    title: 'Maintenance & Fixes',
    accent: '#A78BFA',
    description:
      'Funds ongoing physics tuning, security hardening, bug fixes, and performance improvements across desktop and mobile.',
  },
  {
    num: '03',
    tag: 'ROADMAP',
    title: 'New Features',
    accent: '#F59E0B',
    description:
      'Supports development of new 3D robot parts, combat arenas, Blockly blocks, AI tools, and community tournaments.',
  },
] as const;

function getEnergyLevel(amount: number): { pct: number; tag: string; impact: string } {
  if (amount >= 499) {
    return {
      pct: Math.min(100, 92 + Math.round(((amount - 499) / 1000) * 8)),
      tag: 'OVERCHARGE',
      impact: 'Fuels new 3D weapons, shaders & arena updates.',
    };
  }
  if (amount >= 199) {
    return {
      pct: 70,
      tag: 'HIGH CELL',
      impact: 'Covers a week of multiplayer battle room hosting.',
    };
  }
  if (amount >= 99) {
    return {
      pct: 46,
      tag: 'POWERED',
      impact: 'Keeps the arena humming smoothly for days.',
    };
  }
  if (amount >= 49) {
    return {
      pct: 24,
      tag: 'ESPRESSO',
      impact: 'A fresh espresso for late-night bug fixes.',
    };
  }
  return {
    pct: 10,
    tag: 'STANDBY',
    impact: `Minimum ₹${SUPPORT_MIN_AMOUNT_INR} to charge the cell.`,
  };
}

/** #5: Playful monochrome mini Coffee-Bot that bobs, blinks & reacts on hover/success */
const MiniSupportBot: React.FC<{ excited: boolean }> = ({ excited }) => (
  <motion.div
    aria-hidden="true"
    animate={{ y: excited ? [0, -7, 0] : [0, -4, 0] }}
    transition={{
      duration: excited ? 0.9 : 3.2,
      repeat: Infinity,
      ease: 'easeInOut',
    }}
    className="relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 select-none"
  >
    <svg viewBox="0 0 96 96" className="w-full h-full">
      {/* Antenna */}
      <line x1="48" y1="14" x2="48" y2="26" className="stroke-zinc-900 dark:stroke-zinc-100" strokeWidth="3" strokeLinecap="round" />
      <motion.circle
        cx="48"
        cy="11"
        r={excited ? 5.5 : 4}
        className={excited ? 'fill-amber-500' : 'fill-emerald-500'}
        animate={{ scale: excited ? [1, 1.3, 1] : [1, 1.08, 1] }}
        transition={{ duration: excited ? 0.5 : 2, repeat: Infinity }}
      />
      {/* Ears */}
      <rect x="10" y="42" width="7" height="16" rx="3.5" className="fill-zinc-400 dark:fill-zinc-600" />
      <rect x="79" y="42" width="7" height="16" rx="3.5" className="fill-zinc-400 dark:fill-zinc-600" />
      {/* Head Chassis */}
      <rect
        x="16"
        y="26"
        width="64"
        height="48"
        rx="16"
        className="fill-white dark:fill-zinc-950 stroke-zinc-950 dark:stroke-white"
        strokeWidth="3"
      />
      {/* Visor Screen */}
      <rect
        x="24"
        y="36"
        width="48"
        height="24"
        rx="9"
        className="fill-zinc-950 dark:fill-white"
      />
      {/* Eyes (blink normally, happy arcs when excited) */}
      {excited ? (
        <>
          <path
            d="M32 49 Q37 42 42 49"
            fill="none"
            className="stroke-amber-400"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M54 49 Q59 42 64 49"
            fill="none"
            className="stroke-amber-400"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <motion.rect
            x="33"
            y="43"
            width="8"
            height="10"
            rx="4"
            className="fill-emerald-400"
            animate={{ scaleY: [1, 1, 0.12, 1, 1] }}
            transition={{ duration: 4.5, repeat: Infinity, times: [0, 0.88, 0.92, 0.96, 1] }}
            style={{ originY: '50%' }}
          />
          <motion.rect
            x="55"
            y="43"
            width="8"
            height="10"
            rx="4"
            className="fill-emerald-400"
            animate={{ scaleY: [1, 1, 0.12, 1, 1] }}
            transition={{ duration: 4.5, repeat: Infinity, times: [0, 0.88, 0.92, 0.96, 1] }}
            style={{ originY: '50%' }}
          />
        </>
      )}
      {/* Subtle mouth / vent */}
      <rect x="40" y="65" width="16" height="3" rx="1.5" className="fill-zinc-300 dark:fill-zinc-700" />
      {/* Tiny neck shadow base */}
      <ellipse cx="48" cy="86" rx="18" ry="4" className="fill-zinc-950/10 dark:fill-white/10" />
    </svg>
  </motion.div>
);

/** #1: Interactive monochrome Coffee Cup / Energy Cell Gauge */
const EnergyCoffeeGauge: React.FC<{ pct: number; tag: string; impact: string }> = ({ pct, tag, impact }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const fillHeight = (clamped / 100) * 58;
  const fillY = 76 - fillHeight;

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-4 flex items-center gap-4">
      <div className="relative h-24 w-20 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 88 96" className="w-full h-full">
          {/* Drifting steam lines */}
          {[32, 42, 52].map((x, idx) => (
            <motion.path
              key={x}
              d={`M${x} 16 Q${x - 3} 10 ${x} 4`}
              fill="none"
              className="stroke-zinc-400 dark:stroke-zinc-500"
              strokeWidth="2"
              strokeLinecap="round"
              animate={{
                y: [2, -4, 2],
                opacity: clamped >= 40 ? [0.2, 0.85, 0.2] : [0.1, 0.35, 0.1],
              }}
              transition={{ duration: 2.1 + idx * 0.35, repeat: Infinity, delay: idx * 0.2 }}
            />
          ))}
          {/* Cup clip area */}
          <defs>
            <clipPath id="coffeeCupClip">
              <rect x="20" y="20" width="44" height="58" rx="8" />
            </clipPath>
          </defs>
          {/* Cup handle */}
          <path
            d="M64 31 H71 A7 7 0 0 1 71 51 H64"
            fill="none"
            className="stroke-zinc-950 dark:stroke-white"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {/* Animated liquid fill */}
          <g clipPath="url(#coffeeCupClip)">
            <motion.rect
              x="18"
              width="48"
              className="fill-amber-500"
              initial={false}
              animate={{ y: fillY, height: fillHeight + 6 }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
            />
            {/* Subtle shimmer wave */}
            <motion.rect
              x="18"
              width="48"
              height="3.5"
              className="fill-amber-200/80"
              initial={false}
              animate={{ y: fillY + 1 }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
            />
          </g>
          {/* Outer cup outline */}
          <rect
            x="20"
            y="20"
            width="44"
            height="58"
            rx="8"
            fill="none"
            className="stroke-zinc-950 dark:stroke-white"
            strokeWidth="3"
          />
          {/* Measurement ticks */}
          {[34, 48, 62].map((ty) => (
            <line
              key={ty}
              x1="20"
              y1={ty}
              x2="27"
              y2={ty}
              className="stroke-zinc-400 dark:stroke-zinc-500"
              strokeWidth="1.5"
            />
          ))}
          {/* Saucer line */}
          <line x1="14" y1="84" x2="70" y2="84" className="stroke-zinc-300 dark:stroke-zinc-700" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>

      <div className="space-y-1.5 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-mono-tech text-[10px] font-semibold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
            {tag}
          </span>
          <span className="font-mono-tech text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {clamped}%
          </span>
        </div>
        <AnimatePresence mode="wait">
          <motion.p
            key={impact}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="text-xs leading-snug text-zinc-700 dark:text-zinc-300"
          >
            {impact}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
};

/** #5: Monochrome spark burst emitted on payment success */
const SuccessSparkBurst: React.FC = () => {
  const sparks = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2;
    const dist = i % 2 === 0 ? 44 : 30;
    return {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      rot: (i * 30) % 360,
      isSquare: i % 3 === 0,
    };
  });

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {sparks.map((s, idx) => (
        <motion.span
          key={idx}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
          animate={{ x: s.x, y: s.y, scale: [0, 1.15, 0], opacity: [1, 1, 0], rotate: s.rot + 90 }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
          className={`absolute ${
            s.isSquare ? 'h-2 w-2 rounded-[2px] bg-amber-400' : 'h-1.5 w-1.5 rounded-full bg-emerald-400'
          }`}
        />
      ))}
    </div>
  );
};

/** #3: Magnetic CTA button with cursor pull + sheen sweep */
const MagneticSubmitButton: React.FC<{
  disabled: boolean;
  busy: boolean;
  amount: number;
  isAmountValid: boolean;
  onHoverChange: (hovering: boolean) => void;
}> = ({ disabled, busy, amount, isAmountValid, onHoverChange }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 320, damping: 22 });
  const sy = useSpring(my, { stiffness: 320, damping: 22 });

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    mx.set(dx * 0.14);
    my.set(dy * 0.22);
  };

  const handleLeave = () => {
    mx.set(0);
    my.set(0);
    onHoverChange(false);
  };

  return (
    <motion.button
      ref={ref}
      type="submit"
      style={{ x: sx, y: sy }}
      onMouseMove={handleMove}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={handleLeave}
      whileTap={{ scale: disabled ? 1 : 0.97 }}
      disabled={disabled}
      className="group relative overflow-hidden w-full h-12 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-[0_10px_28px_-12px_rgba(245,158,11,0.75)] disabled:opacity-45 disabled:cursor-not-allowed disabled:shadow-none"
    >
      {/* Sheen sweep */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 bg-gradient-to-r from-transparent via-white/25 dark:via-zinc-950/15 to-transparent skew-x-[-20deg] transition-transform duration-700 group-hover:translate-x-[480%]"
      />
      {busy ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin relative z-10" />
          <span className="relative z-10">Opening Razorpay...</span>
        </>
      ) : (
        <span className="relative z-10 inline-flex items-center gap-2">
          <Coffee className="h-4 w-4" />
          <span>Contribute</span>
          {isAmountValid ? (
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={amount}
                initial={{ opacity: 0, y: 7 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -7 }}
                transition={{ duration: 0.14 }}
                className="font-mono-tech tabular-nums"
              >
                ₹{amount.toLocaleString('en-IN')}
              </motion.span>
            </AnimatePresence>
          ) : (
            <span className="font-mono-tech">min ₹{SUPPORT_MIN_AMOUNT_INR}</span>
          )}
          <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      )}
    </motion.button>
  );
};

export const SupportPage: React.FC = () => {
  const { theme, toggleTheme, addToast } = useUiStore();
  const { user, token, fetchMe } = useAuthStore();
  const isDark = theme === 'dark';
  const isSignedIn = Boolean(user || token);
  const homePath = isSignedIn ? '/app/overview' : '/';
  const homeLabel = isSignedIn ? 'Dashboard' : 'Home';

  const [selectedPreset, setSelectedPreset] = useState<number | 'custom'>(99);
  const [customAmount, setCustomAmount] = useState<string>('250');
  const [supporterName, setSupporterName] = useState<string>(user?.username || '');
  const [supporterEmail, setSupporterEmail] = useState<string>(user?.email || '');
  const [note, setNote] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [ctaHovered, setCtaHovered] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [paymentState, setPaymentState] = useState<PaymentState>({ kind: 'idle' });
  const [emailCopied, setEmailCopied] = useState(false);
  const [receiptCopied, setReceiptCopied] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    api
      .get('/billing/plans')
      .then((res) => setConfigured(Boolean(res.data?.configured)))
      .catch(() => setConfigured(null));
  }, []);

  useEffect(() => {
    if (user?.username && !supporterName) setSupporterName(user.username);
    if (user?.email && !supporterEmail) setSupporterEmail(user.email);
  }, [user, supporterName, supporterEmail]);

  const effectiveAmount = useMemo(() => {
    if (selectedPreset === 'custom') {
      const parsed = Math.round(Number(customAmount));
      return Number.isFinite(parsed) ? parsed : 0;
    }
    return selectedPreset;
  }, [selectedPreset, customAmount]);

  const isAmountValid =
    effectiveAmount >= SUPPORT_MIN_AMOUNT_INR && effectiveAmount <= SUPPORT_MAX_AMOUNT_INR;

  const energy = useMemo(() => getEnergyLevel(effectiveAmount), [effectiveAmount]);

  const handleCopyEmail = () => {
    navigator.clipboard?.writeText(CONTACT_EMAIL).catch(() => {});
    setEmailCopied(true);
    window.setTimeout(() => setEmailCopied(false), 1800);
  };

  const handleCopyReceipt = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setReceiptCopied(true);
    window.setTimeout(() => setReceiptCopied(false), 1800);
  };

  const handleContribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAmountValid) {
      setPaymentState({
        kind: 'error',
        message: `Please enter an amount between ₹${SUPPORT_MIN_AMOUNT_INR} and ₹${SUPPORT_MAX_AMOUNT_INR.toLocaleString('en-IN')}.`,
      });
      return;
    }

    setPaymentState({ kind: 'idle' });
    setBusy(true);

    try {
      const { data } = await api.post('/billing/order', {
        productType: 'support',
        amountInr: effectiveAmount,
        supporterName: supporterName.trim() || user?.username || 'Supporter',
        supporterEmail: supporterEmail.trim() || user?.email || undefined,
        supporterMessage: note.trim() || undefined,
      });

      const opened = await openRazorpayCheckout(
        {
          key: data.keyId,
          amount: data.amountPaise,
          currency: data.currency || 'INR',
          name: 'DoomBot',
          description: 'Support DoomBot Development',
          order_id: data.orderId,
          prefill: {
            name: supporterName.trim() || data.prefill?.name || '',
            email: supporterEmail.trim() || data.prefill?.email || '',
          },
          theme: { color: '#111111' },
          handler: async (resp) => {
            const orderId = resp.razorpay_order_id || data.orderId;
            const paymentId = resp.razorpay_payment_id;
            try {
              await api.post('/billing/verify', {
                razorpay_order_id: orderId,
                razorpay_payment_id: paymentId,
                razorpay_signature: resp.razorpay_signature,
              });
              setPaymentState({
                kind: 'success',
                amountInr: effectiveAmount,
                orderId,
                paymentId,
              });
              setNote('');
              addToast({
                title: 'Thank you for supporting DoomBot!',
                description: `Your ₹${effectiveAmount.toLocaleString('en-IN')} contribution has been verified.`,
                variant: 'success',
              });
              if (isSignedIn) {
                fetchMe().catch(() => {});
              }
            } catch (verifyErr: any) {
              const msg =
                verifyErr?.response?.data?.message ||
                'Payment was received, but verification failed. Please contact support with your Payment ID.';
              setPaymentState({ kind: 'error', message: msg });
              addToast({ title: 'Verification failed', description: msg, variant: 'error' });
            } finally {
              setBusy(false);
            }
          },
          modal: {
            ondismiss: () => {
              setBusy(false);
            },
          },
        },
        (msg) => {
          setBusy(false);
          setPaymentState({ kind: 'error', message: msg });
          addToast({ title: 'Payment failed', description: msg, variant: 'error' });
        }
      );

      if (!opened) {
        setBusy(false);
        setPaymentState({
          kind: 'error',
          message: 'Unable to load Razorpay Checkout. Check your internet connection or ad blocker.',
        });
      }
    } catch (err: any) {
      setBusy(false);
      const msg =
        err?.response?.data?.message ||
        'Could not start Razorpay checkout right now. Please try again.';
      setPaymentState({ kind: 'error', message: msg });
      addToast({ title: 'Checkout unavailable', description: msg, variant: 'error' });
    }
  };

  return (
    <div className="min-h-screen app-canvas text-zinc-950 dark:text-white flex flex-col">
      {/* Minimal Top Bar */}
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
            <Link
              to="/partners"
              className="h-9 px-4 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-400 dark:hover:border-zinc-600 text-xs font-medium text-zinc-900 dark:text-zinc-100 inline-flex items-center transition-colors"
            >
              Partners
            </Link>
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
      <main className="flex-1 max-w-5xl mx-auto w-full px-5 sm:px-8 pt-12 sm:pt-16 pb-20 space-y-14">
        {/* Hero Section with Animated Mini Support Bot */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-6"
        >
          <div className="max-w-2xl space-y-5">
            <div className="inline-flex items-center gap-2 h-7 px-3 rounded-full border border-rose-500/30 bg-rose-500/10 text-[11px] font-mono-tech uppercase tracking-wider text-rose-600 dark:text-rose-400">
              <Heart className="h-3 w-3 fill-current" />
              <span>Free &amp; Community-Supported</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.06] text-zinc-950 dark:text-white">
              Support DoomBot
            </h1>

            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
              Every part, arena, AI tool, and multiplayer battle on DoomBot is free — no subscriptions,
              no paywalls. If you enjoy building and battling here, a one-time contribution helps keep
              the servers running and funds what we build next.
            </p>
          </div>

          <MiniSupportBot excited={ctaHovered || paymentState.kind === 'success'} />
        </motion.section>

        {/* Buy Me a Coffee Interactive Card */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          aria-labelledby="coffee-heading"
          className="rounded-[28px] border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden shadow-[0_24px_60px_-34px_rgba(0,0,0,0.22)]"
        >
          {/* Subtle architectural hatch bar */}
          <div
            className="h-2 w-full border-b border-zinc-200 dark:border-zinc-800"
            style={isDark ? HATCH_STYLE_DARK : HATCH_STYLE_LIGHT}
          />

          <div className="p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left Copy + Animated Coffee/Energy Cell Gauge */}
            <div className="lg:col-span-5 space-y-5">
              <div className="flex items-end justify-between gap-4">
                <div className="space-y-2">
                  <div className="h-10 w-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <Coffee className="h-5 w-5" />
                  </div>
                  <h2
                    id="coffee-heading"
                    className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white"
                  >
                    Buy Me a Coffee
                  </h2>
                </div>

                {/* Rolling Price Counter (#3) */}
                <div className="text-right pb-1">
                  <span className="text-[10px] font-mono-tech uppercase tracking-wider text-zinc-400 block">
                    Selected
                  </span>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={isAmountValid ? effectiveAmount : 'invalid'}
                      initial={{ opacity: 0, y: 10, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.92 }}
                      transition={{ duration: 0.16 }}
                      className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white inline-block tabular-nums"
                    >
                      {isAmountValid ? `₹${effectiveAmount.toLocaleString('en-IN')}` : '—'}
                    </motion.span>
                  </AnimatePresence>
                </div>
              </div>

              {/* Interactive Animated Coffee / Energy Cell Gauge (#1) */}
              <EnergyCoffeeGauge pct={energy.pct} tag={energy.tag} impact={energy.impact} />

              <div className="space-y-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>One-time payment via Razorpay (UPI, cards, netbanking)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>HMAC-SHA256 verified · zero recurring charges</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>No account required to contribute</span>
                </div>
              </div>

              {configured === false && (
                <div className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 p-3.5 flex items-start gap-2.5 text-xs text-zinc-600 dark:text-zinc-400">
                  <AlertCircle className="h-4 w-4 text-zinc-950 dark:text-white shrink-0 mt-0.5" />
                  <span>Payments are temporarily unavailable while Razorpay keys are being configured.</span>
                </div>
              )}
            </div>

            {/* Right Interactive Form / Status */}
            <div className="lg:col-span-7">
              <AnimatePresence mode="wait">
                {paymentState.kind === 'success' ? (
                  <motion.div
                    key="payment-success"
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -8 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="rounded-2xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 p-6 sm:p-7 space-y-5"
                  >
                    <div className="flex items-start gap-4">
                      {/* Animated SVG Checkmark + Spark Burst (#5) */}
                      <div className="relative h-12 w-12 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center shrink-0">
                        <SuccessSparkBurst />
                        <svg viewBox="0 0 24 24" className="h-6 w-6 relative z-10" fill="none">
                          <motion.path
                            d="M5 13l4 4L19 7"
                            stroke="currentColor"
                            strokeWidth="2.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeDasharray={32}
                            initial={{ strokeDashoffset: 32 }}
                            animate={{ strokeDashoffset: 0 }}
                            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
                          />
                        </svg>
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
                          Thank you for supporting DoomBot!
                        </h3>
                        <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
                          Your one-time contribution of{' '}
                          <strong className="text-zinc-950 dark:text-white">
                            ₹{paymentState.amountInr.toLocaleString('en-IN')}
                          </strong>{' '}
                          has been securely verified.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-zinc-500 dark:text-zinc-400">Payment ID</span>
                        <button
                          type="button"
                          onClick={() => handleCopyReceipt(paymentState.paymentId)}
                          className="font-mono-tech text-zinc-950 dark:text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-75 transition-opacity"
                        >
                          <span>{paymentState.paymentId}</span>
                          {receiptCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-zinc-500 dark:text-zinc-400">Order ID</span>
                        <span className="font-mono-tech text-zinc-700 dark:text-zinc-300">
                          {paymentState.orderId}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => setPaymentState({ kind: 'idle' })}
                        className="h-10 px-5 rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                      >
                        Send another contribution
                      </motion.button>
                      <Link
                        to={homePath}
                        className="h-10 px-5 rounded-full border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-950 dark:hover:border-white inline-flex items-center transition-colors"
                      >
                        Return to {homeLabel}
                      </Link>
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="payment-form"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={handleContribute}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-5 sm:p-6 space-y-5"
                  >
                    {/* Failure Banner */}
                    <AnimatePresence>
                      {paymentState.kind === 'error' && (
                        <motion.div
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          className="rounded-xl border border-zinc-950/20 dark:border-white/25 bg-white dark:bg-zinc-950 p-3.5 flex items-start gap-2.5 text-xs"
                        >
                          <AlertCircle className="h-4 w-4 text-zinc-950 dark:text-white shrink-0 mt-0.5" />
                          <div className="space-y-0.5 flex-1">
                            <p className="font-semibold text-zinc-950 dark:text-white">Payment could not be completed</p>
                            <p className="text-zinc-600 dark:text-zinc-400">{paymentState.message}</p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Preset Amounts */}
                    <div className="space-y-2.5">
                      <label className="text-[11px] font-mono-tech uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Select Amount (INR)
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {PRESET_AMOUNTS.map((amt) => {
                          const active = selectedPreset === amt;
                          return (
                            <motion.button
                              key={amt}
                              type="button"
                              whileHover={{ y: -1 }}
                              whileTap={{ scale: 0.94 }}
                              onClick={() => {
                                setSelectedPreset(amt);
                                if (paymentState.kind === 'error') setPaymentState({ kind: 'idle' });
                              }}
                              className={`relative h-11 rounded-xl text-sm font-mono-tech font-semibold border cursor-pointer transition-colors overflow-hidden ${
                                active
                                  ? 'border-zinc-950 dark:border-white text-white dark:text-zinc-950'
                                  : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:border-zinc-500 dark:hover:border-zinc-500'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="supportAmountPill"
                                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                                  className="absolute inset-0 bg-zinc-950 dark:bg-white -z-0"
                                />
                              )}
                              <span className="relative z-10">₹{amt}</span>
                            </motion.button>
                          );
                        })}

                        <motion.button
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={() => {
                            setSelectedPreset('custom');
                            if (paymentState.kind === 'error') setPaymentState({ kind: 'idle' });
                          }}
                          className={`relative h-11 rounded-xl text-xs font-medium border cursor-pointer transition-colors overflow-hidden ${
                            selectedPreset === 'custom'
                              ? 'border-zinc-950 dark:border-white text-white dark:text-zinc-950'
                              : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:border-zinc-500 dark:hover:border-zinc-500'
                          }`}
                        >
                          {selectedPreset === 'custom' && (
                            <motion.span
                              layoutId="supportAmountPill"
                              transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                              className="absolute inset-0 bg-zinc-950 dark:bg-white -z-0"
                            />
                          )}
                          <span className="relative z-10">Custom</span>
                        </motion.button>
                      </div>
                    </div>

                    {/* Custom Amount Input */}
                    <AnimatePresence initial={false}>
                      {selectedPreset === 'custom' && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden"
                        >
                          <div className="pt-1 space-y-1.5">
                            <label
                              htmlFor="custom-amount"
                              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                            >
                              Custom amount (min ₹{SUPPORT_MIN_AMOUNT_INR})
                            </label>
                            <div className="relative">
                              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono-tech text-zinc-500">
                                ₹
                              </span>
                              <input
                                id="custom-amount"
                                type="number"
                                min={SUPPORT_MIN_AMOUNT_INR}
                                max={SUPPORT_MAX_AMOUNT_INR}
                                value={customAmount}
                                onChange={(e) => setCustomAmount(e.target.value)}
                                placeholder="250"
                                className="w-full h-11 pl-8 pr-4 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 text-sm font-mono-tech text-zinc-950 dark:text-white focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-colors"
                              />
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Optional Details */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        maxLength={80}
                        value={supporterName}
                        onChange={(e) => setSupporterName(e.target.value)}
                        placeholder="Your name (optional)"
                        className="h-10 px-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-colors"
                      />
                      <input
                        type="email"
                        maxLength={120}
                        value={supporterEmail}
                        onChange={(e) => setSupporterEmail(e.target.value)}
                        placeholder="Email for receipt (optional)"
                        className="h-10 px-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-colors"
                      />
                    </div>

                    <input
                      type="text"
                      maxLength={300}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Leave a message or feature idea (optional)"
                      className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 dark:focus:border-white transition-colors"
                    />

                    {/* Magnetic Submit CTA (#3) */}
                    <MagneticSubmitButton
                      disabled={busy || configured === false || !isAmountValid}
                      busy={busy}
                      amount={effectiveAmount}
                      isAmountValid={isAmountValid}
                      onHoverChange={setCtaHovered}
                    />
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.section>

        {/* Where Contributions Go */}
        <section aria-labelledby="funding-heading" className="space-y-6">
          <div className="space-y-1">
            <p className="text-[11px] font-mono-tech uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Transparency
            </p>
            <h2
              id="funding-heading"
              className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white"
            >
              How contributions are used
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {FUNDING_AREAS.map((item, idx) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.36, delay: idx * 0.08, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                className="group relative overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 flex flex-col justify-between gap-6 transition-colors duration-200 hover:border-zinc-400 dark:hover:border-zinc-700"
              >
                {/* Hover ambient glow wash */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full blur-3xl opacity-0 group-hover:opacity-25 transition-opacity duration-300"
                  style={{ backgroundColor: item.accent }}
                />

                {/* Top accent edge line that sweeps across on hover */}
                <span
                  aria-hidden
                  className="absolute top-0 inset-x-0 h-[2px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out"
                  style={{ backgroundColor: item.accent }}
                />

                {/* Giant subtle watermark index number (replaces generic icon box) */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-3 right-5 font-display text-6xl font-bold leading-none tracking-tighter text-zinc-900/[0.05] dark:text-white/[0.06] transition-transform duration-300 group-hover:scale-105 group-hover:-translate-y-0.5 select-none"
                >
                  {item.num}
                </span>

                <div className="relative z-10 space-y-2 pt-2">
                  <h3 className="font-display text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {item.description}
                  </p>
                </div>

                {/* Bottom subtle progress rule expanding on hover */}
                <div className="relative z-10 h-px w-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <span
                    className="block h-full w-10 group-hover:w-full transition-all duration-500 ease-out"
                    style={{ backgroundColor: item.accent }}
                  />
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Become a Sponsor Callout */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-[28px] bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 p-7 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-[0_26px_60px_-28px_rgba(0,0,0,0.45)]"
        >
          <div className="space-y-2 max-w-xl">
            <span className="text-[11px] font-mono-tech uppercase tracking-wider opacity-60">
              For Brands, Labs &amp; Communities
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
              Become a Sponsor
            </h2>
            <p className="text-xs sm:text-sm opacity-75 leading-relaxed">
              Partner with DoomBot to sponsor robotics tournaments, showcase developer tools, or
              support STEM builders across the arena.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleCopyEmail}
              className="h-10 px-4 rounded-full border border-white/25 dark:border-zinc-950/25 hover:bg-white/10 dark:hover:bg-zinc-950/10 text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              {emailCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{emailCopied ? 'Copied' : 'Copy Email'}</span>
            </motion.button>

            <motion.a
              href={`mailto:${CONTACT_EMAIL}?subject=DoomBot%20Sponsorship%20Inquiry`}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              className="group h-10 px-5 rounded-full bg-amber-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-2 hover:bg-amber-300 transition-colors shadow-[0_8px_24px_-10px_rgba(251,191,36,0.65)]"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Sponsorship Inquiry</span>
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </motion.a>
          </div>
        </motion.section>
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
          <span>© {new Date().getFullYear()} DoomBot. All rights reserved.</span>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/partners" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
              Partners
            </Link>
            <Link to="/terms" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
              Privacy
            </Link>
            <Link to="/refunds" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
              Refunds
            </Link>
            <Link to="/contact" className="hover:text-zinc-950 dark:hover:text-white transition-colors">
              Contact
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
