import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarClock,
  Car,
  ClipboardList,
  Clock,
  Droplets,
  MapPin,
  MapPinCheck,
  Plus,
  Printer,
  Radio,
  Users,
  Wrench,
} from 'lucide-react';
import { useFleetStore } from '../store/useFleetStore';
import {
  getCurrentMonthString,
  getDispatchLiveStatus,
  getTodayString,
  resolveDispatchAccent,
} from '../lib/dateUtils';
import type { Dispatch } from '../types/fleet';

function parseHour(timeStr?: string): number {
  if (!timeStr) return 0;
  const [hStr, mStr] = timeStr.split(':');
  const h = parseInt(hStr || '0', 10);
  const m = parseInt(mStr || '0', 10);
  return (Number.isNaN(h) ? 0 : h) + (Number.isNaN(m) ? 0 : m) / 60;
}

export function HomePage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const drivers = useFleetStore((s) => s.drivers);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);

  // 每 30 秒自動更新當前時間游標，保持軌道模擬盤即時準確
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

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

    const fleetAvailabilityPct =
      vehicles.length > 0
        ? Math.round((activeVehicles.length / vehicles.length) * 100)
        : 0;
    const arrivalRatePct =
      todayDispatches.length > 0
        ? Math.round((todayArrivedCount / todayDispatches.length) * 100)
        : 0;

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
      fleetAvailabilityPct,
      arrivalRatePct,
      truckCount,
      carCount,
      monthFuelCost,
      monthFuelCount,
      monthMainCost,
      monthMainCount,
    };
  }, [vehicles, dispatches, todayStr, currentMonth, now]);

  // 依車輛分組今日車次，渲染 OCC 軌道模擬盤 (Mimic Track Lanes)
  const mimicData = useMemo(() => {
    const lanesMap = new Map<
      string,
      { vehicleId: string; plate: string; brand: string; trips: Dispatch[] }
    >();

    let minHour = 7;
    let maxHour = 21;

    for (const d of kpi.todayDispatches) {
      const sh = parseHour(d.startTime);
      let eh = parseHour(d.endTime);
      if (eh <= sh) eh = Math.min(24, sh + Number(d.hours || 1));
      if (sh < minHour) minHour = Math.floor(sh);
      if (eh > maxHour) maxHour = Math.min(24, Math.ceil(eh));

      const veh = vehicles.find((v) => v.id === d.vehicleId);
      const key = d.vehicleId || `unassigned-${d.id}`;
      const existing = lanesMap.get(key) ?? {
        vehicleId: key,
        plate: veh?.plate || '未指派車輛',
        brand: veh?.brand || '',
        trips: [],
      };
      existing.trips.push(d);
      lanesMap.set(key, existing);
    }

    // 確保刻度區間為偶數整點，視覺對齊更像行控圖
    const startWindow = Math.max(0, Math.floor(minHour / 2) * 2);
    const endWindow = Math.min(24, Math.max(startWindow + 12, Math.ceil(maxHour / 2) * 2));
    const spanHours = Math.max(1, endWindow - startWindow);

    const ticks: number[] = [];
    for (let h = startWindow; h <= endWindow; h += 2) {
      ticks.push(h);
    }

    const nowHour = now.getHours() + now.getMinutes() / 60;
    const nowPercent =
      nowHour >= startWindow && nowHour <= endWindow
        ? ((nowHour - startWindow) / spanHours) * 100
        : null;
    const nowLabel = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    return {
      lanes: Array.from(lanesMap.values()),
      startWindow,
      endWindow,
      spanHours,
      ticks,
      nowPercent,
      nowLabel,
    };
  }, [kpi.todayDispatches, vehicles, now]);

  const moduleCards = [
    {
      to: '/daily',
      lineCode: 'L1',
      title: '單日派車單',
      desc: '檢視今日執行車次、抵達時間回報、司機快速加油與 A4 黑白派車單列印',
      icon: Printer,
      badge: `今日 ${kpi.todayDispatches.length} 筆`,
      lineBar: 'bg-amber-500',
      badgeBg: 'bg-amber-600 text-white dark:bg-amber-500 dark:text-slate-950',
      borderHover: 'hover:border-amber-400/80 dark:hover:border-amber-400/60',
    },
    {
      to: '/dispatch',
      lineCode: 'L2',
      title: '派車排程',
      desc: '月曆式閉塞區間調度，自動偵測同車時段衝突與跨日時長',
      icon: CalendarClock,
      badge: `共 ${dispatches.length} 筆排程`,
      lineBar: 'bg-blue-500',
      badgeBg: 'bg-blue-600 text-white dark:bg-blue-500 dark:text-white',
      borderHover: 'hover:border-blue-400/80 dark:hover:border-blue-400/60',
    },
    {
      to: '/dispatches',
      lineCode: 'L3',
      title: '派車單管理',
      desc: '全域派車紀錄查詢、日期區間篩選、分頁檢視與抵達時間校時',
      icon: ClipboardList,
      badge: `共 ${dispatches.length} 筆明細`,
      lineBar: 'bg-violet-500',
      badgeBg: 'bg-violet-600 text-white dark:bg-violet-500 dark:text-white',
      borderHover: 'hover:border-violet-400/80 dark:hover:border-violet-400/60',
    },
    {
      to: '/vehicles',
      lineCode: 'L4',
      title: '車輛資料',
      desc: '管理車隊編組檔案、加油紀錄、保養報價明細與區間 Excel 匯出',
      icon: Car,
      badge: `${kpi.activeVehiclesCount} 輛服役中`,
      lineBar: 'bg-sky-500',
      badgeBg: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950',
      borderHover: 'hover:border-sky-400/80 dark:hover:border-sky-400/60',
    },
    {
      to: '/statistics',
      lineCode: 'L5',
      title: '統計作業',
      desc: '依日期區間統計油料公升與費用、維保項目與沿線站點廠商，支援清單與圖表切換',
      icon: BarChart3,
      badge: '圖表 / 清單',
      lineBar: 'bg-emerald-500',
      badgeBg:
        'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950',
      borderHover: 'hover:border-emerald-400/80 dark:hover:border-emerald-400/60',
    },
    {
      to: '/drivers',
      lineCode: 'L6',
      title: '司機人事',
      desc: '依所屬單位管理司機員編制、同單位代理人與職業執照記錄',
      icon: Users,
      badge: `${drivers.length} 位人員`,
      lineBar: 'bg-teal-500',
      badgeBg: 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950',
      borderHover: 'hover:border-teal-400/80 dark:hover:border-teal-400/60',
    },
    {
      to: '/vendors',
      lineCode: 'L7',
      title: '廠商管理',
      desc: '維護沿線配合廠商聯絡窗口、統一編號、加工性質與配送地址',
      icon: Building2,
      badge: `${vendors.length} 家廠商`,
      lineBar: 'bg-orange-500',
      badgeBg: 'bg-orange-600 text-white dark:bg-orange-500 dark:text-slate-950',
      borderHover: 'hover:border-orange-400/80 dark:hover:border-orange-400/60',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. OCC 主監視牆：車隊即時運行軌道模擬盤 (Mimic Track Board) */}
      <section
        aria-label="車隊即時運行軌道模擬盤"
        className="occ-mimic-board overflow-hidden rounded-2xl"
      >
        {/* Top Mimic Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan-500/20 bg-slate-950/55 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/15 text-cyan-300">
              <Radio className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold tracking-wide text-white sm:text-base">
                  車隊即時運行軌道模擬盤
                </h2>
                <span className="font-mono-num inline-flex items-center gap-1.5 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300">
                  <span
                    className="occ-beacon h-1.5 w-1.5 rounded-full bg-emerald-400"
                    aria-hidden="true"
                  />
                  LIVE · {todayStr}
                </span>
              </div>
              <p className="font-mono-num text-[11px] text-cyan-200/70">
                OCC MIMIC DISPLAY · 閉塞區間時段與車輛動態即時監控
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Signal Legend */}
            <div className="hidden items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-900/75 px-3 py-1.5 text-[11px] font-semibold text-slate-300 xl:flex">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                行駛中
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                即將發車
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-cyan-400" />
                已抵達
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-slate-500" />
                已結束
              </span>
            </div>

            <Link
              to="/dispatch"
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm shadow-cyan-500/25 transition hover:bg-cyan-400"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              登記新派車
            </Link>
            <Link
              to="/daily"
              className="inline-flex items-center gap-1 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/20"
            >
              單日派車單
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Schematic Track Content */}
        <div className="px-5 py-4">
          {mimicData.lanes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-cyan-500/30 bg-slate-950/45 px-6 py-7 text-center">
              {/* Standby Schematic Track Graphic */}
              <div
                className="mx-auto mb-4 flex max-w-xl items-center justify-between gap-2"
                aria-hidden="true"
              >
                <div className="flex flex-col items-center gap-1">
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-cyan-400 bg-slate-950" />
                  <span className="font-mono-num text-[10px] text-cyan-300/80">
                    DEPOT 調度站
                  </span>
                </div>
                <div className="h-0.5 flex-1 bg-gradient-to-r from-cyan-400/70 via-emerald-400/50 to-cyan-400/70" />
                <div className="flex flex-col items-center gap-1">
                  <span className="occ-beacon h-3.5 w-3.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/60" />
                  <span className="font-mono-num text-[10px] font-bold text-emerald-300">
                    LINE CLEAR
                  </span>
                </div>
                <div className="h-0.5 flex-1 bg-gradient-to-r from-cyan-400/70 via-emerald-400/50 to-cyan-400/70" />
                <div className="flex flex-col items-center gap-1">
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-cyan-400 bg-slate-950" />
                  <span className="font-mono-num text-[10px] text-cyan-300/80">
                    VENDORS 各廠站
                  </span>
                </div>
              </div>
              <p className="text-sm font-semibold text-slate-200">
                今日（{todayStr}）全線軌道淨空 · 尚無排定派車車次
              </p>
              <p className="mt-1 text-xs text-slate-400">
                立即進入派車排程新增車次，系統將自動於行控模擬盤呈現即時運行區間
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto pb-1 custom-scrollbar">
              <div className="min-w-[680px]">
                {/* Time Axis Header */}
                <div className="mb-2 flex items-center">
                  <div className="font-mono-num w-36 shrink-0 text-[10px] font-bold tracking-widest text-cyan-300/80 uppercase">
                    TRACK / PLATE
                  </div>
                  <div className="relative h-6 flex-1">
                    {mimicData.ticks.map((h) => {
                      const leftPct =
                        ((h - mimicData.startWindow) / mimicData.spanHours) * 100;
                      return (
                        <span
                          key={h}
                          style={{ left: `${leftPct}%` }}
                          className="font-mono-num absolute top-0 -translate-x-1/2 text-[10px] font-semibold text-slate-400"
                        >
                          {String(h).padStart(2, '0')}:00
                        </span>
                      );
                    })}
                    {mimicData.nowPercent !== null && (
                      <span
                        style={{ left: `${mimicData.nowPercent}%` }}
                        className="font-mono-num absolute -top-0.5 z-20 -translate-x-1/2 rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm shadow-rose-500/40"
                      >
                        {mimicData.nowLabel}
                      </span>
                    )}
                  </div>
                </div>

                {/* Vehicle Track Lanes */}
                <div className="relative space-y-2.5">
                  {mimicData.lanes.map((lane, laneIdx) => (
                    <div
                      key={lane.vehicleId}
                      className="flex items-center rounded-xl border border-slate-800/90 bg-slate-950/60 px-3 py-2.5"
                    >
                      {/* Left Track / Vehicle ID */}
                      <div className="flex w-36 shrink-0 items-center gap-2 pr-3">
                        <span className="occ-line-badge bg-cyan-500/20 px-1.5 py-1 text-[10px] text-cyan-300 ring-1 ring-cyan-400/35">
                          T{String(laneIdx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div className="occ-plate-tag truncate text-xs font-bold text-white">
                            {lane.plate}
                          </div>
                          {lane.brand && (
                            <div className="truncate text-[10px] text-slate-400">
                              {lane.brand}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right Schematic Rail Bar */}
                      <div className="relative h-10 flex-1">
                        {/* Base Rail Line */}
                        <div
                          className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-slate-700/80"
                          aria-hidden="true"
                        />

                        {/* Hour Grid Ticks */}
                        {mimicData.ticks.map((h) => {
                          const leftPct =
                            ((h - mimicData.startWindow) / mimicData.spanHours) *
                            100;
                          return (
                            <span
                              key={h}
                              style={{ left: `${leftPct}%` }}
                              className="absolute top-1 bottom-1 w-px bg-slate-800/90"
                              aria-hidden="true"
                            />
                          );
                        })}

                        {/* Live Current Time Vertical Cursor */}
                        {mimicData.nowPercent !== null && (
                          <span
                            style={{ left: `${mimicData.nowPercent}%` }}
                            className="pointer-events-none absolute -top-2 -bottom-2 z-20 w-0.5 bg-rose-500/85 shadow-sm shadow-rose-500/60"
                            aria-hidden="true"
                          />
                        )}

                        {/* Dispatch Train Blocks */}
                        {lane.trips.map((d) => {
                          const sh = parseHour(d.startTime);
                          let eh = parseHour(d.endTime);
                          if (eh <= sh) eh = Math.min(24, sh + Number(d.hours || 1));

                          const clampedStart = Math.max(mimicData.startWindow, sh);
                          const clampedEnd = Math.min(mimicData.endWindow, eh);
                          const leftPct =
                            ((clampedStart - mimicData.startWindow) /
                              mimicData.spanHours) *
                            100;
                          const widthPct = Math.max(
                            6,
                            ((clampedEnd - clampedStart) / mimicData.spanHours) *
                              100
                          );

                          const drv =
                            drivers.find((x) => x.id === d.driverId)?.name ||
                            '未知司機';
                          const ven =
                            vendors.find((x) => x.id === d.vendorId)?.name ||
                            '未知廠商';
                          const status = getDispatchLiveStatus(
                            d.date,
                            d.startTime,
                            d.endTime,
                            now
                          );

                          let blockStyle =
                            'border-slate-500/60 bg-slate-700/85 text-slate-100';
                          let dotStyle = 'bg-slate-400';
                          let statusLabel = '已結束';

                          if (d.arrivedAt) {
                            blockStyle =
                              'border-cyan-400/80 bg-cyan-600/85 text-white shadow-sm shadow-cyan-500/30';
                            dotStyle = 'bg-cyan-200';
                            statusLabel = '已抵達';
                          } else if (status === 'active') {
                            blockStyle =
                              'border-emerald-400/90 bg-emerald-600/90 text-white shadow-sm shadow-emerald-500/40';
                            dotStyle = 'occ-beacon bg-emerald-200';
                            statusLabel = '行駛中';
                          } else if (status === 'upcoming') {
                            blockStyle =
                              'border-amber-400/80 bg-amber-600/85 text-white shadow-sm shadow-amber-500/30';
                            dotStyle = 'bg-amber-200';
                            statusLabel = '即將發車';
                          }

                          return (
                            <Link
                              key={d.id}
                              to="/daily"
                              title={`${d.startTime}-${d.endTime}｜${drv}｜${ven}｜${statusLabel}`}
                              style={{
                                left: `${leftPct}%`,
                                width: `${Math.min(100 - leftPct, widthPct)}%`,
                              }}
                              className={`absolute top-1 bottom-1 z-10 flex items-center gap-1.5 overflow-hidden rounded-lg border px-2 text-[11px] font-bold transition hover:brightness-110 ${blockStyle}`}
                            >
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${dotStyle}`}
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {ven}
                                <span className="ml-1 font-normal opacity-85">
                                  ({drv})
                                </span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Telemetry Summary Strip inside Mimic Board */}
        <div className="grid grid-cols-2 gap-3 border-t border-cyan-500/20 bg-slate-950/60 px-5 py-3 text-xs sm:grid-cols-5">
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              TODAY TRIPS
            </span>
            <span className="font-mono-num text-sm font-bold text-white">
              {kpi.todayDispatches.length}{' '}
              <span className="text-[11px] font-normal text-slate-400">趟次</span>
            </span>
          </div>
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              EST. HOURS
            </span>
            <span className="font-mono-num text-sm font-bold text-amber-300">
              {kpi.todayTotalHours.toFixed(1)}{' '}
              <span className="text-[11px] font-normal text-slate-400">h</span>
            </span>
          </div>
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              ACTIVE FLEET
            </span>
            <span className="font-mono-num text-sm font-bold text-sky-300">
              {kpi.todayVehicleCount}{' '}
              <span className="text-[11px] font-normal text-slate-400">輛出勤</span>
            </span>
          </div>
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              ON-DUTY DRIVERS
            </span>
            <span className="font-mono-num text-sm font-bold text-teal-300">
              {kpi.todayDriverCount}{' '}
              <span className="text-[11px] font-normal text-slate-400">位值勤</span>
            </span>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <span className="font-mono-num block text-[10px] text-slate-400">
              ARRIVAL RATE
            </span>
            <span className="font-mono-num text-sm font-bold text-emerald-300">
              {kpi.todayArrivedCount}/{kpi.todayDispatches.length}
              <span className="ml-1.5 text-[11px] font-semibold text-emerald-400/90">
                ({kpi.arrivalRatePct}%)
              </span>
            </span>
          </div>
        </div>
      </section>

      {/* 2. 四大營運 KPI 儀表箱 */}
      <section aria-label="營運指標總覽">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity
              className="h-4 w-4 text-cyan-600 dark:text-cyan-400"
              aria-hidden="true"
            />
            <h2 className="text-sm font-bold tracking-wide text-slate-800 dark:text-slate-100">
              行控營運關鍵指標
            </h2>
            <span className="font-mono-num rounded-md border border-slate-300/80 bg-white/80 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-cyan-300">
              TELEMETRY · {currentMonth}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1 */}
          <div className="occ-panel relative overflow-hidden rounded-2xl p-5">
            <div className="absolute inset-x-0 top-0 h-1 bg-cyan-500" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-cyan-700 uppercase dark:text-cyan-400">
                  KPI-01 · DISPATCH
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  今日派車任務
                </span>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.todayDispatches.length}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                趟次
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                行駛中 {kpi.activeCount}
              </span>
              <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-amber-800 dark:text-amber-300">
                待發 {kpi.upcomingCount}
              </span>
              <span className="rounded-md border border-slate-300/70 bg-slate-100 px-2 py-0.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                結束 {kpi.completedCount}
              </span>
            </div>
          </div>

          {/* KPI 2 */}
          <div className="occ-panel relative overflow-hidden rounded-2xl p-5">
            <div className="absolute inset-x-0 top-0 h-1 bg-sky-500" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-sky-700 uppercase dark:text-sky-400">
                  KPI-02 · FLEET READY
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  服役可用編組
                </span>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <Car className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline justify-between">
              <div className="flex items-baseline gap-2">
                <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {kpi.activeVehiclesCount}
                </span>
                <span className="font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                  / {kpi.totalVehiclesCount} 輛
                </span>
              </div>
              <span className="font-mono-num text-xs font-bold text-sky-700 dark:text-sky-400">
                {kpi.fleetAvailabilityPct}%
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-sky-500 transition-[width] duration-300"
                style={{ width: `${kpi.fleetAvailabilityPct}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                貨車{' '}
                <strong className="font-mono-num text-slate-800 dark:text-slate-200">
                  {kpi.truckCount}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span>
                小客車{' '}
                <strong className="font-mono-num text-slate-800 dark:text-slate-200">
                  {kpi.carCount}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span>
                司機{' '}
                <strong className="font-mono-num text-slate-800 dark:text-slate-200">
                  {drivers.length}
                </strong>
              </span>
            </div>
          </div>

          {/* KPI 3 */}
          <div className="occ-panel relative overflow-hidden rounded-2xl p-5">
            <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-emerald-700 uppercase dark:text-emerald-400">
                  KPI-03 · ENERGY
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  本月加油支出
                </span>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Droplets className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-mono-num text-xs font-bold text-slate-400">
                NT$
              </span>
              <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.monthFuelCost.toLocaleString()}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              當月累計登記{' '}
              <strong className="font-mono-num text-slate-800 dark:text-emerald-300">
                {kpi.monthFuelCount}
              </strong>{' '}
              筆油料紀錄
            </p>
          </div>

          {/* KPI 4 */}
          <div className="occ-panel relative overflow-hidden rounded-2xl p-5">
            <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-amber-700 uppercase dark:text-amber-400">
                  KPI-04 · MAINTENANCE
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  本月維保支出
                </span>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-mono-num text-xs font-bold text-slate-400">
                NT$
              </span>
              <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.monthMainCost.toLocaleString()}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              當月累計登錄{' '}
              <strong className="font-mono-num text-slate-800 dark:text-amber-300">
                {kpi.monthMainCount}
              </strong>{' '}
              筆保養工單
            </p>
          </div>
        </div>
      </section>

      {/* 3. 今日即時派車動態看板 (OCC Departure / Arrival Board) */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                今日車次動態看板
              </h2>
              <p className="font-mono-num text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                LIVE DISPATCH SCHEDULE · {todayStr}
              </p>
            </div>
            <span className="font-mono-num ml-1 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-300">
              共 {kpi.todayDispatches.length} 筆
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/daily"
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-cyan-500 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-cyan-400 dark:hover:text-cyan-300"
            >
              執行回報 / 列印
            </Link>
            <Link
              to="/dispatch"
              className="rounded-xl bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
            >
              + 登記新派車
            </Link>
          </div>
        </div>

        <div className="divide-y divide-slate-200/80 dark:divide-slate-800/90">
          {kpi.todayDispatches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <CalendarClock
                className="h-10 w-10 text-slate-300 dark:text-slate-700"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-semibold text-slate-500 dark:text-slate-400">
                今日（{todayStr}）尚無排定派車任務
              </p>
              <Link
                to="/dispatch"
                className="mt-3 text-xs font-bold text-cyan-700 hover:underline dark:text-cyan-400"
              >
                前往派車排程新增車次 →
              </Link>
            </div>
          ) : (
            kpi.todayDispatches.map((d, idx) => {
              const drv = drivers.find((x) => x.id === d.driverId);
              const veh = vehicles.find((x) => x.id === d.vehicleId);
              const ven = vendors.find((x) => x.id === d.vendorId);
              const status = getDispatchLiveStatus(
                d.date,
                d.startTime,
                d.endTime,
                now
              );
              const accent = resolveDispatchAccent(d.color);
              const arrivedShort = d.arrivedAt
                ? d.arrivedAt.includes(' ')
                  ? d.arrivedAt.split(' ')[1]
                  : d.arrivedAt
                : '';

              return (
                <div
                  key={d.id}
                  className="flex flex-col gap-3 px-5 py-3.5 transition hover:bg-cyan-50/40 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-cyan-950/25"
                >
                  <div className="flex items-center gap-3">
                    <span className="occ-readout font-mono-num flex h-8 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-slate-700 dark:text-cyan-300">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`h-10 w-1.5 shrink-0 rounded-full ${accent.bar}`}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-bold tracking-wider text-cyan-300 dark:bg-slate-950 dark:ring-1 dark:ring-cyan-500/35">
                          {d.startTime} - {d.endTime}
                        </span>
                        {d.arrivedAt ? (
                          <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold text-cyan-800 dark:text-cyan-300">
                            <MapPinCheck className="h-3 w-3" aria-hidden="true" />
                            已抵達 {arrivedShort}
                          </span>
                        ) : (
                          <>
                            {status === 'active' && (
                              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                <span className="occ-beacon h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                                行駛中
                              </span>
                            )}
                            {status === 'upcoming' && (
                              <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                即將發車
                              </span>
                            )}
                            {status === 'completed' && (
                              <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                已結束
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Users
                            className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400"
                            aria-hidden="true"
                          />
                          {drv?.name || '未知司機'}
                        </span>
                        <span className="occ-plate-tag inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-sky-300">
                          <Car
                            className="h-3 w-3 text-sky-600 dark:text-sky-400"
                            aria-hidden="true"
                          />
                          {veh?.plate || '未知車輛'}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-100">
                          <MapPin
                            className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400"
                            aria-hidden="true"
                          />
                          {ven?.name || '未知廠商'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end sm:gap-3">
                    <span className="occ-readout font-mono-num rounded-lg px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                      {d.hours} h
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 4. 全線行控子系統快速入口 (MRT Line Modules Grid) */}
      <section aria-label="核心管理模組">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold tracking-wide text-slate-800 dark:text-slate-100">
              全線行控子系統入口
            </h2>
            <span className="font-mono-num text-[11px] font-semibold text-slate-400">
              L1 — L7 SUBSYSTEMS
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {moduleCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.to}
                to={card.to}
                className={`occ-panel group relative flex flex-col justify-between overflow-hidden rounded-2xl p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg ${card.borderHover}`}
              >
                <div
                  className={`absolute inset-x-0 top-0 h-1 ${card.lineBar}`}
                  aria-hidden="true"
                />
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`occ-line-badge h-8 w-10 text-xs shadow-xs ${card.badgeBg}`}
                      >
                        {card.lineCode}
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                    <span className="occ-readout font-mono-num rounded-lg px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {card.badge}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900 transition group-hover:text-cyan-700 dark:text-white dark:group-hover:text-cyan-300">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {card.desc}
                  </p>
                </div>

                <div className="mt-4 flex items-center text-xs font-bold text-cyan-700 opacity-85 transition group-hover:opacity-100 dark:text-cyan-400">
                  進入行控單元
                  <ArrowRight
                    className="ml-1 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
