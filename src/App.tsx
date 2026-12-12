import { lazy, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ShieldAlert, LogOut } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { useFleetStore } from './store/useFleetStore';
import {
  ALL_MODULE_KEYS,
  getFirstAllowedPath,
  resolveSessionPermissions,
} from './lib/permissions';
import type { AccountPermissions, AppModuleKey } from './types/fleet';

const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage }))
);
const DailyDispatchPage = lazy(() =>
  import('./pages/DailyDispatchPage').then((m) => ({
    default: m.DailyDispatchPage,
  }))
);
const DispatchSchedulePage = lazy(() =>
  import('./pages/DispatchSchedulePage').then((m) => ({
    default: m.DispatchSchedulePage,
  }))
);
const OutsourcedReturnsPage = lazy(() =>
  import('./pages/OutsourcedReturnsPage').then((m) => ({
    default: m.OutsourcedReturnsPage,
  }))
);
const MaterialsPage = lazy(() =>
  import('./pages/MaterialsPage').then((m) => ({ default: m.MaterialsPage }))
);
const DispatchManagementPage = lazy(() =>
  import('./pages/DispatchManagementPage').then((m) => ({
    default: m.DispatchManagementPage,
  }))
);
const VehiclesPage = lazy(() =>
  import('./pages/VehiclesPage').then((m) => ({ default: m.VehiclesPage }))
);
const StatisticsPage = lazy(() =>
  import('./pages/StatisticsPage').then((m) => ({ default: m.StatisticsPage }))
);
const DriversPage = lazy(() =>
  import('./pages/DriversPage').then((m) => ({ default: m.DriversPage }))
);
const VendorsPage = lazy(() =>
  import('./pages/VendorsPage').then((m) => ({ default: m.VendorsPage }))
);
const SystemManagementPage = lazy(() =>
  import('./pages/SystemManagementPage').then((m) => ({
    default: m.SystemManagementPage,
  }))
);

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6">
      <div className="flex items-center gap-3 rounded-2xl border border-cyan-500/30 bg-white/80 px-5 py-3 text-sm font-bold text-slate-700 shadow-sm backdrop-blur-md dark:bg-slate-900/80 dark:text-cyan-200">
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-500 border-t-transparent"
          aria-hidden="true"
        />
        模組載入中…
      </div>
    </div>
  );
}

function ModuleRouteGuard({
  moduleKey,
  permissions,
  fallbackPath,
  children,
}: {
  moduleKey: AppModuleKey;
  permissions: AccountPermissions;
  fallbackPath: string;
  children: ReactNode;
}) {
  if (!permissions[moduleKey]?.enabled) {
    return <Navigate to={fallbackPath} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const initSync = useFleetStore((s) => s.initSync);
  const authSession = useFleetStore((s) => s.authSession);
  const systemAccounts = useFleetStore((s) => s.systemAccounts);
  const logout = useFleetStore((s) => s.logout);
  const checkSessionExpiry = useFleetStore((s) => s.checkSessionExpiry);

  useEffect(() => {
    initSync();
  }, [initSync]);

  // 每分鐘自動檢查 12 小時登入階段是否已逾期
  useEffect(() => {
    if (!authSession) return;
    checkSessionExpiry();
    const timer = window.setInterval(() => {
      checkSessionExpiry();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [authSession, checkSessionExpiry]);

  const permissions = useMemo(
    () => resolveSessionPermissions(authSession, systemAccounts),
    [authSession, systemAccounts]
  );

  const hasAnyAllowedModule = useMemo(
    () => ALL_MODULE_KEYS.some((k) => permissions[k]?.enabled),
    [permissions]
  );

  const firstAllowedPath = useMemo(
    () => getFirstAllowedPath(permissions),
    [permissions]
  );

  return (
    <HashRouter>
      <Toaster
        position="top-center"
        richColors
        toastOptions={{
          duration: 2400,
          className: 'no-print font-sans',
        }}
      />

      {!authSession ? (
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="*" element={<LoginPage />} />
          </Routes>
        </Suspense>
      ) : !hasAnyAllowedModule ? (
        <div className="flex min-h-dvh items-center justify-center bg-slate-100 p-6 dark:bg-[#050b16]">
          <div className="occ-panel max-w-md rounded-2xl p-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
              目前帳號尚未配置任何可用功能
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              請聯絡系統管理員於「系統管理 → 權限維護」為帳號「
              {authSession.username}」開通使用權限。
            </p>
            <button
              type="button"
              onClick={logout}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              返回登入畫面
            </button>
          </div>
        </div>
      ) : (
        <AppShell>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
            <Route
              path="/"
              element={
                <ModuleRouteGuard
                  moduleKey="dashboard"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <HomePage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/daily"
              element={
                <ModuleRouteGuard
                  moduleKey="daily"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <DailyDispatchPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/dispatch"
              element={
                <ModuleRouteGuard
                  moduleKey="dispatch"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <DispatchSchedulePage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/outsourced-returns"
              element={
                <ModuleRouteGuard
                  moduleKey="outsourcedReturns"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <OutsourcedReturnsPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/materials"
              element={
                <ModuleRouteGuard
                  moduleKey="materials"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <MaterialsPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/dispatches"
              element={
                <ModuleRouteGuard
                  moduleKey="dispatches"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <DispatchManagementPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/vehicles"
              element={
                <ModuleRouteGuard
                  moduleKey="vehicles"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <VehiclesPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/statistics"
              element={
                <ModuleRouteGuard
                  moduleKey="statistics"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <StatisticsPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/drivers"
              element={
                <ModuleRouteGuard
                  moduleKey="drivers"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <DriversPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/vendors"
              element={
                <ModuleRouteGuard
                  moduleKey="vendors"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <VendorsPage />
                </ModuleRouteGuard>
              }
            />
            <Route
              path="/system"
              element={
                <ModuleRouteGuard
                  moduleKey="system"
                  permissions={permissions}
                  fallbackPath={firstAllowedPath}
                >
                  <SystemManagementPage />
                </ModuleRouteGuard>
              }
            />
            <Route path="*" element={<Navigate to={firstAllowedPath} replace />} />
            </Routes>
          </Suspense>
        </AppShell>
      )}
    </HashRouter>
  );
}
