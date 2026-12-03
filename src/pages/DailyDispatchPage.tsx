import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Fuel,
  MapPin,
  MapPinCheck,
  Navigation,
  Printer,
  RotateCcw,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import {
  formatClockString,
  getDispatchLiveStatus,
  getTodayString,
  resolveDispatchAccent,
  shiftDateString,
} from '../lib/dateUtils';
import type { Dispatch } from '../types/fleet';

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
  const saveFuelLog = useFleetStore((s) => s.saveFuelLog);
  const saveDispatch = useFleetStore((s) => s.saveDispatch);

  const [searchParams, setSearchParams] = useSearchParams();
  const urlDate = searchParams.get('date');
  const highlightedId = searchParams.get('highlight') || '';

  const fuelSectionRef = useRef<HTMLElement>(null);
  const fuelLitersInputRef = useRef<HTMLInputElement>(null);
  const highlightedCardRef = useRef<HTMLElement>(null);

  const [localDate, setLocalDate] = useState(() => getTodayString());
  const targetDate = isValidDateParam(urlDate) ? urlDate : localDate;
  const [fuelVehicleId, setFuelVehicleId] = useState('');
  const [fuelMileage, setFuelMileage] = useState('');
  const [fuelLiters, setFuelLiters] = useState('');
  const [fuelCost, setFuelCost] = useState('');
  const [highlightFuelForm, setHighlightFuelForm] = useState(false);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === fuelVehicleId) ?? vehicles[0],
    [vehicles, fuelVehicleId]
  );

  useEffect(() => {
    if (!fuelVehicleId && vehicles.length > 0) {
      setFuelVehicleId(vehicles[0].id);
      setFuelMileage(String(vehicles[0].totalMileage ?? ''));
    }
  }, [vehicles, fuelVehicleId]);

  const dayDispatches = useMemo(() => {
    return dispatches
      .filter((d) => d.date === targetDate)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [dispatches, targetDate]);

  // 當帶有 highlight 參數且該筆派車單已渲染時，自動平滑捲動至畫面中央
  const hasHighlightedDispatch = useMemo(
    () =>
      Boolean(highlightedId && dayDispatches.some((d) => d.id === highlightedId)),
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
    setFuelVehicleId(vid);
    const v = vehicles.find((x) => x.id === vid);
    if (v) {
      setFuelMileage(String(v.totalMileage ?? ''));
    }
  };

  const handleQuickFuelFromDispatch = (vid: string) => {
    const v = vehicles.find((x) => x.id === vid);
    if (v) {
      setFuelVehicleId(v.id);
      setFuelMileage(String(v.totalMileage ?? ''));
    }
    setHighlightFuelForm(true);
    setTimeout(() => setHighlightFuelForm(false), 1800);

    fuelSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
    setTimeout(() => {
      fuelLitersInputRef.current?.focus();
    }, 350);

    if (v) {
      toast.info(`已帶入車輛 ${v.plate}，請填寫加油公升數與費用`);
    }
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
    if (!selectedVehicle) {
      toast.error('請選擇車輛');
      return;
    }

    const costNum = Number(fuelCost);
    const milNum = Number(fuelMileage);

    if (!targetDate) {
      toast.error('請填寫日期');
      return;
    }
    if (!costNum || costNum <= 0) {
      toast.error('請填寫正確的費用！');
      return;
    }
    if (!fuelLiters) {
      toast.error('請填寫公升數！');
      return;
    }

    // 原系統防呆：檢查當日是否有該車輛派車紀錄
    const hasDispatch = dispatches.some(
      (d) => d.vehicleId === selectedVehicle.id && d.date === targetDate
    );
    if (!hasDispatch) {
      toast.error('警告：該車輛在選取的日期無派車紀錄，無法新增加油資料！');
      return;
    }

    await saveFuelLog(
      selectedVehicle.id,
      {
        id: Date.now().toString(),
        date: targetDate,
        cost: costNum,
        preMileage: milNum,
        type: selectedVehicle.fuelType || '柴油',
        liters: fuelLiters,
      },
      true
    );

    toast.success('加油紀錄已成功同步至車輛資料庫！');
    setFuelCost('');
    setFuelLiters('');
    setFuelMileage(
      String(Math.max(milNum, Number(selectedVehicle.totalMileage || 0)) || '')
    );
  };

  const totalDayHours = useMemo(
    () => dayDispatches.reduce((sum, d) => sum + (Number(d.hours) || 0), 0),
    [dayDispatches]
  );

  const departedCount = useMemo(
    () => dayDispatches.filter((d) => Boolean(d.departedAt)).length,
    [dayDispatches]
  );

  const arrivedCount = useMemo(
    () => dayDispatches.filter((d) => Boolean(d.arrivedAt)).length,
    [dayDispatches]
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
    <div className="mx-auto max-w-5xl space-y-6">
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

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-amber-700 active:scale-[0.99] cursor-pointer"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          列印派車單
        </button>
      </section>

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
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 print:text-black">
              FleetPulse 企業派車管理系統 — 共 {dayDispatches.length} 筆任務，已發車{' '}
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

        {dayDispatches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-14 text-center text-sm font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400 print:border-black print:text-black">
            當日無派車排程
          </div>
        ) : (
          <div className="space-y-4">
            {dayDispatches.map((d) => {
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
                      {/* 前方：司機快速操作區（發車 + 抵達目的地 + 加油登錄，不列印） */}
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

                        {/* 加油登錄按鈕 */}
                        <button
                          type="button"
                          onClick={() => handleQuickFuelFromDispatch(d.vehicleId)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 shadow-xs transition hover:bg-sky-600 hover:text-white active:scale-[0.98] dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-600 dark:hover:text-white cursor-pointer"
                          title={`為 ${veh?.plate || '此車輛'} 登錄加油紀錄`}
                        >
                          <Fuel
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>加油登錄</span>
                        </button>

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
                        ) : (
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

                        <div>
                          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                            目的地
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-base font-bold text-slate-900 dark:text-white">
                            <MapPin
                              className="h-4 w-4 text-orange-600 dark:text-orange-400 print:hidden"
                              aria-hidden="true"
                            />
                            {ven?.name || '未知'}
                          </span>
                          <span className="hidden text-xs font-medium print:mt-0.5 print:block">
                            發車時間：{departedDisplay || '________'}
                          </span>
                          <span className="hidden text-xs font-medium print:mt-0.5 print:block">
                            抵達時間：{arrivalDisplay || '________'}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-baseline justify-between border-t border-slate-100 pt-2 lg:w-20 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0 dark:border-slate-800">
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
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* 列印專屬簽核欄 */}
        <div className="print-only mt-10 hidden border-t border-black pt-6">
          <div className="grid grid-cols-3 gap-8 text-sm font-medium text-black">
            <div>調度承辦：___________________</div>
            <div>車隊主管：___________________</div>
            <div>核准簽章：___________________</div>
          </div>
        </div>
      </section>

      {/* 3. 司機快速登記加油區塊 (位於派車明細表下方，不列印) */}
      <section
        ref={fuelSectionRef}
        className={`no-print occ-panel relative overflow-hidden rounded-2xl p-5 transition-all duration-300 ${
          highlightFuelForm
            ? 'border-cyan-500 ring-4 ring-cyan-500/25 dark:border-cyan-400'
            : ''
        }`}
      >
        <div
          className="absolute inset-x-0 top-0 h-1 bg-sky-500"
          aria-hidden="true"
        />
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
              <Fuel className="h-4 w-4" aria-hidden="true" />
            </span>
            司機快速登記加油
          </h2>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            同步寫入車輛資料與最新里程
          </span>
        </div>

        <form
          onSubmit={handleQuickFuelSubmit}
          className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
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
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} ({v.brand})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="daily-fuel-date"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              加油日期（聯動明細）
            </label>
            <input
              id="daily-fuel-date"
              type="date"
              value={targetDate}
              onChange={(e) => handleDateSelect(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-sky-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-sky-300"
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
              htmlFor="daily-fuel-lit"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              公升數 (L)
            </label>
            <input
              ref={fuelLitersInputRef}
              id="daily-fuel-lit"
              type="number"
              step="any"
              value={fuelLiters}
              onChange={(e) => setFuelLiters(e.target.value)}
              placeholder="輸入公升數"
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="daily-fuel-cost"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              費用 (元)
            </label>
            <input
              id="daily-fuel-cost"
              type="number"
              value={fuelCost}
              onChange={(e) => setFuelCost(e.target.value)}
              placeholder="輸入金額"
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.99] cursor-pointer"
            >
              <Fuel className="h-4 w-4" aria-hidden="true" />
              送出加油紀錄
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
