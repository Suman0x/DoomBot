import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import { APPEARANCE_PRESETS, AvatarIconStyle, loginSchema, PlacedComponent, registerSchema } from '@doombot/shared';
import { z } from 'zod';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { api } from '../services/api';
import { DoomBotEmblem, DoomBotStencilText } from '../components/DoomBotWordmark';
import { AvatarPicker } from '../components/EngineerAvatar';
import { Robot3DViewport } from '../components/Robot3DViewport';
import { getChamferedClipPath, getFeatureCardClipPath, getHeroClipPath } from '../lib/heroPath';

type LoginForm = z.infer<typeof loginSchema>;
type RegisterForm = z.infer<typeof registerSchema>;

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string }) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => { requestAccessToken: () => void };
        };
      };
    };
  }
}

const SHOWCASE_COMPONENTS: PlacedComponent[] = [
  { instanceId: 'a1', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
  { instanceId: 'a2', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
  { instanceId: 'a3', componentId: 'weapon_plasma_cannon', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
  { instanceId: 'a4', componentId: 'sensor_radar_dish', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
];

const GoogleMark: React.FC = () => (
  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

function useGoogleAuthProvider() {
  const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || '';
  const [clientId, setClientId] = useState(envClientId);
  const [scriptReady, setScriptReady] = useState(false);
  const [scriptError, setScriptError] = useState(false);

  useEffect(() => {
    if (envClientId) {
      setClientId(envClientId);
      return;
    }
    api
      .get('/auth/providers')
      .then((res) => {
        if (res.data?.googleClientId) {
          setClientId(String(res.data.googleClientId));
        }
      })
      .catch(() => undefined);
  }, [envClientId]);

  useEffect(() => {
    if (!clientId || typeof document === 'undefined') return;
    if (window.google?.accounts?.oauth2) {
      setScriptReady(true);
      setScriptError(false);
      return;
    }
    const existing = document.querySelector('script[data-google-gsi="true"]') as HTMLScriptElement | null;
    if (existing) {
      const onLoad = () => {
        setScriptReady(true);
        setScriptError(false);
      };
      const onErr = () => setScriptError(true);
      existing.addEventListener('load', onLoad);
      existing.addEventListener('error', onErr);
      return () => {
        existing.removeEventListener('load', onLoad);
        existing.removeEventListener('error', onErr);
      };
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = 'true';
    script.onload = () => {
      setScriptReady(true);
      setScriptError(false);
    };
    script.onerror = () => setScriptError(true);
    document.head.appendChild(script);
  }, [clientId]);

  return { googleClientId: clientId, scriptReady, scriptError };
}

const AuthLayout: React.FC<{
  mode: 'login' | 'register';
  title: string;
  subtitle: string;
  children: React.ReactNode;
}> = ({ mode, title, subtitle, children }) => {
  const { theme, toggleTheme } = useUiStore();
  const showcaseRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLAnchorElement>(null);

  const [showcaseClip, setShowcaseClip] = useState<string>('none');
  const [cardClip, setCardClip] = useState<string>('none');
  const [backClip, setBackClip] = useState<string>('none');
  const [presetIdx, setPresetIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPresetIdx((idx) => (idx + 1) % APPEARANCE_PRESETS.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const update = () => {
      if (showcaseRef.current) {
        setShowcaseClip(getHeroClipPath(showcaseRef.current.clientWidth, showcaseRef.current.clientHeight, false));
      }
      if (cardRef.current) {
        setCardClip(getFeatureCardClipPath(cardRef.current.clientWidth, cardRef.current.clientHeight));
      }
      if (backRef.current) {
        setBackClip(getChamferedClipPath(backRef.current.clientWidth, backRef.current.clientHeight, 'top-left', 10));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    if (showcaseRef.current) ro.observe(showcaseRef.current);
    if (cardRef.current) ro.observe(cardRef.current);
    if (backRef.current) ro.observe(backRef.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-[#FFFFFF] dark:bg-[#08080A] text-[#0F1B24] dark:text-[#FFFFFF] font-bai p-[var(--design-inset)] flex flex-col transition-colors duration-200">
      {/* Top Bar */}
      <header className="max-w-[1360px] w-full mx-auto flex items-center justify-between mb-6">
        <Link
          ref={backRef}
          to="/"
          className="h-11 px-4 bg-[#EEF2F7] hover:bg-[#E2E8F0] border border-[#CBD5E1] dark:bg-[#131317] dark:hover:bg-[#1B1B20] dark:border-[#202026] text-[#0B1220] dark:text-[#FFFFFF] text-[14px] font-medium inline-flex items-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-[#648CFF] focus-visible:outline-offset-3"
          style={{ clipPath: backClip }}
        >
          <ArrowLeft className="w-4 h-4 dark:text-[#648CFF]" />
          <span>Back to Home</span>
        </Link>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="h-10 w-10 rounded-xl bg-[#EEF2F7] hover:bg-[#E2E8F0] border border-[#CBD5E1] dark:bg-[#131317] dark:hover:bg-[#1B1B20] dark:border-[#202026] text-[#0B1220] dark:text-[#FFFFFF] flex items-center justify-center cursor-pointer transition-colors"
            title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <Link to="/" className="inline-flex items-center gap-2.5 lg:hidden">
            <DoomBotEmblem className="w-7 h-7" />
            <span className="font-display font-semibold tracking-[0.04em] uppercase text-sm">DOOMBOT</span>
          </Link>
        </div>
      </header>

      {/* Main DESIGN.md Split Layout */}
      <main className="flex-1 flex items-center">
        <div className="max-w-[1360px] w-full mx-auto grid lg:grid-cols-12 gap-8 items-center">
          {/* Left Visual Column — Notched Low-Poly Hero Card + Overflowing 3D Bot Card */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.2, 0.7, 0.2, 1] }}
            className="hidden lg:flex lg:col-span-6 flex-col gap-5"
          >
            <div className="relative">
              <div
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 z-20 h-[40px] flex items-center justify-center pointer-events-none"
              >
                <DoomBotEmblem className="w-8 h-8" />
              </div>

              <div
                ref={showcaseRef}
                className="relative isolate w-full h-[360px] overflow-hidden"
                style={{ clipPath: showcaseClip }}
              >
                <img
                  src="/img/hero-desktop.jpg"
                  alt="DoomBot Arena"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{
                    background: 'linear-gradient(to bottom, rgba(15,27,36,0.34), rgba(15,27,36,0.12))',
                  }}
                />
                <div className="relative z-10 h-full flex flex-col items-center justify-center px-10 pb-4">
                  <div className="w-[78%] max-w-[440px]">
                    <DoomBotStencilText />
                  </div>
                </div>
              </div>
            </div>

            {/* Chamfered Mist / Obsidian Feature Card with Overflowing Transparent 3D Bot */}
            <div className="relative pt-[95px] px-6 pb-7">
              <div
                ref={cardRef}
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 top-[48px] bg-[#F1F5F9] border border-[#CBD5E1] shadow-[0_10px_28px_-14px_rgba(15,23,42,0.16)] dark:bg-[#131317] dark:border-[#202026] dark:shadow-none"
                style={{ clipPath: cardClip }}
              />

              <div className="relative z-10 grid grid-cols-12 items-center gap-4">
                <div className="col-span-5 h-[165px] -mt-[85px] pointer-events-none">
                  <Robot3DViewport
                    chassisType="body_racing"
                    components={SHOWCASE_COMPONENTS}
                    appearance={APPEARANCE_PRESETS[presetIdx].appearance}
                    autoRotate
                    interactive={false}
                    showGrid={false}
                    forceTheme={theme}
                    globalScale={1.08}
                  />
                </div>
                <div className="col-span-7 space-y-2">
                  <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-[#648CFF]">
                    {APPEARANCE_PRESETS[presetIdx].name}
                  </span>
                  <h2 className="font-display text-[28px] font-bold leading-none uppercase tracking-[-0.025em] text-[#0F1B24] dark:text-[#FFFFFF]">
                    Build &amp; Battle 1v1
                  </h2>
                  <p className="text-[14px] font-medium leading-[1.35] text-[#0F1B24]/75 dark:text-[#8A8A94]">
                    Save custom 3D robots and climb the arena rankings.
                  </p>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Right Form Workspace */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08, ease: [0.2, 0.7, 0.2, 1] }}
            className="lg:col-span-6 w-full max-w-[480px] mx-auto"
          >
            <div className="space-y-6">
              {/* Heading + Segmented Mode Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-[36px] font-bold uppercase leading-none tracking-[-0.025em] text-[#0F1B24] dark:text-[#FFFFFF]">
                    {title}
                  </h1>
                  <p className="text-[15px] font-medium text-[#0F1B24]/70 dark:text-[#8A8A94] mt-2">{subtitle}</p>
                </div>

                <div className="inline-flex items-center p-1 rounded-[12px] bg-[#EEF2F7] border border-[#CBD5E1] dark:bg-[#131317] dark:border-[#202026] self-start shrink-0">
                  <Link
                    to="/login"
                    className={`relative px-4 py-2 rounded-[9px] text-[14px] font-medium transition-colors ${
                      mode === 'login' ? 'text-white dark:text-[#09090B] dark:font-semibold' : 'text-[#0F1B24]/70 dark:text-[#8A8A94] hover:text-[#0F1B24] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    {mode === 'login' && (
                      <motion.span
                        layoutId="design-auth-pill"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                        className="absolute inset-0 rounded-[9px] bg-[#0F1B24] dark:bg-[#FFFFFF]"
                      />
                    )}
                    <span className="relative z-10">Log in</span>
                  </Link>
                  <Link
                    to="/register"
                    className={`relative px-4 py-2 rounded-[9px] text-[14px] font-medium transition-colors ${
                      mode === 'register' ? 'text-white dark:text-[#09090B] dark:font-semibold' : 'text-[#0F1B24]/70 dark:text-[#8A8A94] hover:text-[#0F1B24] dark:hover:text-[#FFFFFF]'
                    }`}
                  >
                    {mode === 'register' && (
                      <motion.span
                        layoutId="design-auth-pill"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                        className="absolute inset-0 rounded-[9px] bg-[#0F1B24] dark:bg-[#FFFFFF]"
                      />
                    )}
                    <span className="relative z-10">Sign up</span>
                  </Link>
                </div>
              </div>

              {children}
            </div>
          </motion.div>
        </div>
      </main>
    </div>
  );
};

const ChamferSubmitButton: React.FC<{
  loading: boolean;
  label: string;
}> = ({ loading, label }) => {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [clipPath, setClipPath] = useState<string>('none');

  useEffect(() => {
    const el = btnRef.current;
    if (!el) return;
    const update = () => setClipPath(getChamferedClipPath(el.clientWidth, el.clientHeight, 'top-right', 12));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <button
      ref={btnRef}
      type="submit"
      disabled={loading}
      className="w-full h-[51px] bg-[#0F1B24] hover:bg-[#1A2B38] dark:bg-[#FFFFFF] dark:hover:brightness-95 text-white dark:text-[#09090B] text-[15px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#648CFF] focus-visible:outline-offset-3"
      style={{ clipPath }}
    >
      <span>{loading ? 'Please wait...' : label}</span>
      {!loading && <ArrowRight className="w-4 h-4" />}
    </button>
  );
};

const GoogleSignInButton: React.FC<{
  loading: boolean;
  avatarIcon?: AvatarIconStyle;
  onSuccess: () => void;
  onError: (msg: string) => void;
}> = ({ loading, avatarIcon, onSuccess, onError }) => {
  const { loginWithGoogle } = useAuthStore();
  const { addToast } = useUiStore();
  const { googleClientId, scriptReady, scriptError } = useGoogleAuthProvider();
  const [googlePending, setGooglePending] = useState(false);

  const handleGoogleClick = () => {
    if (!googleClientId) {
      onError('Google Sign-In is not configured yet.');
      return;
    }
    if (scriptError) {
      onError('Could not load Google Sign-In script. Check your network or blocker settings.');
      return;
    }
    if (!scriptReady || !window.google?.accounts?.oauth2) {
      onError('Google Sign-In is still initializing. Please try again.');
      return;
    }
    setGooglePending(true);
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: googleClientId,
      scope: 'openid email profile',
      callback: async (resp) => {
        try {
          if (resp.error || !resp.access_token) {
            onError('Google Sign-In was cancelled or failed.');
            return;
          }
          await loginWithGoogle({ accessToken: resp.access_token, avatarIcon });
          addToast({ title: 'Signed in with Google', variant: 'success' });
          onSuccess();
        } catch (err: any) {
          onError(err?.response?.data?.message || 'Google authentication failed.');
        } finally {
          setGooglePending(false);
        }
      },
      error_callback: (err) => {
        setGooglePending(false);
        if (err?.type === 'popup_failed_to_open') {
          onError('Popup was blocked by your browser. Please allow popups and try again.');
        } else if (err?.type && err.type !== 'popup_closed') {
          onError('Google Sign-In failed. Check Authorized JavaScript origins in Google Console.');
        }
      },
    });
    tokenClient.requestAccessToken();
  };

  return (
    <button
      type="button"
      disabled={loading || googlePending}
      onClick={handleGoogleClick}
      className="w-full h-[51px] px-5 rounded-[12px] bg-[#F1F5F9] hover:bg-[#E2E8F0] dark:bg-[#131317] dark:hover:bg-[#1B1B20] border border-[#94A3B8] dark:border-[#24242B] text-[15px] font-medium text-[#0B1220] dark:text-[#FFFFFF] inline-flex items-center justify-center gap-3 cursor-pointer transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#648CFF] focus-visible:outline-offset-3"
    >
      <GoogleMark />
      <span>{googlePending ? 'Connecting to Google...' : 'Continue with Google'}</span>
    </button>
  );
};

const inputCls =
  'w-full h-12 px-4 rounded-[12px] bg-[#F8FAFC] dark:bg-[#131317] border border-[#CBD5E1] dark:border-[#202026] focus:border-[#1D4ED8] dark:focus:border-[#648CFF] focus:bg-[#FFFFFF] dark:focus:bg-[#1B1B20] text-[15px] font-medium text-[#0B1220] dark:text-[#FFFFFF] placeholder:text-[#64748B] dark:placeholder:text-[#8A8A94]/65 outline-none transition-colors';

function consumePostLoginRedirect(): string {
  try {
    const saved = sessionStorage.getItem('doombot_post_login_redirect');
    if (saved && saved.startsWith('/app')) {
      sessionStorage.removeItem('doombot_post_login_redirect');
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return '/app/overview';
}

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, loading } = useAuthStore();
  const { addToast } = useUiStore();
  const [serverError, setServerError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showGoogleAvatarPicker, setShowGoogleAvatarPicker] = useState(false);
  const [googleAvatar, setGoogleAvatar] = useState<AvatarIconStyle>('img_hacker');
  const showDemoLogin = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true';

  const {
    register,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  const fillDemoAccount = () => {
    setServerError('');
    setValue('email', 'kael@doombot.dev', { shouldValidate: true });
    setValue('password', 'DoomBot!2026', { shouldValidate: true });
  };

  const onSubmit = async (values: LoginForm) => {
    setServerError('');
    try {
      await login(values.email, values.password);
      addToast({ title: 'Signed in', variant: 'success' });
      navigate(consumePostLoginRedirect());
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        (!err?.response ? 'Cannot reach server. Check your connection.' : `Sign in failed (${err.response.status})`);
      setServerError(msg);
    }
  };

  return (
    <AuthLayout mode="login" title="Log in" subtitle="Step back into your hangar and queue a 1v1 duel.">
      <div className="space-y-5">
        <div className="space-y-2.5">
          <GoogleSignInButton
            loading={loading}
            avatarIcon={showGoogleAvatarPicker ? googleAvatar : undefined}
            onSuccess={() => navigate(consumePostLoginRedirect())}
            onError={(msg) => setServerError(msg)}
          />
          <button
            type="button"
            onClick={() => setShowGoogleAvatarPicker((v) => !v)}
            className="text-xs font-medium text-[#334155] dark:text-[#8A8A94] hover:text-[#0F1B24] dark:hover:text-[#FFFFFF] cursor-pointer transition-colors"
          >
            {showGoogleAvatarPicker ? 'Hide avatar picker' : 'New via Google? Pick your avatar first'}
          </button>
          <AnimatePresence>
            {showGoogleAvatarPicker && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden pt-1"
              >
                <AvatarPicker
                  value={googleAvatar}
                  onChange={setGoogleAvatar}
                  label="New Google account avatar"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-[#0F1B24]/45 dark:text-[#8A8A94]/70">
          <div className="h-px flex-1 bg-[#E8E8E8] dark:bg-[#202026]" />
          <span>or log in with email</span>
          <div className="h-px flex-1 bg-[#E8E8E8] dark:bg-[#202026]" />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <AnimatePresence>
            {serverError && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="rounded-[12px] border border-[#EF4444] dark:border-[#ED6A60]/60 bg-[#FEF2F2] dark:bg-[#261414] px-4 py-3 text-[14px] font-medium text-[#991B1B] dark:text-[#F08078]"
              >
                {serverError}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="space-y-1.5">
            <label className="text-[14px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] flex items-center gap-1.5">
              <Mail className="w-4 h-4 opacity-60 dark:text-[#648CFF] dark:opacity-100" /> Email
            </label>
            <input type="email" {...register('email')} placeholder="pilot@doombot.dev" className={inputCls} />
            {errors.email && <p className="text-xs font-medium text-[#DC2626] dark:text-[#ED6A60]">{errors.email.message}</p>}
          </div>

          <div className="space-y-1.5">
            <label className="text-[14px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] flex items-center gap-1.5">
              <Lock className="w-4 h-4 opacity-60 dark:text-[#648CFF] dark:opacity-100" /> Password
            </label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                {...register('password')}
                placeholder="Enter password"
                className={`${inputCls} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#0F1B24]/55 dark:text-[#8A8A94] hover:text-[#0F1B24] dark:hover:text-[#FFFFFF] cursor-pointer"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {errors.password && <p className="text-xs font-medium text-[#DC2626] dark:text-[#ED6A60]">{errors.password.message}</p>}
          </div>

          <ChamferSubmitButton loading={loading} label="Log in" />
        </form>

        <div className="pt-4 border-t border-[#CBD5E1] dark:border-[#202026] flex items-center justify-between gap-2 text-[14px]">
          {showDemoLogin ? (
            <button
              type="button"
              onClick={fillDemoAccount}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#F1F5F9] hover:bg-[#E2E8F0] border border-[#CBD5E1] dark:bg-[#131317] dark:hover:bg-[#1B1B20] dark:border-[#202026] text-xs font-medium text-[#0B1220] dark:text-[#FFFFFF] cursor-pointer transition-colors"
            >
              <UserCheck className="w-3.5 h-3.5 dark:text-[#648CFF]" />
              Fill Demo Pilot
            </button>
          ) : (
            <span />
          )}
          <span className="text-[#0F1B24]/70 dark:text-[#8A8A94]">
            New pilot?{' '}
            <Link to="/register" className="text-[#0F1B24] dark:text-[#FFFFFF] font-bold hover:underline">
              Sign up
            </Link>
          </span>
        </div>
      </div>
    </AuthLayout>
  );
};

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { register: registerUser, loading } = useAuthStore();
  const { addToast } = useUiStore();
  const [serverError, setServerError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarIconStyle>('img_hacker');

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });

  const pwValue = watch('password') || '';
  const pwStrength = useMemo(() => {
    let score = 0;
    if (pwValue.length >= 6) score += 1;
    if (pwValue.length >= 10) score += 1;
    if (/[A-Z]/.test(pwValue) && /[0-9]/.test(pwValue)) score += 1;
    if (/[^a-zA-Z0-9]/.test(pwValue)) score += 1;
    return score;
  }, [pwValue]);

  const onSubmit = async (values: RegisterForm) => {
    setServerError('');
    try {
      await registerUser(values.username, values.email, values.password, selectedAvatar);
      addToast({ title: 'Account created', variant: 'success' });
      navigate(consumePostLoginRedirect());
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        (!err?.response ? 'Cannot reach server. Check your connection.' : `Registration failed (${err.response.status})`);
      setServerError(msg);
    }
  };

  return (
    <AuthLayout mode="register" title="Sign up" subtitle="Build your custom bot and compete live.">
      <div className="space-y-5">
        <AvatarPicker
          value={selectedAvatar}
          onChange={setSelectedAvatar}
          label="Select profile avatar"
          hint="Used for Email & Google"
        />

        <GoogleSignInButton
          loading={loading}
          avatarIcon={selectedAvatar}
          onSuccess={() => navigate(consumePostLoginRedirect())}
          onError={(msg) => setServerError(msg)}
        />

        <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-[#0F1B24]/45 dark:text-[#8A8A94]/70">
          <div className="h-px flex-1 bg-[#E8E8E8] dark:bg-[#202026]" />
          <span>or sign up with email</span>
          <div className="h-px flex-1 bg-[#E8E8E8] dark:bg-[#202026]" />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <AnimatePresence>
            {serverError && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="rounded-[12px] border border-[#EF4444] dark:border-[#ED6A60]/60 bg-[#FEF2F2] dark:bg-[#261414] px-4 py-3 text-[14px] font-medium text-[#991B1B] dark:text-[#F08078]"
              >
                {serverError}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="space-y-1.5">
            <label className="text-[14px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] flex items-center gap-1.5">
              <User className="w-4 h-4 opacity-60 dark:text-[#648CFF] dark:opacity-100" /> Callsign
            </label>
            <input type="text" {...register('username')} placeholder="alex_robotics" className={inputCls} />
            {errors.username && <p className="text-xs font-medium text-[#DC2626] dark:text-[#ED6A60]">{errors.username.message}</p>}
          </div>

          <div className="space-y-1.5">
            <label className="text-[14px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] flex items-center gap-1.5">
              <Mail className="w-4 h-4 opacity-60 dark:text-[#648CFF] dark:opacity-100" /> Email
            </label>
            <input type="email" {...register('email')} placeholder="alex@domain.com" className={inputCls} />
            {errors.email && <p className="text-xs font-medium text-[#DC2626] dark:text-[#ED6A60]">{errors.email.message}</p>}
          </div>

          <div className="space-y-1.5">
            <label className="text-[14px] font-medium text-[#0F1B24] dark:text-[#FFFFFF] flex items-center gap-1.5">
              <Lock className="w-4 h-4 opacity-60 dark:text-[#648CFF] dark:opacity-100" /> Password
            </label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                {...register('password')}
                placeholder="At least 6 characters"
                className={`${inputCls} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#0F1B24]/55 dark:text-[#8A8A94] hover:text-[#0F1B24] dark:hover:text-[#FFFFFF] cursor-pointer"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {pwValue.length > 0 && (
              <div className="flex items-center gap-1.5 pt-1">
                {[1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      pwStrength >= bar
                        ? pwStrength >= 3
                          ? 'bg-[#22C55E] dark:bg-[#6CE99E]'
                          : 'bg-[#E8A33D] dark:bg-[#FBE178]'
                        : 'bg-[#E8E8E8] dark:bg-[#202026]'
                    }`}
                  />
                ))}
              </div>
            )}
            {errors.password && <p className="text-xs font-medium text-[#DC2626] dark:text-[#ED6A60]">{errors.password.message}</p>}
          </div>

          <ChamferSubmitButton loading={loading} label="Create Account" />
        </form>

        <div className="pt-4 border-t border-[#CBD5E1] dark:border-[#202026] flex items-center justify-end text-[14px] text-[#334155] dark:text-[#8A8A94]">
          <span>
            Already registered?{' '}
            <Link to="/login" className="text-[#0F1B24] dark:text-[#FFFFFF] font-bold hover:underline">
              Log in
            </Link>
          </span>
        </div>
      </div>
    </AuthLayout>
  );
};
