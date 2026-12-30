import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { I18nProvider, useI18n } from './i18n';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { AudioProvider } from './context/AudioContext';
import AppShell from './components/layout/AppShell';
import { LogoMark, Spinner } from './components/ui/Basics';

import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Khatmas = lazy(() => import('./pages/Khatmas'));
const CreateKhatma = lazy(() => import('./pages/CreateKhatma'));
const KhatmaDetail = lazy(() => import('./pages/KhatmaDetail'));
const Explore = lazy(() => import('./pages/Explore'));
const Join = lazy(() => import('./pages/Join'));
const QuranHub = lazy(() => import('./pages/QuranHub'));
const SurahReader = lazy(() => import('./pages/SurahReader'));
const PageReader = lazy(() => import('./pages/PageReader'));
const JuzReader = lazy(() => import('./pages/JuzReader'));
const Search = lazy(() => import('./pages/Search'));
const Bookmarks = lazy(() => import('./pages/Bookmarks'));
const Notifications = lazy(() => import('./pages/Notifications'));
const History = lazy(() => import('./pages/History'));
const Profile = lazy(() => import('./pages/Profile'));
const NotFound = lazy(() => import('./pages/NotFound'));

function FullScreenLoader() {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg">
      <div className="flex flex-col items-center gap-4">
        <LogoMark size={56} className="animate-pulse-soft" />
        <Spinner />
      </div>
    </div>
  );
}

function RequireAuth({ children, shell = false }: { children: ReactNode; shell?: boolean }) {
  const { user, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <FullScreenLoader />;
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }
  return <>{children}</>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <FullScreenLoader />;
  if (user) {
    const state = location.state as { from?: string } | null;
    return <Navigate to={state?.from || '/dashboard'} replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const { t } = useI18n();
  return (
    <Suspense
      fallback={
        <div className="grid min-h-[50vh] place-items-center">
          <div className="flex flex-col items-center gap-3 text-muted">
            <Spinner className="h-7 w-7" />
            <span className="text-sm">{t('common.loading')}</span>
          </div>
        </div>
      }
    >
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route
          path="/login"
          element={
            <PublicOnly>
              <Login />
            </PublicOnly>
          }
        />
        <Route
          path="/register"
          element={
            <PublicOnly>
              <Register />
            </PublicOnly>
          }
        />
        <Route
          path="/join/:code"
          element={
            <RequireAuth>
              <Join />
            </RequireAuth>
          }
        />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/khatmas" element={<Khatmas />} />
          <Route path="/khatmas/new" element={<CreateKhatma />} />
          <Route path="/khatmas/:id" element={<KhatmaDetail />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/quran" element={<QuranHub />} />
          <Route path="/quran/surah/:number" element={<SurahReader />} />
          <Route path="/quran/juz/:number" element={<JuzReader />} />
          <Route path="/quran/page/:page" element={<PageReader />} />
          <Route path="/quran/search" element={<Search />} />
          <Route path="/bookmarks" element={<Bookmarks />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/history" element={<History />} />
          <Route path="/profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <NotificationProvider>
              <AudioProvider>
                <AppRoutes />
              </AudioProvider>
            </NotificationProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
