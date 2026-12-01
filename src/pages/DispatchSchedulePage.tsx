import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Filter,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import {
  calculateDispatchHours,
  EVENT_COLORS,
  getNextHourString,
  getTodayString,
  hasDispatchConflict,
  HOUR_OPTIONS,
  resolveDispatchAccent,
} from '../lib/dateUtils';
import type { Dispatch } from '../types/fleet';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function DispatchSchedulePage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const drivers = useFleetStore((s) => s.drivers);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);
  const saveDispatch = useFleetStore((s) => s.saveDispatch);
  const deleteDispatch = useFleetStore((s) => s.deleteDispatch);

  const formRef = useRef<HTMLDivElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [date, setDate] = useState(() => getTodayString());
  const [startHour, setStartHour] = useState('09');
  const [endHour, setEndHour] = useState('10');

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [filterVehicleId, setFilterVehicleId] = useState('');
  const [filterDriverId, setFilterDriverId] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  useEffect(() => {
    if (!driverId && drivers.length > 0) setDriverId(drivers[0].id);
  }, [drivers, driverId]);

  useEffect(() => {
    if (!vehicleId && vehicles.length > 0) setVehicleId(vehicles[0].id);
  }, [vehicles, vehicleId]);

  useEffect(() => {
    if (!vendorId && vendors.length > 0) setVendorId(vendors[0].id);
  }, [vendors, vendorId]);

  const durationHours = calculateDispatchHours(startHour, endHour);

  const handleStartHourChange = (nextStart: string) => {
    setStartHour(nextStart);
    setEndHour(getNextHourString(nextStart));
  };

  const resetForm = () => {
    setEditingId(null);
    setStartHour('09');
    setEndHour('10');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (durationHours <= 0) {
      toast.error('結束時間有誤！');
      return;
    }
    if (!driverId || !vehicleId || !vendorId || !date) {
      toast.error('請完整選擇司機、車輛、日期與廠商');
      return;
    }

    const conflict = hasDispatchConflict(dispatches, {
      date,
      vehicleId,
      startHour,
      endHour,
      excludeId: editingId,
    });

    if (conflict) {
      toast.error('警告：該車輛在此時段已被預訂！請調整時間或更換車輛。');
      return;
    }

    const isNew = !editingId;
    const existing = dispatches.find((d) => d.id === editingId);

    const payload: Dispatch = {
      id: isNew ? Date.now().toString() : editingId,
      driverId,
      vehicleId,
      date,
      startTime: `${startHour}:00`,
      endTime: `${endHour}:00`,
      hours: durationHours.toFixed(1),
      vendorId,
      color: isNew
        ? EVENT_COLORS[dispatches.length % EVENT_COLORS.length]
        : existing?.color || EVENT_COLORS[0],
    };

    await saveDispatch(payload);
    toast.success(isNew ? '已送出排程' : '已儲存修改');
    resetForm();
  };

  const handleEdit = (d: Dispatch) => {
    setEditingId(d.id);
    setDriverId(d.driverId);
    setVehicleId(d.vehicleId || '');
    setDate(d.date);
    setStartHour((d.startTime || '09:00').split(':')[0]);
    setEndHour((d.endTime || '10:00').split(':')[0]);
    setVendorId(d.vendorId);

    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    const id = deleteTargetId;
    setDeleteTargetId(null);
    await deleteDispatch(id);
    if (editingId === id) resetForm();
    toast.success('已成功刪除紀錄');
  };

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const todayStr = getTodayString();

  const calendarCells = useMemo(() => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay();

    const filteredDispatches = dispatches.filter((d) => {
      if (filterVehicleId && d.vehicleId !== filterVehicleId) return false;
      if (filterDriverId && d.driverId !== filterDriverId) return false;
      return true;
    });

    const cells: Array<{
      day: number | null;
      dateStr?: string;
      isToday?: boolean;
      isWeekend?: boolean;
      items?: Dispatch[];
    }> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(
        day
      ).padStart(2, '0')}`;
      const dayOfWeek = new Date(year, month, day).getDay();
      const items = filteredDispatches
        .filter((d) => d.date === dateStr)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

      cells.push({
        day,
        dateStr,
        isToday: dateStr === todayStr,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        items,
      });
    }

    return cells;
  }, [year, month, dispatches, todayStr, filterVehicleId, filterDriverId]);

  return (
    <div className="space-y-6">
      {/* 登記 / 修改派車表單 */}
      <section
        ref={formRef}
        className={`rounded-2xl border p-5 shadow-xs transition-colors ${
          editingId
            ? 'border-indigo-400 bg-indigo-50/50 dark:border-indigo-500/60 dark:bg-indigo-950/30'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-slate-800">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            {editingId ? (
              <>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  <Edit2 className="h-4 w-4" aria-hidden="true" />
                </span>
                修改派車排程
              </>
            ) : (
              <>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </span>
                登記派車
              </>
            )}
          </h2>
          <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <span>排定時長：</span>
            <span className="font-mono-num text-base font-bold text-indigo-600 dark:text-indigo-400">
              {durationHours.toFixed(1)}
            </span>
            <span>h</span>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 items-end gap-3.5 sm:grid-cols-2 lg:grid-cols-7"
        >
          <div>
            <label
              htmlFor="disp-driver"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              1. 選擇司機
            </label>
            <select
              id="disp-driver"
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="disp-vehicle"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              派車車輛
            </label>
            <select
              id="disp-vehicle"
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
              htmlFor="disp-date"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              2. 派車日期
            </label>
            <input
              id="disp-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="disp-start-h"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              開始時間 (時)
            </label>
            <select
              id="disp-start-h"
              value={startHour}
              onChange={(e) => handleStartHourChange(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-center text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {HOUR_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  {h}:00
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="disp-end-h"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              結束時間 (時)
            </label>
            <select
              id="disp-end-h"
              value={endHour}
              onChange={(e) => setEndHour(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-center text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {HOUR_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  {h}:00
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="disp-vendor"
              className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              3. 目的地 (廠商)
            </label>
            <select
              id="disp-vendor"
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="submit"
              className={`w-full rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-xs transition active:scale-[0.99] cursor-pointer ${
                editingId
                  ? 'bg-blue-600 hover:bg-blue-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {editingId ? '儲存修改' : '送出排程'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="w-full rounded-xl border border-slate-300 bg-white py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                取消修改
              </button>
            )}
          </div>
        </form>
      </section>

      {/* 互動月曆區塊 */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentMonth(new Date(year, month - 1, 1))}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              aria-label="上一個月"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <h2 className="font-mono-num min-w-[130px] text-center text-lg font-bold tracking-wide text-slate-900 dark:text-white">
              {year} 年 {month + 1} 月
            </h2>
            <button
              type="button"
              onClick={() => setCurrentMonth(new Date(year, month + 1, 1))}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              aria-label="下一個月"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
              }}
              className="ml-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
            >
              本月
            </button>
          </div>

          {/* 檢視篩選器 */}
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <select
              aria-label="篩選車輛"
              value={filterVehicleId}
              onChange={(e) => setFilterVehicleId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">全部車輛</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate}
                </option>
              ))}
            </select>
            <select
              aria-label="篩選司機"
              value={filterDriverId}
              onChange={(e) => setFilterDriverId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">全部司機</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            {(filterVehicleId || filterDriverId) && (
              <button
                type="button"
                onClick={() => {
                  setFilterVehicleId('');
                  setFilterDriverId('');
                }}
                className="rounded-lg bg-slate-200/80 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
              >
                清除
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto p-3 sm:p-5 custom-scrollbar">
          <div className="min-w-[760px]">
            <div className="mb-2.5 grid grid-cols-7 gap-2 text-center text-xs font-bold">
              {WEEKDAYS.map((label, idx) => (
                <div
                  key={label}
                  className={`py-1 ${
                    idx === 0 || idx === 6
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  週{label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {calendarCells.map((cell, idx) => {
                if (cell.day === null) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[124px] rounded-xl bg-slate-50/70 dark:bg-slate-950/40"
                    />
                  );
                }

                return (
                  <div
                    key={cell.dateStr}
                    onClick={() => {
                      if (cell.dateStr && !editingId) setDate(cell.dateStr);
                    }}
                    className={`flex min-h-[124px] flex-col rounded-xl border p-2 transition ${
                      cell.isToday
                        ? 'border-blue-500/60 bg-blue-50/40 ring-1 ring-blue-500/20 dark:border-blue-500/50 dark:bg-blue-950/25'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className={`font-mono-num flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                          cell.isToday
                            ? 'bg-blue-600 text-white'
                            : cell.isWeekend
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {cell.items && cell.items.length > 0 && (
                        <span className="font-mono-num text-[10px] font-semibold text-slate-400">
                          {cell.items.length} 筆
                        </span>
                      )}
                    </div>

                    <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                      {(cell.items || []).map((d) => {
                        const drv =
                          drivers.find((x) => x.id === d.driverId)?.name ||
                          '未知';
                        const veh =
                          vehicles.find((x) => x.id === d.vehicleId)?.plate ||
                          '未知車輛';
                        const ven =
                          vendors.find((x) => x.id === d.vendorId)?.name ||
                          '未知';
                        const isEditingThis = editingId === d.id;
                        const accent = resolveDispatchAccent(d.color);

                        return (
                          <div
                            key={d.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEdit(d);
                            }}
                            className={`group relative cursor-pointer rounded-lg p-1.5 text-left transition select-none ${accent.chip} ${
                              isEditingThis
                                ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-900'
                                : 'opacity-95 hover:opacity-100'
                            }`}
                          >
                            <div className="font-mono-num truncate pr-4 text-[11px] font-bold leading-tight">
                              {d.startTime} - {d.endTime}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] leading-tight">
                              {drv}{' '}
                              <span className="font-mono-num font-semibold text-amber-200">
                                ({d.hours}h)
                              </span>
                            </div>
                            <div className="font-mono-num truncate text-[10px] text-sky-100 leading-tight">
                              {veh}
                            </div>
                            <div className="truncate text-[10px] opacity-80 leading-tight">
                              {ven}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteTargetId(d.id);
                              }}
                              aria-label="刪除此排程"
                              className="absolute top-1 right-1 rounded-full bg-black/30 p-0.5 text-white opacity-100 transition hover:bg-rose-600 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        title="確認刪除派車排程"
        description="您確定要移除這筆派車排程嗎？刪除後將無法復原。"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
}
