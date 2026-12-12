import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarClock,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudSun,
  Droplets,
  Home,
  MapPin,
  MapPinCheck,
  Navigation,
  Package,
  PackageCheck,
  Plus,
  Radio,
  RefreshCw,
  Timer,
  Users,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ReturnToFactoryModal } from '../components/dispatch/ReturnToFactoryModal';
import { WeatherIcon } from '../components/ui/WeatherBadge';
import {
  OccEmptyTrack2D,
  OccTelemetryStrip2D,
  OccVehicle2DSprite,
  type OccVehicleAccent,
} from '../components/ui/OccMetro2DScene';
import {
  calculateActualDuration,
  formatLocalDate,
  getCurrentMonthString,
  getDispatchLiveStatus,
  getTodayString,
  resolveDispatchAccent,
  shiftDateString,
} from '../lib/dateUtils';
import { getVendorRegionLabel } from '../lib/taiwanPostal';
import {
  getDispatchSplitCargo,
  summarizeCargoItems,
} from '../lib/cargoUtils';
import { formatHourKey, getWeatherToneClass } from '../lib/weatherService';
import { resolveSessionPermissions } from '../lib/permissions';
import type { CargoItem, Dispatch } from '../types/fleet';

type ChartScope = 'week' | 'month';

const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六'];

function parseHour(timeStr?: string): number {
  if (!timeStr) return 0;
  const [hStr, mStr] = timeStr.split(':');
  const h = parseInt(hStr || '0', 10);
  const m = parseInt(mStr || '0', 10);
  return (Number.isNaN(h) ? 0 : h) + (Number.isNaN(m) ? 0 : m) / 60;
}

function formatShortTime(ts?: string): string {
  if (!ts) return '';
  return ts.includes(' ') ? ts.split(' ')[1] : ts;
}

/** 取得含 baseDate 的週一日期 */
function getMondayOfWeek(baseDate: Date): Date {
  const d = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate()
  );
  const dow = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

/** 單行溢位偵測與滑鼠移入無限循環跑馬燈元件（支援多色分段內容，跑完後自動無縫繼續循環） */
function MimicMarqueeLabel({
  measureKey,
  children,
}: {
  measureKey: string;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    const measureEl = measureRef.current;
    if (!el || !measureEl) return;

    const updateOverflow = () => {
      const contentWidth = Math.ceil(measureEl.getBoundingClientRect().width);
      const boxWidth = Math.floor(el.clientWidth);
      const isTruncated = contentWidth - boxWidth > 1;
      el.classList.toggle('is-truncated', isTruncated);
      if (isTruncated) {
        // 含 36px 間隔之完整單圈距離，維持穩定可讀速度（約 44px/s，最短 3.2s）
        const durationSec = Math.max(3.2, (contentWidth + 36) / 44);
        el.style.setProperty('--marquee-duration', `${durationSec.toFixed(2)}s`);
      } else {
        el.style.removeProperty('--marquee-duration');
      }
    };

    updateOverflow();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(el);
    observer.observe(measureEl);
    return () => observer.disconnect();
  }, [measureKey]);

  return (
    <span ref={containerRef} className="occ-marquee">
      <span className="occ-marquee-track">
        <span className="occ-marquee-item">
          <span ref={measureRef}>{children}</span>
        </span>
        <span className="occ-marquee-item occ-marquee-dup" aria-hidden="true">
          {children}
        </span>
      </span>
    </span>
  );
}

export function HomePage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const drivers = useFleetStore((s) => s.drivers);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const dailyWeatherRecords = useFleetStore((s) => s.dailyWeatherRecords);
  const syncWeatherForDate = useFleetStore((s) => s.syncWeatherForDate);
  const authSession = useFleetStore((s) => s.authSession);
  const systemAccounts = useFleetStore((s) => s.systemAccounts);

  const permissions = useMemo(
    () => resolveSessionPermissions(authSession, systemAccounts),
    [authSession, systemAccounts]
  );

  const [returnFactoryOpen, setReturnFactoryOpen] = useState(false);
  const [weatherModalOpen, setWeatherModalOpen] = useState(false);
  const [weatherSyncing, setWeatherSyncing] = useState(false);
  const weatherModalRef = useRef<HTMLDialogElement>(null);
  const weatherModalTitleId = useId();

  const waitingWarehouseCount = useMemo(
    () => outsourcedReturns.filter((r) => r.status === 'returned').length,
    [outsourcedReturns]
  );

  // 每 30 秒自動更新當前時間游標，保持軌道模擬盤即時準確
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  // 軌道模擬盤檢視日期（預設今日，可切換前後日期檢視預排或歷史行程）
  const [mimicDate, setMimicDate] = useState(() => getTodayString());
  // 軌道模擬盤分軌方式：依車輛 / 依司機
  const [mimicGroupBy, setMimicGroupBy] = useState<'vehicle' | 'driver'>(
    'vehicle'
  );
  // 行控營運關鍵指標檢視模式：營運總覽（車輛） / 司機視角（當日派車）
  const [kpiViewMode, setKpiViewMode] = useState<'fleet' | 'driver'>('fleet');
  const [kpiSelectedDriverId, setKpiSelectedDriverId] = useState('');

  // 最下方派車狀況統計圖表狀態（預設本週）
  const [chartScope, setChartScope] = useState<ChartScope>('week');
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);

  const openNativeDatePicker = (e: React.MouseEvent<HTMLInputElement>) => {
    try {
      e.currentTarget.showPicker?.();
    } catch {
      // 靜默略過不支援 showPicker 的環境
    }
  };

  const todayStr = getTodayString();
  const currentMonth = getCurrentMonthString();

  const kpi = useMemo(() => {
    // 與「車隊即時運行軌道模擬盤」選取日期（mimicDate）同步連動
    const selectedDayDispatches = dispatches
      .filter((d) => d.date === mimicDate)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

    let finishedCount = 0;
    let activeCount = 0;
    let upcomingCount = 0;
    let endedCount = 0;

    let outboundTripCount = 0;
    let returnTripCount = 0;
    let returnedDoneTripCount = 0;
    const outboundAllItems: CargoItem[] = [];
    const returnAllItems: CargoItem[] = [];

    for (const d of selectedDayDispatches) {
      if (d.returnedToFactoryAt) {
        finishedCount++;
      } else {
        const status = getDispatchLiveStatus(d.date, d.startTime, d.endTime, now);
        if (status === 'active') activeCount++;
        else if (status === 'upcoming') upcomingCount++;
        else endedCount++;
      }

      const split = getDispatchSplitCargo(d);
      if (split.hasOutbound) {
        outboundTripCount++;
        outboundAllItems.push(...split.outboundItems);
      }
      if (split.hasReturn) {
        returnTripCount++;
        returnAllItems.push(...split.returnItems);
        if (d.returnedToFactoryAt) returnedDoneTripCount++;
      }
    }

    const outboundSummary = summarizeCargoItems(outboundAllItems);
    const returnSummary = summarizeCargoItems(returnAllItems);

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
      selectedDayDispatches,
      finishedCount,
      activeCount,
      upcomingCount,
      endedCount,
      outboundTripCount,
      outboundSummary,
      returnTripCount,
      returnedDoneTripCount,
      returnSummary,
      monthFuelCost,
      monthFuelCount,
      monthMainCost,
      monthMainCount,
    };
  }, [vehicles, dispatches, mimicDate, currentMonth, now]);

  // 依司機分組指定日期（mimicDate）當日派車任務（供「行控營運關鍵指標 → 司機視角」呈現）
  const driverDailyGroups = useMemo(() => {
    const groupsMap = new Map<
      string,
      {
        driverId: string;
        driverName: string;
        department: string;
        trips: Dispatch[];
        finishedCount: number;
        totalHours: number;
        outboundItems: CargoItem[];
        returnItems: CargoItem[];
      }
    >();

    for (const d of kpi.selectedDayDispatches) {
      const drvObj = drivers.find((x) => x.id === d.driverId);
      const key = d.driverId || 'unassigned';
      const entry = groupsMap.get(key) ?? {
        driverId: key,
        driverName: drvObj?.name || '未指派司機',
        department: drvObj?.department || '',
        trips: [],
        finishedCount: 0,
        totalHours: 0,
        outboundItems: [],
        returnItems: [],
      };
      entry.trips.push(d);
      if (d.returnedToFactoryAt) entry.finishedCount += 1;
      entry.totalHours += Number(d.hours) || 0;
      const split = getDispatchSplitCargo(d);
      if (split.hasOutbound) entry.outboundItems.push(...split.outboundItems);
      if (split.hasReturn) entry.returnItems.push(...split.returnItems);
      groupsMap.set(key, entry);
    }

    return Array.from(groupsMap.values())
      .map((g) => ({
        ...g,
        outboundSummary: summarizeCargoItems(g.outboundItems),
        returnSummary: summarizeCargoItems(g.returnItems),
      }))
      .sort((a, b) => b.trips.length - a.trips.length);
  }, [kpi.selectedDayDispatches, drivers]);

  const visibleDriverDailyGroups = useMemo(() => {
    if (!kpiSelectedDriverId) return driverDailyGroups;
    return driverDailyGroups.filter((g) => g.driverId === kpiSelectedDriverId);
  }, [driverDailyGroups, kpiSelectedDriverId]);

  // 依車輛或依司機分組指定日期（mimicDate）車次，渲染 OCC 軌道模擬盤 (Mimic Track Lanes)
  const mimicData = useMemo(() => {
    const dayDispatches = dispatches
      .filter((d) => d.date === mimicDate)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

    const lanesMap = new Map<
      string,
      {
        laneKey: string;
        primaryLabel: string;
        secondaryLabel: string;
        vehicleType?: string;
        trips: Dispatch[];
      }
    >();

    // 預設核心派車營運區段為 08:00 - 17:00（9 小時高解析顯示，遇超時排程則自動擴展）
    let minHour = 8;
    let maxHour = 17;
    let totalHours = 0;
    let departedCount = 0;
    let arrivedCount = 0;
    const vehicleIds = new Set<string>();
    const driverIds = new Set<string>();

    for (const d of dayDispatches) {
      const sh = parseHour(d.startTime);
      let eh = parseHour(d.endTime);
      if (eh <= sh) eh = Math.min(24, sh + Number(d.hours || 1));
      if (sh < minHour) minHour = Math.floor(sh);
      if (eh > maxHour) maxHour = Math.min(24, Math.ceil(eh));

      totalHours += Number(d.hours) || 0;
      if (d.departedAt) departedCount++;
      if (d.arrivedAt) arrivedCount++;
      if (d.vehicleId) vehicleIds.add(d.vehicleId);
      if (d.driverId) driverIds.add(d.driverId);

      if (mimicGroupBy === 'driver') {
        const drv = drivers.find((x) => x.id === d.driverId);
        const key = d.driverId || `unassigned-drv-${d.id}`;
        const existing = lanesMap.get(key) ?? {
          laneKey: key,
          primaryLabel: drv?.name || '未指派司機',
          secondaryLabel: drv?.department || '',
          trips: [],
        };
        existing.trips.push(d);
        lanesMap.set(key, existing);
      } else {
        const veh = vehicles.find((v) => v.id === d.vehicleId);
        const key = d.vehicleId || `unassigned-${d.id}`;
        const existing = lanesMap.get(key) ?? {
          laneKey: key,
          primaryLabel: veh?.plate || '未指派車輛',
          secondaryLabel: veh?.brand || '',
          vehicleType: veh?.type || '貨車',
          trips: [],
        };
        existing.trips.push(d);
        lanesMap.set(key, existing);
      }
    }

    const lanes = Array.from(lanesMap.values()).map((lane) => {
      if (mimicGroupBy !== 'driver') return lane;
      const laneHours = lane.trips.reduce(
        (sum, t) => sum + (Number(t.hours) || 0),
        0
      );
      return {
        ...lane,
        secondaryLabel: `${lane.trips.length} 趟 · ${laneHours.toFixed(1)}h`,
      };
    });

    const startWindow = Math.max(0, Math.min(8, Math.floor(minHour)));
    const endWindow = Math.min(24, Math.max(17, Math.ceil(maxHour)));
    const spanHours = Math.max(1, endWindow - startWindow);
    const tickStep = spanHours <= 12 ? 1 : 2;

    const ticks: number[] = [];
    for (let h = startWindow; h <= endWindow; h += tickStep) {
      ticks.push(h);
    }
    if (ticks[ticks.length - 1] !== endWindow) {
      ticks.push(endWindow);
    }

    const isToday = mimicDate === todayStr;
    const isFuture = mimicDate > todayStr;
    const isPast = mimicDate < todayStr;

    const nowHour = now.getHours() + now.getMinutes() / 60;
    const nowPercent =
      isToday && nowHour >= startWindow && nowHour <= endWindow
        ? ((nowHour - startWindow) / spanHours) * 100
        : null;
    const nowLabel = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const arrivalRatePct =
      dayDispatches.length > 0
        ? Math.round((arrivedCount / dayDispatches.length) * 100)
        : 0;

    return {
      dispatches: dayDispatches,
      lanes,
      totalTrips: dayDispatches.length,
      totalHours,
      vehicleCount: vehicleIds.size,
      driverCount: driverIds.size,
      departedCount,
      arrivedCount,
      arrivalRatePct,
      isToday,
      isFuture,
      isPast,
      startWindow,
      endWindow,
      spanHours,
      ticks,
      nowPercent,
      nowLabel,
    };
  }, [dispatches, mimicDate, mimicGroupBy, todayStr, vehicles, drivers, now]);

  // 當選定日期有派車單時，自動同步並儲存當日 24 小時天氣與每筆派車單目的地縣市／區域之時段天氣
  const mimicDateDispatchSig = useMemo(
    () =>
      mimicData.dispatches
        .map((d) => `${d.id}:${d.vendorId}:${d.startTime}-${d.endTime}`)
        .join('|'),
    [mimicData.dispatches]
  );

  useEffect(() => {
    if (mimicData.dispatches.length === 0) return;
    let cancelled = false;
    void (async () => {
      try {
        await syncWeatherForDate(mimicDate, false);
      } catch (e) {
        if (!cancelled) console.warn('自動同步天氣紀錄略過:', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    mimicDate,
    mimicDateDispatchSig,
    mimicData.dispatches.length,
    syncWeatherForDate,
  ]);

  useEffect(() => {
    const dialog = weatherModalRef.current;
    if (!dialog) return;
    if (weatherModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!weatherModalOpen && dialog.open) {
      dialog.close();
    }
  }, [weatherModalOpen]);

  useEffect(() => {
    const dialog = weatherModalRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      setWeatherModalOpen(false);
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, []);

  const currentDayWeather = dailyWeatherRecords[mimicDate] ?? null;

  const mimicHourlyWeatherCells = useMemo(() => {
    const cells: Array<{
      hour: number;
      key: string;
      entry: NonNullable<typeof currentDayWeather>['hours'][string] | null;
    }> = [];
    for (let h = mimicData.startWindow; h < mimicData.endWindow; h++) {
      const key = formatHourKey(h);
      cells.push({
        hour: h,
        key,
        entry: currentDayWeather?.hours?.[key] ?? null,
      });
    }
    return cells;
  }, [mimicData.startWindow, mimicData.endWindow, currentDayWeather]);

  const handleManualSyncWeather = async () => {
    if (mimicData.dispatches.length === 0) {
      toast.info(`${mimicDate} 尚無派車單，不需建立派車天氣紀錄`);
      return;
    }
    setWeatherSyncing(true);
    try {
      await syncWeatherForDate(mimicDate, true);
      toast.success(`已更新並儲存 ${mimicDate} 每小時及各派車單目的地天氣紀錄`);
    } finally {
      setWeatherSyncing(false);
    }
  };

  // 週／月派車狀況統計圖表計算
  const dispatchChart = useMemo(() => {
    interface ChartBucket {
      dateStr: string;
      dayNum: number;
      monthDayLabel: string;
      weekdayLabel: string;
      isWeekend: boolean;
      isToday: boolean;
      total: number;
      arrived: number;
      departedOnly: number;
      scheduledOnly: number;
      hours: number;
    }

    const buckets: ChartBucket[] = [];
    let rangeTitle = '';
    let rangeSubLabel = '';

    if (chartScope === 'week') {
      const monday = getMondayOfWeek(now);
      monday.setDate(monday.getDate() + weekOffset * 7);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);

      rangeTitle = `${formatLocalDate(monday)} ～ ${formatLocalDate(sunday)}`;
      rangeSubLabel =
        weekOffset === 0
          ? '本週'
          : weekOffset < 0
            ? `前 ${Math.abs(weekOffset)} 週`
            : `後 ${weekOffset} 週`;

      for (let i = 0; i < 7; i++) {
        const dt = new Date(monday);
        dt.setDate(monday.getDate() + i);
        const dateStr = formatLocalDate(dt);
        const dow = dt.getDay();
        buckets.push({
          dateStr,
          dayNum: dt.getDate(),
          monthDayLabel: `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(
            dt.getDate()
          ).padStart(2, '0')}`,
          weekdayLabel: `週${WEEKDAY_SHORT[dow]}`,
          isWeekend: dow === 0 || dow === 6,
          isToday: dateStr === todayStr,
          total: 0,
          arrived: 0,
          departedOnly: 0,
          scheduledOnly: 0,
          hours: 0,
        });
      }
    } else {
      const targetMonthDate = new Date(
        now.getFullYear(),
        now.getMonth() + monthOffset,
        1
      );
      const y = targetMonthDate.getFullYear();
      const m = targetMonthDate.getMonth();
      const daysInMonth = new Date(y, m + 1, 0).getDate();

      rangeTitle = `${y} 年 ${m + 1} 月`;
      rangeSubLabel =
        monthOffset === 0
          ? '當月'
          : monthOffset < 0
            ? `前 ${Math.abs(monthOffset)} 個月`
            : `後 ${monthOffset} 個月`;

      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(y, m, d);
        const dateStr = formatLocalDate(dt);
        const dow = dt.getDay();
        buckets.push({
          dateStr,
          dayNum: d,
          monthDayLabel: String(d).padStart(2, '0'),
          weekdayLabel: WEEKDAY_SHORT[dow],
          isWeekend: dow === 0 || dow === 6,
          isToday: dateStr === todayStr,
          total: 0,
          arrived: 0,
          departedOnly: 0,
          scheduledOnly: 0,
          hours: 0,
        });
      }
    }

    const bucketMap = new Map(buckets.map((b) => [b.dateStr, b]));
    const vehicleCounts = new Map<
      string,
      { plate: string; trips: number; hours: number }
    >();

    let totalTrips = 0;
    let totalHours = 0;
    let totalDeparted = 0;
    let totalArrived = 0;

    for (const d of dispatches) {
      const bucket = bucketMap.get(d.date);
      if (!bucket) continue;

      bucket.total += 1;
      const hrs = Number(d.hours) || 0;
      bucket.hours += hrs;
      totalTrips += 1;
      totalHours += hrs;

      if (d.departedAt) totalDeparted += 1;
      if (d.arrivedAt) {
        bucket.arrived += 1;
        totalArrived += 1;
      } else if (d.departedAt) {
        bucket.departedOnly += 1;
      } else {
        bucket.scheduledOnly += 1;
      }

      const plate =
        vehicles.find((v) => v.id === d.vehicleId)?.plate || '未指派車輛';
      const vKey = d.vehicleId || 'unassigned';
      const prev = vehicleCounts.get(vKey) ?? { plate, trips: 0, hours: 0 };
      prev.trips += 1;
      prev.hours += hrs;
      vehicleCounts.set(vKey, prev);
    }

    let maxCount = 0;
    let peakBucket: ChartBucket | null = null;
    for (const b of buckets) {
      if (b.total > maxCount) {
        maxCount = b.total;
        peakBucket = b;
      }
    }

    const chartMax = Math.max(4, maxCount);
    const vehicleRanking = Array.from(vehicleCounts.values())
      .sort((a, b) => b.trips - a.trips || b.hours - a.hours)
      .slice(0, 6);

    return {
      buckets,
      rangeTitle,
      rangeSubLabel,
      totalTrips,
      totalHours,
      totalDeparted,
      totalArrived,
      peakBucket,
      chartMax,
      vehicleRanking,
    };
  }, [chartScope, weekOffset, monthOffset, dispatches, vehicles, now, todayStr]);

  return (
    <div className="space-y-6">
      {/* 1. OCC 主監視牆：車隊即時運行軌道模擬盤（右上角合併整合雙向軌道貨車巡航動態） */}
      <section
        aria-label="車隊即時運行軌道模擬盤"
        className="occ-mimic-board occ-hud-corners relative overflow-hidden rounded-2xl"
      >
        <div className="occ-scan-line" aria-hidden="true" />
        {/* Top Mimic Header */}
        <div className="flex flex-col gap-3 border-b border-cyan-500/20 bg-slate-950/55 px-5 py-3.5">
          {/* 第一列：左側標題 ＋ 右上角整合「雙向軌道貨車巡航動態」 */}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/45 bg-cyan-500/15 text-cyan-300">
                <Radio className="h-4 w-4" aria-hidden="true" />
                <span className="occ-radar-ring" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold tracking-wide text-white sm:text-base">
                    車隊即時運行軌道模擬盤
                  </h2>
                  {mimicData.isToday ? (
                    <span className="font-mono-num inline-flex items-center gap-1.5 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300">
                      <span
                        className="occ-beacon h-1.5 w-1.5 rounded-full bg-emerald-400"
                        aria-hidden="true"
                      />
                      LIVE · {mimicDate}
                    </span>
                  ) : mimicData.isFuture ? (
                    <span className="font-mono-num inline-flex items-center gap-1.5 rounded-md border border-indigo-400/45 bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wider text-indigo-200">
                      PRE-PLAN 預排 · {mimicDate}
                    </span>
                  ) : (
                    <span className="font-mono-num inline-flex items-center gap-1.5 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-200">
                      HISTORY 歷史 · {mimicDate}
                    </span>
                  )}
                </div>
                <p className="font-mono-num text-[11px] text-cyan-200/70">
                  營運區段 08:00–17:00 · 滑鼠移至車次方塊自動跑馬顯示完整文字，點擊定位至單日派車單
                </p>
              </div>
            </div>

            {/* 右上角整合：雙向軌道貨車巡航動態與即時燈號 */}
            <OccTelemetryStrip2D
              activeCount={kpi.activeCount}
              upcomingCount={kpi.upcomingCount}
              finishedCount={kpi.finishedCount}
              totalTrips={kpi.selectedDayDispatches.length}
            />
          </div>

          {/* 第二列：分軌切換、日期切換與快速動作列 */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cyan-500/15 pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="軌道模擬盤分軌模式"
                className="inline-flex items-center rounded-xl border border-cyan-500/30 bg-slate-900/90 p-0.5 text-[11px] font-bold"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mimicGroupBy === 'vehicle'}
                  onClick={() => setMimicGroupBy('vehicle')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                    mimicGroupBy === 'vehicle'
                      ? 'bg-cyan-500 text-slate-950 shadow-xs'
                      : 'text-cyan-200/80 hover:text-white'
                  }`}
                >
                  <Car className="h-3.5 w-3.5" aria-hidden="true" />
                  依車輛
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mimicGroupBy === 'driver'}
                  onClick={() => setMimicGroupBy('driver')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                    mimicGroupBy === 'driver'
                      ? 'bg-teal-400 text-slate-950 shadow-xs'
                      : 'text-cyan-200/80 hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  依司機
                </button>
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-cyan-500/30 bg-slate-900/85 p-1">
                <button
                  type="button"
                  onClick={() => setMimicDate((d) => shiftDateString(d, -1))}
                  aria-label="軌道模擬盤前一天"
                  title="前一天"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-cyan-200 transition hover:bg-cyan-500/20 hover:text-white cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <input
                  type="date"
                  aria-label="選擇軌道模擬盤日期"
                  value={mimicDate}
                  onClick={openNativeDatePicker}
                  onChange={(e) => {
                    if (e.target.value) setMimicDate(e.target.value);
                  }}
                  className="font-mono-num cursor-pointer rounded-lg border border-slate-700/80 bg-slate-950 px-2 py-1 text-xs font-bold text-cyan-200 outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => setMimicDate((d) => shiftDateString(d, 1))}
                  aria-label="軌道模擬盤後一天"
                  title="後一天"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-cyan-200 transition hover:bg-cyan-500/20 hover:text-white cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMimicDate(todayStr)}
                  disabled={mimicData.isToday}
                  className="rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-500/30 disabled:cursor-default disabled:opacity-40 cursor-pointer"
                >
                  今天
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {permissions.dashboard.edit && (
                <button
                  type="button"
                  onClick={() => setReturnFactoryOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm shadow-emerald-500/30 transition hover:bg-emerald-400 cursor-pointer"
                >
                  <Home className="h-3.5 w-3.5" aria-hidden="true" />
                  回到廠區
                </button>
              )}
              {mimicData.dispatches.length > 0 && (
                <button
                  type="button"
                  onClick={() => setWeatherModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/30 cursor-pointer"
                >
                  <CloudSun className="h-3.5 w-3.5" aria-hidden="true" />
                  天氣紀錄查詢
                </button>
              )}
              {permissions.outsourcedReturns.enabled &&
                waitingWarehouseCount > 0 && (
                  <Link
                    to="/outsourced-returns?tab=returned"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-pink-400/60 bg-pink-500/20 px-3 py-2 text-xs font-bold text-pink-200 transition hover:bg-pink-500/35"
                  >
                    <Warehouse className="h-3.5 w-3.5" aria-hidden="true" />
                    待倉管入庫 {waitingWarehouseCount}
                  </Link>
                )}
              {permissions.dispatch.enabled && permissions.dispatch.create && (
                <Link
                  to="/dispatch"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm shadow-cyan-500/25 transition hover:bg-cyan-400"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  登記新派車
                </Link>
              )}
              {permissions.daily.enabled && (
                <Link
                  to={`/daily?date=${encodeURIComponent(mimicDate)}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/20"
                >
                  單日派車單
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          {/* Signal Legend Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-300">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="occ-beacon h-2 w-2 rounded-full bg-blue-400" />
                已發車
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                行駛中
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                即將發車
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-indigo-400" />
                預排行程
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-cyan-400" />
                已抵達
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-lime-400" />
                已完成
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-slate-500" />
                已結束
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1 rounded border border-slate-700/90 bg-slate-950/85 px-2 py-0.5 font-semibold">
                <span className="text-white">廠商</span>
                <span className="text-sky-300">(縣市/鄉鎮區)</span>
                <span className="text-slate-500">-</span>
                <span className="text-amber-300">
                  {mimicGroupBy === 'driver' ? '車牌' : '司機'}
                </span>
                <span className="text-slate-600">·</span>
                <span className="font-mono-num text-emerald-300">排程時間</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-slate-700/90 bg-slate-950/85 px-2 py-0.5 font-semibold">
                <span className="rounded bg-orange-400 px-1 py-px text-[9px] leading-none font-extrabold text-slate-950">
                  送出
                </span>
                <span className="text-orange-200">送出</span>
                <span className="text-slate-600">/</span>
                <span className="rounded bg-pink-500 px-1 py-px text-[9px] leading-none font-extrabold text-white">
                  回廠
                </span>
                <span className="text-pink-200">回廠（雙載同列雙色）</span>
              </span>
              <span className="font-mono-num hidden rounded border border-blue-400/70 bg-blue-950/90 px-1.5 py-0.5 font-bold text-blue-200 sm:inline-block">
                浮貼印章：發 HH:MM
              </span>
              <span className="font-mono-num hidden rounded border border-emerald-400/70 bg-emerald-950/90 px-1.5 py-0.5 font-bold text-emerald-200 sm:inline-block">
                抵 HH:MM
              </span>
            </div>
          </div>
        </div>

        {/* Schematic Track Content */}
        <div className="px-5 py-4">
          {mimicData.lanes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-cyan-500/30 bg-slate-950/45 px-6 py-7 text-center">
              <OccEmptyTrack2D />
              <p className="text-sm font-semibold text-slate-200">
                {mimicData.isToday ? '今日' : mimicData.isFuture ? '預排日' : '歷史日'}
                （{mimicDate}）全線軌道淨空 · 尚無排定派車車次
              </p>
              <p className="mt-1 text-xs text-slate-400">
                可點擊右上方日期切換器檢視其他日期行程，或前往派車排程新增車次
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto pb-1 custom-scrollbar">
              <div className="min-w-[760px]">
                {/* Time Axis Header */}
                <div className="mb-2 flex items-center">
                  <div className="font-mono-num w-32 shrink-0 text-[10px] font-bold tracking-widest text-cyan-300/80 uppercase">
                    {mimicGroupBy === 'driver'
                      ? 'DRIVER / TRIPS'
                      : 'TRACK / PLATE'}
                  </div>
                  <div className="relative h-6 flex-1">
                    {mimicData.ticks.map((h) => {
                      const leftPct =
                        ((h - mimicData.startWindow) / mimicData.spanHours) * 100;
                      const alignClass =
                        h === mimicData.startWindow
                          ? 'translate-x-0'
                          : h === mimicData.endWindow
                            ? '-translate-x-full'
                            : '-translate-x-1/2';
                      return (
                        <span
                          key={h}
                          style={{ left: `${leftPct}%` }}
                          className={`font-mono-num absolute top-0 text-[10px] font-semibold text-slate-400 ${alignClass}`}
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

                {/* 每小時天氣資訊列（派車時段內以目的地廠商縣市及區域天氣為主並自動永久保存） */}
                <div className="mb-3 flex items-center rounded-xl border border-cyan-500/25 bg-slate-950/75 px-3 py-2">
                  <div className="flex w-32 shrink-0 flex-col gap-0.5 pr-2.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider text-amber-300">
                      <CloudSun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      每小時天氣
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={weatherSyncing}
                        onClick={() => void handleManualSyncWeather()}
                        title="重新同步並儲存當日每小時及各派車目的地天氣"
                        className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 transition hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-2.5 w-2.5 ${weatherSyncing ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        {weatherSyncing ? '更新中' : '同步天氣'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setWeatherModalOpen(true)}
                        className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 transition hover:bg-amber-500/35 cursor-pointer"
                      >
                        24h明細
                      </button>
                    </div>
                  </div>
                  <div
                    className="grid flex-1 gap-1"
                    style={{
                      gridTemplateColumns: `repeat(${mimicHourlyWeatherCells.length}, minmax(0, 1fr))`,
                    }}
                  >
                    {mimicHourlyWeatherCells.map((cell) => {
                      const entry = cell.entry;
                      const isDispatchHour = Boolean(
                        entry?.dispatchIds && entry.dispatchIds.length > 0
                      );
                      return (
                        <button
                          key={cell.key}
                          type="button"
                          onClick={() => setWeatherModalOpen(true)}
                          title={
                            entry
                              ? `${cell.key}:00｜${entry.condition}${entry.tempC !== undefined ? ` ${entry.tempC}°C` : ''}${entry.rainProb !== undefined ? ` · 降雨機率 ${entry.rainProb}%` : ''}｜地點：${entry.regionLabel}${isDispatchHour ? '（派車目的地時段紀錄）' : '（基準區間紀錄）'}`
                              : `${cell.key}:00 天氣同步中...`
                          }
                          className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1 text-center transition hover:brightness-115 cursor-pointer ${
                            isDispatchHour
                              ? 'border-cyan-400/50 bg-cyan-950/60'
                              : 'border-slate-800 bg-slate-900/75'
                          }`}
                        >
                          {entry ? (
                            <>
                              <div className="flex items-center gap-1">
                                <WeatherIcon
                                  type={entry.icon}
                                  className="h-3.5 w-3.5 shrink-0"
                                />
                                <span className="truncate text-[10px] font-extrabold text-white">
                                  {entry.condition}
                                </span>
                              </div>
                              <div className="font-mono-num flex items-center gap-1 text-[9px] font-semibold text-slate-300">
                                {entry.tempC !== undefined && (
                                  <span>{entry.tempC}°C</span>
                                )}
                                <span
                                  className={`max-w-[54px] truncate ${
                                    isDispatchHour
                                      ? 'font-bold text-sky-300'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {entry.district || entry.city || entry.regionLabel}
                                </span>
                              </div>
                            </>
                          ) : (
                            <span className="text-[10px] text-slate-500">
                              載入中
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Vehicle Track Lanes */}
                <div className="relative space-y-3">
                  {mimicData.lanes.map((lane, laneIdx) => {
                    const laneHasCargo = lane.trips.some(
                      (t) => getDispatchSplitCargo(t).hasAny
                    );
                    return (
                    <div
                      key={lane.laneKey}
                      className="flex flex-col gap-1.5 rounded-xl border border-slate-800/90 bg-slate-950/60 px-3 py-2.5"
                    >
                      <div className="flex items-center">
                      {/* Left Track / Vehicle or Driver ID */}
                      <div className="flex w-32 shrink-0 items-center gap-2 pr-2.5 pt-2">
                        <span
                          className={`occ-line-badge px-1.5 py-1 text-[10px] ring-1 ${
                            mimicGroupBy === 'driver'
                              ? 'bg-teal-500/20 text-teal-300 ring-teal-400/40'
                              : 'bg-cyan-500/20 text-cyan-300 ring-cyan-400/35'
                          }`}
                        >
                          {mimicGroupBy === 'driver' ? 'D' : 'T'}
                          {String(laneIdx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div className="occ-plate-tag truncate text-xs font-bold text-white">
                            {lane.primaryLabel}
                          </div>
                          <div className="flex items-center gap-1 truncate text-[10px] text-slate-400">
                            {lane.secondaryLabel && (
                              <span className="truncate">{lane.secondaryLabel}</span>
                            )}
                            {mimicGroupBy === 'vehicle' && lane.vehicleType && (
                              <span className="shrink-0 rounded bg-slate-800 px-1 py-px text-[9px] font-bold text-cyan-300 ring-1 ring-cyan-500/30">
                                {lane.vehicleType}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right Schematic Rail Bar（預留上下空間給浮貼印章，含物料時自動增高以完整呈現三行與左下角送出／回廠標記） */}
                      <div
                        className={`relative flex-1 ${
                          laneHasCargo ? 'h-[120px]' : 'h-[88px]'
                        }`}
                      >
                        <div
                          className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 overflow-hidden bg-slate-700/80"
                          aria-hidden="true"
                        >
                          <span
                            className="occ-track-flow"
                            style={{
                              ['--track-flow-duration' as string]: `${5.2 + (laneIdx % 3) * 0.9}s`,
                              ['--track-flow-delay' as string]: `${(laneIdx % 4) * 0.85}s`,
                            }}
                          />
                        </div>

                        {mimicData.ticks.map((h) => {
                          const leftPct =
                            ((h - mimicData.startWindow) / mimicData.spanHours) *
                            100;
                          return (
                            <span
                              key={h}
                              style={{ left: `${leftPct}%` }}
                              className="absolute top-4 bottom-4 w-px bg-slate-800/90"
                              aria-hidden="true"
                            />
                          );
                        })}

                        {mimicData.nowPercent !== null && (
                          <span
                            style={{ left: `${mimicData.nowPercent}%` }}
                            className="pointer-events-none absolute -top-2 -bottom-2 z-20 w-0.5 bg-rose-500/85 shadow-sm shadow-rose-500/60"
                            aria-hidden="true"
                          >
                            <span className="occ-now-cursor-ring" />
                            <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-rose-400 shadow-sm shadow-rose-400" />
                          </span>
                        )}

                        {/* Dispatch Train Blocks + 不重疊浮貼印章（窄方塊自動並排隔開、寬方塊左右分列） */}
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
                            7,
                            ((clampedEnd - clampedStart) / mimicData.spanHours) *
                              100
                          );

                          const drv =
                            drivers.find((x) => x.id === d.driverId)?.name ||
                            '未知司機';
                          const vehPlate =
                            vehicles.find((x) => x.id === d.vehicleId)?.plate ||
                            '未知車輛';
                          const rightLabel =
                            mimicGroupBy === 'driver' ? vehPlate : drv;
                          const venObj = vendors.find(
                            (x) => x.id === d.vendorId
                          );
                          const venName = venObj?.name || '未知廠商';
                          const regionLabel = getVendorRegionLabel(venObj);
                          const status = getDispatchLiveStatus(
                            d.date,
                            d.startTime,
                            d.endTime,
                            now
                          );

                          const departedShort = formatShortTime(d.departedAt);
                          const arrivedShort = formatShortTime(d.arrivedAt);
                          const returnedShort = formatShortTime(
                            d.returnedToFactoryAt
                          );

                          let blockStyle =
                            'border-slate-500/80 border-l-[3px] border-l-slate-400 bg-slate-900/92 shadow-sm shadow-slate-950/60';
                          let dotStyle = 'bg-slate-400';
                          let statusLabel = '已結束';

                          if (d.returnedToFactoryAt) {
                            blockStyle =
                              'border-lime-400 border-l-[3px] border-l-lime-300 bg-lime-950/92 shadow-sm shadow-lime-500/35 ring-1 ring-lime-400/45';
                            dotStyle = 'bg-lime-300';
                            statusLabel = `已完成（回廠 ${returnedShort}）`;
                          } else if (d.arrivedAt) {
                            blockStyle =
                              'border-cyan-400/85 border-l-[3px] border-l-cyan-300 bg-cyan-950/92 shadow-sm shadow-cyan-500/30';
                            dotStyle = 'bg-cyan-300';
                            statusLabel = d.departedAt
                              ? `已發車 ${departedShort} → 已抵達 ${arrivedShort}`
                              : `已抵達 ${arrivedShort}`;
                          } else if (d.departedAt) {
                            blockStyle =
                              'border-blue-400 border-l-[3px] border-l-blue-300 bg-blue-950/95 shadow-md shadow-blue-500/40 ring-1 ring-blue-400/50';
                            dotStyle = 'occ-beacon bg-blue-300';
                            statusLabel = `已發車 ${departedShort}`;
                          } else if (mimicData.isFuture) {
                            blockStyle =
                              'border-indigo-400/85 border-l-[3px] border-l-indigo-300 bg-indigo-950/92 shadow-sm shadow-indigo-500/30';
                            dotStyle = 'bg-indigo-300';
                            statusLabel = '預排行程';
                          } else if (status === 'active') {
                            blockStyle =
                              'border-emerald-400/90 border-l-[3px] border-l-emerald-300 bg-emerald-950/92 shadow-sm shadow-emerald-500/35';
                            dotStyle = 'occ-beacon bg-emerald-300';
                            statusLabel = '行駛中';
                          } else if (status === 'upcoming') {
                            blockStyle =
                              'border-amber-400/85 border-l-[3px] border-l-amber-300 bg-amber-950/92 shadow-sm shadow-amber-500/30';
                            dotStyle = 'bg-amber-300';
                            statusLabel = '即將發車';
                          }

                          const targetUrl =
                            mimicGroupBy === 'driver' && d.driverId
                              ? `/daily?date=${encodeURIComponent(
                                  d.date
                                )}&tab=driver&driver=${encodeURIComponent(
                                  d.driverId
                                )}&highlight=${encodeURIComponent(d.id)}`
                              : `/daily?date=${encodeURIComponent(
                                  d.date
                                )}&highlight=${encodeURIComponent(d.id)}`;
                          const anchorRight = leftPct + widthPct > 84;
                          const spreadStamps = widthPct >= 20;
                          const line1Text = `${venName}${
                            regionLabel ? `(${regionLabel})` : ''
                          }-${rightLabel}`;
                          const line2Text = `${d.startTime} - ${d.endTime}`;
                          const splitCargo = getDispatchSplitCargo(d);
                          const firstWeatherLog = d.weatherLogs?.[0];
                          const cargoTooltipParts: string[] = [];
                          if (splitCargo.hasOutbound) {
                            cargoTooltipParts.push(
                              `[送出] ${splitCargo.outboundText}`
                            );
                          }
                          if (splitCargo.hasReturn) {
                            cargoTooltipParts.push(
                              `[回廠] ${splitCargo.returnText}`
                            );
                          }
                          const cargoMeasureKey = `${splitCargo.mode}:${splitCargo.outboundText}|${splitCargo.returnText}`;

                          return (
                            <Link
                              key={d.id}
                              to={targetUrl}
                              title={`${line2Text}｜${line1Text}${
                                firstWeatherLog
                                  ? `｜目的地天氣(${firstWeatherLog.regionLabel})：${d.weatherSummary || firstWeatherLog.condition}`
                                  : ''
                              }${
                                cargoTooltipParts.length > 0
                                  ? `｜${cargoTooltipParts.join(' ＋ ')}`
                                  : ''
                              }｜${statusLabel}（點擊定位至單日派車單）`}
                              style={{
                                left: `${leftPct}%`,
                                width: `${Math.min(100 - leftPct, widthPct)}%`,
                              }}
                              className="occ-mimic-block group absolute top-5 bottom-5 z-10 overflow-visible hover:z-40 focus-visible:z-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                            >
                              {/* 上方浮貼印章列：發車與抵達時間 */}
                              {(d.departedAt || d.arrivedAt) && (
                                <div
                                  className={`pointer-events-none absolute -top-4.5 z-30 flex items-center gap-1 whitespace-nowrap ${
                                    anchorRight ? 'right-0 justify-end' : 'left-0'
                                  } ${
                                    spreadStamps
                                      ? 'min-w-full justify-between'
                                      : ''
                                  }`}
                                >
                                  {d.departedAt ? (
                                    <span
                                      aria-label={`發車時間 ${departedShort}`}
                                      className="font-mono-num inline-flex items-center gap-0.5 rounded border border-blue-300/90 bg-blue-950/95 px-1.5 py-0.5 text-[9px] leading-none font-bold text-blue-200 shadow-md shadow-blue-950/80"
                                    >
                                      <Navigation
                                        className="h-2.5 w-2.5 shrink-0 text-blue-400"
                                        aria-hidden="true"
                                      />
                                      發 {departedShort}
                                    </span>
                                  ) : (
                                    spreadStamps && <span />
                                  )}

                                  {d.arrivedAt && (
                                    <span
                                      aria-label={`抵達時間 ${arrivedShort}`}
                                      className="font-mono-num inline-flex items-center gap-0.5 rounded border border-emerald-300/90 bg-emerald-950/95 px-1.5 py-0.5 text-[9px] leading-none font-bold text-emerald-200 shadow-md shadow-emerald-950/80"
                                    >
                                      <MapPinCheck
                                        className="h-2.5 w-2.5 shrink-0 text-emerald-400"
                                        aria-hidden="true"
                                      />
                                      抵 {arrivedShort}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* 下方浮貼印章列：司機點選回到廠區後顯示「已完成」印章 */}
                              {d.returnedToFactoryAt && (
                                <div
                                  className={`pointer-events-none absolute -bottom-4.5 z-30 flex items-center gap-1 whitespace-nowrap ${
                                    anchorRight ? 'right-0 justify-end' : 'left-0'
                                  }`}
                                >
                                  <span
                                    aria-label={`已完成 回廠時間 ${returnedShort}`}
                                    className="font-mono-num inline-flex items-center gap-0.5 rounded border border-lime-300 bg-lime-950/95 px-1.5 py-0.5 text-[9px] leading-none font-bold text-lime-200 shadow-md shadow-lime-950/80"
                                  >
                                    <CheckCircle2
                                      className="h-2.5 w-2.5 shrink-0 text-lime-400"
                                      aria-hidden="true"
                                    />
                                    已完成 {returnedShort}
                                  </span>
                                </div>
                              )}

                              {/* 派車方塊主體（第1行：廠商名稱[白](縣市/鄉鎮市區)[天藍]-司機名稱[琥珀金]；第2行：派車排程起迄時間[翠綠]；第3行：全寬物料明細［雙載時同列雙色］；左下角顯示「送出／回廠」雙色標記；溢位時滑鼠移入無限循環跑馬燈） */}
                              <div
                                className={`relative flex h-full w-full flex-col justify-center overflow-hidden rounded-lg border px-2 transition group-hover:scale-[1.01] group-hover:brightness-115 ${
                                  splitCargo.hasAny ? 'pt-1 pb-4.5' : 'py-1'
                                } ${blockStyle}`}
                              >
                                {(!d.returnedToFactoryAt &&
                                  !d.arrivedAt &&
                                  (Boolean(d.departedAt) || status === 'active')) && (
                                  <span
                                    className="occ-train-sheen"
                                    aria-hidden="true"
                                  />
                                )}
                                <div className="flex min-w-0 flex-col justify-center gap-0.5 leading-tight">
                                  <div className="flex w-full min-w-0 items-center gap-1 text-[11px]">
                                    <span
                                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotStyle}`}
                                      aria-hidden="true"
                                    />
                                    <MimicMarqueeLabel measureKey={line1Text}>
                                      <span className="font-extrabold text-white">
                                        {venName}
                                      </span>
                                      {regionLabel && (
                                        <span className="font-semibold text-sky-300">
                                          ({regionLabel})
                                        </span>
                                      )}
                                      <span className="text-slate-400">-</span>
                                      <span className="font-bold text-amber-300">
                                        {rightLabel}
                                      </span>
                                    </MimicMarqueeLabel>
                                  </div>
                                  <div className="font-mono-num flex w-full min-w-0 items-center text-[10px] font-semibold">
                                    <MimicMarqueeLabel measureKey={line2Text}>
                                      <span className="text-emerald-300">
                                        {line2Text}
                                      </span>
                                    </MimicMarqueeLabel>
                                  </div>
                                  {splitCargo.hasAny && (
                                    <div className="flex w-full min-w-0 items-center text-[10px]">
                                      <MimicMarqueeLabel
                                        measureKey={cargoMeasureKey}
                                      >
                                        {splitCargo.mode === 'both' ? (
                                          <>
                                            <span className="font-extrabold text-orange-300">
                                              送:
                                            </span>
                                            <span className="font-semibold text-orange-200">
                                              {splitCargo.outboundText}
                                            </span>
                                            <span className="mx-1 text-slate-400">
                                              ｜
                                            </span>
                                            <span className="font-extrabold text-pink-300">
                                              回:
                                            </span>
                                            <span className="font-semibold text-pink-200">
                                              {splitCargo.returnText}
                                            </span>
                                          </>
                                        ) : splitCargo.hasReturn ? (
                                          <span className="font-semibold text-pink-200">
                                            {splitCargo.returnText}
                                          </span>
                                        ) : (
                                          <span className="font-semibold text-orange-200">
                                            {splitCargo.outboundText}
                                          </span>
                                        )}
                                      </MimicMarqueeLabel>
                                    </div>
                                  )}
                                </div>

                                {/* 區塊內左下角：「送出」與「回廠」單／雙色徽章，讓第3行物料名稱享有完整寬度 */}
                                {splitCargo.hasAny && (
                                  <div className="pointer-events-none absolute bottom-0.5 left-1.5 flex items-center gap-1">
                                    {splitCargo.hasOutbound && (
                                      <span className="inline-flex items-center rounded bg-orange-400 px-1.5 py-px text-[9px] leading-tight font-extrabold text-slate-950 shadow-xs">
                                        送出
                                      </span>
                                    )}
                                    {splitCargo.hasReturn && (
                                      <span className="inline-flex items-center rounded bg-pink-500 px-1.5 py-px text-[9px] leading-tight font-extrabold text-white shadow-xs">
                                        回廠
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                      </div>

                      {/* 2D 車輛運行軌跡道（有派車且啟用動態時，依車輛資料之車輛類型呈現貨車／小客車 2D 運行動畫） */}
                      {lane.trips.length > 0 && (
                        <div className="flex items-center border-t border-slate-800/80 pt-1.5">
                          <div className="flex w-32 shrink-0 items-center gap-1.5 pr-2.5">
                            <span
                              className="occ-beacon h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400"
                              aria-hidden="true"
                            />
                            <span className="font-mono-num truncate text-[9px] font-bold tracking-wider text-cyan-300/85">
                              {mimicGroupBy === 'vehicle'
                                ? `${lane.vehicleType || '貨車'}動態`
                                : '依車型運行'}
                            </span>
                          </div>

                          <div className="relative h-7 flex-1 rounded-md bg-slate-900/70">
                            {/* 2D 道路／軌道中心虛線 */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2 border-t border-dashed border-cyan-500/25"
                            />

                            {/* 對齊上方時段刻線 */}
                            {mimicData.ticks.map((h) => {
                              const leftPct =
                                ((h - mimicData.startWindow) /
                                  mimicData.spanHours) *
                                100;
                              return (
                                <span
                                  key={`runway-tick-${h}`}
                                  style={{ left: `${leftPct}%` }}
                                  className="pointer-events-none absolute inset-y-1 w-px bg-slate-800/75"
                                  aria-hidden="true"
                                />
                              );
                            })}

                            {/* 即時時間紅線延伸至 2D 車道 */}
                            {mimicData.nowPercent !== null && (
                              <span
                                style={{ left: `${mimicData.nowPercent}%` }}
                                className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-rose-500/80"
                                aria-hidden="true"
                              />
                            )}

                            {/* 依每筆派車時段與車輛類型繪製 2D 運行車輛 */}
                            {lane.trips.map((d, tripIdx) => {
                              const sh = parseHour(d.startTime);
                              let eh = parseHour(d.endTime);
                              if (eh <= sh) {
                                eh = Math.min(24, sh + Number(d.hours || 1));
                              }
                              const clampedStart = Math.max(
                                mimicData.startWindow,
                                sh
                              );
                              const clampedEnd = Math.min(
                                mimicData.endWindow,
                                eh
                              );
                              const leftPct =
                                ((clampedStart - mimicData.startWindow) /
                                  mimicData.spanHours) *
                                100;
                              const widthPct = Math.max(
                                7,
                                ((clampedEnd - clampedStart) /
                                  mimicData.spanHours) *
                                  100
                              );
                              const safeWidthPct = Math.min(
                                100 - leftPct,
                                widthPct
                              );

                              const vehObj = vehicles.find(
                                (v) => v.id === d.vehicleId
                              );
                              const vehType = vehObj?.type || '貨車';
                              const status = getDispatchLiveStatus(
                                d.date,
                                d.startTime,
                                d.endTime,
                                now
                              );

                              let vehicleAccent: OccVehicleAccent = 'ended';
                              let railTint = 'bg-slate-400/50';
                              if (d.returnedToFactoryAt) {
                                vehicleAccent = 'finished';
                                railTint = 'bg-lime-400/75';
                              } else if (d.arrivedAt) {
                                vehicleAccent = 'arrived';
                                railTint = 'bg-cyan-400/75';
                              } else if (d.departedAt) {
                                vehicleAccent = 'departed';
                                railTint = 'bg-blue-400/85';
                              } else if (mimicData.isFuture) {
                                vehicleAccent = 'future';
                                railTint = 'bg-indigo-400/75';
                              } else if (status === 'active') {
                                vehicleAccent = 'active';
                                railTint = 'bg-emerald-400/85';
                              } else if (status === 'upcoming') {
                                vehicleAccent = 'upcoming';
                                railTint = 'bg-amber-400/75';
                              }

                              const driveSec = Math.max(
                                4.4,
                                Math.min(10.5, safeWidthPct * 0.14 + 3.4)
                              );
                              const driveDelay = (
                                (laneIdx * 0.65 + tripIdx * 0.9) %
                                3.2
                              ).toFixed(2);
                              const targetUrl =
                                mimicGroupBy === 'driver' && d.driverId
                                  ? `/daily?date=${encodeURIComponent(
                                      d.date
                                    )}&tab=driver&driver=${encodeURIComponent(
                                      d.driverId
                                    )}&highlight=${encodeURIComponent(d.id)}`
                                  : `/daily?date=${encodeURIComponent(
                                      d.date
                                    )}&highlight=${encodeURIComponent(d.id)}`;

                              return (
                                <Link
                                  key={`runway-${d.id}`}
                                  to={targetUrl}
                                  title={`${vehObj?.plate || '未指派車輛'}（${vehType}）｜${d.startTime}-${d.endTime}｜點擊檢視派車單`}
                                  style={{
                                    left: `${leftPct}%`,
                                    width: `${safeWidthPct}%`,
                                  }}
                                  className="absolute inset-y-0 z-10 overflow-hidden rounded-sm transition hover:bg-cyan-500/10"
                                >
                                  {/* 該派車區段底軌與起訖節點 */}
                                  <span
                                    aria-hidden="true"
                                    className={`pointer-events-none absolute right-0.5 bottom-1 left-0.5 h-0.5 rounded-full ${railTint}`}
                                  />
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute bottom-0.5 left-0.5 h-1.5 w-1.5 rounded-full bg-cyan-300"
                                  />
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute right-0.5 bottom-0.5 h-1.5 w-1.5 rounded-full bg-emerald-300"
                                  />

                                  {/* 2D 運行車輛載體（依車輛類型自動切換貨車／小客車 SVG） */}
                                  <div
                                    className="occ-vehicle-carrier"
                                    style={{
                                      ['--vehicle-drive-duration' as string]: `${driveSec.toFixed(2)}s`,
                                      ['--vehicle-drive-delay' as string]: `${driveDelay}s`,
                                    }}
                                  >
                                    <OccVehicle2DSprite
                                      vehicleType={vehType}
                                      accent={vehicleAccent}
                                      size="md"
                                      showBeam={
                                        !d.returnedToFactoryAt && !d.arrivedAt
                                      }
                                    />
                                  </div>
                                </Link>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Telemetry Summary Strip inside Mimic Board */}
        <div className="grid grid-cols-2 gap-3 border-t border-cyan-500/20 bg-slate-950/60 px-5 py-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              {mimicData.isToday ? 'TODAY TRIPS' : 'SCHEDULED TRIPS'}
            </span>
            <span className="font-mono-num text-sm font-bold text-white">
              {mimicData.totalTrips}{' '}
              <span className="text-[11px] font-normal text-slate-400">趟次</span>
            </span>
          </div>
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              EST. HOURS
            </span>
            <span className="font-mono-num text-sm font-bold text-amber-300">
              {mimicData.totalHours.toFixed(1)}{' '}
              <span className="text-[11px] font-normal text-slate-400">h</span>
            </span>
          </div>
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              ACTIVE FLEET
            </span>
            <span className="font-mono-num text-sm font-bold text-sky-300">
              {mimicData.vehicleCount}{' '}
              <span className="text-[11px] font-normal text-slate-400">輛出勤</span>
            </span>
          </div>
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              ON-DUTY DRIVERS
            </span>
            <span className="font-mono-num text-sm font-bold text-teal-300">
              {mimicData.driverCount}{' '}
              <span className="text-[11px] font-normal text-slate-400">位值勤</span>
            </span>
          </div>
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              DEPARTED 已發車
            </span>
            <span className="font-mono-num text-sm font-bold text-blue-300">
              {mimicData.departedCount}/{mimicData.totalTrips}
              <span className="ml-1 text-[11px] font-normal text-slate-400">
                趟
              </span>
            </span>
          </div>
          <div>
            <span className="font-mono-num block text-[10px] text-slate-400">
              ARRIVAL RATE
            </span>
            <span className="font-mono-num text-sm font-bold text-emerald-300">
              {mimicData.arrivedCount}/{mimicData.totalTrips}
              <span className="ml-1.5 text-[11px] font-semibold text-emerald-400/90">
                ({mimicData.arrivalRatePct}%)
              </span>
            </span>
          </div>
        </div>
      </section>

      {/* 2. 今日／選定日期即時派車動態看板 (緊接於軌道模擬盤下方，自動與軌道模擬盤日期聯動) */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {mimicData.isToday
                    ? '今日車次動態看板'
                    : `${mimicDate} 車次動態看板`}
                </h2>
                {!mimicData.isToday && (
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                      mimicData.isFuture
                        ? 'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-400/35 bg-slate-500/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {mimicData.isFuture ? '預排行程' : '歷史紀錄'}
                  </span>
                )}
              </div>
              <p className="font-mono-num text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                {mimicData.isToday
                  ? `LIVE DISPATCH SCHEDULE · ${mimicDate}`
                  : mimicData.isFuture
                    ? `PRE-PLAN SCHEDULE · ${mimicDate}`
                    : `HISTORICAL SCHEDULE · ${mimicDate}`}
              </p>
            </div>
            <span className="font-mono-num ml-1 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-300">
              共 {mimicData.dispatches.length} 筆
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to={`/daily?date=${encodeURIComponent(mimicDate)}`}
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
          {mimicData.dispatches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <CalendarClock
                className="h-10 w-10 text-slate-300 dark:text-slate-700"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-semibold text-slate-500 dark:text-slate-400">
                {mimicData.isToday ? `今日（${mimicDate}）` : `${mimicDate} `}
                尚無排定派車任務
              </p>
              <Link
                to="/dispatch"
                className="mt-3 text-xs font-bold text-cyan-700 hover:underline dark:text-cyan-400"
              >
                前往派車排程新增車次 →
              </Link>
            </div>
          ) : (
            mimicData.dispatches.map((d, idx) => {
              const drv = drivers.find((x) => x.id === d.driverId);
              const veh = vehicles.find((x) => x.id === d.vehicleId);
              const ven = vendors.find((x) => x.id === d.vendorId);
              const regionLabel = getVendorRegionLabel(ven);
              const status = getDispatchLiveStatus(
                d.date,
                d.startTime,
                d.endTime,
                now
              );
              const accent = resolveDispatchAccent(d.color);
              const departedShort = formatShortTime(d.departedAt);
              const arrivedShort = formatShortTime(d.arrivedAt);
              const actualDuration = calculateActualDuration(
                d.departedAt,
                d.arrivedAt,
                d.date
              );
              const targetUrl = `/daily?date=${encodeURIComponent(
                d.date
              )}&highlight=${encodeURIComponent(d.id)}`;

              return (
                <Link
                  key={d.id}
                  to={targetUrl}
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
                        {d.departedAt && (
                          <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/10 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                            <Navigation
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            已發車 {departedShort}
                          </span>
                        )}
                        {d.arrivedAt ? (
                          <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold text-cyan-800 dark:text-cyan-300">
                            <MapPinCheck
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            已抵達 {arrivedShort}
                          </span>
                        ) : null}
                        {d.returnedToFactoryAt && (
                          <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-lime-500/45 bg-lime-500/15 px-2 py-0.5 text-[11px] font-bold text-lime-800 dark:text-lime-300">
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            已完成（回廠 {formatShortTime(d.returnedToFactoryAt)}）
                          </span>
                        )}
                        {!d.arrivedAt && !d.returnedToFactoryAt && (
                          mimicData.isFuture && !d.departedAt ? (
                            <span className="rounded-md border border-indigo-500/35 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                              預排行程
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
                          )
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
                          <span>
                            {ven?.name || '未知廠商'}
                            {regionLabel && (
                              <span className="ml-1 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                ({regionLabel})
                              </span>
                            )}
                          </span>
                        </span>
                        {d.weatherLogs && d.weatherLogs.length > 0 && (
                          <span
                            title={`已記錄目的地天氣（${d.weatherLogs[0].regionLabel}）：${d.weatherSummary || ''}`}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${getWeatherToneClass(
                              d.weatherLogs[0].icon
                            )}`}
                          >
                            <WeatherIcon
                              type={d.weatherLogs[0].icon}
                              className="h-3.5 w-3.5 shrink-0"
                            />
                            <span>{d.weatherLogs[0].condition}</span>
                            {d.weatherLogs[0].tempC !== undefined && (
                              <span className="font-mono-num">
                                {d.weatherLogs[0].tempC}°C
                              </span>
                            )}
                          </span>
                        )}
                        {(() => {
                          const split = getDispatchSplitCargo(d);
                          if (!split.hasAny) return null;
                          return (
                            <>
                              {split.hasOutbound && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-orange-500/35 bg-orange-500/10 px-2 py-0.5 text-[11px] font-bold text-orange-800 dark:text-orange-300">
                                  <span className="rounded bg-orange-500 px-1 py-px text-[9px] leading-none font-extrabold text-white">
                                    送出
                                  </span>
                                  <span>{split.outboundText}</span>
                                </span>
                              )}
                              {split.hasReturn && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-pink-500/35 bg-pink-500/10 px-2 py-0.5 text-[11px] font-bold text-pink-700 dark:text-pink-300">
                                  <span className="rounded bg-pink-600 px-1 py-px text-[9px] leading-none font-extrabold text-white">
                                    回廠
                                  </span>
                                  <span>{split.returnText}</span>
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                    {actualDuration && (
                      <span
                        title="依發車時間與抵達目的地時間自動計算之實際花費時間"
                        className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                          actualDuration.isInvalid
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                            : 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                        }`}
                      >
                        <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          花費 {actualDuration.label}
                          {!actualDuration.isInvalid && (
                            <span className="ml-1 opacity-75">
                              ({actualDuration.hoursText})
                            </span>
                          )}
                        </span>
                      </span>
                    )}
                    <span className="occ-readout font-mono-num rounded-lg px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                      預計 {d.hours} h
                    </span>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </section>

      {/* 3. 行控營運關鍵指標（支援「車輛營運總覽」↔「司機視角」切換，並與軌道模擬盤日期同步） */}
      <section aria-label="營運指標總覽">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Activity
              className="h-4 w-4 text-cyan-600 dark:text-cyan-400"
              aria-hidden="true"
            />
            <h2 className="text-sm font-bold tracking-wide text-slate-800 dark:text-slate-100">
              行控營運關鍵指標
            </h2>
            <span className="font-mono-num rounded-md border border-cyan-400/50 bg-cyan-50 px-2 py-0.5 text-[11px] font-bold text-cyan-800 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-300">
              {mimicData.isToday ? '今日' : '檢視日'} · {mimicDate}
            </span>
            {kpiViewMode === 'fleet' && (
              <span className="font-mono-num rounded-md border border-slate-300/80 bg-white/80 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                月支出 · {currentMonth}
              </span>
            )}
          </div>

          {/* 切換按鈕：營運總覽（車輛） / 司機視角（當日派車） */}
          <div
            role="tablist"
            aria-label="行控營運關鍵指標檢視模式"
            className="inline-flex rounded-xl border border-slate-200 bg-white/90 p-1 text-xs font-bold shadow-2xs dark:border-slate-700 dark:bg-slate-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={kpiViewMode === 'fleet'}
              onClick={() => setKpiViewMode('fleet')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                kpiViewMode === 'fleet'
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Car className="h-3.5 w-3.5" aria-hidden="true" />
              營運總覽（車輛）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kpiViewMode === 'driver'}
              onClick={() => setKpiViewMode('driver')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                kpiViewMode === 'driver'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              司機視角（當日派車）
            </button>
          </div>
        </div>

        {kpiViewMode === 'fleet' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {/* KPI 1：今日／指定日派車任務（含已完成，與軌道模擬盤日期同步） */}
          <div className="occ-panel occ-card-lift relative overflow-hidden rounded-2xl p-4 sm:p-5">
            <div
              className="absolute inset-x-0 top-0 h-1 bg-cyan-500"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-cyan-700 uppercase dark:text-cyan-400">
                  KPI-01 · DISPATCH
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {mimicData.isToday ? '今日派車任務' : `${mimicDate.slice(5)} 派車任務`}
                </span>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-mono-num text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.selectedDayDispatches.length}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                趟次
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-md border border-lime-500/35 bg-lime-500/15 px-2 py-0.5 text-lime-800 dark:text-lime-300">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                已完成 {kpi.finishedCount}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                行駛中 {kpi.activeCount}
              </span>
              <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-amber-800 dark:text-amber-300">
                待發 {kpi.upcomingCount}
              </span>
              <span className="rounded-md border border-slate-300/70 bg-slate-100 px-2 py-0.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                結束 {kpi.endedCount}
              </span>
            </div>
          </div>

          {/* KPI 2：今日送出物料（取代服役可用編組，與軌道模擬盤日期同步） */}
          <div className="occ-panel occ-card-lift relative overflow-hidden rounded-2xl p-4 sm:p-5">
            <div
              className="absolute inset-x-0 top-0 h-1 bg-orange-500"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-orange-700 uppercase dark:text-orange-400">
                  KPI-02 · OUTBOUND
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {mimicData.isToday ? '今日送出物料' : `${mimicDate.slice(5)} 送出物料`}
                </span>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400">
                <Package className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-num text-3xl font-bold tracking-tight text-orange-600 dark:text-orange-400">
                  {kpi.outboundSummary.totalQty}
                </span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  件容器
                </span>
              </div>
              <span className="font-mono-num text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {kpi.outboundSummary.itemCount} 項 / {kpi.outboundTripCount} 趟
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1 text-[10px] font-bold">
              {kpi.outboundSummary.totalQty === 0 ? (
                <span className="text-[11px] font-normal text-slate-400">
                  當日尚無送出物料紀錄
                </span>
              ) : (
                Object.entries(kpi.outboundSummary.byContainer)
                  .filter(([, qty]) => qty > 0)
                  .map(([c, qty]) => (
                    <span
                      key={c}
                      className="font-mono-num rounded-md border border-orange-400/40 bg-orange-50 px-1.5 py-0.5 text-orange-800 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300"
                    >
                      {c} × {qty}
                    </span>
                  ))
              )}
            </div>
          </div>

          {/* KPI 3：今日回廠物料（置於今日送出物料右方，與軌道模擬盤日期同步） */}
          <div className="occ-panel occ-card-lift relative overflow-hidden rounded-2xl p-4 sm:p-5">
            <div
              className="absolute inset-x-0 top-0 h-1 bg-pink-600"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-pink-700 uppercase dark:text-pink-400">
                  KPI-03 · RETURN
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {mimicData.isToday ? '今日回廠物料' : `${mimicDate.slice(5)} 回廠物料`}
                </span>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-pink-500/25 bg-pink-500/10 text-pink-600 dark:text-pink-400">
                <PackageCheck className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-num text-3xl font-bold tracking-tight text-pink-600 dark:text-pink-400">
                  {kpi.returnSummary.totalQty}
                </span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  件容器
                </span>
              </div>
              <span className="font-mono-num text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {kpi.returnSummary.itemCount} 項 · 已回 {kpi.returnedDoneTripCount}/{kpi.returnTripCount} 趟
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1 text-[10px] font-bold">
              {kpi.returnSummary.totalQty === 0 ? (
                <span className="text-[11px] font-normal text-slate-400">
                  當日尚無回廠物料紀錄
                </span>
              ) : (
                Object.entries(kpi.returnSummary.byContainer)
                  .filter(([, qty]) => qty > 0)
                  .map(([c, qty]) => (
                    <span
                      key={c}
                      className="font-mono-num rounded-md border border-pink-400/40 bg-pink-50 px-1.5 py-0.5 text-pink-800 dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300"
                    >
                      {c} × {qty}
                    </span>
                  ))
              )}
            </div>
          </div>

          {/* KPI 4：本月加油支出 */}
          <div className="occ-panel occ-card-lift relative overflow-hidden rounded-2xl p-4 sm:p-5">
            <div
              className="absolute inset-x-0 top-0 h-1 bg-emerald-500"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-emerald-700 uppercase dark:text-emerald-400">
                  KPI-04 · ENERGY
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

          {/* KPI 5：本月維保支出 */}
          <div className="occ-panel occ-card-lift relative overflow-hidden rounded-2xl p-4 sm:p-5">
            <div
              className="absolute inset-x-0 top-0 h-1 bg-amber-500"
              aria-hidden="true"
            />
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono-num block text-[10px] font-bold tracking-widest text-amber-700 uppercase dark:text-amber-400">
                  KPI-05 · MAINTENANCE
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
        ) : (
        /* 司機視角：快速點選司機 + 一目了然當日派車任務卡 */
        <div className="space-y-4">
          {/* 司機快速選取大按鈕列 */}
          <div className="occ-panel flex flex-wrap items-center gap-2 rounded-2xl p-3.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
              <Users className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              點選司機快速檢視：
            </span>
            <button
              type="button"
              onClick={() => setKpiSelectedDriverId('')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                kpiSelectedDriverId === ''
                  ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <span>全部司機</span>
              <span
                className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
                  kpiSelectedDriverId === ''
                    ? 'bg-white/25 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                {kpi.selectedDayDispatches.length} 趟
              </span>
            </button>
            {drivers.map((drv) => {
              const drvGroup = driverDailyGroups.find(
                (g) => g.driverId === drv.id
              );
              const tripCount = drvGroup?.trips.length || 0;
              const active = kpiSelectedDriverId === drv.id;
              return (
                <button
                  key={drv.id}
                  type="button"
                  onClick={() => setKpiSelectedDriverId(drv.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                      : tripCount > 0
                        ? 'border-teal-300/80 bg-teal-50/80 text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/35 dark:text-teal-200'
                        : 'border-slate-200 bg-slate-50 text-slate-400 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500'
                  }`}
                >
                  <span>{drv.name}</span>
                  <span
                    className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
                      active
                        ? 'bg-white/25 text-white'
                        : tripCount > 0
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-500'
                    }`}
                  >
                    {tripCount}
                  </span>
                </button>
              );
            })}
          </div>

          {visibleDriverDailyGroups.length === 0 ? (
            <div className="occ-panel rounded-2xl py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {kpiSelectedDriverId
                ? `「${
                    drivers.find((d) => d.id === kpiSelectedDriverId)?.name ||
                    '此司機'
                  }」於 ${mimicDate} 無派車任務`
                : `${mimicDate} 目前尚未安排任何司機派車任務`}
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 gap-4 ${
                visibleDriverDailyGroups.length > 1 ? 'lg:grid-cols-2' : ''
              }`}
            >
              {visibleDriverDailyGroups.map((group, gIdx) => (
                <div
                  key={group.driverId}
                  className="occ-panel relative overflow-hidden rounded-2xl"
                >
                  <div
                    className="h-1 w-full bg-gradient-to-r from-teal-500 via-cyan-500 to-emerald-500"
                    aria-hidden="true"
                  />
                  {/* 司機卡片標頭 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-2.5">
                      <span className="occ-line-badge h-8 w-9 bg-teal-600 text-xs text-white">
                        D{String(gIdx + 1).padStart(2, '0')}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-extrabold text-slate-900 dark:text-white">
                            {group.driverName}
                          </span>
                          {group.department && (
                            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {group.department}
                            </span>
                          )}
                          <span className="font-mono-num rounded-md bg-lime-100 px-2 py-0.5 text-[11px] font-bold text-lime-800 dark:bg-lime-500/20 dark:text-lime-300">
                            已完成 {group.finishedCount} / {group.trips.length} 趟
                          </span>
                        </div>
                        <div className="font-mono-num mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>總工時 {group.totalHours.toFixed(1)}h</span>
                          {group.outboundSummary.totalQty > 0 && (
                            <span className="font-bold text-orange-600 dark:text-orange-400">
                              · 送出 {group.outboundSummary.totalQty} 件
                            </span>
                          )}
                          {group.returnSummary.totalQty > 0 && (
                            <span className="font-bold text-pink-600 dark:text-pink-400">
                              · 回廠 {group.returnSummary.totalQty} 件
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <Link
                      to={`/daily?date=${encodeURIComponent(
                        mimicDate
                      )}&tab=driver&driver=${encodeURIComponent(
                        group.driverId
                      )}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 transition hover:bg-teal-600 hover:text-white dark:border-teal-500/40 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white"
                    >
                      前往單日派車單
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>

                  {/* 該司機當日每趟明細 */}
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/90">
                    {group.trips.map((d, tIdx) => {
                      const veh = vehicles.find((v) => v.id === d.vehicleId);
                      const ven = vendors.find((v) => v.id === d.vendorId);
                      const regionLabel = getVendorRegionLabel(ven);
                      const split = getDispatchSplitCargo(d);
                      const status = getDispatchLiveStatus(
                        d.date,
                        d.startTime,
                        d.endTime,
                        now
                      );
                      return (
                        <Link
                          key={d.id}
                          to={`/daily?date=${encodeURIComponent(
                            d.date
                          )}&tab=driver&driver=${encodeURIComponent(
                            group.driverId
                          )}&highlight=${encodeURIComponent(d.id)}`}
                          className="flex flex-col gap-2 px-4 py-3 transition hover:bg-teal-50/45 dark:hover:bg-teal-950/25"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-num inline-flex h-5 w-6 items-center justify-center rounded bg-slate-200/80 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {String(tIdx + 1).padStart(2, '0')}
                              </span>
                              <span className="font-mono-num rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-cyan-300">
                                {d.startTime} - {d.endTime}
                              </span>
                              <span className="occ-plate-tag inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300">
                                <Car className="h-3 w-3" aria-hidden="true" />
                                {veh?.plate || '未知車輛'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                              {d.returnedToFactoryAt ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-lime-500/40 bg-lime-500/15 px-2 py-0.5 text-lime-800 dark:text-lime-300">
                                  <CheckCircle2 className="h-3 w-3" />
                                  已完成 {formatShortTime(d.returnedToFactoryAt)}
                                </span>
                              ) : d.arrivedAt ? (
                                <span className="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-cyan-800 dark:text-cyan-300">
                                  已抵達 {formatShortTime(d.arrivedAt)}
                                </span>
                              ) : d.departedAt ? (
                                <span className="rounded-md border border-blue-500/35 bg-blue-500/10 px-2 py-0.5 text-blue-700 dark:text-blue-300">
                                  已發車 {formatShortTime(d.departedAt)}
                                </span>
                              ) : status === 'active' ? (
                                <span className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                                  行駛中
                                </span>
                              ) : status === 'upcoming' ? (
                                <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-amber-800 dark:text-amber-300">
                                  待發車
                                </span>
                              ) : (
                                <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                  已結束
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                              <MapPin
                                className="h-3.5 w-3.5 text-orange-500"
                                aria-hidden="true"
                              />
                              {ven?.name || '未知廠商'}
                              {regionLabel && (
                                <span className="font-semibold text-sky-600 dark:text-sky-400">
                                  ({regionLabel})
                                </span>
                              )}
                            </span>
                            {split.hasOutbound && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-orange-400/40 bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-800 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300">
                                <span className="rounded bg-orange-500 px-1 py-px text-[9px] text-white">
                                  送出
                                </span>
                                {split.outboundText}
                              </span>
                            )}
                            {split.hasReturn && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-pink-400/40 bg-pink-50 px-2 py-0.5 text-[11px] font-bold text-pink-800 dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300">
                                <span className="rounded bg-pink-600 px-1 py-px text-[9px] text-white">
                                  回廠
                                </span>
                                {split.returnText}
                              </span>
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        )}
      </section>

      {/* 4. 本週／當月派車狀況統計圖表區塊（取代核心管理模組） */}
      <section
        aria-label="本週與當月派車狀況統計圖表"
        className="occ-panel relative overflow-hidden rounded-2xl"
      >
        <div
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-cyan-500 via-blue-500 to-emerald-500"
          aria-hidden="true"
        />

        {/* 圖表標題與週／月切換控制列 */}
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  {chartScope === 'week'
                    ? '本週派車狀況統計圖表'
                    : '當月派車狀況統計圖表'}
                </h2>
                <span className="font-mono-num rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold text-cyan-800 dark:text-cyan-300">
                  {dispatchChart.rangeSubLabel} · {dispatchChart.rangeTitle}
                </span>
              </div>
              <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                DISPATCH ANALYTICS · 點擊任一日期長條可跳轉檢視當日派車單
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 週／月視圖切換按鈕 */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setChartScope('week')}
                aria-pressed={chartScope === 'week'}
                className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  chartScope === 'week'
                    ? 'bg-cyan-600 text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                週統計
              </button>
              <button
                type="button"
                onClick={() => setChartScope('month')}
                aria-pressed={chartScope === 'month'}
                className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  chartScope === 'month'
                    ? 'bg-cyan-600 text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                當月統計
              </button>
            </div>

            {/* 上一週 / 下一週 或 上一月 / 下一月 導覽按鈕 */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  chartScope === 'week'
                    ? setWeekOffset((w) => w - 1)
                    : setMonthOffset((m) => m - 1)
                }
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-cyan-500 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-cyan-400 dark:hover:text-cyan-300 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {chartScope === 'week' ? '上一週' : '上一月'}
              </button>

              <button
                type="button"
                onClick={() =>
                  chartScope === 'week' ? setWeekOffset(0) : setMonthOffset(0)
                }
                disabled={
                  chartScope === 'week' ? weekOffset === 0 : monthOffset === 0
                }
                className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-default disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
              >
                {chartScope === 'week' ? '本週' : '本月'}
              </button>

              <button
                type="button"
                onClick={() =>
                  chartScope === 'week'
                    ? setWeekOffset((w) => w + 1)
                    : setMonthOffset((m) => m + 1)
                }
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-cyan-500 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-cyan-400 dark:hover:text-cyan-300 cursor-pointer"
              >
                {chartScope === 'week' ? '下一週' : '下一月'}
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* 區間統計摘要條 + 圖例 */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-5 py-3 text-xs dark:border-slate-800 dark:bg-[#08101f]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-medium text-slate-600 dark:text-slate-300">
            <span>
              區間總趟次{' '}
              <strong className="font-mono-num text-sm text-slate-900 dark:text-white">
                {dispatchChart.totalTrips}
              </strong>{' '}
              趟
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span>
              預計總時長{' '}
              <strong className="font-mono-num text-sm text-amber-600 dark:text-amber-400">
                {dispatchChart.totalHours.toFixed(1)}
              </strong>{' '}
              h
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span>
              已發車{' '}
              <strong className="font-mono-num text-sm text-blue-600 dark:text-blue-400">
                {dispatchChart.totalDeparted}
              </strong>{' '}
              筆
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span>
              已抵達{' '}
              <strong className="font-mono-num text-sm text-cyan-700 dark:text-cyan-400">
                {dispatchChart.totalArrived}
              </strong>{' '}
              筆
            </span>
            {dispatchChart.peakBucket && (
              <>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span>
                  最高峰{' '}
                  <strong className="font-mono-num text-sm text-emerald-700 dark:text-emerald-400">
                    {dispatchChart.peakBucket.dateStr} (
                    {dispatchChart.peakBucket.total} 趟)
                  </strong>
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-cyan-500" />
              已抵達
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" />
              已發車
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
              已排程待發
            </span>
          </div>
        </div>

        {/* 主柱狀圖繪製區 */}
        <div className="p-5">
          <div className="overflow-x-auto pb-2 custom-scrollbar">
            <div
              className={
                chartScope === 'week' ? 'min-w-[540px]' : 'min-w-[820px]'
              }
            >
              <div className="relative h-60 pt-7 pb-2">
                {/* 水平基準輔助線 */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-7 bottom-2 flex flex-col justify-between"
                  aria-hidden="true"
                >
                  {[
                    dispatchChart.chartMax,
                    Math.ceil(dispatchChart.chartMax / 2),
                    0,
                  ].map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="font-mono-num w-6 text-right text-[10px] font-semibold text-slate-400">
                        {val}
                      </span>
                      <div className="h-px flex-1 border-b border-dashed border-slate-200 dark:border-slate-800" />
                    </div>
                  ))}
                </div>

                {/* 長條柱群組 */}
                <div
                  className={`relative z-10 flex h-full items-end pl-8 ${
                    chartScope === 'week' ? 'gap-3 sm:gap-5' : 'gap-1'
                  }`}
                >
                  {dispatchChart.buckets.map((b) => {
                    const totalPct =
                      b.total > 0
                        ? Math.max(8, (b.total / dispatchChart.chartMax) * 100)
                        : 0;
                    const arrivedRatio =
                      b.total > 0 ? (b.arrived / b.total) * 100 : 0;
                    const departedRatio =
                      b.total > 0 ? (b.departedOnly / b.total) * 100 : 0;
                    const scheduledRatio =
                      b.total > 0 ? (b.scheduledOnly / b.total) * 100 : 0;

                    return (
                      <Link
                        key={b.dateStr}
                        to={`/daily?date=${encodeURIComponent(b.dateStr)}`}
                        title={`${b.dateStr}（${b.weekdayLabel}）｜總計 ${b.total} 趟（${b.hours.toFixed(
                          1
                        )} h）｜已抵達 ${b.arrived}、已發車 ${
                          b.departedOnly
                        }、待發 ${b.scheduledOnly}`}
                        className="group flex h-full flex-1 flex-col items-center justify-end"
                      >
                        {/* 上方數值標籤 */}
                        <div className="mb-1 flex flex-col items-center">
                          {b.total > 0 ? (
                            <>
                              <span className="font-mono-num text-[11px] font-bold text-slate-800 group-hover:text-cyan-600 dark:text-slate-100 dark:group-hover:text-cyan-300">
                                {b.total}
                              </span>
                              {chartScope === 'week' && (
                                <span className="font-mono-num text-[10px] font-medium text-slate-400">
                                  {b.hours.toFixed(1)}h
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="font-mono-num text-[10px] text-slate-300 dark:text-slate-700">
                              0
                            </span>
                          )}
                        </div>

                        {/* 堆疊長條容器 */}
                        <div
                          className={`flex w-full items-end justify-center ${
                            chartScope === 'week'
                              ? 'max-w-[52px]'
                              : 'max-w-[20px]'
                          } h-[168px]`}
                        >
                          {b.total > 0 ? (
                            <div
                              style={{ height: `${totalPct}%` }}
                              className={`flex w-full flex-col justify-end overflow-hidden rounded-t-lg shadow-xs transition duration-200 group-hover:brightness-110 ${
                                b.isToday
                                  ? 'ring-2 ring-cyan-400 ring-offset-1 dark:ring-offset-slate-900'
                                  : ''
                              }`}
                            >
                              {scheduledRatio > 0 && (
                                <div
                                  style={{ height: `${scheduledRatio}%` }}
                                  className="w-full bg-amber-500"
                                />
                              )}
                              {departedRatio > 0 && (
                                <div
                                  style={{ height: `${departedRatio}%` }}
                                  className="w-full bg-blue-500"
                                />
                              )}
                              {arrivedRatio > 0 && (
                                <div
                                  style={{ height: `${arrivedRatio}%` }}
                                  className="w-full bg-cyan-500"
                                />
                              )}
                            </div>
                          ) : (
                            <div
                              className={`h-1.5 w-full rounded-full ${
                                b.isToday
                                  ? 'bg-cyan-500/60'
                                  : 'bg-slate-200/80 dark:bg-slate-800'
                              }`}
                            />
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* X 軸日期標籤列 */}
              <div
                className={`mt-1 flex pl-8 ${
                  chartScope === 'week' ? 'gap-3 sm:gap-5' : 'gap-1'
                }`}
              >
                {dispatchChart.buckets.map((b) => (
                  <div
                    key={b.dateStr}
                    className="flex flex-1 flex-col items-center text-center"
                  >
                    <span
                      className={`font-mono-num rounded px-1 py-0.5 text-[11px] font-bold ${
                        b.isToday
                          ? 'bg-cyan-600 text-white dark:bg-cyan-500 dark:text-slate-950'
                          : b.isWeekend
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {b.monthDayLabel}
                    </span>
                    <span
                      className={`mt-0.5 text-[10px] font-semibold ${
                        b.isWeekend
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {b.weekdayLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 區間各車輛出勤分佈條（有資料時呈現） */}
          {dispatchChart.vehicleRanking.length > 0 && (
            <div className="mt-5 border-t border-slate-200/80 pt-4 dark:border-slate-800">
              <div className="mb-2.5 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                <span>區間車輛出勤排行（Top 6）</span>
                <span className="font-mono-num text-[11px] font-semibold text-slate-400">
                  趟次 / 預計時長
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {dispatchChart.vehicleRanking.map((v) => {
                  const maxTrips = dispatchChart.vehicleRanking[0]?.trips || 1;
                  const pct = Math.max(10, Math.round((v.trips / maxTrips) * 100));
                  return (
                    <div
                      key={v.plate}
                      className="occ-readout rounded-xl px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="occ-plate-tag font-bold text-slate-900 dark:text-sky-300">
                          {v.plate}
                        </span>
                        <span className="font-mono-num font-bold text-slate-700 dark:text-slate-200">
                          {v.trips} 趟{' '}
                          <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                            ({v.hours.toFixed(1)}h)
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 司機回到廠區快速回報視窗 */}
      <ReturnToFactoryModal
        open={returnFactoryOpen}
        defaultDate={mimicDate}
        onClose={() => setReturnFactoryOpen(false)}
      />

      {/* 當日每小時與派車單目的地天氣紀錄查詢視窗 */}
      <dialog
        ref={weatherModalRef}
        aria-labelledby={weatherModalTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-4xl overflow-hidden rounded-2xl border border-amber-400/50 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-amber-500/45 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div
          className="h-1.5 w-full shrink-0 bg-gradient-to-r from-amber-400 via-cyan-500 to-blue-600"
          aria-hidden="true"
        />
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-[#08101f]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
              <CloudSun className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 id={weatherModalTitleId} className="text-base font-extrabold">
                {mimicDate} 每小時天氣與派車目的地天氣紀錄
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                派車時段內以「派車目的地縣市及鄉鎮市區」天氣為主並永久保存於各派車單中，便於日後追溯查詢
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={weatherSyncing}
              onClick={() => void handleManualSyncWeather()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-1.5 text-xs font-bold text-cyan-800 transition hover:bg-cyan-600 hover:text-white disabled:opacity-50 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${weatherSyncing ? 'animate-spin' : ''}`}
              />
              {weatherSyncing ? '同步中...' : '重新同步即時天氣'}
            </button>
            <button
              type="button"
              onClick={() => weatherModalRef.current?.close('')}
              aria-label="關閉天氣紀錄視窗"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 custom-scrollbar">
          {/* A. 每筆派車單已儲存之目的地時段天氣 */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold tracking-wider text-slate-700 uppercase dark:text-cyan-300">
                一、當日各派車單目的地時段天氣紀錄（共 {mimicData.dispatches.length} 筆）
              </h4>
              {currentDayWeather?.updatedAt && (
                <span className="font-mono-num text-[11px] text-slate-400">
                  最後紀錄：{currentDayWeather.updatedAt}
                </span>
              )}
            </div>

            {mimicData.dispatches.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500 dark:border-slate-700">
                {mimicDate} 尚無派車單
              </p>
            ) : (
              <div className="space-y-2.5">
                {mimicData.dispatches.map((d) => {
                  const ven = vendors.find((v) => v.id === d.vendorId);
                  const drv = drivers.find((x) => x.id === d.driverId);
                  const veh = vehicles.find((v) => v.id === d.vehicleId);
                  const region = getVendorRegionLabel(ven) || '臺北市';
                  const logs = d.weatherLogs || [];

                  return (
                    <div
                      key={d.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/75 p-3.5 dark:border-slate-800 dark:bg-slate-900/70"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 font-bold text-cyan-300">
                            {d.startTime} - {d.endTime}
                          </span>
                          <span className="font-extrabold text-slate-900 dark:text-white">
                            {ven?.name || '未知廠商'}
                          </span>
                          <span className="rounded-md bg-sky-100 px-2 py-0.5 font-bold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                            {region}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {drv?.name || '未知司機'} · {veh?.plate || '未知車輛'}
                          </span>
                        </div>
                        <span className="font-mono-num text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {logs.length > 0
                            ? `已記錄 ${logs.length} 個時段`
                            : '待同步'}
                        </span>
                      </div>

                      {logs.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {logs.map((log) => (
                            <span
                              key={`${d.id}-${log.hour}`}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${getWeatherToneClass(
                                log.icon
                              )}`}
                            >
                              <span className="font-mono-num">
                                {formatHourKey(log.hour)}:00
                              </span>
                              <WeatherIcon
                                type={log.icon}
                                className="h-3.5 w-3.5 shrink-0"
                              />
                              <span>{log.condition}</span>
                              {log.tempC !== undefined && (
                                <span className="font-mono-num">
                                  {log.tempC}°C
                                </span>
                              )}
                              {log.rainProb !== undefined && (
                                <span className="font-mono-num text-[10px] opacity-80">
                                  雨{log.rainProb}%
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* B. 當日完整 24 小時（00:00 ~ 23:00）每小時天氣儲存總表 */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-extrabold tracking-wider text-slate-700 uppercase dark:text-amber-300">
              二、當日 24 小時完整每小時天氣儲存紀錄（00:00 – 23:00）
            </h4>
            {!currentDayWeather ? (
              <p className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500 dark:border-slate-700">
                尚未產生 {mimicDate} 的每小時天氣紀錄，請點擊右上方「重新同步即時天氣」
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
                {Array.from({ length: 24 }, (_, h) => {
                  const key = formatHourKey(h);
                  const entry = currentDayWeather.hours?.[key];
                  const hasDispatch = Boolean(
                    entry?.dispatchIds && entry.dispatchIds.length > 0
                  );
                  return (
                    <div
                      key={key}
                      className={`rounded-xl border p-2.5 text-xs ${
                        hasDispatch
                          ? 'border-cyan-400/70 bg-cyan-50/70 dark:border-cyan-500/45 dark:bg-cyan-950/35'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-extrabold text-slate-700 dark:text-slate-200">
                          {key}:00
                        </span>
                        {hasDispatch && (
                          <span className="rounded bg-cyan-600 px-1 py-px text-[9px] font-black text-white">
                            派車時段
                          </span>
                        )}
                      </div>
                      {entry ? (
                        <div className="mt-1.5 space-y-0.5">
                          <div className="flex items-center gap-1.5 font-extrabold text-slate-900 dark:text-white">
                            <WeatherIcon
                              type={entry.icon}
                              className="h-4 w-4 shrink-0"
                            />
                            <span>{entry.condition}</span>
                            {entry.tempC !== undefined && (
                              <span className="font-mono-num ml-auto text-slate-600 dark:text-slate-300">
                                {entry.tempC}°C
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                            {entry.regionLabel}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1.5 text-[10px] text-slate-400">
                          無資料
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}
