import { useEffect, useMemo, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ShieldAlert, LogOut } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { DailyDispatchPage } from './pages/DailyDispatchPage';
import { DispatchSchedulePage } from './pages/DispatchSchedulePage';
import { OutsourcedReturnsPage } from './pages/OutsourcedReturnsPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { DispatchManagementPage } from './pages/DispatchManagementPage';
import { VehiclesPage } from './pages/VehiclesPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { DriversPage } from './pages/DriversPage';
import { VendorsPage } from './pages/VendorsPage';
import { SystemManagementPage } from './pages/SystemManagementPage';
import { useFleetStore } from './store/useFleetStore';
import {
  ALL_MODULE_KEYS,
  getFirstAllowedPath,
  resolveSessionPermissions,
} from './lib/permissions';
import type { AccountPermissions, AppModuleKey } from './types/fleet';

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
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<LoginPage />} />
        </Routes>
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
        </AppShell>
      )}
    </HashRouter>
  );
}
