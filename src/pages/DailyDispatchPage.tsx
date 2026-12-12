import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CalendarOff,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudSun,
  Crosshair,
  Edit3,
  Fuel,
  Home,
  MapPin,
  MapPinCheck,
  Navigation,
  Package,
  Printer,
  RefreshCw,
  RotateCcw,
  Timer,
  User,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ReturnToFactoryModal } from '../components/dispatch/ReturnToFactoryModal';
import { DualCargoEditor } from '../components/dispatch/DualCargoEditor';
import { MarqueeLabel } from '../components/ui/MarqueeLabel';
import { WeatherIcon } from '../components/ui/WeatherBadge';
import {
  formatHourKey,
  getDispatchCoveredHours,
  getWeatherToneClass,
} from '../lib/weatherService';
import {
  buildSyncedDispatchCargo,
  createEmptyDraft,
  initDualCargoEditorValue,
  type DualCargoEditorValue,
} from '../lib/dispatchCargoSync';
import {
  calculateActualDuration,
  formatClockString,
  formatLocalDate,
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
import { resolveSessionPermissions } from '../lib/permissions';
import type { CargoItem, Dispatch, Driver, DriverLeave } from '../types/fleet';

const DEFAULT_DISPATCH_START_HOUR = 8;
const DEFAULT_DISPATCH_END_HOUR = 17;

function parseTimeToDecimalHour(timeStr?: string): number | null {
  if (!timeStr) return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return hh + mm / 60;
}

function formatHourTick(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function resolveLeaveHourSpan(
  leave: DriverLeave,
  windowStart: number,
  windowEnd: number
): { start: number; end: number; periodLabel: string } {
  if (leave.period === '上午') {
    return {
      start: Math.max(windowStart, 8),
      end: Math.min(windowEnd, 12),
      periodLabel: '上午 08:00-12:00',
    };
  }
  if (leave.period === '下午') {
    return {
      start: Math.max(windowStart, 13),
      end: Math.min(windowEnd, 17),
      periodLabel: '下午 13:00-17:00',
    };
  }
  if (leave.period === '自訂時段') {
    const s = parseTimeToDecimalHour(leave.startTime);
    const e = parseTimeToDecimalHour(leave.endTime);
    if (s !== null && e !== null && e > s) {
      return {
        start: Math.max(windowStart, s),
        end: Math.min(windowEnd, e),
        periodLabel: `${leave.startTime}-${leave.endTime}`,
      };
    }
  }
  return {
    start: windowStart,
    end: windowEnd,
    periodLabel: leave.period || '全天',
  };
}

const LAST_DRIVER_STORAGE_KEY = 'fleetpulse_daily_selected_driver_v1';

function loadSavedDailyDriverId(): string {
  try {
    return localStorage.getItem(LAST_DRIVER_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveDailyDriverId(id: string): void {
  try {
    if (id) {
      localStorage.setItem(LAST_DRIVER_STORAGE_KEY, id);
    } else {
      localStorage.removeItem(LAST_DRIVER_STORAGE_KEY);
    }
  } catch {
    // 靜默略過儲存空間受限情況
  }
}

function formatEventTime(timestamp?: string, dispatchDate?: string): string {
  if (!timestamp) return '';
  const parts = timestamp.trim().split(' ');
  if (parts.length === 2) {
    const [dPart, tPart] = parts;
    if (dPart === dispatchDate) return tPart;
    return `${dPart.slice(5)} ${tPart}`;
  }
  return timestamp;
}

function isValidDateParam(value: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

export function DailyDispatchPage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const drivers = useFleetStore((s) => s.drivers);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);
  const materials = useFleetStore((s) => s.materials);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const dailyWeatherRecords = useFleetStore((s) => s.dailyWeatherRecords);
  const syncWeatherForDate = useFleetStore((s) => s.syncWeatherForDate);
  const authSession = useFleetStore((s) => s.authSession);
  const systemAccounts = useFleetStore((s) => s.systemAccounts);
  const saveFuelLog = useFleetStore((s) => s.saveFuelLog);
  const saveDispatch = useFleetStore((s) => s.saveDispatch);
  const saveOutsourcedReturn = useFleetStore((s) => s.saveOutsourcedReturn);
  const deleteOutsourcedReturn = useFleetStore((s) => s.deleteOutsourcedReturn);

  const [weatherSyncing, setWeatherSyncing] = useState(false);

  const permissions = useMemo(
    () => resolveSessionPermissions(authSession, systemAccounts),
    [authSession, systemAccounts]
  );
  const canEditDaily = Boolean(permissions.daily.enabled && permissions.daily.edit);
  const canEditDispatches = Boolean(
    permissions.dispatches.enabled && permissions.dispatches.edit
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const [returnFactoryOpen, setReturnFactoryOpen] = useState(false);

  // 每 30 秒自動更新當前時間游標，供「司機專屬檢視」即時時間線與狀態燈號使用
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const urlDate = searchParams.get('date');
  const urlTab = searchParams.get('tab');
  const urlDriverId = searchParams.get('driver');
  const highlightedId = searchParams.get('highlight') || '';

  // 檢視分頁：全部派車單（時間軸） / 司機專屬檢視（依司機，記憶上次點選的司機）
  const [viewTab, setViewTab] = useState<'all' | 'driver'>(() =>
    urlTab === 'driver' ? 'driver' : 'all'
  );
  const [selectedDriverId, setSelectedDriverId] = useState<string>(() => {
    if (urlDriverId !== null) return urlDriverId;
    return loadSavedDailyDriverId();
  });

  // 有效司機 ID（若記憶的司機已不存在則自動回落為全部司機）
  const effectiveDriverId = useMemo(() => {
    if (!selectedDriverId) return '';
    return drivers.some((d) => d.id === selectedDriverId)
      ? selectedDriverId
      : '';
  }, [selectedDriverId, drivers]);

  const selectedDriverObj = useMemo(
    () =>
      effectiveDriverId
        ? drivers.find((d) => d.id === effectiveDriverId) ?? null
        : null,
    [drivers, effectiveDriverId]
  );

  const handleSwitchViewTab = (nextTab: 'all' | 'driver') => {
    setViewTab(nextTab);
    if (searchParams.has('tab') || searchParams.has('driver')) {
      const next = new URLSearchParams(searchParams);
      if (nextTab === 'driver') {
        next.set('tab', 'driver');
      } else {
        next.delete('tab');
        next.delete('driver');
      }
      setSearchParams(next, { replace: true });
    }
  };

  const handleSelectDriverFilter = (drvId: string) => {
    setSelectedDriverId(drvId);
    saveDailyDriverId(drvId);
    if (searchParams.has('driver')) {
      const next = new URLSearchParams(searchParams);
      if (drvId) next.set('driver', drvId);
      else next.delete('driver');
      setSearchParams(next, { replace: true });
    }
  };

  const fuelModalRef = useRef<HTMLDialogElement>(null);
  const fuelModalTitleId = useId();
  const fuelLitersInputRef = useRef<HTMLInputElement>(null);
  const highlightedCardRef = useRef<HTMLElement>(null);

  // 彈出式「送出／回廠物料維護」視窗狀態
  const cargoModalRef = useRef<HTMLDialogElement>(null);
  const cargoModalTitleId = useId();
  const [cargoTargetId, setCargoTargetId] = useState<string | null>(null);
  const [cargoEditorValue, setCargoEditorValue] =
    useState<DualCargoEditorValue>(() => ({
      outboundItems: [],
      selectedExternalReturnIds: [],
      manualReturnItems: [],
      draftOutbound: createEmptyDraft('塑膠箱'),
      draftReturn: createEmptyDraft('鐵桶'),
    }));

  const cargoTargetDispatch = useMemo(
    () =>
      cargoTargetId
        ? dispatches.find((d) => d.id === cargoTargetId) ?? null
        : null,
    [dispatches, cargoTargetId]
  );

  const [localDate, setLocalDate] = useState(() => getTodayString());
  const targetDate = isValidDateParam(urlDate) ? urlDate : localDate;

  // 彈出式加油登錄視窗狀態
  const [fuelModalOpen, setFuelModalOpen] = useState(false);
  const [fuelModalError, setFuelModalError] = useState<string | null>(null);
  const [fuelVehicleId, setFuelVehicleId] = useState('');
  const [fuelDate, setFuelDate] = useState(() => getTodayString());
  const [fuelMileage, setFuelMileage] = useState('');
  const [fuelLiters, setFuelLiters] = useState('');
  const [fuelCost, setFuelCost] = useState('');

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === fuelVehicleId) ?? vehicles[0],
    [vehicles, fuelVehicleId]
  );

  // 同步加油登錄原生 <dialog> 開啟與關閉
  useEffect(() => {
    const dialog = fuelModalRef.current;
    if (!dialog) return;
    if (fuelModalOpen && !dialog.open) {
      dialog.showModal();
      setTimeout(() => {
        fuelLitersInputRef.current?.focus();
      }, 60);
    } else if (!fuelModalOpen && dialog.open) {
      dialog.close();
    }
  }, [fuelModalOpen]);

  // 加油登錄視窗僅能透過「X」或「取消」關閉（避免誤點背景遺失輸入）
  useEffect(() => {
    const dialog = fuelModalRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
      setFuelModalOpen(false);
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // 同步「送出／回廠物料維護」原生 <dialog>（僅能透過 X 或取消關閉）
  useEffect(() => {
    const dialog = cargoModalRef.current;
    if (!dialog) return;
    if (cargoTargetId && !dialog.open) {
      dialog.showModal();
    } else if (!cargoTargetId && dialog.open) {
      dialog.close();
    }
  }, [cargoTargetId]);

  useEffect(() => {
    const dialog = cargoModalRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => e.preventDefault();
    const handleClose = () => {
      dialog.returnValue = '';
      setCargoTargetId(null);
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const openCargoModal = (d: Dispatch) => {
    setCargoEditorValue(initDualCargoEditorValue(d, outsourcedReturns));
    setCargoTargetId(d.id);
  };

  const closeCargoModal = () => {
    if (cargoModalRef.current?.open) {
      cargoModalRef.current.close();
    }
    setCargoTargetId(null);
  };

  const handleSaveCargoModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cargoTargetDispatch) return;

    const synced = buildSyncedDispatchCargo(
      cargoTargetDispatch,
      cargoEditorValue,
      outsourcedReturns
    );

    closeCargoModal();
    await saveDispatch(synced.dispatchPayload);
    for (const ret of synced.returnsToSave) {
      await saveOutsourcedReturn(ret);
    }
    for (const delId of synced.returnIdsToDelete) {
      await deleteOutsourcedReturn(delId);
    }
    toast.success(
      `已儲存派車單物料（送出 ${synced.outboundCount} 項 · 回廠 ${synced.returnCount} 項）`
    );
  };

  const dayDispatches = useMemo(() => {
    return dispatches
      .filter((d) => d.date === targetDate)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [dispatches, targetDate]);

  // 當選定日期有派車單時，自動同步並取得當日每小時及各派車單目的地天氣資料
  const targetDateDispatchSig = useMemo(
    () =>
      dayDispatches
        .map((d) => `${d.id}:${d.vendorId}:${d.startTime}-${d.endTime}`)
        .join('|'),
    [dayDispatches]
  );

  useEffect(() => {
    if (dayDispatches.length === 0) return;
    let cancelled = false;
    void (async () => {
      try {
        await syncWeatherForDate(targetDate, false);
      } catch (e) {
        if (!cancelled) console.warn('單日派車單天氣自動同步略過:', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [targetDate, targetDateDispatchSig, dayDispatches.length, syncWeatherForDate]);

  const currentDayWeather = dailyWeatherRecords[targetDate] ?? null;

  const handleManualSyncWeather = async () => {
    if (dayDispatches.length === 0) {
      toast.info(`${targetDate} 尚無派車單`);
      return;
    }
    setWeatherSyncing(true);
    try {
      await syncWeatherForDate(targetDate, true);
      toast.success(`已同步更新 ${targetDate} 每小時及各派車單目的地天氣紀錄`);
    } finally {
      setWeatherSyncing(false);
    }
  };

  // 當帶有 highlight 參數且該筆派車單已渲染時，自動平滑捲動至畫面中央
  const hasHighlightedDispatch = useMemo(
    () =>
      Boolean(
        highlightedId && dayDispatches.some((d) => d.id === highlightedId)
      ),
    [highlightedId, dayDispatches]
  );

  useEffect(() => {
    if (!hasHighlightedDispatch) return;
    const timer = setTimeout(() => {
      highlightedCardRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [hasHighlightedDispatch, highlightedId, targetDate]);

  const clearHighlightParam = () => {
    if (!searchParams.has('highlight')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('highlight');
    setSearchParams(next, { replace: true });
  };

  const handleDateSelect = (nextDate: string) => {
    setLocalDate(nextDate);
    if (searchParams.has('date') || searchParams.has('highlight')) {
      const next = new URLSearchParams(searchParams);
      next.delete('date');
      next.delete('highlight');
      setSearchParams(next, { replace: true });
    }
  };

  const handleVehicleChange = (vid: string) => {
    setFuelModalError(null);
    setFuelVehicleId(vid);
    const v = vehicles.find((x) => x.id === vid);
    if (v) {
      setFuelMileage(String(v.totalMileage ?? ''));
    }
  };

  const openFuelModal = (vid?: string) => {
    if (vehicles.length === 0) {
      toast.error('目前尚無車輛資料，請先於「車輛資料」建檔！');
      return;
    }
    const targetVeh =
      (vid ? vehicles.find((x) => x.id === vid) : undefined) ?? vehicles[0];
    setFuelModalError(null);
    setFuelVehicleId(targetVeh.id);
    setFuelDate(targetDate);
    setFuelMileage(String(targetVeh.totalMileage ?? ''));
    setFuelLiters('');
    setFuelCost('');
    setFuelModalOpen(true);
  };

  const closeFuelModal = () => {
    if (fuelModalRef.current?.open) {
      fuelModalRef.current.close();
    }
    setFuelModalOpen(false);
    setFuelModalError(null);
  };

  const handleMarkDeparted = async (dispatch: Dispatch) => {
    const departedAt = formatClockString(new Date());
    await saveDispatch({
      ...dispatch,
      departedAt,
    });
    const displayTime = formatEventTime(departedAt, dispatch.date);
    toast.success(`已記錄發車時間：${displayTime}`);
  };

  const handleClearDeparted = async (dispatch: Dispatch) => {
    await saveDispatch({
      ...dispatch,
      departedAt: '',
    });
    toast.info('已重設發車時間');
  };

  const handleMarkArrived = async (dispatch: Dispatch) => {
    const arrivedAt = formatClockString(new Date());
    await saveDispatch({
      ...dispatch,
      arrivedAt,
    });
    const displayTime = formatEventTime(arrivedAt, dispatch.date);
    toast.success(`已記錄抵達目的地時間：${displayTime}`);
  };

  const handleClearArrived = async (dispatch: Dispatch) => {
    await saveDispatch({
      ...dispatch,
      arrivedAt: '',
    });
    toast.info('已重設抵達時間');
  };

  const handleQuickFuelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFuelModalError(null);

    if (!selectedVehicle) {
      setFuelModalError('請選擇車輛');
      return;
    }

    const costNum = Number(fuelCost);
    const milNum = Number(fuelMileage);

    if (!fuelDate) {
      setFuelModalError('請填寫加油日期');
      return;
    }
    if (!fuelLiters || Number(fuelLiters) <= 0) {
      setFuelModalError('請填寫正確的公升數！');
      return;
    }
    if (!costNum || costNum <= 0) {
      setFuelModalError('請填寫正確的費用！');
      return;
    }

    // 原系統防呆：檢查該日期是否有該車輛派車紀錄
    const hasDispatch = dispatches.some(
      (d) => d.vehicleId === selectedVehicle.id && d.date === fuelDate
    );
    if (!hasDispatch) {
      setFuelModalError(
        `警告：車輛 ${selectedVehicle.plate} 在 ${fuelDate} 無派車紀錄，無法新增加油資料！`
      );
      return;
    }

    closeFuelModal();
    await saveFuelLog(
      selectedVehicle.id,
      {
        id: Date.now().toString(),
        date: fuelDate,
        cost: costNum,
        preMileage: milNum,
        type: selectedVehicle.fuelType || '柴油',
        liters: fuelLiters,
      },
      true
    );

    toast.success(`已同步儲存 ${selectedVehicle.plate} 加油紀錄至車輛資料庫！`);
  };

  // 依司機分組的當日派車統計（供「司機專屬檢視」分頁使用）
  const driverTripCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of dayDispatches) {
      map.set(d.driverId, (map.get(d.driverId) || 0) + 1);
    }
    return map;
  }, [dayDispatches]);

  const driverLeaveMap = useMemo(() => {
    const map = new Map<string, DriverLeave[]>();
    for (const d of drivers) {
      const logs = (d.leaveLogs || []).filter((l) => l.date === targetDate);
      if (logs.length > 0) {
        map.set(d.id, logs);
      }
    }
    return map;
  }, [drivers, targetDate]);

  const driverLeaveOnDateSet = useMemo(
    () => new Set(driverLeaveMap.keys()),
    [driverLeaveMap]
  );

  // 當日可派時間區段（核心 08:00-17:00，若有提早或延後排程自動延展）與全體司機時間軸資料
  const driverScheduleOverview = useMemo(() => {
    let startHour = DEFAULT_DISPATCH_START_HOUR;
    let endHour = DEFAULT_DISPATCH_END_HOUR;

    for (const d of dayDispatches) {
      const sh = parseTimeToDecimalHour(d.startTime);
      const ehRaw = parseTimeToDecimalHour(d.endTime);
      if (sh !== null && sh < startHour) {
        startHour = Math.max(0, Math.floor(sh));
      }
      if (ehRaw !== null) {
        const eh =
          sh !== null && ehRaw <= sh
            ? Math.min(24, sh + Math.max(1, Number(d.hours) || 1))
            : ehRaw;
        if (eh > endHour) {
          endHour = Math.min(24, Math.ceil(eh));
        }
      }
    }

    const totalSpan = Math.max(1, endHour - startHour);
    const ticks: number[] = [];
    for (let h = startHour; h <= endHour; h += 1) {
      ticks.push(h);
    }

    const tripsByDriver = new Map<string, Dispatch[]>();
    for (const d of dayDispatches) {
      const list = tripsByDriver.get(d.driverId) ?? [];
      list.push(d);
      tripsByDriver.set(d.driverId, list);
    }

    const rows: Array<{
      driver: Driver;
      code: string;
      trips: Dispatch[];
      leaves: DriverLeave[];
      isOnLeave: boolean;
      isFullDayLeave: boolean;
      totalHours: number;
      finishedCount: number;
      leaveSegments: Array<{
        leave: DriverLeave;
        start: number;
        end: number;
        leftPct: number;
        widthPct: number;
        periodLabel: string;
      }>;
      tripBlocks: Array<{
        dispatch: Dispatch;
        start: number;
        end: number;
        leftPct: number;
        widthPct: number;
        overlapsLeave: boolean;
      }>;
    }> = drivers.map((drv, idx) => {
      const trips = (tripsByDriver.get(drv.id) ?? []).slice().sort((a, b) =>
        (a.startTime || '').localeCompare(b.startTime || '')
      );
      const leaves = driverLeaveMap.get(drv.id) ?? [];
      const isOnLeave = leaves.length > 0;
      const isFullDayLeave = leaves.some(
        (l) => !l.period || l.period === '全天'
      );

      const leaveSegments = leaves.map((lv) => {
        const resolved = resolveLeaveHourSpan(lv, startHour, endHour);
        const clampedStart = Math.max(startHour, Math.min(endHour, resolved.start));
        const clampedEnd = Math.max(clampedStart, Math.min(endHour, resolved.end));
        const leftPct = ((clampedStart - startHour) / totalSpan) * 100;
        const widthPct = Math.max(
          8,
          ((clampedEnd - clampedStart) / totalSpan) * 100
        );
        return {
          leave: lv,
          start: clampedStart,
          end: clampedEnd,
          leftPct,
          widthPct: Math.min(100 - leftPct, widthPct),
          periodLabel: resolved.periodLabel,
        };
      });

      const tripBlocks = trips.map((d) => {
        const shParsed = parseTimeToDecimalHour(d.startTime) ?? startHour;
        const ehParsed = parseTimeToDecimalHour(d.endTime);
        const computedEnd =
          ehParsed !== null && ehParsed > shParsed
            ? ehParsed
            : shParsed + Math.max(1, Number(d.hours) || 1);
        const clampedStart = Math.max(startHour, Math.min(endHour, shParsed));
        const clampedEnd = Math.max(
          clampedStart + 0.4,
          Math.min(endHour, computedEnd)
        );
        const leftPct = ((clampedStart - startHour) / totalSpan) * 100;
        const rawWidthPct = ((clampedEnd - clampedStart) / totalSpan) * 100;
        const widthPct = Math.min(100 - leftPct, Math.max(7, rawWidthPct));
        const overlapsLeave = leaveSegments.some(
          (seg) => clampedStart < seg.end && clampedEnd > seg.start
        );
        return {
          dispatch: d,
          start: clampedStart,
          end: clampedEnd,
          leftPct,
          widthPct,
          overlapsLeave,
        };
      });

      return {
        driver: drv,
        code: `D${String(idx + 1).padStart(2, '0')}`,
        trips,
        leaves,
        isOnLeave,
        isFullDayLeave,
        totalHours: trips.reduce((s, d) => s + (Number(d.hours) || 0), 0),
        finishedCount: trips.filter((d) => Boolean(d.returnedToFactoryAt)).length,
        leaveSegments,
        tripBlocks,
      };
    });

    const scheduledDriverCount = rows.filter((r) => r.trips.length > 0).length;
    const onLeaveDriverCount = rows.filter((r) => r.isOnLeave).length;
    const idleDriverCount = rows.filter(
      (r) => r.trips.length === 0 && !r.isOnLeave
    ).length;

    const todayStr = formatLocalDate(now);
    const isToday = targetDate === todayStr;
    const isFuture = targetDate > todayStr;
    const nowHour = now.getHours() + now.getMinutes() / 60;
    const nowPercent =
      isToday && nowHour >= startHour && nowHour <= endHour
        ? ((nowHour - startHour) / totalSpan) * 100
        : null;
    const nowLabel = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    return {
      startHour,
      endHour,
      startLabel: formatHourTick(startHour),
      endLabel: formatHourTick(endHour),
      totalSpan,
      ticks,
      rows,
      scheduledDriverCount,
      onLeaveDriverCount,
      idleDriverCount,
      isToday,
      isFuture,
      nowPercent,
      nowLabel,
    };
  }, [drivers, dayDispatches, driverLeaveMap, targetDate, now]);

  const handleFocusDispatchFromTimeline = (driverId: string, dispatchId: string) => {
    handleSelectDriverFilter(driverId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'driver');
    next.set('driver', driverId);
    next.set('highlight', dispatchId);
    setSearchParams(next, { replace: true });
  };

  const visibleDispatches = useMemo(() => {
    if (viewTab === 'driver' && effectiveDriverId) {
      return dayDispatches.filter((d) => d.driverId === effectiveDriverId);
    }
    return dayDispatches;
  }, [dayDispatches, viewTab, effectiveDriverId]);

  const groupedByDriverOnDate = useMemo(() => {
    const map = new Map<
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
    for (const d of visibleDispatches) {
      const drv = drivers.find((x) => x.id === d.driverId);
      const key = d.driverId || 'unassigned';
      const entry = map.get(key) ?? {
        driverId: key,
        driverName: drv?.name || '未指派司機',
        department: drv?.department || '',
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
      map.set(key, entry);
    }
    return Array.from(map.values()).map((g) => ({
      ...g,
      outboundSummary: summarizeCargoItems(g.outboundItems),
      returnSummary: summarizeCargoItems(g.returnItems),
    }));
  }, [visibleDispatches, drivers]);

  const totalDayHours = useMemo(
    () => visibleDispatches.reduce((sum, d) => sum + (Number(d.hours) || 0), 0),
    [visibleDispatches]
  );

  const departedCount = useMemo(
    () => visibleDispatches.filter((d) => Boolean(d.departedAt)).length,
    [visibleDispatches]
  );

  const arrivedCount = useMemo(
    () => visibleDispatches.filter((d) => Boolean(d.arrivedAt)).length,
    [visibleDispatches]
  );

  const returnedCount = useMemo(
    () =>
      visibleDispatches.filter((d) => Boolean(d.returnedToFactoryAt)).length,
    [visibleDispatches]
  );

  // 檢查當日各車輛是否已有加油紀錄（僅供介面標示）
  const fueledVehicleIdsOnDate = useMemo(() => {
    const set = new Set<string>();
    for (const v of vehicles) {
      if ((v.fuelLogs || []).some((l) => l.date === targetDate)) {
        set.add(v.id);
      }
    }
    return set;
  }, [vehicles, targetDate]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* 1. 日期控制與列印操作列 */}
      <section className="no-print occ-panel relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl p-4 sm:flex-row sm:items-center sm:px-5">
        <div
          className="absolute inset-x-0 top-0 h-1 bg-amber-500"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <span className="occ-line-badge h-6 w-8 bg-amber-600 text-[10px] text-white dark:bg-amber-500 dark:text-slate-950">
              L1
            </span>
            <Calendar
              className="h-4 w-4 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            單日派車明細
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleDateSelect(shiftDateString(targetDate, -1))}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              aria-label="前一天"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              aria-label="選擇派車單日期"
              value={targetDate}
              onChange={(e) => handleDateSelect(e.target.value)}
              className="font-mono-num rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="button"
              onClick={() => handleDateSelect(shiftDateString(targetDate, 1))}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              aria-label="後一天"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDateSelect(getTodayString())}
              className="ml-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              今天
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditDaily && (
            <>
              <button
                type="button"
                onClick={() => setReturnFactoryOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-emerald-500/25 transition hover:bg-emerald-700 active:scale-[0.99] cursor-pointer"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                回到廠區
              </button>
              <button
                type="button"
                onClick={() => openFuelModal()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2.5 text-sm font-bold text-sky-700 shadow-xs transition hover:bg-sky-600 hover:text-white dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-600 dark:hover:text-white cursor-pointer"
              >
                <Fuel className="h-4 w-4" aria-hidden="true" />
                加油登錄
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-amber-700 active:scale-[0.99] cursor-pointer"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            {viewTab === 'driver' && selectedDriverObj
              ? `列印 ${selectedDriverObj.name} 派車單`
              : '列印派車單'}
          </button>
        </div>
      </section>

      {/* 1B. 檢視模式分頁：全部派車單（時間軸） / 司機專屬檢視（依司機） */}
      <section className="no-print occ-panel space-y-3 rounded-2xl p-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="單日派車單檢視方式"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewTab === 'all'}
              onClick={() => handleSwitchViewTab('all')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition cursor-pointer ${
                viewTab === 'all'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              全部派車單（時間軸）
              <span
                className={`font-mono-num rounded px-1.5 py-px text-[10px] ${
                  viewTab === 'all'
                    ? 'bg-white/25 text-white'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {dayDispatches.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewTab === 'driver'}
              onClick={() => handleSwitchViewTab('driver')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition cursor-pointer ${
                viewTab === 'driver'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              司機專屬檢視（依司機）
            </button>
          </div>

          {viewTab === 'driver' && selectedDriverObj && (
            <button
              type="button"
              onClick={() => handleSelectDriverFilter('')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              顯示全部司機
            </button>
          )}
        </div>

        {/* 司機大按鈕選取列（僅於「司機專屬檢視」分頁顯示，會自動記憶上次點選的司機） */}
        {viewTab === 'driver' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
              點選司機姓名：
            </span>
            <button
              type="button"
              onClick={() => handleSelectDriverFilter('')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                effectiveDriverId === ''
                  ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <span>全部司機</span>
              <span
                className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
                  effectiveDriverId === ''
                    ? 'bg-white/25 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                {dayDispatches.length} 趟
              </span>
            </button>
            {drivers.map((drv) => {
              const count = driverTripCountMap.get(drv.id) || 0;
              const isSelected = effectiveDriverId === drv.id;
              const isOnLeave = driverLeaveOnDateSet.has(drv.id);
              return (
                <button
                  key={drv.id}
                  type="button"
                  onClick={() => handleSelectDriverFilter(drv.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                      : isOnLeave
                        ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-500/45 dark:bg-rose-950/35 dark:text-rose-200'
                        : count > 0
                          ? 'border-teal-300/80 bg-teal-50/80 text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-950/35 dark:text-teal-200'
                          : 'border-slate-200 bg-slate-50 text-slate-400 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500'
                  }`}
                >
                  <span>{drv.name}</span>
                  {isOnLeave && (
                    <span
                      className={`rounded px-1 py-px text-[9px] font-extrabold ${
                        isSelected
                          ? 'bg-rose-400 text-slate-950'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300'
                      }`}
                    >
                      休
                    </span>
                  )}
                  <span
                    className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
                      isSelected
                        ? 'bg-white/25 text-white'
                        : count > 0
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 1C. 司機專屬檢視：當日可派時間區段全體司機派車與休假總覽 */}
      {viewTab === 'driver' && (
        <section
          aria-label="當日可派時間區段全體司機派車總覽"
          className="occ-panel relative overflow-hidden rounded-2xl p-4 sm:p-5"
        >
          <div
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-teal-500 via-cyan-500 to-rose-500"
            aria-hidden="true"
          />

          {/* 標題與當日司機狀態統計摘要 */}
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-teal-600 px-2 py-0.5 text-[10px] font-black tracking-wider text-white">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  可派時段 {driverScheduleOverview.startLabel} -{' '}
                  {driverScheduleOverview.endLabel}
                </span>
                {driverScheduleOverview.isToday && (
                  <span className="font-mono-num inline-flex items-center gap-1.5 rounded-md border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 text-[10px] font-extrabold text-rose-700 dark:text-rose-300">
                    <span
                      className="occ-beacon h-1.5 w-1.5 rounded-full bg-rose-500"
                      aria-hidden="true"
                    />
                    LIVE · {driverScheduleOverview.nowLabel}
                  </span>
                )}
                <h2 className="text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
                  {targetDate} 全體司機派車與休假一覽
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                於當日可派時間區段一次列出全體司機派車狀況，滑鼠移至派車方塊將自動循環跑馬顯示完整多行資訊；休假司機以玫紅區塊特別標示，點選即可定位下方明細。
              </p>
            </div>

            <div className="font-mono-num flex flex-wrap items-center gap-1.5 text-xs font-bold">
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Users className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                全體 {driverScheduleOverview.rows.length} 位
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-teal-800 dark:border-teal-500/40 dark:bg-teal-500/15 dark:text-teal-300">
                已有派車 {driverScheduleOverview.scheduledDriverCount} 位
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300">
                空檔可派 {driverScheduleOverview.idleDriverCount} 位
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                  driverScheduleOverview.onLeaveDriverCount > 0
                    ? 'border-rose-400 bg-rose-100 text-rose-800 dark:border-rose-500/60 dark:bg-rose-500/20 dark:text-rose-200'
                    : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                <CalendarOff className="h-3.5 w-3.5" aria-hidden="true" />
                休假 {driverScheduleOverview.onLeaveDriverCount} 位
              </span>
            </div>
          </div>

          {/* 狀態圖例 */}
          <div className="no-print mb-3 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
              待發／已排程
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
              已發車
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-cyan-600" />
              已抵達
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
              已完成回廠
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-300">
              <span className="h-2.5 w-2.5 rounded-sm border border-rose-500 bg-rose-200 dark:bg-rose-500/40" />
              休假中（特別標示）
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-slate-400 bg-slate-100 dark:bg-slate-800" />
              空檔可派
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-rose-600 dark:text-rose-400">
              <span className="h-3 w-0.5 rounded-full bg-rose-500" />
              當下即時時間線
            </span>
          </div>

          {driverScheduleOverview.rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400">
              目前尚未建立司機人事資料
            </div>
          ) : (
            <div className="overflow-x-auto pb-1 custom-scrollbar">
              <div className="min-w-[760px] space-y-2">
                {/* 時間刻度標頭列 + 當下即時時間標記 */}
                <div className="flex items-end gap-3 border-b border-slate-200 pb-2 dark:border-slate-800">
                  <div className="w-44 shrink-0 px-2 text-xs font-extrabold text-slate-600 dark:text-slate-300">
                    司機姓名／當日狀態
                  </div>
                  <div className="relative h-6 flex-1">
                    {driverScheduleOverview.ticks.map((hour, idx) => {
                      const pct =
                        ((hour - driverScheduleOverview.startHour) /
                          driverScheduleOverview.totalSpan) *
                        100;
                      const isFirst = idx === 0;
                      const isLast =
                        idx === driverScheduleOverview.ticks.length - 1;
                      return (
                        <span
                          key={hour}
                          style={{ left: `${pct}%` }}
                          className={`font-mono-num absolute bottom-0 text-[11px] font-bold text-slate-500 dark:text-slate-400 ${
                            isFirst
                              ? 'translate-x-0'
                              : isLast
                                ? '-translate-x-full'
                                : '-translate-x-1/2'
                          }`}
                        >
                          {formatHourTick(hour)}
                        </span>
                      );
                    })}
                    {driverScheduleOverview.nowPercent !== null && (
                      <span
                        style={{
                          left: `${driverScheduleOverview.nowPercent}%`,
                        }}
                        className="font-mono-num absolute -top-0.5 z-30 -translate-x-1/2 rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm shadow-rose-500/40"
                      >
                        {driverScheduleOverview.nowLabel}
                      </span>
                    )}
                  </div>
                </div>

                {/* 每小時天氣資訊列（與可派時間區段對齊，派車時段以目的地縣市／區域天氣為主） */}
                {dayDispatches.length > 0 && (
                  <div className="flex items-center gap-3 rounded-xl border border-amber-300/60 bg-slate-900/95 px-2 py-2 text-white dark:border-amber-500/35 dark:bg-slate-950/90">
                    <div className="flex w-44 shrink-0 items-center justify-between gap-1.5 px-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-amber-300">
                        <CloudSun
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        每小時天氣
                      </span>
                      <button
                        type="button"
                        disabled={weatherSyncing}
                        onClick={() => void handleManualSyncWeather()}
                        title="重新同步當日每小時與派車目的地天氣"
                        className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-cyan-300 transition hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-2.5 w-2.5 ${weatherSyncing ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        {weatherSyncing ? '更新中' : '同步'}
                      </button>
                    </div>
                    <div
                      className="grid flex-1 gap-1"
                      style={{
                        gridTemplateColumns: `repeat(${driverScheduleOverview.totalSpan}, minmax(0, 1fr))`,
                      }}
                    >
                      {Array.from(
                        { length: driverScheduleOverview.totalSpan },
                        (_, idx) => {
                          const hour = driverScheduleOverview.startHour + idx;
                          const hKey = formatHourKey(hour);
                          const entry = currentDayWeather?.hours?.[hKey];
                          const isDispatchHour = Boolean(
                            entry?.dispatchIds && entry.dispatchIds.length > 0
                          );
                          return (
                            <div
                              key={hKey}
                              title={
                                entry
                                  ? `${hKey}:00｜${entry.condition}${entry.tempC !== undefined ? ` ${entry.tempC}°C` : ''}${entry.rainProb !== undefined ? ` · 降雨機率 ${entry.rainProb}%` : ''}｜${entry.regionLabel}${isDispatchHour ? '（派車目的地時段）' : ''}`
                                  : `${hKey}:00 載入天氣中...`
                              }
                              className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1 text-center ${
                                isDispatchHour
                                  ? 'border-cyan-400/50 bg-cyan-950/65'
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
                                      className={`max-w-[52px] truncate ${
                                        isDispatchHour
                                          ? 'font-bold text-sky-300'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      {entry.district ||
                                        entry.city ||
                                        entry.regionLabel}
                                    </span>
                                  </div>
                                </>
                              ) : (
                                <span className="text-[10px] text-slate-500">
                                  載入中
                                </span>
                              )}
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>
                )}

                {/* 每位司機的單日可派時段軌道列 */}
                {driverScheduleOverview.rows.map((row) => {
                  const isFocused = effectiveDriverId === row.driver.id;
                  const rowHasCargo = row.trips.some(
                    (t) => getDispatchSplitCargo(t).hasAny
                  );
                  const rowBgClass = row.isOnLeave
                    ? 'border-rose-300 bg-rose-50/75 dark:border-rose-500/45 dark:bg-rose-950/25'
                    : row.trips.length > 0
                      ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70'
                      : 'border-slate-200/80 bg-slate-50/60 dark:border-slate-800/80 dark:bg-slate-900/35';

                  return (
                    <div
                      key={row.driver.id}
                      className={`flex items-stretch gap-3 rounded-xl border p-2 transition ${rowBgClass} ${
                        isFocused
                          ? 'ring-2 ring-teal-500 dark:ring-teal-400'
                          : ''
                      }`}
                    >
                      {/* 左側：司機身份與休假／趟次狀態 */}
                      <button
                        type="button"
                        onClick={() =>
                          handleSelectDriverFilter(
                            isFocused ? '' : row.driver.id
                          )
                        }
                        title={
                          isFocused
                            ? '點擊取消鎖定，顯示全部司機明細'
                            : `點擊檢視 ${row.driver.name} 的詳細派車單`
                        }
                        className={`flex w-44 shrink-0 flex-col justify-center rounded-lg px-2.5 py-2 text-left transition cursor-pointer ${
                          isFocused
                            ? 'bg-teal-600 text-white shadow-xs'
                            : row.isOnLeave
                              ? 'bg-rose-100/80 hover:bg-rose-100 dark:bg-rose-950/55 dark:hover:bg-rose-950/80'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`font-mono-num shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${
                                isFocused
                                  ? 'bg-white/25 text-white'
                                  : row.isOnLeave
                                    ? 'bg-rose-600 text-white'
                                    : row.trips.length > 0
                                      ? 'bg-teal-600 text-white'
                                      : 'bg-slate-300 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {row.code}
                            </span>
                            <span
                              className={`truncate text-sm font-extrabold ${
                                isFocused
                                  ? 'text-white'
                                  : row.isOnLeave
                                    ? 'text-rose-900 dark:text-rose-100'
                                    : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {row.driver.name}
                            </span>
                          </div>
                          {row.isOnLeave ? (
                            <span
                              className={`inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-black ${
                                isFocused
                                  ? 'bg-rose-300 text-rose-950'
                                  : 'bg-rose-600 text-white shadow-xs'
                              }`}
                            >
                              <CalendarOff
                                className="h-2.5 w-2.5"
                                aria-hidden="true"
                              />
                              休假
                            </span>
                          ) : row.trips.length > 0 ? (
                            <span
                              className={`font-mono-num shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                isFocused
                                  ? 'bg-white/25 text-white'
                                  : 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200'
                              }`}
                            >
                              {row.trips.length} 趟
                            </span>
                          ) : (
                            <span
                              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                isFocused
                                  ? 'bg-white/20 text-white'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                              }`}
                            >
                              空檔
                            </span>
                          )}
                        </div>

                        <div
                          className={`mt-1 flex flex-wrap items-center gap-1 text-[11px] font-semibold ${
                            isFocused
                              ? 'text-teal-50'
                              : row.isOnLeave
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {row.isOnLeave ? (
                            <span className="truncate">
                              {row.leaves
                                .map((l) => `${l.leaveType}·${l.period}`)
                                .join('、')}
                            </span>
                          ) : row.trips.length > 0 ? (
                            <span className="font-mono-num">
                              預計 {row.totalHours.toFixed(1)}h · 已完{' '}
                              {row.finishedCount}/{row.trips.length}
                            </span>
                          ) : (
                            <span>{row.driver.department || '可安排派車'}</span>
                          )}
                        </div>
                      </button>

                      {/* 右側：08:00 - 17:00 可派時間區段軌道（支援多行跑馬燈與即時時間線） */}
                      <div
                        className={`relative flex-1 overflow-hidden rounded-lg border border-slate-200/80 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/75 ${
                          rowHasCargo ? 'h-[112px]' : 'h-[86px]'
                        }`}
                      >
                        {/* 整點垂直格線 */}
                        {driverScheduleOverview.ticks.map((hour, idx) => {
                          if (
                            idx === 0 ||
                            idx === driverScheduleOverview.ticks.length - 1
                          ) {
                            return null;
                          }
                          const pct =
                            ((hour - driverScheduleOverview.startHour) /
                              driverScheduleOverview.totalSpan) *
                            100;
                          return (
                            <div
                              key={hour}
                              style={{ left: `${pct}%` }}
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 w-px bg-slate-200/90 dark:bg-slate-800/90"
                            />
                          );
                        })}

                        {/* 當下即時時間垂直線（與行控儀表板軌道模擬盤同步，含 2D 雷達波紋探頭） */}
                        {driverScheduleOverview.nowPercent !== null && (
                          <span
                            style={{
                              left: `${driverScheduleOverview.nowPercent}%`,
                            }}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 z-30 w-0.5 bg-rose-500/90 shadow-sm shadow-rose-500/60"
                          >
                            <span className="occ-now-cursor-ring" />
                            <span className="absolute top-0 left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-400 shadow-sm shadow-rose-400" />
                          </span>
                        )}

                        {/* 休假特別顯示區塊 */}
                        {row.leaveSegments.map((seg) => (
                          <div
                            key={seg.leave.id}
                            style={{
                              left: `${seg.leftPct}%`,
                              width: `${seg.widthPct}%`,
                              backgroundImage:
                                'repeating-linear-gradient(-45deg, rgba(244,63,94,0.14), rgba(244,63,94,0.14) 8px, rgba(244,63,94,0.04) 8px, rgba(244,63,94,0.04) 16px)',
                            }}
                            title={`休假：${row.driver.name}｜${seg.leave.leaveType}（${seg.periodLabel}${seg.leave.hours ? `，${seg.leave.hours}小時` : ''}）${seg.leave.deputy ? `｜代理人：${seg.leave.deputy}` : ''}${seg.leave.reason ? `｜事由：${seg.leave.reason}` : ''}`}
                            className="absolute inset-y-1 z-[1] flex items-center justify-center overflow-hidden rounded-md border-2 border-dashed border-rose-400/90 bg-rose-100/80 px-2.5 text-rose-900 dark:border-rose-500/80 dark:bg-rose-950/65 dark:text-rose-100"
                          >
                            <div className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold">
                              <CalendarOff
                                className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                休假中｜{seg.leave.leaveType}（{seg.periodLabel}
                                {seg.leave.hours ? ` · ${seg.leave.hours}h` : ''}）
                                {seg.leave.deputy
                                  ? ` · 代理：${seg.leave.deputy}`
                                  : ''}
                                {seg.leave.reason
                                  ? ` · ${seg.leave.reason}`
                                  : ''}
                              </span>
                            </div>
                          </div>
                        ))}

                        {/* 當日無派車且未休假：空檔可派提示 */}
                        {row.trips.length === 0 && !row.isOnLeave && (
                          <div className="flex h-full items-center justify-center px-3">
                            <span className="rounded-full border border-dashed border-emerald-400/70 bg-emerald-50/75 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-300">
                              當日 {driverScheduleOverview.startLabel} -{' '}
                              {driverScheduleOverview.endLabel} 空檔（可安排派車）
                            </span>
                          </div>
                        )}

                        {/* 多行循環跑馬燈派車區塊（滑鼠移入後溢位行自動無縫循環跑馬） */}
                        {row.tripBlocks.map((blk) => {
                          const d = blk.dispatch;
                          const veh = vehicles.find((v) => v.id === d.vehicleId);
                          const ven = vendors.find((v) => v.id === d.vendorId);
                          const venName = ven?.name || '未知廠商';
                          const regionLabel = getVendorRegionLabel(ven);
                          const vehPlate = veh?.plate || '未知車輛';
                          const split = getDispatchSplitCargo(d);
                          const liveStatus = getDispatchLiveStatus(
                            d.date,
                            d.startTime,
                            d.endTime,
                            now
                          );

                          const departedShort = formatEventTime(
                            d.departedAt,
                            d.date
                          );
                          const arrivedShort = formatEventTime(
                            d.arrivedAt,
                            d.date
                          );
                          const returnedShort = formatEventTime(
                            d.returnedToFactoryAt,
                            d.date
                          );

                          let blockStyle =
                            'border-slate-500/80 border-l-[3px] border-l-slate-400 bg-slate-900/92 shadow-sm shadow-slate-950/50';
                          let dotStyle = 'bg-slate-400';
                          let statusLabel = '已結束';
                          let statusPillClass =
                            'bg-slate-700 text-slate-100';

                          if (d.returnedToFactoryAt) {
                            blockStyle =
                              'border-lime-400 border-l-[3px] border-l-lime-300 bg-lime-950/92 shadow-sm shadow-lime-500/30 ring-1 ring-lime-400/40';
                            dotStyle = 'bg-lime-300';
                            statusLabel = `已完成 ${returnedShort}`;
                            statusPillClass =
                              'bg-lime-400 text-slate-950';
                          } else if (d.arrivedAt) {
                            blockStyle =
                              'border-cyan-400/85 border-l-[3px] border-l-cyan-300 bg-cyan-950/92 shadow-sm shadow-cyan-500/30';
                            dotStyle = 'bg-cyan-300';
                            statusLabel = `已抵達 ${arrivedShort}`;
                            statusPillClass =
                              'bg-cyan-400 text-slate-950';
                          } else if (d.departedAt) {
                            blockStyle =
                              'border-blue-400 border-l-[3px] border-l-blue-300 bg-blue-950/95 shadow-sm shadow-blue-500/35 ring-1 ring-blue-400/40';
                            dotStyle = 'occ-beacon bg-blue-300';
                            statusLabel = `已發車 ${departedShort}`;
                            statusPillClass =
                              'bg-blue-400 text-slate-950';
                          } else if (driverScheduleOverview.isFuture) {
                            blockStyle =
                              'border-indigo-400/85 border-l-[3px] border-l-indigo-300 bg-indigo-950/92 shadow-sm shadow-indigo-500/30';
                            dotStyle = 'bg-indigo-300';
                            statusLabel = '預排行程';
                            statusPillClass =
                              'bg-indigo-400 text-slate-950';
                          } else if (liveStatus === 'active') {
                            blockStyle =
                              'border-emerald-400/90 border-l-[3px] border-l-emerald-300 bg-emerald-950/92 shadow-sm shadow-emerald-500/35';
                            dotStyle = 'occ-beacon bg-emerald-300';
                            statusLabel = '行駛中';
                            statusPillClass =
                              'bg-emerald-400 text-slate-950';
                          } else if (liveStatus === 'upcoming') {
                            blockStyle =
                              'border-amber-400/85 border-l-[3px] border-l-amber-300 bg-amber-950/92 shadow-sm shadow-amber-500/30';
                            dotStyle = 'bg-amber-300';
                            statusLabel = '即將發車';
                            statusPillClass =
                              'bg-amber-400 text-slate-950';
                          }

                          const line1MeasureKey = `${venName}(${regionLabel})-${vehPlate}`;
                          const eventNotes: string[] = [];
                          if (departedShort) eventNotes.push(`發 ${departedShort}`);
                          if (arrivedShort) eventNotes.push(`抵 ${arrivedShort}`);
                          if (returnedShort) eventNotes.push(`回 ${returnedShort}`);
                          const line2Text = `${d.startTime} - ${d.endTime}${
                            eventNotes.length > 0
                              ? ` · ${eventNotes.join(' / ')}`
                              : ` · ${d.hours}h`
                          }`;
                          const cargoMeasureKey = `${split.mode}:${split.outboundText}|${split.returnText}`;
                          const firstWeather =
                            d.weatherLogs?.[0] ??
                            (() => {
                              const firstH = getDispatchCoveredHours(d)[0];
                              return currentDayWeather?.hours?.[
                                formatHourKey(firstH)
                              ];
                            })();

                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() =>
                                handleFocusDispatchFromTimeline(
                                  row.driver.id,
                                  d.id
                                )
                              }
                              style={{
                                left: `calc(${blk.leftPct}% + 2px)`,
                                width: `calc(${blk.widthPct}% - 4px)`,
                              }}
                              title={`${d.startTime}-${d.endTime}｜${venName}${regionLabel ? `(${regionLabel})` : ''}｜車牌 ${vehPlate}｜狀態：${statusLabel}${firstWeather ? `｜目的地天氣(${firstWeather.regionLabel})：${d.weatherSummary || `${firstWeather.condition}${firstWeather.tempC !== undefined ? ` ${firstWeather.tempC}°C` : ''}`}` : ''}${split.hasOutbound ? `｜送出：${split.outboundText}` : ''}${split.hasReturn ? `｜回廠：${split.returnText}` : ''}${blk.overlapsLeave ? '｜⚠️ 與休假時段重疊' : ''}（滑鼠停留可自動跑馬，點擊定位明細）`}
                              className={`occ-mimic-block group absolute inset-y-1.5 z-10 flex flex-col justify-center overflow-hidden rounded-lg border px-2 text-left transition hover:z-20 hover:brightness-115 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-300 cursor-pointer ${
                                split.hasAny ? 'pt-1 pb-5' : 'pt-1 pb-4.5'
                              } ${blockStyle} ${
                                blk.overlapsLeave
                                  ? 'ring-2 ring-rose-500 ring-offset-1'
                                  : ''
                              }`}
                            >
                              <div className="flex w-full min-w-0 flex-col justify-center gap-0.5 leading-tight">
                                {/* 第 1 行：廠商名稱(縣市/鄉鎮區)-車牌號碼（溢位自動跑馬） */}
                                <div className="flex w-full min-w-0 items-center gap-1 text-[11px]">
                                  <span
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotStyle}`}
                                    aria-hidden="true"
                                  />
                                  <MarqueeLabel measureKey={line1MeasureKey}>
                                    <span className="font-extrabold text-white">
                                      {venName}
                                    </span>
                                    {regionLabel && (
                                      <span className="font-semibold text-sky-300">
                                        ({regionLabel})
                                      </span>
                                    )}
                                    <span className="text-slate-400">-</span>
                                    <span className="font-mono-num font-bold text-amber-300">
                                      {vehPlate}
                                    </span>
                                  </MarqueeLabel>
                                </div>

                                {/* 第 2 行：派車排程時段與發車／抵達／回廠時間（溢位自動跑馬） */}
                                <div className="font-mono-num flex w-full min-w-0 items-center text-[10px] font-semibold">
                                  <MarqueeLabel measureKey={line2Text}>
                                    <span className="text-emerald-300">
                                      {d.startTime} - {d.endTime}
                                    </span>
                                    {eventNotes.length > 0 ? (
                                      <span className="text-sky-200">
                                        {' '}
                                        · {eventNotes.join(' / ')}
                                      </span>
                                    ) : (
                                      <span className="text-slate-300">
                                        {' '}
                                        · 預計 {d.hours}h
                                      </span>
                                    )}
                                  </MarqueeLabel>
                                </div>

                                {/* 第 3 行：送出／回廠物料明細（溢位自動跑馬） */}
                                {split.hasAny && (
                                  <div className="flex w-full min-w-0 items-center text-[10px]">
                                    <MarqueeLabel measureKey={cargoMeasureKey}>
                                      {split.mode === 'both' ? (
                                        <>
                                          <span className="font-extrabold text-orange-300">
                                            送:
                                          </span>
                                          <span className="font-semibold text-orange-200">
                                            {split.outboundText}
                                          </span>
                                          <span className="mx-1 text-slate-400">
                                            ｜
                                          </span>
                                          <span className="font-extrabold text-pink-300">
                                            回:
                                          </span>
                                          <span className="font-semibold text-pink-200">
                                            {split.returnText}
                                          </span>
                                        </>
                                      ) : split.hasReturn ? (
                                        <span className="font-semibold text-pink-200">
                                          {split.returnText}
                                        </span>
                                      ) : (
                                        <span className="font-semibold text-orange-200">
                                          {split.outboundText}
                                        </span>
                                      )}
                                    </MarqueeLabel>
                                  </div>
                                )}
                              </div>

                              {/* 區塊底部狀態、目的地天氣與送出／回廠徽章列（讓上方多行文字享有完整寬度） */}
                              <div className="pointer-events-none absolute right-1.5 bottom-0.5 left-1.5 flex items-center justify-between gap-1 overflow-hidden">
                                <span className="flex items-center gap-1 overflow-hidden">
                                  {split.hasOutbound && (
                                    <span className="inline-flex shrink-0 items-center rounded bg-orange-400 px-1 py-px text-[9px] leading-tight font-extrabold text-slate-950">
                                      送出
                                    </span>
                                  )}
                                  {split.hasReturn && (
                                    <span className="inline-flex shrink-0 items-center rounded bg-pink-500 px-1 py-px text-[9px] leading-tight font-extrabold text-white">
                                      回廠
                                    </span>
                                  )}
                                  {blk.overlapsLeave && (
                                    <span className="inline-flex shrink-0 items-center rounded bg-rose-600 px-1 py-px text-[9px] leading-tight font-extrabold text-white">
                                      休假重疊
                                    </span>
                                  )}
                                  {firstWeather && (
                                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-slate-950/75 px-1 py-px text-[9px] leading-tight font-bold text-amber-200">
                                      <WeatherIcon
                                        type={firstWeather.icon}
                                        className="h-2.5 w-2.5 shrink-0"
                                      />
                                      <span>{firstWeather.condition}</span>
                                      {firstWeather.tempC !== undefined && (
                                        <span className="font-mono-num">
                                          {firstWeather.tempC}°
                                        </span>
                                      )}
                                    </span>
                                  )}
                                </span>
                                <span
                                  className={`font-mono-num shrink-0 rounded px-1 py-px text-[9px] leading-tight font-black ${statusPillClass}`}
                                >
                                  {statusLabel}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 從行控軌道模擬盤點選跳轉的焦點提示橫幅 */}
      {hasHighlightedDispatch && (
        <div
          role="status"
          className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-cyan-500 bg-cyan-50 px-4 py-3 text-xs font-bold text-cyan-950 shadow-sm dark:border-cyan-400 dark:bg-cyan-950/60 dark:text-cyan-100"
        >
          <div className="flex items-center gap-2">
            <span className="occ-beacon h-2.5 w-2.5 shrink-0 rounded-full bg-cyan-500 dark:bg-cyan-300" />
            <Crosshair
              className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-300"
              aria-hidden="true"
            />
            <span>
              已為您定位剛才於「車隊即時運行軌道模擬盤」點選的派車單（下方亮青色焦點框標示）
            </span>
          </div>
          <button
            type="button"
            onClick={clearHighlightParam}
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-white/80 px-2.5 py-1 text-xs font-bold text-cyan-800 transition hover:bg-cyan-600 hover:text-white dark:bg-slate-900/80 dark:text-cyan-200 dark:hover:bg-cyan-500 dark:hover:text-slate-950 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            取消標記
          </button>
        </div>
      )}

      {/* 2. 派車明細表 (列印專屬區塊) */}
      <section className="print-sheet occ-panel rounded-2xl p-5 sm:p-7">
        <div className="mb-6 flex flex-col items-center justify-between gap-2 border-b border-slate-200 pb-4 sm:flex-row dark:border-slate-800 print:border-black">
          <div>
            <span className="no-print font-mono-num text-[10px] font-bold tracking-widest text-amber-600 uppercase dark:text-amber-400">
              OCC DAILY DISPATCH SHEET
            </span>
            <h2 className="font-mono-num text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white print:text-black">
              {targetDate} 派車明細表
              {viewTab === 'driver' && selectedDriverObj && (
                <span className="ml-2 font-sans text-base font-extrabold text-teal-700 dark:text-teal-400 print:text-black">
                  — 司機：{selectedDriverObj.name}
                </span>
              )}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 print:text-black">
              FleetPulse 企業派車管理系統 — 共 {visibleDispatches.length} 筆任務，已完成{' '}
              <span className="font-mono-num font-bold text-lime-700 dark:text-lime-400 print:text-black">
                {returnedCount}
              </span>{' '}
              筆，已發車{' '}
              <span className="font-mono-num font-bold text-blue-600 dark:text-blue-400 print:text-black">
                {departedCount}
              </span>{' '}
              筆，已抵達{' '}
              <span className="font-mono-num font-bold text-emerald-600 dark:text-emerald-400 print:text-black">
                {arrivedCount}
              </span>{' '}
              筆，預計總時長{' '}
              <span className="font-mono-num font-bold">
                {totalDayHours.toFixed(1)}
              </span>{' '}
              小時
            </p>
          </div>
          <div className="hidden text-right text-xs text-slate-600 print:block print:text-black">
            列印時間：{formatClockString(new Date())}
          </div>
        </div>

        {(() => {
          const renderDispatchCard = (d: Dispatch) => {
            const drv = drivers.find((x) => x.id === d.driverId);
            const veh = vehicles.find((x) => x.id === d.vehicleId);
            const ven = vendors.find((x) => x.id === d.vendorId);
            const status = getDispatchLiveStatus(
              d.date,
              d.startTime,
              d.endTime
            );
            const accent = resolveDispatchAccent(d.color);
            const hasFuelToday = veh
              ? fueledVehicleIdsOnDate.has(veh.id)
              : false;
            const departedDisplay = formatEventTime(d.departedAt, d.date);
            const arrivalDisplay = formatEventTime(d.arrivedAt, d.date);
            const actualDuration = calculateActualDuration(
              d.departedAt,
              d.arrivedAt,
              d.date
            );
            const isHighlighted = Boolean(
              highlightedId && d.id === highlightedId
            );

            let cardHighlight =
              'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80';
            if (isHighlighted) {
              cardHighlight =
                'occ-highlight-card border-cyan-500 bg-cyan-50/85 ring-4 ring-cyan-400/45 dark:border-cyan-400 dark:bg-cyan-950/55 dark:ring-cyan-400/35';
            } else if (d.arrivedAt) {
              cardHighlight =
                'border-emerald-300/90 bg-emerald-50/25 dark:border-emerald-500/40 dark:bg-emerald-950/15';
            } else if (d.departedAt || status === 'active') {
              cardHighlight =
                'border-blue-500/70 bg-blue-50/35 ring-1 ring-blue-500/20 dark:border-blue-500/60 dark:bg-blue-950/20';
            } else if (status === 'upcoming') {
              cardHighlight =
                'border-amber-400/70 bg-amber-50/30 dark:border-amber-500/40 dark:bg-amber-950/15';
            } else if (status === 'completed') {
              cardHighlight =
                'border-slate-200 bg-slate-50/70 opacity-85 hover:opacity-100 dark:border-slate-800 dark:bg-slate-900/40';
            }

            return (
              <article
                key={d.id}
                ref={isHighlighted ? highlightedCardRef : undefined}
                className={`print-card flex flex-col overflow-hidden rounded-2xl border-2 transition ${cardHighlight}`}
              >
                  {/* 剛才點選的派車單顯眼頂部橫條（不列印） */}
                  {isHighlighted && (
                    <div className="no-print flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-cyan-600 via-sky-600 to-blue-600 px-4 py-1.5 text-xs font-bold text-white">
                      <span className="inline-flex items-center gap-2">
                        <span className="occ-beacon h-2 w-2 rounded-full bg-amber-300" />
                        <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                        剛才點選的派車單（焦點鎖定）
                      </span>
                      <button
                        type="button"
                        onClick={clearHighlightParam}
                        className="inline-flex items-center gap-1 rounded-md bg-white/20 px-2 py-0.5 text-[11px] font-bold text-white transition hover:bg-white/30 cursor-pointer"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                        取消標記
                      </button>
                    </div>
                  )}

                  <div className="flex flex-1">
                    <div
                      className={`w-2 shrink-0 ${
                        isHighlighted ? 'bg-cyan-500' : accent.bar
                      } print:hidden`}
                    />
                    <div className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
                      {/* 前方：司機快速操作區（發車 + 抵達目的地 + 彈出加油登錄 + 切換派車單管理修改，不列印） */}
                      <div className="no-print flex shrink-0 flex-wrap items-center gap-2 lg:w-40 lg:flex-col lg:items-stretch">
                        {/* 發車記錄按鈕 */}
                        {!d.departedAt ? (
                          <button
                            type="button"
                            onClick={() => handleMarkDeparted(d)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.98] cursor-pointer"
                            title="記錄司機實際發車時間"
                          >
                            <Navigation
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>發車</span>
                          </button>
                        ) : (
                          <div className="flex items-center justify-between gap-1 rounded-xl border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-800 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-200">
                            <span className="font-mono-num inline-flex items-center gap-1 truncate">
                              <Navigation
                                className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                                aria-hidden="true"
                              />
                              發車 {departedDisplay}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleClearDeparted(d)}
                              title="重設發車時間"
                              aria-label="重設發車時間"
                              className="rounded-md p-0.5 text-blue-700/70 transition hover:bg-blue-200/70 hover:text-blue-900 dark:text-blue-300/70 dark:hover:bg-blue-500/30 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          </div>
                        )}

                        {/* 抵達目的地記錄按鈕 */}
                        {!d.arrivedAt ? (
                          <button
                            type="button"
                            onClick={() => handleMarkArrived(d)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.98] cursor-pointer"
                            title="記錄司機抵達目的地時間"
                          >
                            <MapPinCheck
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>抵達目的地</span>
                          </button>
                        ) : (
                          <div className="flex items-center justify-between gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <span className="font-mono-num inline-flex items-center gap-1 truncate">
                              <MapPinCheck
                                className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                              />
                              抵達 {arrivalDisplay}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleClearArrived(d)}
                              title="重設抵達時間"
                              aria-label="重設抵達時間"
                              className="rounded-md p-0.5 text-emerald-700/70 transition hover:bg-emerald-200/70 hover:text-emerald-900 dark:text-emerald-300/70 dark:hover:bg-emerald-500/30 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          </div>
                        )}

                        {/* 送出／回廠物料輸入與維護彈窗按鈕 */}
                        <button
                          type="button"
                          onClick={() => openCargoModal(d)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-800 shadow-xs transition hover:bg-orange-500 hover:text-white active:scale-[0.98] dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-500 dark:hover:text-white cursor-pointer"
                          title="輸入或維護本車送出與順道回廠物料"
                        >
                          <Package
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>送出／回廠物料</span>
                        </button>

                        {/* 彈出加油登錄視窗按鈕 */}
                        <button
                          type="button"
                          onClick={() => openFuelModal(d.vehicleId)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 shadow-xs transition hover:bg-sky-600 hover:text-white active:scale-[0.98] dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-600 dark:hover:text-white cursor-pointer"
                          title={`開啟 ${veh?.plate || '此車輛'} 加油登錄視窗`}
                        >
                          <Fuel
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>加油登錄</span>
                        </button>

                        {/* 直接切換至「派車單管理」的修改畫面（僅具派車單管理修改權限者顯示） */}
                        {canEditDispatches && (
                          <Link
                            to={`/dispatches?edit=${encodeURIComponent(d.id)}`}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-700 shadow-xs transition hover:bg-violet-600 hover:text-white active:scale-[0.98] dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-600 dark:hover:text-white"
                            title="切換至派車單管理並直接開啟此筆修改畫面"
                          >
                            <Edit3
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>修改派車單</span>
                          </Link>
                        )}

                        {hasFuelToday && (
                          <span className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-50/80 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            本日已加油
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 lg:w-44">
                        <span className="print-time-pill font-mono-num rounded-xl bg-slate-950 px-3.5 py-2 text-base font-bold tracking-wider text-cyan-300 ring-1 ring-cyan-500/35">
                          {d.startTime} - {d.endTime}
                        </span>
                        {d.departedAt && (
                          <span className="no-print font-mono-num inline-flex items-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/10 px-2.5 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-300">
                            <Navigation
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            已發車 {departedDisplay}
                          </span>
                        )}
                        {d.arrivedAt ? (
                          <span className="no-print font-mono-num inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-bold text-cyan-800 dark:text-cyan-300">
                            已抵達 {arrivalDisplay}
                          </span>
                        ) : null}
                        {d.returnedToFactoryAt && (
                          <span className="no-print font-mono-num inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                            <Home className="h-3 w-3" aria-hidden="true" />
                            已回廠{' '}
                            {formatEventTime(d.returnedToFactoryAt, d.date)}
                          </span>
                        )}
                        {!d.arrivedAt && !d.returnedToFactoryAt && (
                          <>
                            {status === 'active' && (
                              <span className="no-print inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                <span className="occ-beacon h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                                行駛中
                              </span>
                            )}
                            {status === 'upcoming' && (
                              <span className="no-print rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                                即將發車
                              </span>
                            )}
                            {status === 'completed' && (
                              <span className="no-print rounded-md border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                已結束
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                            目的地
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-base font-bold text-slate-900 dark:text-white">
                            <MapPin
                              className="h-4 w-4 text-orange-600 dark:text-orange-400 print:hidden"
                              aria-hidden="true"
                            />
                            <span>{ven?.name || '未知'}</span>
                            {getVendorRegionLabel(ven) && (
                              <span className="text-xs font-semibold text-sky-700 dark:text-sky-300 print:text-black">
                                ({getVendorRegionLabel(ven)})
                              </span>
                            )}
                          </span>
                          {/* 目的地時段天氣紀錄（「全部派車單」與「司機專屬檢視」派車明細皆完整顯示） */}
                          {(() => {
                            const logs =
                              d.weatherLogs && d.weatherLogs.length > 0
                                ? d.weatherLogs
                                : getDispatchCoveredHours(d)
                                    .map(
                                      (h) =>
                                        currentDayWeather?.hours?.[
                                          formatHourKey(h)
                                        ]
                                    )
                                    .filter((x): x is NonNullable<typeof x> =>
                                      Boolean(x)
                                    );
                            if (logs.length === 0) return null;
                            return (
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {logs.map((w) => (
                                  <span
                                    key={`${d.id}-w-${w.hour}`}
                                    title={`目的地天氣（${w.regionLabel}）${formatHourKey(w.hour)}:00 ${w.condition}${w.tempC !== undefined ? ` ${w.tempC}°C` : ''}${w.rainProb !== undefined ? ` · 降雨機率 ${w.rainProb}%` : ''}`}
                                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold print:border-black print:bg-transparent print:text-black ${getWeatherToneClass(
                                      w.icon
                                    )}`}
                                  >
                                    <span className="font-mono-num text-[10px] opacity-85">
                                      {formatHourKey(w.hour)}:00
                                    </span>
                                    <WeatherIcon
                                      type={w.icon}
                                      className="h-3 w-3 shrink-0 print:hidden"
                                    />
                                    <span>{w.condition}</span>
                                    {w.tempC !== undefined && (
                                      <span className="font-mono-num">
                                        {w.tempC}°C
                                      </span>
                                    )}
                                  </span>
                                ))}
                              </div>
                            );
                          })()}
                          {(() => {
                            const split = getDispatchSplitCargo(d);
                            if (!split.hasAny) return null;
                            return (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {split.hasOutbound && (
                                  <span className="inline-flex flex-wrap items-center gap-1 rounded-md border border-orange-300 bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300 print:border-black print:bg-transparent print:text-black">
                                    <span className="rounded bg-orange-500 px-1 py-0.25 text-[10px] font-black text-white print:border print:border-black print:bg-transparent print:text-black">
                                      送出
                                    </span>
                                    <span>{split.outboundText}</span>
                                  </span>
                                )}
                                {split.hasReturn && (
                                  <span className="inline-flex flex-wrap items-center gap-1 rounded-md border border-pink-300 bg-pink-50 px-2 py-0.5 text-[11px] font-bold text-pink-700 dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300 print:border-black print:bg-transparent print:text-black">
                                    <span className="rounded bg-pink-600 px-1 py-0.25 text-[10px] font-black text-white print:border print:border-black print:bg-transparent print:text-black">
                                      回廠
                                    </span>
                                    <span>{split.returnText}</span>
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                          <span className="hidden text-xs font-medium print:mt-0.5 print:block">
                            發車時間：{departedDisplay || '________'}
                          </span>
                          <span className="hidden text-xs font-medium print:mt-0.5 print:block">
                            抵達時間：{arrivalDisplay || '________'}
                          </span>
                        </div>

                        <div>
                          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                            司機姓名
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-base font-bold text-slate-900 dark:text-white">
                            <User
                              className="h-4 w-4 text-teal-600 dark:text-teal-400 print:hidden"
                              aria-hidden="true"
                            />
                            {drv?.name || '未知'}
                          </span>
                        </div>

                        <div>
                          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                            使用車輛
                          </span>
                          <span className="font-mono-num mt-0.5 flex items-center gap-1.5 text-base font-bold text-slate-900 dark:text-white">
                            <Car
                              className="h-4 w-4 text-sky-600 dark:text-sky-400 print:hidden"
                              aria-hidden="true"
                            />
                            {veh?.plate || '未知'}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-baseline justify-between gap-2 border-t border-slate-100 pt-2 lg:w-28 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0 dark:border-slate-800">
                        <div className="flex items-baseline gap-1.5 lg:flex-col lg:items-end lg:gap-0">
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            預計時長
                          </span>
                          <span className="font-mono-num text-xl font-bold text-amber-600 dark:text-amber-400">
                            {d.hours}
                            <span className="ml-0.5 text-xs font-semibold opacity-75">
                              h
                            </span>
                          </span>
                        </div>
                        {actualDuration && (
                          <span
                            className={`no-print font-mono-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                              actualDuration.isInvalid
                                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                                : 'border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-300'
                            }`}
                          >
                            <Timer className="h-3 w-3 shrink-0" aria-hidden="true" />
                            花費 {actualDuration.label}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            };

            if (visibleDispatches.length === 0) {
              const selectedLeaves =
                viewTab === 'driver' && selectedDriverObj
                  ? driverLeaveMap.get(selectedDriverObj.id) ?? []
                  : [];
              if (viewTab === 'driver' && selectedDriverObj && selectedLeaves.length > 0) {
                return (
                  <div className="rounded-xl border-2 border-dashed border-rose-300 bg-rose-50/70 px-5 py-10 text-center dark:border-rose-500/50 dark:bg-rose-950/25 print:border-black print:bg-transparent">
                    <div className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-3.5 py-1 text-xs font-black text-white print:border print:border-black print:bg-transparent print:text-black">
                      <CalendarOff className="h-3.5 w-3.5" aria-hidden="true" />
                      當日休假中
                    </div>
                    <p className="mt-3 text-base font-extrabold text-rose-900 dark:text-rose-100 print:text-black">
                      司機「{selectedDriverObj.name}」於 {targetDate} 休假，無派車排程
                    </p>
                    <p className="mt-1 text-xs font-semibold text-rose-700 dark:text-rose-300 print:text-black">
                      {selectedLeaves
                        .map(
                          (l) =>
                            `${l.leaveType}（${l.period}${l.period === '自訂時段' && l.startTime && l.endTime ? ` ${l.startTime}-${l.endTime}` : ''}${l.hours ? ` · ${l.hours}小時` : ''}）${l.deputy ? ` · 代理人：${l.deputy}` : ''}${l.reason ? ` · 事由：${l.reason}` : ''}`
                        )
                        .join(' ／ ')}
                    </p>
                  </div>
                );
              }
              return (
                <div className="rounded-xl border border-dashed border-slate-300 py-14 text-center text-sm font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400 print:border-black print:text-black">
                  {viewTab === 'driver' && selectedDriverObj
                    ? `司機「${selectedDriverObj.name}」於 ${targetDate} 無派車排程`
                    : '當日無派車排程'}
                </div>
              );
            }

            if (viewTab === 'all') {
              return (
                <div className="space-y-4">
                  {visibleDispatches.map((d) => renderDispatchCard(d))}
                </div>
              );
            }

            /* 司機專屬檢視分頁：依司機清晰分組並附個人當日任務摘要條 */
            return (
              <div className="space-y-6">
                {groupedByDriverOnDate.map((group) => (
                  <div key={group.driverId} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-300/80 bg-teal-50/80 px-4 py-2.5 dark:border-teal-500/40 dark:bg-teal-950/35 print:border-black print:bg-transparent">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-base font-extrabold text-teal-900 dark:text-teal-200 print:text-black">
                          <User className="h-4 w-4 text-teal-600 dark:text-teal-400 print:hidden" />
                          {group.driverName}
                        </span>
                        {group.department && (
                          <span className="rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300 print:border print:border-black print:text-black">
                            {group.department}
                          </span>
                        )}
                        <span className="font-mono-num rounded-md bg-teal-600 px-2 py-0.5 text-xs font-bold text-white print:border print:border-black print:bg-transparent print:text-black">
                          共 {group.trips.length} 趟 · 已完成{' '}
                          {group.finishedCount} 趟
                        </span>
                        {(driverLeaveMap.get(group.driverId) ?? []).length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-0.5 text-xs font-extrabold text-white print:border print:border-black print:bg-transparent print:text-black">
                            <CalendarOff
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            休假：
                            {(driverLeaveMap.get(group.driverId) ?? [])
                              .map((l) => `${l.leaveType}·${l.period}`)
                              .join('、')}
                          </span>
                        )}
                      </div>

                      <div className="font-mono-num flex flex-wrap items-center gap-2 text-xs font-bold">
                        <span className="text-slate-600 dark:text-slate-300 print:text-black">
                          預計 {group.totalHours.toFixed(1)}h
                        </span>
                        {group.outboundSummary.totalQty > 0 && (
                          <span className="rounded-md border border-orange-300 bg-orange-50 px-2 py-0.5 text-orange-800 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300 print:border-black print:bg-transparent print:text-black">
                            送出 {group.outboundSummary.totalQty} 件
                          </span>
                        )}
                        {group.returnSummary.totalQty > 0 && (
                          <span className="rounded-md border border-pink-300 bg-pink-50 px-2 py-0.5 text-pink-800 dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300 print:border-black print:bg-transparent print:text-black">
                            回廠 {group.returnSummary.totalQty} 件
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      {group.trips.map((d) => renderDispatchCard(d))}
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}

        {/* 列印專屬簽核欄 */}
        <div className="print-only mt-10 hidden border-t border-black pt-6">
          <div className="grid grid-cols-3 gap-8 text-sm font-medium text-black">
            <div>調度承辦：___________________</div>
            <div>車隊主管：___________________</div>
            <div>核准簽章：___________________</div>
          </div>
        </div>
      </section>

      {/* 3. 彈出式「司機加油登錄」原生 Modal（僅可由 X 或取消關閉） */}
      <dialog
        ref={fuelModalRef}
        aria-labelledby={fuelModalTitleId}
        {...({ closedby: 'none' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl border border-sky-500/40 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-sky-500/45 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div className="h-1 w-full shrink-0 bg-sky-500" aria-hidden="true" />
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-[#08101f]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
              <Fuel className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1
                id={fuelModalTitleId}
                className="text-base font-bold text-slate-900 sm:text-lg dark:text-white"
              >
                司機加油登錄
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                送出後將自動同步寫入車輛資料庫與最新總里程
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeFuelModal}
            aria-label="關閉加油登錄視窗"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleQuickFuelSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          {fuelModalError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-800 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <span>{fuelModalError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="daily-fuel-vehicle"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                選擇車輛
              </label>
              <select
                id="daily-fuel-vehicle"
                value={selectedVehicle?.id || ''}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate} ({v.brand}
                    {v.model ? ` ${v.model}` : ''})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="daily-fuel-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                加油日期
              </label>
              <input
                id="daily-fuel-date"
                type="date"
                value={fuelDate}
                onChange={(e) => {
                  setFuelModalError(null);
                  setFuelDate(e.target.value);
                }}
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="daily-fuel-type"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                油料種類
              </label>
              <input
                id="daily-fuel-type"
                type="text"
                disabled
                value={selectedVehicle?.fuelType || '柴油'}
                className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400"
              />
            </div>

            <div>
              <label
                htmlFor="daily-fuel-mil"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                目前里程數 (km)
              </label>
              <input
                id="daily-fuel-mil"
                type="number"
                value={fuelMileage}
                onChange={(e) => setFuelMileage(e.target.value)}
                placeholder="輸入數字"
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-sky-700 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-sky-300"
              />
            </div>

            <div>
              <label
                htmlFor="daily-fuel-lit"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                公升數 (L) <span className="text-rose-500">*</span>
              </label>
              <input
                ref={fuelLitersInputRef}
                id="daily-fuel-lit"
                type="number"
                step="any"
                autoFocus
                value={fuelLiters}
                onChange={(e) => {
                  setFuelModalError(null);
                  setFuelLiters(e.target.value);
                }}
                placeholder="輸入公升數"
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="daily-fuel-cost"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                加油費用 (元) <span className="text-rose-500">*</span>
              </label>
              <input
                id="daily-fuel-cost"
                type="number"
                value={fuelCost}
                onChange={(e) => {
                  setFuelModalError(null);
                  setFuelCost(e.target.value);
                }}
                placeholder="輸入金額"
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeFuelModal}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-sky-700 active:scale-[0.99] cursor-pointer"
            >
              <Fuel className="h-4 w-4" aria-hidden="true" />
              送出加油紀錄
            </button>
          </div>
        </form>
      </dialog>

      {/* 4. 彈出式「送出／回廠物料維護」原生 Modal（僅可由 X 或取消關閉） */}
      <dialog
        ref={cargoModalRef}
        aria-labelledby={cargoModalTitleId}
        {...({ closedby: 'none' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-hidden rounded-2xl border border-orange-400/50 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-orange-500/45 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div
          className="h-1.5 w-full shrink-0 bg-gradient-to-r from-orange-500 via-amber-500 to-pink-600"
          aria-hidden="true"
        />
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-[#08101f]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
              <Package className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3
                id={cargoModalTitleId}
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                維護派車單送出與回廠物料
              </h3>
              {cargoTargetDispatch && (
                <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                  {cargoTargetDispatch.date} {cargoTargetDispatch.startTime}-
                  {cargoTargetDispatch.endTime} ·{' '}
                  {vendors.find((v) => v.id === cargoTargetDispatch.vendorId)
                    ?.name || '未知廠商'}{' '}
                  ·{' '}
                  {drivers.find((x) => x.id === cargoTargetDispatch.driverId)
                    ?.name || '未知司機'}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={closeCargoModal}
            aria-label="關閉物料維護視窗"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSaveCargoModal}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          {cargoTargetDispatch && (
            <DualCargoEditor
              key={cargoTargetDispatch.id}
              vendorId={cargoTargetDispatch.vendorId}
              dispatchId={cargoTargetDispatch.id}
              materials={materials}
              outsourcedReturns={outsourcedReturns}
              value={cargoEditorValue}
              onChange={setCargoEditorValue}
            />
          )}

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeCargoModal}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-pink-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:brightness-105 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              儲存送出／回廠物料
            </button>
          </div>
        </form>
      </dialog>

      {/* 司機回到廠區回報視窗 */}
      <ReturnToFactoryModal
        open={returnFactoryOpen}
        defaultDate={targetDate}
        onClose={() => setReturnFactoryOpen(false)}
      />
    </div>
  );
}
