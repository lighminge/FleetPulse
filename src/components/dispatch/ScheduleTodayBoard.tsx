import { useEffect, useMemo, useState } from 'react';
import {
  CalendarOff,
  Car,
  Clock,
  Lock,
  Plus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { MarqueeLabel } from '../ui/MarqueeLabel';
import { formatLocalDate, getDispatchLiveStatus } from '../../lib/dateUtils';
import { getVendorRegionLabel } from '../../lib/taiwanPostal';
import { getDispatchSplitCargo } from '../../lib/cargoUtils';
import {
  isVehicleDispatchable,
  isVehicleInMaintenance,
} from '../../lib/vehicleUtils';
import type {
  Dispatch,
  Driver,
  DriverLeave,
  Vehicle,
  Vendor,
} from '../../types/fleet';

interface ScheduleTodayBoardProps {
  activeDate: string;
  groupBy: 'vehicle' | 'driver';
  dispatches: Dispatch[];
  vehicles: Vehicle[];
  drivers: Driver[];
  vendors: Vendor[];
  filterVehicleId: string;
  filterDriverId: string;
  onEditDispatch: (d: Dispatch) => void;
  onDeleteDispatch: (d: Dispatch) => void;
  onQuickCreateForVehicle: (dateStr: string, vehicleId: string) => void;
  onQuickCreateForDriver: (dateStr: string, driverId: string) => void;
}

const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 17;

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

export function ScheduleTodayBoard({
  activeDate,
  groupBy,
  dispatches,
  vehicles,
  drivers,
  vendors,
  filterVehicleId,
  filterDriverId,
  onEditDispatch,
  onDeleteDispatch,
  onQuickCreateForVehicle,
  onQuickCreateForDriver,
}: ScheduleTodayBoardProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const boardData = useMemo(() => {
    const dayDispatches = dispatches
      .filter((d) => {
        if (d.date !== activeDate) return false;
        if (filterVehicleId && d.vehicleId !== filterVehicleId) return false;
        if (filterDriverId && d.driverId !== filterDriverId) return false;
        return true;
      })
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

    let startHour = DEFAULT_START_HOUR;
    let endHour = DEFAULT_END_HOUR;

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

    const todayStr = formatLocalDate(now);
    const isToday = activeDate === todayStr;
    const isFuture = activeDate > todayStr;
    const nowHour = now.getHours() + now.getMinutes() / 60;
    const nowPercent =
      isToday && nowHour >= startHour && nowHour <= endHour
        ? ((nowHour - startHour) / totalSpan) * 100
        : null;
    const nowLabel = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const visibleVehicles = filterVehicleId
      ? vehicles.filter((v) => v.id === filterVehicleId)
      : vehicles;
    const visibleDrivers = filterDriverId
      ? drivers.filter((d) => d.id === filterDriverId)
      : drivers;

    const mapTripsToBlocks = (trips: Dispatch[]) =>
      trips.map((d) => {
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
        return {
          dispatch: d,
          start: clampedStart,
          end: clampedEnd,
          leftPct,
          widthPct,
        };
      });

    const vehicleRows = visibleVehicles.map((v, idx) => {
      const trips = dayDispatches.filter((d) => d.vehicleId === v.id);
      const inMain = isVehicleInMaintenance(v);
      const isScrapped = v.isScrapped === '是';
      return {
        vehicle: v,
        code: `V${String(idx + 1).padStart(2, '0')}`,
        trips,
        tripBlocks: mapTripsToBlocks(trips),
        totalHours: trips.reduce((s, d) => s + (Number(d.hours) || 0), 0),
        inMain,
        isScrapped,
        dispatchable: isVehicleDispatchable(v),
      };
    });

    const driverRows = visibleDrivers.map((drv, idx) => {
      const trips = dayDispatches.filter((d) => d.driverId === drv.id);
      const leaves = (drv.leaveLogs || []).filter((l) => l.date === activeDate);
      const isOnLeave = leaves.length > 0;
      const isFullDayLeave = leaves.some(
        (l) => !l.period || l.period === '全天'
      );
      const leaveSegments = leaves.map((lv) => {
        const resolved = resolveLeaveHourSpan(lv, startHour, endHour);
        const clampedStart = Math.max(
          startHour,
          Math.min(endHour, resolved.start)
        );
        const clampedEnd = Math.max(
          clampedStart,
          Math.min(endHour, resolved.end)
        );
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

      return {
        driver: drv,
        code: `D${String(idx + 1).padStart(2, '0')}`,
        trips,
        tripBlocks: mapTripsToBlocks(trips),
        totalHours: trips.reduce((s, d) => s + (Number(d.hours) || 0), 0),
        leaves,
        isOnLeave,
        isFullDayLeave,
        leaveSegments,
      };
    });

    const totalHours = dayDispatches.reduce(
      (s, d) => s + (Number(d.hours) || 0),
      0
    );

    return {
      dayDispatches,
      startHour,
      endHour,
      startLabel: formatHourTick(startHour),
      endLabel: formatHourTick(endHour),
      totalSpan,
      ticks,
      isToday,
      isFuture,
      nowPercent,
      nowLabel,
      vehicleRows,
      driverRows,
      totalHours,
    };
  }, [
    activeDate,
    dispatches,
    vehicles,
    drivers,
    filterVehicleId,
    filterDriverId,
    now,
  ]);

  const renderTripBlock = (
    blk: {
      dispatch: Dispatch;
      leftPct: number;
      widthPct: number;
    },
    mode: 'vehicle' | 'driver'
  ) => {
    const d = blk.dispatch;
    const drvName =
      drivers.find((x) => x.id === d.driverId)?.name || '未知司機';
    const vehPlate =
      vehicles.find((x) => x.id === d.vehicleId)?.plate || '未知車輛';
    const venObj = vendors.find((x) => x.id === d.vendorId);
    const venName = venObj?.name || '未知廠商';
    const regionLabel = getVendorRegionLabel(venObj);
    const rightLabel = mode === 'vehicle' ? drvName : vehPlate;
    const split = getDispatchSplitCargo(d);
    const liveStatus = getDispatchLiveStatus(d.date, d.startTime, d.endTime, now);

    let blockStyle =
      'border-slate-500/80 border-l-[3px] border-l-slate-400 bg-slate-900/92 shadow-sm';
    let dotStyle = 'bg-slate-400';
    let statusLabel = '已結束';
    let statusPillClass = 'bg-slate-700 text-slate-100';

    if (d.returnedToFactoryAt) {
      blockStyle =
        'border-lime-400 border-l-[3px] border-l-lime-300 bg-lime-950/92 shadow-sm ring-1 ring-lime-400/40';
      dotStyle = 'bg-lime-300';
      statusLabel = '已完成';
      statusPillClass = 'bg-lime-400 text-slate-950';
    } else if (d.arrivedAt) {
      blockStyle =
        'border-cyan-400/85 border-l-[3px] border-l-cyan-300 bg-cyan-950/92 shadow-sm';
      dotStyle = 'bg-cyan-300';
      statusLabel = '已抵達';
      statusPillClass = 'bg-cyan-400 text-slate-950';
    } else if (d.departedAt) {
      blockStyle =
        'border-blue-400 border-l-[3px] border-l-blue-300 bg-blue-950/95 shadow-sm ring-1 ring-blue-400/40';
      dotStyle = 'occ-beacon bg-blue-300';
      statusLabel = '已發車';
      statusPillClass = 'bg-blue-400 text-slate-950';
    } else if (boardData.isFuture) {
      blockStyle =
        'border-indigo-400/85 border-l-[3px] border-l-indigo-300 bg-indigo-950/92 shadow-sm';
      dotStyle = 'bg-indigo-300';
      statusLabel = '預排';
      statusPillClass = 'bg-indigo-400 text-slate-950';
    } else if (liveStatus === 'active') {
      blockStyle =
        'border-emerald-400/90 border-l-[3px] border-l-emerald-300 bg-emerald-950/92 shadow-sm';
      dotStyle = 'occ-beacon bg-emerald-300';
      statusLabel = '行駛中';
      statusPillClass = 'bg-emerald-400 text-slate-950';
    } else if (liveStatus === 'upcoming') {
      blockStyle =
        'border-amber-400/85 border-l-[3px] border-l-amber-300 bg-amber-950/92 shadow-sm';
      dotStyle = 'bg-amber-300';
      statusLabel = '即將發車';
      statusPillClass = 'bg-amber-400 text-slate-950';
    }

    const line1Key = `${venName}(${regionLabel})-${rightLabel}`;
    const line2Text = `${d.startTime} - ${d.endTime} (${d.hours}h)`;
    const cargoKey = `${split.mode}:${split.outboundText}|${split.returnText}`;

    return (
      <div
        key={d.id}
        role="button"
        tabIndex={0}
        onClick={() => onEditDispatch(d)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onEditDispatch(d);
          }
        }}
        style={{
          left: `calc(${blk.leftPct}% + 2px)`,
          width: `calc(${blk.widthPct}% - 4px)`,
        }}
        title={`${d.startTime}-${d.endTime}｜${venName}${regionLabel ? `(${regionLabel})` : ''}｜${mode === 'vehicle' ? `司機 ${drvName}` : `車牌 ${vehPlate}`}｜狀態：${statusLabel}${split.hasOutbound ? `｜送出：${split.outboundText}` : ''}${split.hasReturn ? `｜回廠：${split.returnText}` : ''}（點擊修改排程）`}
        className={`occ-mimic-block group absolute inset-y-1.5 z-10 flex flex-col justify-center overflow-hidden rounded-lg border px-2 text-left transition hover:z-20 hover:brightness-115 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-cyan-300 cursor-pointer ${
          split.hasAny ? 'pt-1 pb-5' : 'pt-1 pb-4.5'
        } ${blockStyle}`}
      >
        <div className="flex w-full min-w-0 flex-col justify-center gap-0.5 pr-4 leading-tight">
          <div className="flex w-full min-w-0 items-center gap-1 text-[11px]">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotStyle}`}
              aria-hidden="true"
            />
            <MarqueeLabel measureKey={line1Key}>
              <span className="font-extrabold text-white">{venName}</span>
              {regionLabel && (
                <span className="font-semibold text-sky-300">
                  ({regionLabel})
                </span>
              )}
              <span className="text-slate-400">-</span>
              <span className="font-bold text-amber-300">{rightLabel}</span>
            </MarqueeLabel>
          </div>
          <div className="font-mono-num flex w-full min-w-0 items-center text-[10px] font-semibold">
            <MarqueeLabel measureKey={line2Text}>
              <span className="text-emerald-300">
                {d.startTime} - {d.endTime}
              </span>
              <span className="text-slate-300"> · {d.hours}h</span>
            </MarqueeLabel>
          </div>
          {split.hasAny && (
            <div className="flex w-full min-w-0 items-center text-[10px]">
              <MarqueeLabel measureKey={cargoKey}>
                {split.mode === 'both' ? (
                  <>
                    <span className="font-extrabold text-orange-300">送:</span>
                    <span className="font-semibold text-orange-200">
                      {split.outboundText}
                    </span>
                    <span className="mx-1 text-slate-400">｜</span>
                    <span className="font-extrabold text-pink-300">回:</span>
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

        {/* 右上角快速刪除鈕（已回廠時點選會觸發鎖定警示） */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDeleteDispatch(d);
          }}
          aria-label={
            d.returnedToFactoryAt ? '此派車單已回廠不可刪除' : '刪除此排程'
          }
          className="absolute top-1 right-1 rounded-full bg-black/35 p-0.5 text-white opacity-100 transition hover:bg-rose-600 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
        >
          {d.returnedToFactoryAt ? (
            <Lock className="h-2.5 w-2.5 text-lime-300" />
          ) : (
            <X className="h-2.5 w-2.5" />
          )}
        </button>

        {/* 底部狀態與送出／回廠標記 */}
        <div className="pointer-events-none absolute right-1.5 bottom-0.5 left-1.5 flex items-center justify-between gap-1 overflow-hidden">
          <span className="flex items-center gap-1">
            {split.hasOutbound && (
              <span className="inline-flex items-center rounded bg-orange-400 px-1 py-px text-[9px] leading-tight font-extrabold text-slate-950">
                送出
              </span>
            )}
            {split.hasReturn && (
              <span className="inline-flex items-center rounded bg-pink-500 px-1 py-px text-[9px] leading-tight font-extrabold text-white">
                回廠
              </span>
            )}
          </span>
          <span
            className={`font-mono-num shrink-0 rounded px-1 py-px text-[9px] leading-tight font-black ${statusPillClass}`}
          >
            {statusLabel}
          </span>
        </div>
      </div>
    );
  };

  const rowsEmpty =
    groupBy === 'vehicle'
      ? boardData.vehicleRows.length === 0
      : boardData.driverRows.length === 0;

  return (
    <div className="space-y-3 p-3 sm:p-5">
      {/* 當日排程即時摘要列 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-black text-white">
            <Clock className="h-3 w-3" aria-hidden="true" />
            可派時段 {boardData.startLabel} - {boardData.endLabel}
          </span>
          {boardData.isToday && (
            <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 text-[10px] font-extrabold text-rose-700 dark:text-rose-300">
              <span className="occ-beacon h-1.5 w-1.5 rounded-full bg-rose-500" />
              LIVE · {boardData.nowLabel}
            </span>
          )}
          <span className="font-bold text-slate-700 dark:text-slate-200">
            當日共{' '}
            <strong className="font-mono-num text-blue-700 dark:text-cyan-300">
              {boardData.dayDispatches.length}
            </strong>{' '}
            筆派車（預計 {boardData.totalHours.toFixed(1)}h）
          </span>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          點選既有派車方塊可直接修改；點擊左側「＋排程」可快速為該
          {groupBy === 'vehicle' ? '車輛' : '司機'}登記當日新排程
        </span>
      </div>

      {rowsEmpty ? (
        <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-sm font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400">
          {groupBy === 'vehicle'
            ? '目前無符合條件的車輛資料'
            : '目前無符合條件的司機資料'}
        </div>
      ) : (
        <div className="overflow-x-auto pb-1 custom-scrollbar">
          <div className="min-w-[780px] space-y-2">
            {/* 時間刻度軸 + 即時時間標記 */}
            <div className="flex items-end gap-3 border-b border-slate-200 pb-2 dark:border-slate-800">
              <div className="flex w-48 shrink-0 items-center gap-1.5 px-2 text-xs font-extrabold text-slate-600 dark:text-slate-300">
                {groupBy === 'vehicle' ? (
                  <>
                    <Car className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    <span>車輛編組／當日狀態</span>
                  </>
                ) : (
                  <>
                    <Users className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                    <span>司機姓名／當日狀態</span>
                  </>
                )}
              </div>
              <div className="relative h-6 flex-1">
                {boardData.ticks.map((hour, idx) => {
                  const pct =
                    ((hour - boardData.startHour) / boardData.totalSpan) * 100;
                  const isFirst = idx === 0;
                  const isLast = idx === boardData.ticks.length - 1;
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
                {boardData.nowPercent !== null && (
                  <span
                    style={{ left: `${boardData.nowPercent}%` }}
                    className="font-mono-num absolute -top-0.5 z-30 -translate-x-1/2 rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm shadow-rose-500/40"
                  >
                    {boardData.nowLabel}
                  </span>
                )}
              </div>
            </div>

            {/* 依車輛顯示軌道列 */}
            {groupBy === 'vehicle' &&
              boardData.vehicleRows.map((row) => {
                const rowHasCargo = row.trips.some(
                  (t) => getDispatchSplitCargo(t).hasAny
                );
                const rowTone = row.inMain
                  ? 'border-amber-300 bg-amber-50/70 dark:border-amber-500/45 dark:bg-amber-950/25'
                  : row.isScrapped
                    ? 'border-slate-300 bg-slate-100/70 opacity-70 dark:border-slate-700 dark:bg-slate-900/50'
                    : row.trips.length > 0
                      ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/75'
                      : 'border-slate-200/80 bg-slate-50/60 dark:border-slate-800/80 dark:bg-slate-900/35';

                return (
                  <div
                    key={row.vehicle.id}
                    className={`flex items-stretch gap-3 rounded-xl border p-2 ${rowTone}`}
                  >
                    <div className="flex w-48 shrink-0 flex-col justify-between gap-1.5 rounded-lg px-2 py-1.5">
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`font-mono-num shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${
                                row.inMain
                                  ? 'bg-amber-600 text-white'
                                  : row.trips.length > 0
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-300 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {row.code}
                            </span>
                            <span className="font-mono-num truncate text-sm font-extrabold text-slate-900 dark:text-white">
                              {row.vehicle.plate}
                            </span>
                          </div>
                          {row.inMain ? (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                              <Wrench className="h-2.5 w-2.5" />
                              維修中
                            </span>
                          ) : row.isScrapped ? (
                            <span className="shrink-0 rounded bg-slate-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              報廢
                            </span>
                          ) : row.trips.length > 0 ? (
                            <span className="font-mono-num shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 dark:bg-blue-500/20 dark:text-blue-200">
                              {row.trips.length} 趟
                            </span>
                          ) : (
                            <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                              空檔
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {[row.vehicle.brand, row.vehicle.model]
                            .filter(Boolean)
                            .join(' ') || row.vehicle.type}
                          {row.trips.length > 0
                            ? ` · ${row.totalHours.toFixed(1)}h`
                            : ''}
                        </div>
                      </div>

                      {row.dispatchable && (
                        <button
                          type="button"
                          onClick={() =>
                            onQuickCreateForVehicle(activeDate, row.vehicle.id)
                          }
                          className="inline-flex w-fit items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 transition hover:bg-blue-600 hover:text-white dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-600 dark:hover:text-white cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          排程
                        </button>
                      )}
                    </div>

                    <div
                      className={`relative flex-1 overflow-hidden rounded-lg border border-slate-200/80 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/75 ${
                        rowHasCargo ? 'h-[110px]' : 'h-[86px]'
                      }`}
                    >
                      {boardData.ticks.map((hour, idx) => {
                        if (idx === 0 || idx === boardData.ticks.length - 1) {
                          return null;
                        }
                        const pct =
                          ((hour - boardData.startHour) / boardData.totalSpan) *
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

                      {boardData.nowPercent !== null && (
                        <span
                          style={{ left: `${boardData.nowPercent}%` }}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 z-30 w-0.5 bg-rose-500/90 shadow-sm shadow-rose-500/60"
                        />
                      )}

                      {row.inMain && row.trips.length === 0 && (
                        <div className="flex h-full items-center justify-center px-3">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-100/80 px-3 py-1 text-xs font-extrabold text-amber-900 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-200">
                            <Wrench className="h-3.5 w-3.5" />
                            留廠檢修中（禁止派車）
                          </span>
                        </div>
                      )}

                      {row.isScrapped && row.trips.length === 0 && (
                        <div className="flex h-full items-center justify-center px-3">
                          <span className="rounded-full border border-slate-300 bg-slate-200/80 px-3 py-1 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                            已報廢車輛（不可派車）
                          </span>
                        </div>
                      )}

                      {row.dispatchable && row.trips.length === 0 && (
                        <div className="flex h-full items-center justify-center px-3">
                          <button
                            type="button"
                            onClick={() =>
                              onQuickCreateForVehicle(
                                activeDate,
                                row.vehicle.id
                              )
                            }
                            className="rounded-full border border-dashed border-emerald-400/75 bg-emerald-50/75 px-3 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-300 cursor-pointer"
                          >
                            ＋ 當日 {boardData.startLabel} -{' '}
                            {boardData.endLabel} 空檔（點擊安排此車派車）
                          </button>
                        </div>
                      )}

                      {row.tripBlocks.map((blk) =>
                        renderTripBlock(blk, 'vehicle')
                      )}
                    </div>
                  </div>
                );
              })}

            {/* 依司機顯示軌道列 */}
            {groupBy === 'driver' &&
              boardData.driverRows.map((row) => {
                const rowHasCargo = row.trips.some(
                  (t) => getDispatchSplitCargo(t).hasAny
                );
                const rowTone = row.isOnLeave
                  ? 'border-rose-300 bg-rose-50/75 dark:border-rose-500/45 dark:bg-rose-950/25'
                  : row.trips.length > 0
                    ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/75'
                    : 'border-slate-200/80 bg-slate-50/60 dark:border-slate-800/80 dark:bg-slate-900/35';

                return (
                  <div
                    key={row.driver.id}
                    className={`flex items-stretch gap-3 rounded-xl border p-2 ${rowTone}`}
                  >
                    <div className="flex w-48 shrink-0 flex-col justify-between gap-1.5 rounded-lg px-2 py-1.5">
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`font-mono-num shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${
                                row.isOnLeave
                                  ? 'bg-rose-600 text-white'
                                  : row.trips.length > 0
                                    ? 'bg-teal-600 text-white'
                                    : 'bg-slate-300 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {row.code}
                            </span>
                            <span className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                              {row.driver.name}
                            </span>
                          </div>
                          {row.isOnLeave ? (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                              <CalendarOff className="h-2.5 w-2.5" />
                              休假
                            </span>
                          ) : row.trips.length > 0 ? (
                            <span className="font-mono-num shrink-0 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800 dark:bg-teal-500/20 dark:text-teal-200">
                              {row.trips.length} 趟
                            </span>
                          ) : (
                            <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                              空檔
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {row.isOnLeave
                            ? row.leaves
                                .map((l) => `${l.leaveType}·${l.period}`)
                                .join('、')
                            : row.trips.length > 0
                              ? `${row.driver.department || '值勤'} · ${row.totalHours.toFixed(1)}h`
                              : row.driver.department || '可安排派車'}
                        </div>
                      </div>

                      {!row.isOnLeave && (
                        <button
                          type="button"
                          onClick={() =>
                            onQuickCreateForDriver(activeDate, row.driver.id)
                          }
                          className="inline-flex w-fit items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-700 transition hover:bg-teal-600 hover:text-white dark:border-teal-500/40 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          排程
                        </button>
                      )}
                    </div>

                    <div
                      className={`relative flex-1 overflow-hidden rounded-lg border border-slate-200/80 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/75 ${
                        rowHasCargo ? 'h-[110px]' : 'h-[86px]'
                      }`}
                    >
                      {boardData.ticks.map((hour, idx) => {
                        if (idx === 0 || idx === boardData.ticks.length - 1) {
                          return null;
                        }
                        const pct =
                          ((hour - boardData.startHour) / boardData.totalSpan) *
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

                      {boardData.nowPercent !== null && (
                        <span
                          style={{ left: `${boardData.nowPercent}%` }}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 z-30 w-0.5 bg-rose-500/90 shadow-sm shadow-rose-500/60"
                        />
                      )}

                      {row.leaveSegments.map((seg) => (
                        <div
                          key={seg.leave.id}
                          style={{
                            left: `${seg.leftPct}%`,
                            width: `${seg.widthPct}%`,
                            backgroundImage:
                              'repeating-linear-gradient(-45deg, rgba(244,63,94,0.14), rgba(244,63,94,0.14) 8px, rgba(244,63,94,0.04) 8px, rgba(244,63,94,0.04) 16px)',
                          }}
                          className="absolute inset-y-1 z-[1] flex items-center justify-center overflow-hidden rounded-md border-2 border-dashed border-rose-400/90 bg-rose-100/80 px-2.5 text-rose-900 dark:border-rose-500/80 dark:bg-rose-950/65 dark:text-rose-100"
                        >
                          <div className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold">
                            <CalendarOff className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                            <span className="truncate">
                              休假中｜{seg.leave.leaveType}（{seg.periodLabel}
                              {seg.leave.hours ? ` · ${seg.leave.hours}h` : ''}）
                              {seg.leave.deputy
                                ? ` · 代理：${seg.leave.deputy}`
                                : ''}
                            </span>
                          </div>
                        </div>
                      ))}

                      {row.trips.length === 0 && !row.isOnLeave && (
                        <div className="flex h-full items-center justify-center px-3">
                          <button
                            type="button"
                            onClick={() =>
                              onQuickCreateForDriver(activeDate, row.driver.id)
                            }
                            className="rounded-full border border-dashed border-emerald-400/75 bg-emerald-50/75 px-3 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-300 cursor-pointer"
                          >
                            ＋ 當日 {boardData.startLabel} -{' '}
                            {boardData.endLabel} 空檔（點擊安排此司機派車）
                          </button>
                        </div>
                      )}

                      {row.tripBlocks.map((blk) =>
                        renderTripBlock(blk, 'driver')
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
