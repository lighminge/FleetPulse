import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Boxes,
  Building2,
  CalendarClock,
  Car,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  LayoutDashboard,
  Loader2,
  LogOut,
  PackageCheck,
  Printer,
  Radio,
  ShieldCheck,
  Truck,
  User,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../../store/useFleetStore';
import {
  formatClockParts,
  getDispatchLiveStatus,
  getTodayString,
} from '../../lib/dateUtils';
import { isVehicleDispatchable } from '../../lib/vehicleUtils';
import {
  isViewOnlyPermission,
  resolveSessionPermissions,
} from '../../lib/permissions';
import {
  fetchStartupLocalWeather,
  loadCachedStartupLocalWeather,
  type LocalStartupWeather,
} from '../../lib/weatherService';
import type { AppModuleKey } from '../../types/fleet';
import { ThemeToggle } from '../ui/ThemeToggle';
import { WeatherIcon } from '../ui/WeatherBadge';
import {
  OccMotionToggleButton,
  OccSidebarMiniTrack2D,
} from '../ui/OccMetro2DScene';
import { useOccMotionPreference } from '../../lib/occMotion';

interface NavItem {
  moduleKey: AppModuleKey;
  to: string;
  lineCode: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
  iconAnimClass: string;
  badgeBg: string;
  activeRing: string;
  barColor: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    moduleKey: 'dashboard',
    to: '/',
    lineCode: 'OCC',
    label: '行控儀表板',
    shortLabel: '行控',
    subtitle: '車隊即時運行軌道模擬盤、營運 KPI 與路線總控入口',
    icon: LayoutDashboard,
    iconAnimClass: 'occ-icon-anim-pulse',
    badgeBg: 'bg-cyan-600 text-white dark:bg-cyan-500 dark:text-slate-950',
    activeRing:
      'bg-cyan-50/90 text-cyan-900 ring-1 ring-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-200 dark:ring-cyan-400/35',
    barColor: 'bg-cyan-500',
  },
  {
    moduleKey: 'daily',
    to: '/daily',
    lineCode: 'L1',
    label: '單日派車單',
    shortLabel: '派車單',
    subtitle: '當日車次執行追蹤、回到廠區回報、司機加油與 A4 列印',
    icon: Printer,
    iconAnimClass: 'occ-icon-anim-print',
    badgeBg: 'bg-yellow-500 text-slate-950 dark:bg-yellow-400 dark:text-slate-950',
    activeRing:
      'bg-yellow-50/95 text-yellow-950 ring-1 ring-yellow-500/40 dark:bg-yellow-500/15 dark:text-yellow-200 dark:ring-yellow-400/40',
    barColor: 'bg-yellow-500',
  },
  {
    moduleKey: 'dispatch',
    to: '/dispatch',
    lineCode: 'L2',
    label: '派車排程',
    shortLabel: '排程',
    subtitle: '月曆閉塞區間排班、同車時段衝突與維修車輛鎖定偵測',
    icon: CalendarClock,
    iconAnimClass: 'occ-icon-anim-swing',
    badgeBg: 'bg-blue-600 text-white dark:bg-blue-500 dark:text-white',
    activeRing:
      'bg-blue-50/90 text-blue-900 ring-1 ring-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200 dark:ring-blue-400/35',
    barColor: 'bg-blue-500',
  },
  {
    moduleKey: 'outsourcedReturns',
    to: '/outsourced-returns',
    lineCode: 'L3',
    label: '託外物料回廠',
    shortLabel: '物料回廠',
    subtitle: '託外完工登錄、空檔派車、司機回廠與倉管物料入庫管理',
    icon: PackageCheck,
    iconAnimClass: 'occ-icon-anim-bounce',
    badgeBg: 'bg-pink-600 text-white dark:bg-pink-500 dark:text-white',
    activeRing:
      'bg-pink-50/90 text-pink-900 ring-1 ring-pink-500/30 dark:bg-pink-500/15 dark:text-pink-200 dark:ring-pink-400/35',
    barColor: 'bg-pink-500',
  },
  {
    moduleKey: 'materials',
    to: '/materials',
    lineCode: 'L4',
    label: '物料管理',
    shortLabel: '物料',
    subtitle: '物料主檔維護、PCS／KG 雙計量管理、預設容器與庫存查詢',
    icon: Boxes,
    iconAnimClass: 'occ-icon-anim-float',
    badgeBg: 'bg-lime-600 text-white dark:bg-lime-500 dark:text-slate-950',
    activeRing:
      'bg-lime-50/90 text-lime-950 ring-1 ring-lime-500/35 dark:bg-lime-500/15 dark:text-lime-200 dark:ring-lime-400/35',
    barColor: 'bg-lime-500',
  },
  {
    moduleKey: 'dispatches',
    to: '/dispatches',
    lineCode: 'L5',
    label: '派車單管理',
    shortLabel: '管理',
    subtitle: '全域派車紀錄查詢、日期區間篩選與抵達時間校時',
    icon: ClipboardList,
    iconAnimClass: 'occ-icon-anim-nod',
    badgeBg: 'bg-violet-600 text-white dark:bg-violet-500 dark:text-white',
    activeRing:
      'bg-violet-50/90 text-violet-900 ring-1 ring-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-400/35',
    barColor: 'bg-violet-500',
  },
  {
    moduleKey: 'vehicles',
    to: '/vehicles',
    lineCode: 'L6',
    label: '車輛資料',
    shortLabel: '車輛',
    subtitle: '車隊編組檔案、留廠維修管制、加油與保養紀錄管理',
    icon: Car,
    iconAnimClass: 'occ-icon-anim-drive',
    badgeBg: 'bg-amber-800 text-white dark:bg-amber-700 dark:text-white',
    activeRing:
      'bg-amber-50/90 text-amber-950 ring-1 ring-amber-700/35 dark:bg-amber-700/20 dark:text-amber-200 dark:ring-amber-500/40',
    barColor: 'bg-amber-700',
  },
  {
    moduleKey: 'statistics',
    to: '/statistics',
    lineCode: 'L7',
    label: '統計作業',
    shortLabel: '統計',
    subtitle: '油料能耗、維保項目與沿線站點廠商多維度營運分析',
    icon: BarChart3,
    iconAnimClass: 'occ-icon-anim-chart',
    badgeBg: 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white',
    activeRing:
      'bg-emerald-50/90 text-emerald-900 ring-1 ring-emerald-600/30 dark:bg-emerald-600/15 dark:text-emerald-200 dark:ring-emerald-400/35',
    barColor: 'bg-emerald-600',
  },
  {
    moduleKey: 'drivers',
    to: '/drivers',
    lineCode: 'L8',
    label: '司機人事',
    shortLabel: '司機',
    subtitle: '部門司機員編制、請假行事曆與執照健康管理',
    icon: Users,
    iconAnimClass: 'occ-icon-anim-wave',
    badgeBg: 'bg-slate-700 text-white dark:bg-slate-500 dark:text-white',
    activeRing:
      'bg-slate-100 text-slate-900 ring-1 ring-slate-500/35 dark:bg-slate-700/40 dark:text-slate-100 dark:ring-slate-400/40',
    barColor: 'bg-slate-600',
  },
  {
    moduleKey: 'vendors',
    to: '/vendors',
    lineCode: 'L9',
    label: '廠商管理',
    shortLabel: '廠商',
    subtitle: '沿線站點配合廠商窗口、統編與郵遞區號地址建檔',
    icon: Building2,
    iconAnimClass: 'occ-icon-anim-rise',
    badgeBg: 'bg-orange-500 text-white dark:bg-orange-500 dark:text-slate-950',
    activeRing:
      'bg-orange-50/90 text-orange-900 ring-1 ring-orange-500/30 dark:bg-orange-500/15 dark:text-orange-200 dark:ring-orange-400/35',
    barColor: 'bg-orange-500',
  },
  {
    moduleKey: 'system',
    to: '/system',
    lineCode: 'SYS',
    label: '系統管理',
    shortLabel: '系統',
    subtitle: '系統登入帳號維護、司機對應與各功能權限維護',
    icon: ShieldCheck,
    iconAnimClass: 'occ-icon-anim-shield',
    badgeBg: 'bg-red-700 text-white dark:bg-red-600 dark:text-white',
    activeRing:
      'bg-red-50/90 text-red-900 ring-1 ring-red-600/30 dark:bg-red-600/15 dark:text-red-200 dark:ring-red-400/35',
    barColor: 'bg-red-700',
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const { motionPaused, toggleMotionPaused } = useOccMotionPreference();
  const [now, setNow] = useState(() => new Date());
  const [localWeather, setLocalWeather] = useState<LocalStartupWeather | null>(
    () => loadCachedStartupLocalWeather()
  );
  const [refreshingLocalWeather, setRefreshingLocalWeather] = useState(false);
  const connectionStatus = useFleetStore((s) => s.connectionStatus);
  const vehicles = useFleetStore((s) => s.vehicles);
  const drivers = useFleetStore((s) => s.drivers);
  const dispatches = useFleetStore((s) => s.dispatches);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const authSession = useFleetStore((s) => s.authSession);
  const systemAccounts = useFleetStore((s) => s.systemAccounts);
  const logout = useFleetStore((s) => s.logout);
  const location = useLocation();

  const currentPermissions = useMemo(
    () => resolveSessionPermissions(authSession, systemAccounts),
    [authSession, systemAccounts]
  );

  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => Boolean(currentPermissions[item.moduleKey]?.enabled)),
    [currentPermissions]
  );

  const boundDriverName = useMemo(() => {
    if (!authSession?.driverId) return '';
    return drivers.find((d) => d.id === authSession.driverId)?.name || '';
  }, [authSession, drivers]);

  const handleLogout = () => {
    logout();
    toast.info('已登出系統');
  };

  const outsourcedAlertCount = useMemo(
    () =>
      outsourcedReturns.filter((r) => {
        if (r.status === 'warehoused') return false;
        if (r.status === 'returned') return true;
        return !(
          r.status === 'dispatched' &&
          r.dispatchId &&
          dispatches.some((d) => d.id === r.dispatchId)
        );
      }).length,
    [outsourcedReturns, dispatches]
  );

  useEffect(() => {
    const id = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // 系統開啟／登入進入主畫面時，自動偵測並顯示所在地天氣狀況
  useEffect(() => {
    let cancelled = false;
    void fetchStartupLocalWeather(false).then((data) => {
      if (!cancelled) setLocalWeather(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefreshLocalWeather = async () => {
    if (refreshingLocalWeather) return;
    setRefreshingLocalWeather(true);
    try {
      const next = await fetchStartupLocalWeather(true);
      setLocalWeather(next);
      toast.success(
        `已更新所在地（${next.locationLabel}）天氣：${next.condition}${next.tempC !== undefined ? ` ${next.tempC}°C` : ''}`
      );
    } finally {
      setRefreshingLocalWeather(false);
    }
  };

  const clock = formatClockParts(now);

  const currentNav =
    visibleNavItems.find((item) =>
      item.to === '/'
        ? location.pathname === '/'
        : location.pathname === item.to ||
          location.pathname.startsWith(`${item.to}/`)
    ) ??
    visibleNavItems[0] ??
    NAV_ITEMS[0];

  const currentModulePerm = currentPermissions[currentNav.moduleKey];
  const currentModuleIsViewOnly = isViewOnlyPermission(currentModulePerm);

  const todayStr = getTodayString();

  const liveTelemetry = useMemo(() => {
    const todayTrips = dispatches.filter((d) => d.date === todayStr);
    let active = 0;
    let upcoming = 0;
    let arrived = 0;
    for (const d of todayTrips) {
      if (d.arrivedAt) {
        arrived++;
      } else {
        const st = getDispatchLiveStatus(d.date, d.startTime, d.endTime, now);
        if (st === 'active') active++;
        else if (st === 'upcoming') upcoming++;
      }
    }
    const activeVehicles = vehicles.filter((v) =>
      isVehicleDispatchable(v)
    ).length;
    return {
      totalToday: todayTrips.length,
      active,
      upcoming,
      arrived,
      activeVehicles,
      totalVehicles: vehicles.length,
    };
  }, [dispatches, vehicles, todayStr, now]);

  const renderSyncBadge = (compact = false) => {
    if (connectionStatus === 'online') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300">
          <span
            className="occ-beacon h-2 w-2 shrink-0 rounded-full bg-emerald-500 dark:bg-emerald-400"
            aria-hidden="true"
          />
          <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {!compact && (
            <span className="font-mono-num tracking-tight">
              ONLINE · 雲端同步
            </span>
          )}
        </span>
      );
    }
    if (connectionStatus === 'offline') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300">
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {!compact && (
            <span className="font-mono-num tracking-tight">
              OFFLINE · 單機模式
            </span>
          )}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
        <Loader2
          className="h-3.5 w-3.5 shrink-0 animate-spin"
          aria-hidden="true"
        />
        {!compact && (
          <span className="font-mono-num tracking-tight">SYNCING...</span>
        )}
      </span>
    );
  };

  return (
    <div className="flex min-h-dvh w-full">
      {/* Desktop Left OCC Navigation Console */}
      <aside
        className={`no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-slate-300/80 bg-white/95 transition-[width] duration-200 lg:flex dark:border-cyan-950/80 dark:bg-[#08101f]/95 ${
          collapsed ? 'w-[78px]' : 'w-64'
        }`}
      >
        {/* Top MRT Multi-Line Accent Strip（含柔和 2D 行控流光） */}
        <div
          className="occ-metro-strip grid h-1 w-full grid-cols-11 shrink-0"
          aria-hidden="true"
        >
          <div className="bg-cyan-500" />
          <div className="bg-yellow-500" />
          <div className="bg-blue-600" />
          <div className="bg-pink-600" />
          <div className="bg-lime-500" />
          <div className="bg-violet-600" />
          <div className="bg-amber-800" />
          <div className="bg-emerald-700" />
          <div className="bg-slate-600" />
          <div className="bg-orange-500" />
          <div className="bg-red-700" />
        </div>

        {/* OCC Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200/90 px-3.5 dark:border-slate-800/90">
          <NavLink
            to="/"
            className="flex items-center gap-2.5 overflow-hidden focus:outline-none"
          >
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/40 bg-slate-950 text-cyan-400 shadow-sm shadow-cyan-500/20">
              <Radio className="h-5 w-5" aria-hidden="true" />
              <span className="occ-radar-ring" aria-hidden="true" />
              <span
                className="occ-beacon absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950 bg-emerald-400"
                aria-hidden="true"
              />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-white">
                    FleetPulse
                  </span>
                  <span className="occ-line-badge bg-cyan-600 px-1.5 py-0.5 text-[10px] text-white dark:bg-cyan-500 dark:text-slate-950">
                    OCC
                  </span>
                </div>
                <div className="truncate text-[11px] font-semibold tracking-wide text-slate-500 dark:text-cyan-300/75">
                  捷運行控調度中心
                </div>
              </div>
            )}
          </NavLink>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-slate-400 transition hover:border-slate-200 hover:bg-slate-100 hover:text-slate-700 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-cyan-300 cursor-pointer"
            aria-label={collapsed ? '展開行控導覽欄' : '收合行控導覽欄'}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation Section Header */}
        {!collapsed && (
          <div className="flex items-center justify-between px-4 pt-3.5 pb-1.5">
            <span className="font-mono-num text-[10px] font-bold tracking-widest text-slate-400 uppercase dark:text-slate-500">
              CONTROL LINES
            </span>
            <span className="font-mono-num text-[10px] font-semibold text-cyan-700 dark:text-cyan-400/80">
              {visibleNavItems.length} MODULES
            </span>
          </div>
        )}

        {/* MRT Line Navigation Links（含 2D 垂直捷運軌道訊號流與站點動態） */}
        <nav
          aria-label="行控中心主導覽"
          className="relative flex-1 space-y-1 overflow-y-auto px-2.5 py-2 custom-scrollbar"
        >
          {/* 2D 縱向捷運軌道主幹線與訊號光點 */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-4 bottom-4 w-0.5 overflow-hidden rounded-full bg-slate-200/90 dark:bg-cyan-950/90 ${
              collapsed ? 'left-1/2 -translate-x-1/2' : 'left-[37px]'
            }`}
          >
            <span className="occ-sidebar-rail-pulse" />
          </div>

          {visibleNavItems.map((item, navIdx) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={
                  collapsed ? `${item.lineCode} ${item.label}` : undefined
                }
                className={({ isActive }) =>
                  `occ-nav-item group relative z-10 flex items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-sm font-semibold ${
                    isActive
                      ? item.activeRing
                      : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                  } ${collapsed ? 'justify-center px-1.5' : ''}`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        className={`occ-beacon absolute top-2 bottom-2 left-0 w-1 rounded-r-full ${item.barColor}`}
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`occ-line-badge relative z-10 h-6 w-9 shrink-0 text-[10px] shadow-xs transition-transform duration-200 group-hover:scale-105 ${
                        isActive ? 'occ-nav-badge-sheen ring-2 ring-white/30 dark:ring-cyan-300/30' : ''
                      } ${item.badgeBg}`}
                    >
                      {item.lineCode}
                    </span>
                    {!collapsed && (
                      <>
                        <span className="flex-1 truncate">{item.label}</span>
                        {item.to === '/outsourced-returns' &&
                          outsourcedAlertCount > 0 && (
                            <span
                              title="待派車與待倉管入庫合計筆數"
                              className="occ-beacon font-mono-num rounded-full bg-pink-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white shadow-xs shadow-pink-600/40"
                            >
                              {outsourcedAlertCount}
                            </span>
                          )}
                        <span
                          aria-hidden="true"
                          style={{
                            ['--nav-icon-delay' as string]: `${(navIdx * 0.28).toFixed(2)}s`,
                          }}
                          className={`occ-nav-icon-2d ${item.iconAnimClass} inline-flex shrink-0 items-center justify-center`}
                        >
                          <Icon
                            className={`h-4 w-4 transition-opacity duration-200 ${
                              isActive
                                ? 'opacity-100'
                                : 'opacity-65 group-hover:opacity-100'
                            }`}
                            aria-hidden="true"
                          />
                        </span>
                      </>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* 左側功能列底部 2D 極簡捷運行控軌道飾條 */}
        <OccSidebarMiniTrack2D collapsed={collapsed} />
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top OCC Master Header */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-300/80 bg-white/92 backdrop-blur-md dark:border-cyan-950/90 dark:bg-[#091224]/92">
          <div className="flex h-16 items-center justify-between gap-3 px-4 lg:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <NavLink
                to="/"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/40 bg-slate-950 text-cyan-400 lg:hidden"
                aria-label="FleetPulse OCC 首頁"
              >
                <Radio className="h-4 w-4" aria-hidden="true" />
              </NavLink>
              <span
                className={`occ-line-badge hidden h-7 px-2.5 text-xs shadow-xs sm:inline-flex ${currentNav.badgeBg}`}
              >
                {currentNav.lineCode}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                    {currentNav.label}
                  </h1>
                  <span className="font-mono-num hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-slate-500 xl:inline-block dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-cyan-300/80">
                    OCC-SYS
                  </span>
                </div>
                <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">
                  {currentNav.subtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
              <div className="lg:hidden">{renderSyncBadge(true)}</div>

              {/* 系統開啟時所在地天氣狀況（置於頂部日期與時間左側） */}
              <button
                type="button"
                onClick={() => void handleRefreshLocalWeather()}
                disabled={refreshingLocalWeather}
                aria-label="所在地即時天氣狀況（點擊重新整理）"
                title={
                  localWeather
                    ? `所在地天氣：${localWeather.locationLabel} · ${localWeather.condition}${localWeather.tempC !== undefined ? ` ${localWeather.tempC}°C` : ''}（記錄時間 ${localWeather.recordedAt}，點擊可更新）`
                    : '正在取得系統開啟時所在地天氣...'
                }
                className="occ-readout inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-cyan-400/70 disabled:opacity-70 dark:text-slate-200 cursor-pointer"
              >
                {localWeather ? (
                  <>
                    <WeatherIcon
                      type={localWeather.icon}
                      className="h-4 w-4 shrink-0"
                    />
                    <span className="max-w-[72px] truncate text-slate-600 dark:text-sky-300">
                      {localWeather.locationLabel}
                    </span>
                    <span className="text-slate-900 dark:text-white">
                      {localWeather.condition}
                    </span>
                    {localWeather.tempC !== undefined && (
                      <span className="font-mono-num text-amber-600 dark:text-amber-300">
                        {localWeather.tempC}°C
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-400">
                    天氣定位中...
                  </span>
                )}
              </button>

              {/* OCC Master Digital Clock */}
              <div
                aria-label="行控中心標準時間"
                className="occ-readout hidden items-center gap-2 rounded-xl px-3 py-1.5 sm:inline-flex"
              >
                <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {clock.date}
                </span>
                <span
                  className="h-3.5 w-px bg-slate-300 dark:bg-slate-700"
                  aria-hidden="true"
                />
                <span className="font-mono-num text-sm font-bold tracking-wider text-cyan-700 dark:text-cyan-300">
                  {clock.time}
                </span>
              </div>

              {/* 目前登入身分與登出按鈕 */}
              {authSession && (
                <div className="flex items-center gap-1.5">
                  <div
                    className={`hidden items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold md:inline-flex ${
                      authSession.mode === 'driver-quick'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200'
                    }`}
                    title={`帳號：${authSession.username}${boundDriverName ? `｜對應司機：${boundDriverName}` : ''}`}
                  >
                    {authSession.mode === 'driver-quick' ? (
                      <Truck
                        className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <User
                        className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400"
                        aria-hidden="true"
                      />
                    )}
                    <span className="max-w-[140px] truncate">
                      {authSession.displayName}
                    </span>
                    {authSession.mode === 'account' && boundDriverName && (
                      <span className="rounded bg-teal-100 px-1.5 py-px text-[10px] font-bold text-teal-800 dark:bg-teal-500/20 dark:text-teal-300">
                        司機：{boundDriverName}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="登出系統"
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">登出</span>
                  </button>
                </div>
              )}

              <ThemeToggle />
            </div>
          </div>

          {/* Slim OCC Operational Status Ribbon */}
          <div className="hidden items-center justify-between border-t border-slate-200/80 bg-slate-100/80 px-6 py-1.5 text-[11px] font-semibold text-slate-600 md:flex dark:border-slate-800/90 dark:bg-[#060c18]/90 dark:text-slate-300">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    connectionStatus === 'offline'
                      ? 'bg-amber-500'
                      : 'occ-beacon bg-emerald-500 dark:bg-emerald-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono-num tracking-wide text-slate-700 dark:text-slate-200">
                  {connectionStatus === 'offline'
                    ? 'STANDBY · 本地備援運作中'
                    : 'NORMAL · 全線調度運作正常'}
                </span>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="text-slate-500 dark:text-slate-400">
                今日行駛中{' '}
                <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                  {liveTelemetry.active}
                </strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                即將發車{' '}
                <strong className="font-mono-num text-amber-700 dark:text-amber-400">
                  {liveTelemetry.upcoming}
                </strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                已抵達{' '}
                <strong className="font-mono-num text-cyan-700 dark:text-cyan-400">
                  {liveTelemetry.arrived}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono-num text-[11px]">
              <span className="text-slate-500 dark:text-slate-400">
                服役可用{' '}
                <strong className="text-slate-800 dark:text-white">
                  {liveTelemetry.activeVehicles}/{liveTelemetry.totalVehicles}
                </strong>{' '}
                輛
              </span>
              <span className="hidden items-center gap-1 lg:inline-flex" aria-hidden="true">
                <span className="occ-beacon h-2 w-2 rounded-xs bg-cyan-500" />
                <span className="h-2 w-2 rounded-xs bg-amber-500" />
                <span className="h-2 w-2 rounded-xs bg-blue-500" />
                <span className="h-2 w-2 rounded-xs bg-violet-500" />
                <span className="occ-beacon h-2 w-2 rounded-xs bg-emerald-500" />
                <span className="h-2 w-2 rounded-xs bg-orange-500" />
              </span>
              <OccMotionToggleButton
                paused={motionPaused}
                onToggle={toggleMotionPaused}
              />
            </div>
          </div>
        </header>

        {/* Page Outlet */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 pb-24 sm:px-6 lg:pb-10 print:max-w-none print:p-0">
          {currentModuleIsViewOnly && (
            <div
              role="status"
              className="no-print mb-4 flex items-center gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-200"
            >
              <Eye
                className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                aria-hidden="true"
              />
              <span>
                唯讀瀏覽模式：您的帳號於「{currentNav.label}」目前僅具瀏覽權限，無法進行新增、修改或刪除操作。
              </span>
            </div>
          )}
          <div key={location.pathname} className="occ-page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom OCC Navigation */}
      <nav
        aria-label="行動端主導覽"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-300/80 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden dark:border-cyan-950/90 dark:bg-[#08101f]/95"
      >
        <div className="flex items-center gap-0.5 overflow-x-auto py-1.5 no-scrollbar">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex min-w-[58px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold transition ${
                    isActive
                      ? 'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-400/30'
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
