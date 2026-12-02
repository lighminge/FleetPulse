import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Building2,
  CalendarClock,
  Car,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  LayoutDashboard,
  Printer,
  Users,
  Wifi,
  WifiOff,
  Loader2,
} from 'lucide-react';
import { useFleetStore } from '../../store/useFleetStore';
import { formatClockString } from '../../lib/dateUtils';
import { ThemeToggle } from '../ui/ThemeToggle';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
  accent: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/',
    label: '儀表板',
    shortLabel: '儀表板',
    subtitle: '今日車隊調度 KPI 與模組快速入口',
    icon: LayoutDashboard,
    accent: 'text-blue-600 dark:text-blue-400',
  },
  {
    to: '/daily',
    label: '單日派車單',
    shortLabel: '派車單',
    subtitle: '當日任務追蹤、A4 列印與司機快速加油',
    icon: Printer,
    accent: 'text-amber-600 dark:text-amber-400',
  },
  {
    to: '/dispatch',
    label: '派車排程',
    shortLabel: '排程',
    subtitle: '月曆排班、車輛時段衝突自動偵測',
    icon: CalendarClock,
    accent: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    to: '/dispatches',
    label: '派車單管理',
    shortLabel: '管理',
    subtitle: '派車單清單查詢、日期區間篩選與抵達時間編輯',
    icon: ClipboardList,
    accent: 'text-violet-600 dark:text-violet-400',
  },
  {
    to: '/vehicles',
    label: '車輛資料',
    shortLabel: '車輛',
    subtitle: '車籍檔案、加油紀錄、保養報價與 Excel 匯出',
    icon: Car,
    accent: 'text-sky-600 dark:text-sky-400',
  },
  {
    to: '/statistics',
    label: '統計作業',
    shortLabel: '統計',
    subtitle: '加油支出、保養項目與目的地廠商多維度統計圖表',
    icon: BarChart3,
    accent: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    to: '/drivers',
    label: '司機人事',
    shortLabel: '司機',
    subtitle: '部門人員檔案、代理人與執照健康管理',
    icon: Users,
    accent: 'text-teal-600 dark:text-teal-400',
  },
  {
    to: '/vendors',
    label: '廠商管理',
    shortLabel: '廠商',
    subtitle: '配合廠商聯絡資料、統編與目的地建檔',
    icon: Building2,
    accent: 'text-orange-600 dark:text-orange-400',
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [clock, setClock] = useState(() => formatClockString(new Date()));
  const connectionStatus = useFleetStore((s) => s.connectionStatus);
  const location = useLocation();

  useEffect(() => {
    const id = setInterval(() => {
      setClock(formatClockString(new Date()));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.to === '/'
        ? location.pathname === '/'
        : location.pathname === item.to ||
          location.pathname.startsWith(`${item.to}/`)
    ) ?? NAV_ITEMS[0];

  const renderSyncBadge = (compact = false) => {
    if (connectionStatus === 'online') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {!compact && <span>雲端即時同步</span>}
        </span>
      );
    }
    if (connectionStatus === 'offline') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {!compact && <span>單機離線模式</span>}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        {!compact && <span>建立安全連線...</span>}
      </span>
    );
  };

  return (
    <div className="flex min-h-dvh w-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside
        className={`no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 lg:flex dark:border-slate-800 dark:bg-slate-900/95 ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <NavLink
            to="/"
            className="flex items-center gap-2.5 overflow-hidden focus:outline-none"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/25">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  FleetPulse
                </div>
                <div className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  企業派車指揮中心
                </div>
              </div>
            )}
          </NavLink>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            aria-label={collapsed ? '展開側邊導覽欄' : '收合側邊導覽欄'}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3 custom-scrollbar">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-600/15 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/20'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                  } ${collapsed ? 'justify-center px-2' : ''}`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-5 w-5 shrink-0 transition ${
                        isActive
                          ? 'text-blue-600 dark:text-blue-400'
                          : `${item.accent} opacity-85 group-hover:opacity-100`
                      }`}
                      aria-hidden="true"
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <div className={collapsed ? 'flex justify-center' : ''}>
            {renderSyncBadge(collapsed)}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Status Header */}
        <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md lg:px-6 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex min-w-0 items-center gap-3">
            <NavLink
              to="/"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white lg:hidden"
              aria-label="FleetPulse 首頁"
            >
              <Activity className="h-4 w-4" aria-hidden="true" />
            </NavLink>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                {currentNav.label}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">
                {currentNav.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="lg:hidden">{renderSyncBadge(true)}</div>
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 sm:inline-flex dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span className="font-mono-num">{clock}</span>
            </div>
            <ThemeToggle />
          </div>
        </header>

        {/* Page Outlet */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 pb-24 sm:px-6 lg:pb-10 print:p-0 print:max-w-none">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="行動端主導覽"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div className="flex items-center gap-0.5 overflow-x-auto py-1.5 no-scrollbar">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex min-w-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium transition ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.shortLabel}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
