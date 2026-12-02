import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  Clock,
  Edit3,
  Filter,
  MapPinCheck,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import {
  calculateDispatchHours,
  formatClockString,
  getCurrentMonthString,
  getNextHourString,
  getTodayString,
  hasDispatchConflict,
  HOUR_OPTIONS,
} from '../lib/dateUtils';
import { getWeekdayInfoFromDateStr } from '../lib/lunar';
import type { Dispatch } from '../types/fleet';

const PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100] as const;

function toDateTimeLocalValue(arrivedAt?: string): string {
  if (!arrivedAt) return '';
  const trimmed = arrivedAt.trim();
  if (/^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed.replace(' ', 'T');
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 16);
  }
  return '';
}

function fromDateTimeLocalValue(val: string): string {
  if (!val) return '';
  return val.replace('T', ' ').slice(0, 16);
}

function getMonthDateRange(): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const firstDay = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const lastDayNum = new Date(y, m + 1, 0).getDate();
  const lastDay = `${y}-${String(m + 1).padStart(2, '0')}-${String(
    lastDayNum
  ).padStart(2, '0')}`;
  return { start: firstDay, end: lastDay };
}

export function DispatchManagementPage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const drivers = useFleetStore((s) => s.drivers);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);
  const saveDispatch = useFleetStore((s) => s.saveDispatch);
  const deleteDispatch = useFleetStore((s) => s.deleteDispatch);

  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();

  // 日期區間與額外篩選
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterVehicleId, setFilterVehicleId] = useState('');
  const [filterDriverId, setFilterDriverId] = useState('');
  const [filterArrival, setFilterArrival] = useState<'all' | 'arrived' | 'pending'>('all');

  // 分頁狀態（10 的倍數下拉）
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // 編輯彈窗狀態
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [editingDispatch, setEditingDispatch] = useState<Dispatch | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editDriverId, setEditDriverId] = useState('');
  const [editVehicleId, setEditVehicleId] = useState('');
  const [editVendorId, setEditVendorId] = useState('');
  const [editStartHour, setEditStartHour] = useState('09');
  const [editEndHour, setEditEndHour] = useState('10');
  const [editArrivedLocal, setEditArrivedLocal] = useState('');

  // 刪除確認
  const [deleteTarget, setDeleteTarget] = useState<Dispatch | null>(null);

  useEffect(() => {
    const dialog = modalRef.current;
    if (!dialog) return;
    if (modalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!modalOpen && dialog.open) {
      dialog.close();
    }
  }, [modalOpen]);

  useEffect(() => {
    const dialog = modalRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      setModalOpen(false);
    };
    dialog.addEventListener('close', handleClose);

    let removePointerListeners: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close('');
        }
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      removePointerListeners = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      removePointerListeners?.();
    };
  }, []);

  const isInvalidDateRange = Boolean(
    startDate && endDate && startDate > endDate
  );

  // 篩選與排序（日期新到舊，同日依開始時間舊到新）
  const filteredDispatches = useMemo(() => {
    if (isInvalidDateRange) return [];

    return dispatches
      .filter((d) => {
        if (startDate && d.date < startDate) return false;
        if (endDate && d.date > endDate) return false;
        if (filterVehicleId && d.vehicleId !== filterVehicleId) return false;
        if (filterDriverId && d.driverId !== filterDriverId) return false;
        if (filterArrival === 'arrived' && !d.arrivedAt) return false;
        if (filterArrival === 'pending' && d.arrivedAt) return false;
        return true;
      })
      .sort((a, b) => {
        const dateCmp = (b.date || '').localeCompare(a.date || '');
        if (dateCmp !== 0) return dateCmp;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
  }, [
    dispatches,
    startDate,
    endDate,
    filterVehicleId,
    filterDriverId,
    filterArrival,
    isInvalidDateRange,
  ]);

  const summary = useMemo(() => {
    let totalHours = 0;
    let arrivedCount = 0;
    for (const d of filteredDispatches) {
      totalHours += Number(d.hours) || 0;
      if (d.arrivedAt) arrivedCount++;
    }
    return {
      totalCount: filteredDispatches.length,
      totalHours,
      arrivedCount,
    };
  }, [filteredDispatches]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredDispatches.length / pageSize)
  );
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedDispatches = filteredDispatches.slice(
    startIdx,
    startIdx + pageSize
  );

  const editDurationHours = calculateDispatchHours(editStartHour, editEndHour);

  const liveConflict = useMemo(() => {
    if (!modalOpen || !editingDispatch || !editDate || !editVehicleId) {
      return false;
    }
    return hasDispatchConflict(dispatches, {
      date: editDate,
      vehicleId: editVehicleId,
      startHour: editStartHour,
      endHour: editEndHour,
      excludeId: editingDispatch.id,
    });
  }, [
    modalOpen,
    editingDispatch,
    dispatches,
    editDate,
    editVehicleId,
    editStartHour,
    editEndHour,
  ]);

  const openEditModal = (d: Dispatch) => {
    setEditingDispatch(d);
    setModalError(null);
    setEditDate(d.date || getTodayString());
    setEditDriverId(d.driverId || drivers[0]?.id || '');
    setEditVehicleId(d.vehicleId || vehicles[0]?.id || '');
    setEditVendorId(d.vendorId || vendors[0]?.id || '');
    setEditStartHour((d.startTime || '09:00').split(':')[0]);
    setEditEndHour((d.endTime || '10:00').split(':')[0]);
    setEditArrivedLocal(toDateTimeLocalValue(d.arrivedAt));
    setModalOpen(true);
  };

  const closeModal = () => {
    if (modalRef.current?.open) {
      modalRef.current.close();
    }
    setModalOpen(false);
    setModalError(null);
    setEditingDispatch(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDispatch) return;
    setModalError(null);

    if (editDurationHours <= 0) {
      setModalError('結束時間有誤，請重新確認起訖時段。');
      return;
    }
    if (!editDate || !editDriverId || !editVehicleId || !editVendorId) {
      setModalError('請完整填寫派車日期、司機、車輛與目的地廠商。');
      return;
    }

    const conflict = hasDispatchConflict(dispatches, {
      date: editDate,
      vehicleId: editVehicleId,
      startHour: editStartHour,
      endHour: editEndHour,
      excludeId: editingDispatch.id,
    });

    if (conflict) {
      setModalError('警告：該車輛在此時段已被預訂！請調整時間或更換車輛。');
      return;
    }

    const normalizedArrivedAt = fromDateTimeLocalValue(editArrivedLocal);

    const updated: Dispatch = {
      ...editingDispatch,
      date: editDate,
      driverId: editDriverId,
      vehicleId: editVehicleId,
      vendorId: editVendorId,
      startTime: `${editStartHour}:00`,
      endTime: `${editEndHour}:00`,
      hours: editDurationHours.toFixed(1),
      arrivedAt: normalizedArrivedAt,
    };

    closeModal();
    await saveDispatch(updated);
    toast.success('派車單內容已成功更新');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await deleteDispatch(target.id);
    toast.success('已成功刪除派車單');
  };

  const applyTodayRange = () => {
    const today = getTodayString();
    setStartDate(today);
    setEndDate(today);
    setCurrentPage(1);
  };

  const applyCurrentMonthRange = () => {
    const range = getMonthDateRange();
    setStartDate(range.start);
    setEndDate(range.end);
    setCurrentPage(1);
  };

  const clearAllFilters = () => {
    setStartDate('');
    setEndDate('');
    setFilterVehicleId('');
    setFilterDriverId('');
    setFilterArrival('all');
    setCurrentPage(1);
  };

  const hasAnyFilter = Boolean(
    startDate ||
      endDate ||
      filterVehicleId ||
      filterDriverId ||
      filterArrival !== 'all'
  );

  const inputClass =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="space-y-5">
      {/* 查詢條件與日期區間篩選區塊 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              派車單管理清單
            </h2>
            <span className="font-mono-num rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              共 {summary.totalCount} 筆
            </span>
          </div>

          {/* 快捷日期區間按鈕 */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={applyTodayRange}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              今日
            </button>
            <button
              type="button"
              onClick={applyCurrentMonthRange}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              本月（{getCurrentMonthString()}）
            </button>
            {hasAnyFilter && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                清除篩選
              </button>
            )}
          </div>
        </div>

        {/* 日期區間與多維篩選表單 */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="dm-start-date"
              className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              <CalendarRange className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
              開始日期
            </label>
            <input
              id="dm-start-date"
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setCurrentPage(1);
              }}
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="dm-end-date"
              className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              <CalendarRange className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
              結束日期
            </label>
            <input
              id="dm-end-date"
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setCurrentPage(1);
              }}
              className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="dm-filter-vehicle"
              className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              <Filter className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              篩選車輛
            </label>
            <select
              id="dm-filter-vehicle"
              value={filterVehicleId}
              onChange={(e) => {
                setFilterVehicleId(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">全部車輛</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} ({v.brand})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="dm-filter-driver"
              className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              <Filter className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              篩選司機
            </label>
            <select
              id="dm-filter-driver"
              value={filterDriverId}
              onChange={(e) => {
                setFilterDriverId(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">全部司機</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="dm-filter-arrival"
              className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              <MapPinCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              抵達狀態
            </label>
            <select
              id="dm-filter-arrival"
              value={filterArrival}
              onChange={(e) => {
                setFilterArrival(
                  e.target.value as 'all' | 'arrived' | 'pending'
                );
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="all">全部狀態</option>
              <option value="arrived">已抵達目的地</option>
              <option value="pending">尚未記錄抵達</option>
            </select>
          </div>
        </div>

        {isInvalidDateRange && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            開始日期不可大於結束日期，請重新調整查詢區間。
          </div>
        )}
      </section>

      {/* 統計摘要與分頁工具列 */}
      <section className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs lg:flex-row lg:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>
            查詢結果{' '}
            <strong className="font-mono-num text-sm text-violet-700 dark:text-violet-400">
              {summary.totalCount}
            </strong>{' '}
            筆
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>
            預計總時長{' '}
            <strong className="font-mono-num text-sm text-amber-600 dark:text-amber-400">
              {summary.totalHours.toFixed(1)}
            </strong>{' '}
            h
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>
            已抵達{' '}
            <strong className="font-mono-num text-sm text-emerald-600 dark:text-emerald-400">
              {summary.arrivedCount}
            </strong>{' '}
            / {summary.totalCount} 筆
          </span>
        </div>

        {/* 分頁控制（10 的倍數每頁筆數下拉 + 頁碼切換） */}
        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
          <div className="flex items-center gap-2 text-xs">
            <label
              htmlFor="dm-page-size"
              className="font-semibold text-slate-500 dark:text-slate-400"
            >
              每頁筆數：
            </label>
            <select
              id="dm-page-size"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size} 筆 / 頁
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage(1)}
              aria-label="第一頁"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            >
              <ChevronsLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              aria-label="上一頁"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono-num min-w-[64px] text-center font-bold text-slate-700 dark:text-slate-200">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              aria-label="下一頁"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage(totalPages)}
              aria-label="最後一頁"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 派車單清單表格 */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div
          tabIndex={0}
          role="region"
          aria-label="派車單管理清單表格"
          className="fleet-table-wrapper"
        >
          <table className="fleet-table fleet-table-responsive text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                <th className="w-36 px-4 py-3 whitespace-nowrap">操作</th>
                <th className="w-14 px-3 py-3 text-center whitespace-nowrap">
                  序號
                </th>
                <th className="px-4 py-3 whitespace-nowrap">派車日期</th>
                <th className="px-4 py-3 whitespace-nowrap">派車時段</th>
                <th className="px-4 py-3 whitespace-nowrap">司機姓名</th>
                <th className="px-4 py-3 whitespace-nowrap">使用車輛</th>
                <th className="px-4 py-3 whitespace-nowrap">目的地（廠商）</th>
                <th className="px-4 py-3 whitespace-nowrap">抵達目的地時間</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedDispatches.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    data-no-label="true"
                    className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {dispatches.length === 0
                      ? '目前尚無任何派車單資料'
                      : '該查詢條件下無符合的派車單'}
                  </td>
                </tr>
              ) : (
                pagedDispatches.map((d, idx) => {
                  const drv = drivers.find((x) => x.id === d.driverId);
                  const veh = vehicles.find((x) => x.id === d.vehicleId);
                  const ven = vendors.find((x) => x.id === d.vendorId);
                  const wk = getWeekdayInfoFromDateStr(d.date);

                  return (
                    <tr
                      key={d.id}
                      className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td
                        data-label="操作"
                        className="px-4 py-3 whitespace-nowrap"
                      >
                        <div className="flex items-center justify-end gap-1.5 sm:justify-start">
                          <button
                            type="button"
                            onClick={() => openEditModal(d)}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-xs font-bold text-violet-700 transition hover:bg-violet-600 hover:text-white dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-600 dark:hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            修改
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(d)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            刪除
                          </button>
                        </div>
                      </td>

                      <td
                        data-label="序號"
                        className="font-mono-num px-3 py-3 text-center font-semibold text-slate-400"
                      >
                        {startIdx + idx + 1}
                      </td>

                      <td
                        data-label="派車日期"
                        className="font-mono-num px-4 py-3 whitespace-nowrap"
                      >
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {d.date}
                        </span>
                        {wk.label && (
                          <span
                            className={`ml-1.5 rounded px-1.5 py-0.5 text-[11px] font-bold ${
                              wk.isWeekend
                                ? 'bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-400'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {wk.label}
                          </span>
                        )}
                      </td>

                      <td
                        data-label="派車時段"
                        className="font-mono-num px-4 py-3 whitespace-nowrap"
                      >
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {d.startTime} - {d.endTime}
                        </span>
                        <span className="ml-1.5 rounded-md bg-amber-50 px-1.5 py-0.5 text-xs font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                          {d.hours}h
                        </span>
                      </td>

                      <td
                        data-label="司機姓名"
                        className="px-4 py-3 whitespace-nowrap font-semibold text-teal-700 dark:text-teal-400"
                      >
                        {drv?.name || '未知司機'}
                      </td>

                      <td
                        data-label="使用車輛"
                        className="px-4 py-3 whitespace-nowrap"
                      >
                        <span className="font-mono-num font-bold text-sky-700 dark:text-sky-400">
                          {veh?.plate || '未知車輛'}
                        </span>
                        {veh?.brand && (
                          <span className="ml-1.5 text-xs text-slate-400">
                            ({veh.brand})
                          </span>
                        )}
                      </td>

                      <td
                        data-label="目的地（廠商）"
                        className="px-4 py-3 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200"
                      >
                        {ven?.name || '未知廠商'}
                      </td>

                      <td
                        data-label="抵達目的地時間"
                        className="px-4 py-3 whitespace-nowrap"
                      >
                        {d.arrivedAt ? (
                          <span className="font-mono-num inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <MapPinCheck
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            {d.arrivedAt}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            尚未記錄
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* 底部顯示筆數區間提示 */}
        {filteredDispatches.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
            <span className="font-mono-num">
              顯示第 {startIdx + 1} -{' '}
              {Math.min(startIdx + pageSize, filteredDispatches.length)} 筆，共{' '}
              {filteredDispatches.length} 筆派車單
            </span>
            <span className="font-mono-num">
              目前第 {safePage} 頁 / 共 {totalPages} 頁
            </span>
          </div>
        )}
      </section>

      {/* 修改派車單原生 Modal（含抵達目的地時間編輯） */}
      <dialog
        ref={modalRef}
        aria-labelledby={modalTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
              <Edit3 className="h-4 w-4" aria-hidden="true" />
            </span>
            <h1
              id={modalTitleId}
              className="text-base font-bold text-slate-900 sm:text-lg dark:text-white"
            >
              修改派車單內容
            </h1>
          </div>

          <button
            type="button"
            onClick={closeModal}
            aria-label="關閉派車單編輯視窗"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSaveEdit} className="space-y-4 p-5">
          {(modalError || liveConflict) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-3 text-sm font-semibold text-rose-800 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <span>
                {modalError ||
                  '警告：該車輛在此時段已被預訂！請調整時間或更換車輛。'}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="dm-edit-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                派車日期
              </label>
              <input
                id="dm-edit-date"
                type="date"
                autoFocus
                value={editDate}
                onChange={(e) => {
                  setModalError(null);
                  setEditDate(e.target.value);
                }}
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            <div>
              <label
                htmlFor="dm-edit-driver"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                選擇司機
              </label>
              <select
                id="dm-edit-driver"
                value={editDriverId}
                onChange={(e) => {
                  setModalError(null);
                  setEditDriverId(e.target.value);
                }}
                className={inputClass}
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
                htmlFor="dm-edit-vehicle"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                派車車輛
              </label>
              <select
                id="dm-edit-vehicle"
                value={editVehicleId}
                onChange={(e) => {
                  setModalError(null);
                  setEditVehicleId(e.target.value);
                }}
                className={`font-mono-num ${inputClass}`}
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
                htmlFor="dm-edit-vendor"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                目的地（廠商）
              </label>
              <select
                id="dm-edit-vendor"
                value={editVendorId}
                onChange={(e) => {
                  setModalError(null);
                  setEditVendorId(e.target.value);
                }}
                className={inputClass}
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="dm-edit-start"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                開始時間 (時)
              </label>
              <select
                id="dm-edit-start"
                value={editStartHour}
                onChange={(e) => {
                  setModalError(null);
                  setEditStartHour(e.target.value);
                  setEditEndHour(getNextHourString(e.target.value));
                }}
                className={`font-mono-num text-center font-bold ${inputClass}`}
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
                htmlFor="dm-edit-end"
                className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                <span>結束時間 (時)</span>
                <span className="font-mono-num text-violet-600 dark:text-violet-400">
                  排定時長：{editDurationHours.toFixed(1)} h
                </span>
              </label>
              <select
                id="dm-edit-end"
                value={editEndHour}
                onChange={(e) => {
                  setModalError(null);
                  setEditEndHour(e.target.value);
                }}
                className={`font-mono-num text-center font-bold ${inputClass}`}
              >
                {HOUR_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h}:00
                  </option>
                ))}
              </select>
            </div>

            {/* 抵達目的地時間欄位 */}
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="dm-edit-arrived"
                  className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                >
                  <MapPinCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  抵達目的地時間
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setEditArrivedLocal(
                        toDateTimeLocalValue(formatClockString(new Date()))
                      )
                    }
                    className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 cursor-pointer"
                  >
                    帶入現在時間
                  </button>
                  {editArrivedLocal && (
                    <button
                      type="button"
                      onClick={() => setEditArrivedLocal('')}
                      className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      清除時間
                    </button>
                  )}
                </div>
              </div>
              <input
                id="dm-edit-arrived"
                type="datetime-local"
                value={editArrivedLocal}
                onChange={(e) => setEditArrivedLocal(e.target.value)}
                className={`font-mono-num ${inputClass}`}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-violet-700 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              儲存修改
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除派車單"
        description={`您確定要刪除 ${deleteTarget?.date || ''}（${
          deleteTarget?.startTime || ''
        } - ${deleteTarget?.endTime || ''}）這筆派車單嗎？刪除後將無法復原。`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
