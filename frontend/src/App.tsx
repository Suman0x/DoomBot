import React, { Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import { useAuthStore } from './store/authStore';
import { useUiStore } from './store/uiStore';
import { AppShell } from './layouts/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer } from './components/ui/Primitives';
import { LandingPage } from './pages/LandingPage';

// Route-level code splitting keeps landing initial load slim
const SponsorsPage = React.lazy(() => import('./pages/SponsorsPage').then((m) => ({ default: m.SponsorsPage })));
const LoginPage = React.lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.LoginPage })));
const RegisterPage = React.lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.RegisterPage })));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ExplorePage = React.lazy(() => import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })));
const LeaderboardPage = React.lazy(() => import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
const ProfilePage = React.lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const AdminDashboardPage = React.lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const PublicProfilePage = React.lazy(() =>
  import('./pages/PublicProfilePage').then((m) => ({ default: m.PublicProfilePage }))
);
const SettingsPage = React.lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const SupportPage = React.lazy(() => import('./pages/SupportPage').then((m) => ({ default: m.SupportPage })));
const TermsPage = React.lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = React.lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPage })));
const RefundsPage = React.lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.RefundsPage })));
const ContactPage = React.lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.ContactPage })));
const WorkshopPage = React.lazy(() =>
  import('./pages/WorkshopPage').then((m) => ({ default: m.WorkshopPage }))
);
const ArenaHubPage = React.lazy(() =>
  import('./pages/ArenaHubPage').then((m) => ({ default: m.ArenaHubPage }))
);

const PageLoader: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center text-xs font-mono-tech text-[var(--text-secondary)]">
    LOADING ENGINEERING MODULE...
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, initialized } = useAuthStore();
  const location = useLocation();
  if (!initialized && token) {
    return (
      <div className="min-h-screen bg-[var(--bg-main)] flex items-center justify-center text-xs font-mono-tech text-[var(--text-secondary)]">
        INITIALIZING DOOMBOT WORKSPACE...
      </div>
    );
  }
  if (!user && !token) {
    // Preserve deep links (e.g. /app/arena?room=XXXX) across login redirect
    if (location.pathname.startsWith('/app')) {
      try {
        sessionStorage.setItem('doombot_post_login_redirect', `${location.pathname}${location.search}`);
      } catch {
        // ignore storage errors
      }
      return <Navigate to="/login" replace />;
    }
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const AnimatedRoutes: React.FC = () => {
  const location = useLocation();
  const routeKey = location.pathname.startsWith('/app') ? '/app' : location.pathname;

  return (
    <motion.div
      key={routeKey}
      initial={routeKey === '/partners' ? false : { opacity: 0.92, y: 2 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
    >
      <Suspense fallback={<PageLoader />}>
        <Routes location={location}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/explore"
            element={
              <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)]">
                <ExplorePage />
              </div>
            }
          />
          <Route path="/u/:username" element={<PublicProfilePage />} />
          <Route path="/partners" element={<SponsorsPage />} />
          <Route path="/support" element={<SupportPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/refunds" element={<RefundsPage />} />
          <Route path="/contact" element={<ContactPage />} />

          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/app/overview" replace />} />
            <Route path="overview" element={<DashboardPage />} />
            <Route path="workshop" element={<WorkshopPage />} />
            <Route path="studio" element={<Navigate to="/app/workshop" replace />} />
            <Route path="story" element={<Navigate to="/app/arena?tab=story" replace />} />
            <Route path="arena" element={<ArenaHubPage />} />
            <Route path="explore" element={<ExplorePage />} />
            <Route path="leaderboard" element={<LeaderboardPage />} />
            <Route path="billing" element={<Navigate to="/support" replace />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="admin" element={<AdminDashboardPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </motion.div>
  );
};

const ROUTE_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'DoomBot — Build, Program & Battle 3D Robots Online',
    description: 'Design custom 3D combat robots, program autonomous AI with visual Blockly logic, and compete in real-time 1v1 multiplayer battles.',
  },
  '/explore': {
    title: 'Builds — User & Community Robots | DoomBot',
    description: 'Browse your built robots and community-published 3D combat robots on DoomBot.',
  },
  '/partners': {
    title: 'Sponsored Partners — DoomBot',
    description: 'Meet the hardware labs, infrastructure providers, and brand partners powering DoomBot.',
  },
  '/support': {
    title: 'Support DoomBot — Free & Community-Supported',
    description: 'Support DoomBot with a one-time contribution or sponsor the platform. Every feature remains free.',
  },
  '/terms': {
    title: 'Terms of Service — DoomBot',
    description: 'Terms and conditions governing DoomBot accounts, content, gameplay, and billing.',
  },
  '/privacy': {
    title: 'Privacy Policy — DoomBot',
    description: 'How DoomBot collects, uses, and protects your account, gameplay, and payment data.',
  },
  '/refunds': {
    title: 'Refund & Cancellation Policy — DoomBot',
    description: 'How to cancel DoomBot subscriptions and request refunds for Razorpay payments.',
  },
  '/contact': {
    title: 'Contact Us — DoomBot',
    description: 'Contact DoomBot support for billing help, refunds, bug reports, or partnerships.',
  },
  '/login': {
    title: 'Log in — DoomBot',
    description: 'Sign in to your DoomBot engineering hangar to customize robots and battle live.',
  },
  '/register': {
    title: 'Create Account — DoomBot',
    description: 'Join DoomBot to build custom 3D combat robots, program AI logic, and climb the 1v1 arena rankings.',
  },
  '/app/overview': { title: 'Dashboard — DoomBot', description: 'Your DoomBot hangar, robot readiness, and live rankings.' },
  '/app/workshop': { title: '3D Workshop — DoomBot', description: 'Customize chassis, weapons, sensors, and skins in 3D.' },
  '/app/arena': { title: 'Arena — Story Mode & PvP | DoomBot', description: 'Play the 11-level Story Mode campaign or battle rival engineers live in 1v1 PvP multiplayer.' },
  '/app/explore': { title: 'Builds — DoomBot', description: 'View your built robots and remix community robot builds.' },
  '/app/leaderboard': { title: 'Rankings — DoomBot', description: 'Top DoomBot engineers by XP and Battle Arena ELO.' },
  '/app/settings': { title: 'Settings — DoomBot', description: 'Configure theme, contrast, audio, graphics, and shortcuts.' },
  '/app/profile': { title: 'Engineer Profile — DoomBot', description: 'Manage your DoomBot pilot profile, avatar, and featured robot.' },
};

const RouteMetadata: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    let meta = ROUTE_META[pathname];
    if (!meta && pathname.startsWith('/u/')) {
      const handle = decodeURIComponent(pathname.slice(3)).replace(/\/$/, '');
      meta = {
        title: `@${handle} — Engineer Profile | DoomBot`,
        description: `View @${handle}'s published robots, arena rank, and match history on DoomBot.`,
      };
    }
    const target = meta || ROUTE_META['/'];
    document.title = target.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute('content', target.description);
  }, [pathname]);
  return null;
};

export const App: React.FC = () => {
  const fetchMe = useAuthStore((s) => s.fetchMe);
  const motionPreference = useUiStore((s) => s.motionPreference);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  const reducedMotion =
    motionPreference === 'reduced' ? 'always' : motionPreference === 'full' ? 'never' : 'user';

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion={reducedMotion}>
        <BrowserRouter>
          <RouteMetadata />
          <AnimatedRoutes />
          <ToastContainer />
        </BrowserRouter>
      </MotionConfig>
    </ErrorBoundary>
  );
};

export default App;
