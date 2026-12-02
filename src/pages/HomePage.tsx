import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarClock,
  Car,
  ClipboardList,
  Droplets,
  MapPin,
  MapPinCheck,
  Printer,
  Users,
  Wrench,
  Activity,
  Clock,
} from 'lucide-react';
import { useFleetStore } from '../store/useFleetStore';
import {
  getCurrentMonthString,
  getDispatchLiveStatus,
  getTodayString,
  resolveDispatchAccent,
} from '../lib/dateUtils';

export function HomePage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const drivers = useFleetStore((s) => s.drivers);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);

  const todayStr = getTodayString();
  const currentMonth = getCurrentMonthString();

  const kpi = useMemo(() => {
    const todayDispatches = dispatches
      .filter((d) => d.date === todayStr)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

    let activeCount = 0;
    let upcomingCount = 0;
    let completedCount = 0;
    let todayTotalHours = 0;
    let todayArrivedCount = 0;
    const todayVehicleIds = new Set<string>();
    const todayDriverIds = new Set<string>();
    const now = new Date();

    for (const d of todayDispatches) {
      const status = getDispatchLiveStatus(d.date, d.startTime, d.endTime, now);
      if (status === 'active') activeCount++;
      else if (status === 'upcoming') upcomingCount++;
      else if (status === 'completed') completedCount++;
      todayTotalHours += Number(d.hours) || 0;
      if (d.arrivedAt) todayArrivedCount++;
      if (d.vehicleId) todayVehicleIds.add(d.vehicleId);
      if (d.driverId) todayDriverIds.add(d.driverId);
    }

    const activeVehicles = vehicles.filter((v) => v.isScrapped !== '是');
    const truckCount = activeVehicles.filter((v) => v.type === '貨車').length;
    const carCount = activeVehicles.filter((v) => v.type === '小客車').length;

    let monthFuelCost = 0;
    let monthFuelCount = 0;
    let monthMainCost = 0;
    let monthMainCount = 0;

    for (const v of vehicles) {
      for (const f of v.fuelLogs || []) {
        if ((f.date || '').startsWith(currentMonth)) {
          monthFuelCost += Number(f.cost) || 0;
          monthFuelCount++;
        }
      }
      for (const m of v.maintenanceLogs || []) {
        if ((m.date || '').startsWith(currentMonth)) {
          monthMainCost += Number(m.totalCost) || 0;
          monthMainCount++;
        }
      }
    }

    return {
      todayDispatches,
      activeCount,
      upcomingCount,
      completedCount,
      todayTotalHours,
      todayArrivedCount,
      todayVehicleCount: todayVehicleIds.size,
      todayDriverCount: todayDriverIds.size,
      activeVehiclesCount: activeVehicles.length,
      totalVehiclesCount: vehicles.length,
      truckCount,
      carCount,
      monthFuelCost,
      monthFuelCount,
      monthMainCost,
      monthMainCount,
    };
  }, [vehicles, dispatches, todayStr, currentMonth]);

  const moduleCards = [
    {
      to: '/daily',
      title: '單日派車單',
      desc: '檢視今日執行任務、司機快速加油與 A4 黑白派車單列印',
      icon: Printer,
      badge: `今日 ${kpi.todayDispatches.length} 筆`,
      iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
      borderHover: 'hover:border-amber-300 dark:hover:border-amber-500/40',
    },
    {
      to: '/dispatch',
      title: '派車排程',
      desc: '月曆式派班調度，自動偵測同車時段衝突與跨日時長',
      icon: CalendarClock,
      badge: `共 ${dispatches.length} 筆排程`,
      iconBg: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400',
      borderHover: 'hover:border-indigo-300 dark:hover:border-indigo-500/40',
    },
    {
      to: '/dispatches',
      title: '派車單管理',
      desc: '清單查詢派車紀錄、日期區間篩選、分頁檢視與修改抵達時間',
      icon: ClipboardList,
      badge: `共 ${dispatches.length} 筆明細`,
      iconBg: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
      borderHover: 'hover:border-violet-300 dark:hover:border-violet-500/40',
    },
    {
      to: '/vehicles',
      title: '車輛資料',
      desc: '管理車籍檔案、加油紀錄、保養報價明細與區間 Excel 匯出',
      icon: Car,
      badge: `${kpi.activeVehiclesCount} 輛服役中`,
      iconBg: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400',
      borderHover: 'hover:border-sky-300 dark:hover:border-sky-500/40',
    },
    {
      to: '/statistics',
      title: '統計作業',
      desc: '依日期區間統計加油公升與費用、保養項目與目的地廠商，支援清單與圖表切換',
      icon: BarChart3,
      badge: '圖表 / 清單',
      iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
      borderHover: 'hover:border-emerald-300 dark:hover:border-emerald-500/40',
    },
    {
      to: '/drivers',
      title: '司機人事',
      desc: '依所屬單位管理駕駛資料、同單位代理人與職業執照記錄',
      icon: Users,
      badge: `${drivers.length} 位人員`,
      iconBg: 'bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400',
      borderHover: 'hover:border-teal-300 dark:hover:border-teal-500/40',
    },
    {
      to: '/vendors',
      title: '廠商管理',
      desc: '維護合作廠商聯絡窗口、統一編號、加工性質與配送地址',
      icon: Building2,
      badge: `${vendors.length} 家廠商`,
      iconBg: 'bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400',
      borderHover: 'hover:border-orange-300 dark:hover:border-orange-500/40',
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Summary Section */}
      <section aria-label="今日總覽">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="text-sm font-bold tracking-wide text-slate-700 dark:text-slate-200">
              今日總覽
            </h2>
            <span className="font-mono-num rounded-md bg-slate-200/70 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {todayStr}
            </span>
          </div>
          <Link
            to="/daily"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            前往單日派車單
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1: Today's Dispatches */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                今日派車任務
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.todayDispatches.length}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                趟次
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                進行中 {kpi.activeCount}
              </span>
              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                即將出車 {kpi.upcomingCount}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                已結束 {kpi.completedCount}
              </span>
            </div>
          </div>

          {/* KPI 2: Active Fleet */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                服役可用車輛
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
                <Car className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.activeVehiclesCount}
              </span>
              <span className="font-mono-num text-xs font-medium text-slate-500 dark:text-slate-400">
                / {kpi.totalVehiclesCount} 輛
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>貨車 <strong className="font-mono-num text-slate-700 dark:text-slate-200">{kpi.truckCount}</strong></span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span>小客車 <strong className="font-mono-num text-slate-700 dark:text-slate-200">{kpi.carCount}</strong></span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span>司機 <strong className="font-mono-num text-slate-700 dark:text-slate-200">{drivers.length}</strong></span>
            </div>
          </div>

          {/* KPI 3: Monthly Fuel Spend */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                本月加油支出 ({currentMonth})
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400">
                <Droplets className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-sm font-semibold text-slate-400">NT$</span>
              <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.monthFuelCost.toLocaleString()}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              當月累計登記 <strong className="font-mono-num text-slate-700 dark:text-slate-200">{kpi.monthFuelCount}</strong> 筆加油紀錄
            </p>
          </div>

          {/* KPI 4: Monthly Maintenance Spend */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                本月保養支出 ({currentMonth})
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-sm font-semibold text-slate-400">NT$</span>
              <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.monthMainCost.toLocaleString()}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              當月累計登錄 <strong className="font-mono-num text-slate-700 dark:text-slate-200">{kpi.monthMainCount}</strong> 筆保養工單
            </p>
          </div>
        </div>
      </section>

      {/* Today's Live Dispatch Feed */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              今日即時派車動態
            </h2>
            <span className="font-mono-num rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              共 {kpi.todayDispatches.length} 筆
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/dispatch"
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
            >
              + 登記新派車
            </Link>
          </div>
        </div>

        {/* 今日即時派車統計條 */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
          <span>
            總趟次{' '}
            <strong className="font-mono-num text-sm text-slate-900 dark:text-white">
              {kpi.todayDispatches.length}
            </strong>{' '}
            筆
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>
            預計總時長{' '}
            <strong className="font-mono-num text-sm text-amber-600 dark:text-amber-400">
              {kpi.todayTotalHours.toFixed(1)}
            </strong>{' '}
            h
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>
            出勤車輛{' '}
            <strong className="font-mono-num text-sm text-sky-600 dark:text-sky-400">
              {kpi.todayVehicleCount}
            </strong>{' '}
            輛
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>
            出勤司機{' '}
            <strong className="font-mono-num text-sm text-teal-600 dark:text-teal-400">
              {kpi.todayDriverCount}
            </strong>{' '}
            位
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>
            已抵達目的地{' '}
            <strong className="font-mono-num text-sm text-emerald-600 dark:text-emerald-400">
              {kpi.todayArrivedCount}
            </strong>{' '}
            / {kpi.todayDispatches.length}
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {kpi.todayDispatches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <CalendarClock className="h-10 w-10 text-slate-300 dark:text-slate-700" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-500 dark:text-slate-400">
                今日（{todayStr}）尚無排定派車任務
              </p>
              <Link
                to="/dispatch"
                className="mt-3 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                前往派車排程新增任務 →
              </Link>
            </div>
          ) : (
            kpi.todayDispatches.map((d, idx) => {
              const drv = drivers.find((x) => x.id === d.driverId);
              const veh = vehicles.find((x) => x.id === d.vehicleId);
              const ven = vendors.find((x) => x.id === d.vendorId);
              const status = getDispatchLiveStatus(d.date, d.startTime, d.endTime);
              const accent = resolveDispatchAccent(d.color);
              const arrivedShort = d.arrivedAt
                ? d.arrivedAt.includes(' ')
                  ? d.arrivedAt.split(' ')[1]
                  : d.arrivedAt
                : '';

              return (
                <div
                  key={d.id}
                  className="flex flex-col gap-3 px-5 py-4 transition hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {idx + 1}
                    </span>
                    <span className={`h-9 w-1.5 shrink-0 rounded-full ${accent.bar}`} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                          {d.startTime} - {d.endTime}
                        </span>
                        {d.arrivedAt ? (
                          <span className="font-mono-num inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-600/20 dark:bg-emerald-500/20 dark:text-emerald-300">
                            <MapPinCheck className="h-3 w-3" aria-hidden="true" />
                            已抵達 {arrivedShort}
                          </span>
                        ) : (
                          <>
                            {status === 'active' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                                進行中
                              </span>
                            )}
                            {status === 'upcoming' && (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-600/20 dark:bg-amber-500/15 dark:text-amber-300">
                                即將派車
                              </span>
                            )}
                            {status === 'completed' && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                已結束
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                          {drv?.name || '未知司機'}
                        </span>
                        <span className="font-mono-num inline-flex items-center gap-1 font-semibold">
                          <Car className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                          {veh?.plate || '未知車輛'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                          {ven?.name || '未知廠商'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end sm:gap-4">
                    <span className="font-mono-num rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {d.hours} h
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Core Modules Grid */}
      <section aria-label="核心管理模組">
        <h2 className="mb-3 text-sm font-bold tracking-wide text-slate-700 dark:text-slate-200">
          核心管理模組
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {moduleCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.to}
                to={card.to}
                className={`group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 ${card.borderHover}`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.iconBg}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {card.badge}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {card.desc}
                  </p>
                </div>

                <div className="mt-4 flex items-center text-xs font-semibold text-blue-600 opacity-80 transition group-hover:opacity-100 dark:text-blue-400">
                  進入模組
                  <ArrowRight className="ml-1 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
