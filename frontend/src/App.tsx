import React, { Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useAuthStore } from './store/authStore';
import { useUiStore } from './store/uiStore';
import { AppShell } from './layouts/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer } from './components/ui/Primitives';
import { LandingPage } from './pages/LandingPage';

// Route-level code splitting keeps landing initial load slim
const LoginPage = React.lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.LoginPage })));
const RegisterPage = React.lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.RegisterPage })));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ExplorePage = React.lazy(() => import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })));
const LeaderboardPage = React.lazy(() => import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
const ProfilePage = React.lazy(() => import('./pages/UtilityPages').then((m) => ({ default: m.ProfilePage })));
const PublicProfilePage = React.lazy(() =>
  import('./pages/PublicProfilePage').then((m) => ({ default: m.PublicProfilePage }))
);
const SettingsPage = React.lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const WorkshopPage = React.lazy(() =>
  import('./pages/WorkshopPage').then((m) => ({ default: m.WorkshopPage }))
);
const ProgrammingStudioPage = React.lazy(() =>
  import('./pages/ProgrammingStudioPage').then((m) => ({ default: m.ProgrammingStudioPage }))
);
const BattleArenaPage = React.lazy(() =>
  import('./pages/BattleArenaPage').then((m) => ({ default: m.BattleArenaPage }))
);

const PageLoader: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center text-xs font-mono-tech text-[var(--text-secondary)]">
    LOADING ENGINEERING MODULE...
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token, initialized } = useAuthStore();
  if (!initialized && token) {
    return (
      <div className="min-h-screen bg-[var(--bg-main)] flex items-center justify-center text-xs font-mono-tech text-[var(--text-secondary)]">
        INITIALIZING DOOMBOT WORKSPACE...
      </div>
    );
  }
  if (!user && !token) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const AnimatedRoutes: React.FC = () => {
  const location = useLocation();
  const routeKey = location.pathname.startsWith('/app') ? '/app' : location.pathname;

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={routeKey}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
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
              <Route path="studio" element={<ProgrammingStudioPage />} />
              <Route path="arena" element={<BattleArenaPage />} />
              <Route path="explore" element={<ExplorePage />} />
              <Route path="leaderboard" element={<LeaderboardPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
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
          <AnimatedRoutes />
          <ToastContainer />
        </BrowserRouter>
      </MotionConfig>
    </ErrorBoundary>
  );
};

export default App;
