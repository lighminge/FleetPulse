import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  Fuel,
  Home,
  MapPinCheck,
  Navigation,
  Package,
  RotateCcw,
  Save,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DualCargoEditor } from '../components/dispatch/DualCargoEditor';
import { WeatherIcon } from '../components/ui/WeatherBadge';
import {
  formatHourKey,
  getDispatchCoveredHours,
  getWeatherToneClass,
} from '../lib/weatherService';
import {
  buildSyncedDispatchCargo,
  createEmptyDraft,
  getAvailableVendorReturnsForDispatch,
  initDualCargoEditorValue,
  type DualCargoEditorValue,
} from '../lib/dispatchCargoSync';
import { getOutsourcedReturnItems } from '../lib/cargoUtils';
import {
  calculateActualDuration,
  calculateDispatchHours,
  formatClockString,
  getCurrentMonthString,
  getNextHourString,
  getTodayString,
  hasDispatchConflict,
  HOUR_OPTIONS,
} from '../lib/dateUtils';
import { getWeekdayInfoFromDateStr } from '../lib/lunar';
import { getDispatchSplitCargo } from '../lib/cargoUtils';
import { isVehicleInMaintenance } from '../lib/vehicleUtils';
import type { Dispatch } from '../types/fleet';

const PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100] as const;
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) =>
  String(i + 1).padStart(2, '0')
);
const HOUR_12_OPTIONS = [
  '12',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
] as const;
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) =>
  String(i).padStart(2, '0')
);

interface ArrivalParts {
  year: string;
  month: string;
  day: string;
  period: '' | 'AM' | 'PM';
  hour12: string;
  minute: string;
}

const EMPTY_ARRIVAL_PARTS: ArrivalParts = {
  year: '',
  month: '',
  day: '',
  period: '',
  hour12: '',
  minute: '',
};

function parseArrivalParts(arrivedAt?: string): ArrivalParts {
  if (!arrivedAt) return { ...EMPTY_ARRIVAL_PARTS };
  const match = arrivedAt
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[\sT](\d{2}):(\d{2})/);
  if (!match) return { ...EMPTY_ARRIVAL_PARTS };

  const [, year, month, day, h24Str, minute] = match;
  const h24 = parseInt(h24Str, 10);
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12Num = h24 % 12 === 0 ? 12 : h24 % 12;
  const hour12 = String(h12Num).padStart(2, '0');

  return { year, month, day, period, hour12, minute };
}

function createFuelLogId(): string {
  return Date.now().toString();
}

function buildArrivalString(parts: ArrivalParts): string | null {
  const { year, month, day, period, hour12, minute } = parts;
  const filledCount = [year, month, day, period, hour12, minute].filter(
    Boolean
  ).length;
  if (filledCount === 0) return '';
  if (filledCount < 6) return null;

  const h12 = parseInt(hour12, 10);
  let h24 = h12;
  if (period === 'AM') {
    h24 = h12 === 12 ? 0 : h12;
  } else {
    h24 = h12 === 12 ? 12 : h12 + 12;
  }
  const h24Str = String(h24).padStart(2, '0');
  return `${year}-${month}-${day} ${h24Str}:${minute}`;
}

function getDaysInMonth(yearStr: string, monthStr: string): number {
  const y = parseInt(yearStr, 10);
  const m = parseInt(monthStr, 10);
  if (!y || !m) return 31;
  return new Date(y, m, 0).getDate();
}

function openNativeDatePicker(e: React.MouseEvent<HTMLInputElement>): void {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    // 部分瀏覽器在非手勢上下文可能不支援 showPicker，靜默略過
  }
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
  const materials = useFleetStore((s) => s.materials);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const dailyWeatherRecords = useFleetStore((s) => s.dailyWeatherRecords);
  const saveDispatch = useFleetStore((s) => s.saveDispatch);
  const deleteDispatch = useFleetStore((s) => s.deleteDispatch);
  const saveOutsourcedReturn = useFleetStore((s) => s.saveOutsourcedReturn);
  const deleteOutsourcedReturn = useFleetStore((s) => s.deleteOutsourcedReturn);
  const saveFuelLog = useFleetStore((s) => s.saveFuelLog);

  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();
  const fuelModalRef = useRef<HTMLDialogElement>(null);
  const fuelModalTitleId = useId();
  const fuelLitersInputRef = useRef<HTMLInputElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialEditDispatch = useMemo(() => {
    const editId = searchParams.get('edit');
    if (!editId) return null;
    return dispatches.find((d) => d.id === editId) ?? null;
  }, [searchParams, dispatches]);

  // 日期區間與額外篩選
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterVehicleId, setFilterVehicleId] = useState('');
  const [filterDriverId, setFilterDriverId] = useState('');
  const [filterArrival, setFilterArrival] = useState<
    'all' | 'arrived' | 'pending'
  >('all');

  // 分頁狀態（10 的倍數下拉）
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // 編輯彈窗狀態（支援從單日派車單帶入 ?edit=<id> 直接開啟修改視窗）
  const [modalOpen, setModalOpen] = useState(() =>
    Boolean(initialEditDispatch)
  );
  const [modalError, setModalError] = useState<string | null>(null);
  const [editingDispatch, setEditingDispatch] = useState<Dispatch | null>(
    () => initialEditDispatch
  );
  const [editDate, setEditDate] = useState(
    () => initialEditDispatch?.date || ''
  );
  const [editDriverId, setEditDriverId] = useState(
    () => initialEditDispatch?.driverId || ''
  );
  const [editVehicleId, setEditVehicleId] = useState(
    () => initialEditDispatch?.vehicleId || ''
  );
  const [editVendorId, setEditVendorId] = useState(
    () => initialEditDispatch?.vendorId || ''
  );
  const [editStartHour, setEditStartHour] = useState(() =>
    (initialEditDispatch?.startTime || '09:00').split(':')[0]
  );
  const [editEndHour, setEditEndHour] = useState(() =>
    (initialEditDispatch?.endTime || '10:00').split(':')[0]
  );
  const [departureParts, setDepartureParts] = useState<ArrivalParts>(() =>
    parseArrivalParts(initialEditDispatch?.departedAt)
  );
  const [arrivalParts, setArrivalParts] = useState<ArrivalParts>(() =>
    parseArrivalParts(initialEditDispatch?.arrivedAt)
  );
  const [returnFactoryParts, setReturnFactoryParts] = useState<ArrivalParts>(
    () => parseArrivalParts(initialEditDispatch?.returnedToFactoryAt)
  );
  const [editModalTab, setEditModalTab] = useState<'basic' | 'time' | 'cargo'>(
    'basic'
  );
  const [editCargoValue, setEditCargoValue] = useState<DualCargoEditorValue>(
    () =>
      initialEditDispatch
        ? initDualCargoEditorValue(initialEditDispatch, outsourcedReturns)
        : {
            outboundItems: [],
            selectedExternalReturnIds: [],
            manualReturnItems: [],
            draftOutbound: createEmptyDraft('塑膠箱'),
            draftReturn: createEmptyDraft('鐵桶'),
          }
  );

  const editCargoBadgeCounts = useMemo(() => {
    const availableExt = getAvailableVendorReturnsForDispatch(
      editVendorId,
      editingDispatch?.id || null,
      editCargoValue.selectedExternalReturnIds,
      outsourcedReturns
    );
    const extItemsCount = availableExt
      .filter((r) => editCargoValue.selectedExternalReturnIds.includes(r.id))
      .reduce((acc, r) => acc + getOutsourcedReturnItems(r).length, 0);
    return {
      outbound: editCargoValue.outboundItems.length,
      ret: extItemsCount + editCargoValue.manualReturnItems.length,
    };
  }, [editVendorId, editingDispatch, editCargoValue, outsourcedReturns]);

  // 刪除確認
  const [deleteTarget, setDeleteTarget] = useState<Dispatch | null>(null);

  // 加油登錄彈窗狀態
  const [fuelModalOpen, setFuelModalOpen] = useState(false);
  const [fuelModalError, setFuelModalError] = useState<string | null>(null);
  const [fuelVehicleId, setFuelVehicleId] = useState('');
  const [fuelDate, setFuelDate] = useState(() => getTodayString());
  const [fuelMileage, setFuelMileage] = useState('');
  const [fuelLiters, setFuelLiters] = useState('');
  const [fuelCost, setFuelCost] = useState('');

  const selectedFuelVehicle = useMemo(
    () =>
      vehicles.find((v) => v.id === fuelVehicleId) ?? vehicles[0] ?? undefined,
    [vehicles, fuelVehicleId]
  );

  // 修改派車單內容視窗右上角顯示之該筆派車單天氣與溫度紀錄
  const editingWeatherLogs = useMemo(() => {
    if (!editingDispatch) return [];
    if (editingDispatch.weatherLogs && editingDispatch.weatherLogs.length > 0) {
      return editingDispatch.weatherLogs;
    }
    const targetDate = editDate || editingDispatch.date;
    const dayWeather = targetDate ? dailyWeatherRecords[targetDate] : undefined;
    if (!dayWeather) return [];
    return getDispatchCoveredHours({
      ...editingDispatch,
      startTime: `${editStartHour}:00`,
      endTime: `${editEndHour}:00`,
    })
      .map((h) => dayWeather.hours?.[formatHourKey(h)])
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [
    editingDispatch,
    editDate,
    editStartHour,
    editEndHour,
    dailyWeatherRecords,
  ]);

  const editingWeatherBadge = useMemo(() => {
    if (editingWeatherLogs.length === 0) return null;
    const primary = editingWeatherLogs[0];
    const temps = editingWeatherLogs
      .map((w) => w.tempC)
      .filter((t): t is number => typeof t === 'number' && !Number.isNaN(t));
    let tempLabel = '';
    if (temps.length > 0) {
      const minT = Math.min(...temps);
      const maxT = Math.max(...temps);
      tempLabel = minT === maxT ? `${minT}°C` : `${minT}–${maxT}°C`;
    }
    const detailTooltip = editingWeatherLogs
      .map(
        (w) =>
          `${formatHourKey(w.hour)}:00 ${w.condition}${
            w.tempC !== undefined ? ` ${w.tempC}°C` : ''
          }${w.rainProb !== undefined ? ` (降雨${w.rainProb}%)` : ''}`
      )
      .join(' / ');
    return {
      icon: primary.icon,
      condition: primary.condition,
      tempLabel,
      regionLabel: primary.regionLabel,
      detailTooltip,
    };
  }, [editingWeatherLogs]);

  // 同步原生 <dialog> 開啟與關閉（修改派車單 + 加油登錄）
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
    const dialog = fuelModalRef.current;
    if (!dialog) return;
    if (fuelModalOpen && !dialog.open) {
      dialog.showModal();
      requestAnimationFrame(() => fuelLitersInputRef.current?.focus());
    } else if (!fuelModalOpen && dialog.open) {
      dialog.close();
    }
  }, [fuelModalOpen]);

  // 禁止點擊外部或 Esc 關閉：僅能透過「X」或「取消」按鈕關閉
  useEffect(() => {
    const dialog = modalRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
      setModalOpen(false);
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  useEffect(() => {
    const dialog = fuelModalRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => e.preventDefault();
    const handleClose = () => {
      dialog.returnValue = '';
      setFuelModalOpen(false);
      setFuelModalError(null);
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const openFuelModal = (vid?: string, targetDate?: string) => {
    if (vehicles.length === 0) {
      toast.error('目前尚無車輛資料，請先於「車輛資料」建檔！');
      return;
    }
    const targetVeh =
      (vid ? vehicles.find((x) => x.id === vid) : undefined) ?? vehicles[0];
    setFuelModalError(null);
    setFuelVehicleId(targetVeh.id);
    setFuelDate(targetDate || getTodayString());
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

  const handleFuelVehicleChange = (vid: string) => {
    setFuelModalError(null);
    setFuelVehicleId(vid);
    const v = vehicles.find((x) => x.id === vid);
    if (v) {
      setFuelMileage(String(v.totalMileage ?? ''));
    }
  };

  const handleQuickFuelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFuelModalError(null);

    if (!selectedFuelVehicle) {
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

    const hasDispatch = dispatches.some(
      (d) => d.vehicleId === selectedFuelVehicle.id && d.date === fuelDate
    );
    if (!hasDispatch) {
      setFuelModalError(
        `警告：車輛 ${selectedFuelVehicle.plate} 在 ${fuelDate} 無派車紀錄，無法新增加油資料！`
      );
      return;
    }

    closeFuelModal();
    await saveFuelLog(
      selectedFuelVehicle.id,
      {
        id: createFuelLogId(),
        date: fuelDate,
        cost: costNum,
        preMileage: milNum,
        type: selectedFuelVehicle.fuelType || '柴油',
        liters: fuelLiters,
      },
      true
    );
    toast.success(
      `已登錄 ${selectedFuelVehicle.plate}（${fuelDate}）加油 ${fuelLiters} L / NT$ ${costNum.toLocaleString()}`
    );
  };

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
    let departedCount = 0;
    let arrivedCount = 0;
    for (const d of filteredDispatches) {
      totalHours += Number(d.hours) || 0;
      if (d.departedAt) departedCount++;
      if (d.arrivedAt) arrivedCount++;
    }
    return {
      totalCount: filteredDispatches.length,
      totalHours,
      departedCount,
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

  // 動態年份與當月天數選項（同時涵蓋發車時間與抵達時間）
  const [baseYear] = useState(() => new Date().getFullYear());
  const arrivalYearOptions = useMemo(() => {
    const set = new Set<string>();
    for (let y = baseYear - 3; y <= baseYear + 2; y++) {
      set.add(String(y));
    }
    if (departureParts.year) set.add(departureParts.year);
    if (arrivalParts.year) set.add(arrivalParts.year);
    if (returnFactoryParts.year) set.add(returnFactoryParts.year);
    if (editDate) {
      const y = editDate.slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    }
    return Array.from(set).sort();
  }, [
    baseYear,
    departureParts.year,
    arrivalParts.year,
    returnFactoryParts.year,
    editDate,
  ]);

  const departureDayOptions = useMemo(() => {
    const maxDay = getDaysInMonth(departureParts.year, departureParts.month);
    return Array.from({ length: maxDay }, (_, i) =>
      String(i + 1).padStart(2, '0')
    );
  }, [departureParts.year, departureParts.month]);

  const arrivalDayOptions = useMemo(() => {
    const maxDay = getDaysInMonth(arrivalParts.year, arrivalParts.month);
    return Array.from({ length: maxDay }, (_, i) =>
      String(i + 1).padStart(2, '0')
    );
  }, [arrivalParts.year, arrivalParts.month]);

  const returnFactoryDayOptions = useMemo(() => {
    const maxDay = getDaysInMonth(
      returnFactoryParts.year,
      returnFactoryParts.month
    );
    return Array.from({ length: maxDay }, (_, i) =>
      String(i + 1).padStart(2, '0')
    );
  }, [returnFactoryParts.year, returnFactoryParts.month]);

  const updateDeparturePart = (key: keyof ArrivalParts, value: string) => {
    setModalError(null);
    setDepartureParts((prev) => {
      const next = { ...prev, [key]: value };
      if ((key === 'year' || key === 'month') && next.day) {
        const maxDay = getDaysInMonth(next.year, next.month);
        if (parseInt(next.day, 10) > maxDay) {
          next.day = String(maxDay).padStart(2, '0');
        }
      }
      return next;
    });
  };

  const updateArrivalPart = (key: keyof ArrivalParts, value: string) => {
    setModalError(null);
    setArrivalParts((prev) => {
      const next = { ...prev, [key]: value };
      // 若切換年份或月份，且原本選擇的日超過該月天數，自動夾至該月最後一日
      if ((key === 'year' || key === 'month') && next.day) {
        const maxDay = getDaysInMonth(next.year, next.month);
        if (parseInt(next.day, 10) > maxDay) {
          next.day = String(maxDay).padStart(2, '0');
        }
      }
      return next;
    });
  };

  const updateReturnFactoryPart = (key: keyof ArrivalParts, value: string) => {
    setModalError(null);
    setReturnFactoryParts((prev) => {
      const next = { ...prev, [key]: value };
      if ((key === 'year' || key === 'month') && next.day) {
        const maxDay = getDaysInMonth(next.year, next.month);
        if (parseInt(next.day, 10) > maxDay) {
          next.day = String(maxDay).padStart(2, '0');
        }
      }
      return next;
    });
  };

  const hasAnyDeparturePart = Boolean(
    departureParts.year ||
      departureParts.month ||
      departureParts.day ||
      departureParts.period ||
      departureParts.hour12 ||
      departureParts.minute
  );

  const hasAnyArrivalPart = Boolean(
    arrivalParts.year ||
      arrivalParts.month ||
      arrivalParts.day ||
      arrivalParts.period ||
      arrivalParts.hour12 ||
      arrivalParts.minute
  );

  const hasAnyReturnFactoryPart = Boolean(
    returnFactoryParts.year ||
      returnFactoryParts.month ||
      returnFactoryParts.day ||
      returnFactoryParts.period ||
      returnFactoryParts.hour12 ||
      returnFactoryParts.minute
  );

  const openEditModal = (d: Dispatch) => {
    setEditingDispatch(d);
    setModalError(null);
    setEditDate(d.date || getTodayString());
    setEditDriverId(d.driverId || drivers[0]?.id || '');
    setEditVehicleId(d.vehicleId || vehicles[0]?.id || '');
    setEditVendorId(d.vendorId || vendors[0]?.id || '');
    setEditStartHour((d.startTime || '09:00').split(':')[0]);
    setEditEndHour((d.endTime || '10:00').split(':')[0]);
    setDepartureParts(parseArrivalParts(d.departedAt));
    setArrivalParts(parseArrivalParts(d.arrivedAt));
    setReturnFactoryParts(parseArrivalParts(d.returnedToFactoryAt));
    setEditCargoValue(initDualCargoEditorValue(d, outsourcedReturns));
    setEditModalTab('basic');
    setModalOpen(true);
  };

  const closeModal = () => {
    if (modalRef.current?.open) {
      modalRef.current.close();
    }
    setModalOpen(false);
    setModalError(null);
    setEditingDispatch(null);
    if (searchParams.has('edit')) {
      const next = new URLSearchParams(searchParams);
      next.delete('edit');
      setSearchParams(next, { replace: true });
    }
  };

  const liveModalActualDuration = useMemo(() => {
    const depStr = buildArrivalString(departureParts);
    const arrStr = buildArrivalString(arrivalParts);
    if (!depStr || !arrStr) return null;
    return calculateActualDuration(depStr, arrStr, editDate);
  }, [departureParts, arrivalParts, editDate]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDispatch) return;
    setModalError(null);

    if (editDurationHours <= 0) {
      setEditModalTab('basic');
      setModalError('結束時間有誤，請重新確認起訖時段。');
      return;
    }
    if (!editDate || !editDriverId || !editVehicleId || !editVendorId) {
      setEditModalTab('basic');
      setModalError('請完整填寫派車日期、司機、車輛與目的地廠商。');
      return;
    }

    const selectedVeh = vehicles.find((v) => v.id === editVehicleId);
    if (selectedVeh && isVehicleInMaintenance(selectedVeh)) {
      setEditModalTab('basic');
      setModalError(
        `警告：車輛「${selectedVeh.plate}」目前為「維修中（留廠檢修）」狀態，不可派車！請更換其他車輛。`
      );
      return;
    }
    if (selectedVeh && selectedVeh.isScrapped === '是') {
      setEditModalTab('basic');
      setModalError(
        `警告：車輛「${selectedVeh.plate}」已報廢，不可派車！請更換其他車輛。`
      );
      return;
    }

    const builtDeparture = buildArrivalString(departureParts);
    if (builtDeparture === null) {
      setEditModalTab('time');
      setModalError(
        '請完整選取發車時間的「年、月、日、上下午、時、分」，或點擊「清除時間」。'
      );
      return;
    }

    const builtArrival = buildArrivalString(arrivalParts);
    if (builtArrival === null) {
      setEditModalTab('time');
      setModalError(
        '請完整選取抵達目的地時間的「年、月、日、上下午、時、分」，或點擊「清除時間」。'
      );
      return;
    }

    const builtReturnFactory = buildArrivalString(returnFactoryParts);
    if (builtReturnFactory === null) {
      setEditModalTab('time');
      setModalError(
        '請完整選取回到廠區時間的「年、月、日、上下午、時、分」，或點擊「清除時間」。'
      );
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
      setEditModalTab('basic');
      setModalError('警告：該車輛在此時段已被預訂！請調整時間或更換車輛。');
      return;
    }

    const baseUpdated: Dispatch = {
      ...editingDispatch,
      date: editDate,
      driverId: editDriverId,
      vehicleId: editVehicleId,
      vendorId: editVendorId,
      startTime: `${editStartHour}:00`,
      endTime: `${editEndHour}:00`,
      hours: editDurationHours.toFixed(1),
      departedAt: builtDeparture,
      arrivedAt: builtArrival,
      returnedToFactoryAt: builtReturnFactory,
    };

    const synced = buildSyncedDispatchCargo(
      baseUpdated,
      editCargoValue,
      outsourcedReturns
    );

    closeModal();
    await saveDispatch(synced.dispatchPayload);
    for (const ret of synced.returnsToSave) {
      await saveOutsourcedReturn(ret);
    }
    for (const delId of synced.returnIdsToDelete) {
      await deleteOutsourcedReturn(delId);
    }
    toast.success('派車單內容與物料已成功更新');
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

  const departureSelectClass =
    'font-mono-num w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer';

  const arrivalSelectClass =
    'font-mono-num w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer';

  const returnFactorySelectClass =
    'font-mono-num w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold text-slate-900 outline-none transition focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer';

  return (
    <div className="space-y-5">
      {/* 查詢條件與日期區間篩選區塊 */}
      <section className="occ-panel relative overflow-hidden rounded-2xl p-4 sm:p-5">
        <div className="absolute inset-x-0 top-0 h-1 bg-violet-600" aria-hidden="true" />
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="occ-line-badge h-6 w-8 bg-violet-600 text-[10px] text-white dark:bg-violet-500">
              L5
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/25 bg-violet-500/10 text-violet-600 dark:text-violet-400">
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              派車單管理清單
            </h2>
            <span className="occ-readout font-mono-num rounded-lg px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:text-violet-300">
              共 {summary.totalCount} 筆
            </span>
          </div>

          {/* 快捷日期區間按鈕 ＋ 加油登錄按鈕 */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => openFuelModal(filterVehicleId || undefined)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white shadow-xs transition hover:bg-sky-700 cursor-pointer"
            >
              <Fuel className="h-3.5 w-3.5" aria-hidden="true" />
              加油登錄
            </button>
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
              <CalendarRange
                className="h-3.5 w-3.5 text-violet-500"
                aria-hidden="true"
              />
              開始日期
            </label>
            <input
              id="dm-start-date"
              type="date"
              value={startDate}
              onClick={openNativeDatePicker}
              onChange={(e) => {
                setStartDate(e.target.value);
                setCurrentPage(1);
              }}
              className="font-mono-num w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="dm-end-date"
              className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              <CalendarRange
                className="h-3.5 w-3.5 text-violet-500"
                aria-hidden="true"
              />
              結束日期
            </label>
            <input
              id="dm-end-date"
              type="date"
              value={endDate}
              onClick={openNativeDatePicker}
              onChange={(e) => {
                setEndDate(e.target.value);
                setCurrentPage(1);
              }}
              className="font-mono-num w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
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
              <MapPinCheck
                className="h-3.5 w-3.5 text-emerald-500"
                aria-hidden="true"
              />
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
      <section className="occ-panel flex flex-col items-stretch justify-between gap-3 rounded-2xl px-4 py-3 lg:flex-row lg:items-center">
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
            已發車{' '}
            <strong className="font-mono-num text-sm text-blue-600 dark:text-blue-400">
              {summary.departedCount}
            </strong>{' '}
            / {summary.totalCount} 筆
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
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div
          tabIndex={0}
          role="region"
          aria-label="派車單管理清單表格"
          className="fleet-table-wrapper"
        >
          <table className="fleet-table fleet-table-responsive text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                <th className="w-28 px-2.5 py-3 whitespace-nowrap">操作</th>
                <th className="w-10 px-2 py-3 text-center whitespace-nowrap">
                  序號
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap">派車日期</th>
                <th className="px-2.5 py-3 whitespace-nowrap">派車時段</th>
                <th className="px-2.5 py-3 whitespace-nowrap">目的地（廠商）</th>
                <th className="px-2.5 py-3 whitespace-nowrap">司機姓名</th>
                <th className="px-2.5 py-3 whitespace-nowrap">使用車輛</th>
                <th className="px-2.5 py-3 whitespace-nowrap">發車 / 抵達時間</th>
                <th className="px-2.5 py-3 whitespace-nowrap">花費時間</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedDispatches.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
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
                  const actualDuration = calculateActualDuration(
                    d.departedAt,
                    d.arrivedAt,
                    d.date
                  );

                  return (
                    <tr
                      key={d.id}
                      className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td
                        data-label="操作"
                        className="px-2.5 py-2.5 whitespace-nowrap"
                      >
                        <div className="flex items-center justify-end gap-1 sm:justify-start">
                          <button
                            type="button"
                            onClick={() => openEditModal(d)}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-xs font-bold text-violet-700 transition hover:bg-violet-600 hover:text-white dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-600 dark:hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" aria-hidden="true" />
                            修改
                          </button>
                          <button
                            type="button"
                            onClick={() => openFuelModal(d.vehicleId, d.date)}
                            title={`登錄 ${veh?.plate || '此車輛'}（${d.date}）加油紀錄`}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-bold text-sky-700 transition hover:bg-sky-600 hover:text-white dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-600 dark:hover:text-white cursor-pointer"
                          >
                            <Fuel className="h-3 w-3" aria-hidden="true" />
                            加油
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(d)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                          >
                            <Trash2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            刪除
                          </button>
                        </div>
                      </td>

                      <td
                        data-label="序號"
                        className="font-mono-num px-2 py-2.5 text-center text-xs font-semibold text-slate-400"
                      >
                        {startIdx + idx + 1}
                      </td>

                      <td
                        data-label="派車日期"
                        className="font-mono-num px-2.5 py-2.5 whitespace-nowrap text-xs sm:text-sm"
                      >
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {d.date}
                        </span>
                        {wk.label && (
                          <span
                            className={`ml-1 rounded px-1 py-0.5 text-[10px] font-bold ${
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
                        className="font-mono-num px-2.5 py-2.5 whitespace-nowrap text-xs sm:text-sm"
                      >
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {d.startTime}-{d.endTime}
                        </span>
                        <span className="ml-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                          {d.hours}h
                        </span>
                      </td>

                      <td
                        data-label="目的地（廠商）"
                        title={ven?.name || '未知廠商'}
                        className="max-w-[195px] px-2.5 py-2.5 font-medium text-slate-800 dark:text-slate-200"
                      >
                        <div className="truncate">{ven?.name || '未知廠商'}</div>
                        {d.weatherLogs && d.weatherLogs.length > 0 && (
                          <div
                            title={`目的地天氣紀錄（${d.weatherLogs[0].regionLabel}）：${d.weatherSummary || ''}`}
                            className="mt-0.5 flex flex-wrap items-center gap-1"
                          >
                            <span
                              className={`inline-flex max-w-full items-center gap-1 rounded border px-1.5 py-px text-[10px] font-bold ${getWeatherToneClass(
                                d.weatherLogs[0].icon
                              )}`}
                            >
                              <WeatherIcon
                                type={d.weatherLogs[0].icon}
                                className="h-3 w-3 shrink-0"
                              />
                              <span className="truncate">
                                {d.weatherLogs
                                  .map(
                                    (w) =>
                                      `${formatHourKey(w.hour)}:${w.condition}${
                                        w.tempC !== undefined ? `${w.tempC}°` : ''
                                      }`
                                  )
                                  .join(' / ')}
                              </span>
                            </span>
                          </div>
                        )}
                        {(() => {
                          const split = getDispatchSplitCargo(d);
                          if (!split.hasAny) return null;
                          return (
                            <div className="mt-0.5 space-y-0.5 text-[10px] leading-tight">
                              {split.hasOutbound && (
                                <div
                                  title={`送出：${split.outboundText}`}
                                  className="flex items-center gap-1 truncate"
                                >
                                  <span className="shrink-0 rounded bg-orange-500 px-1 py-px text-[9px] font-bold text-white">
                                    送出
                                  </span>
                                  <span className="truncate text-orange-700 dark:text-orange-300">
                                    {split.outboundText}
                                  </span>
                                </div>
                              )}
                              {split.hasReturn && (
                                <div
                                  title={`回廠：${split.returnText}`}
                                  className="flex items-center gap-1 truncate"
                                >
                                  <span className="shrink-0 rounded bg-pink-600 px-1 py-px text-[9px] font-bold text-white">
                                    回廠
                                  </span>
                                  <span className="truncate text-pink-700 dark:text-pink-300">
                                    {split.returnText}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      <td
                        data-label="司機姓名"
                        className="px-2.5 py-2.5 whitespace-nowrap font-semibold text-teal-700 dark:text-teal-400"
                      >
                        {drv?.name || '未知司機'}
                      </td>

                      <td
                        data-label="使用車輛"
                        className="px-2.5 py-2.5 whitespace-nowrap"
                      >
                        <div className="flex flex-col items-end leading-tight sm:items-start">
                          <span className="font-mono-num font-bold text-sky-700 dark:text-sky-400">
                            {veh?.plate || '未知車輛'}
                          </span>
                          {(veh?.brand || veh?.model) && (
                            <span className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {[veh?.brand, veh?.model]
                                .filter(Boolean)
                                .join(' ')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td
                        data-label="發車 / 抵達時間"
                        className="px-2.5 py-2.5 whitespace-nowrap"
                      >
                        <div className="flex flex-col items-end gap-1.5 sm:items-start">
                          {d.departedAt ? (
                            <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300">
                              <Navigation
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-sans text-[11px] opacity-80">
                                發
                              </span>
                              {d.departedAt}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              <Clock
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              發：尚未發車
                            </span>
                          )}

                          {d.arrivedAt ? (
                            <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300">
                              <MapPinCheck
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-sans text-[11px] opacity-80">
                                抵
                              </span>
                              {d.arrivedAt}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              <Clock
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              抵：尚未抵達
                            </span>
                          )}

                          {d.returnedToFactoryAt && (
                            <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-lime-400/70 bg-lime-50 px-2 py-0.5 text-xs font-bold text-lime-800 dark:border-lime-500/40 dark:bg-lime-500/15 dark:text-lime-300">
                              <Home
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-sans text-[11px] opacity-80">
                                回
                              </span>
                              {d.returnedToFactoryAt}
                            </span>
                          )}
                        </div>
                      </td>

                      <td
                        data-label="花費時間"
                        className="px-2.5 py-2.5 whitespace-nowrap"
                      >
                        {actualDuration ? (
                          actualDuration.isInvalid ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300">
                              <AlertTriangle
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              時間異常
                            </span>
                          ) : (
                            <div className="flex flex-col items-end leading-tight sm:items-start">
                              <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-violet-300 bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-700 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-300">
                                <Timer
                                  className="h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                                {actualDuration.label}
                              </span>
                              <span className="font-mono-num mt-0.5 text-[10px] font-semibold text-slate-400">
                                ({actualDuration.hoursText})
                              </span>
                            </div>
                          )
                        ) : (
                          <span className="text-xs font-medium text-slate-400">
                            —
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

      {/* 修改派車單原生 Modal（僅可透過 X 或取消按鈕關閉，內容過長時可捲動） */}
      <dialog
        ref={modalRef}
        aria-labelledby={modalTitleId}
        {...({ closedby: 'none' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
              <Edit3 className="h-4 w-4" aria-hidden="true" />
            </span>
            <h1
              id={modalTitleId}
              className="text-base font-bold text-slate-900 sm:text-lg dark:text-white"
            >
              修改派車單內容
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {/* 右上角顯示該筆派車單的天氣與溫度 */}
            {editingWeatherBadge ? (
              <div
                title={`目的地天氣（${editingWeatherBadge.regionLabel}）：${editingWeatherBadge.detailTooltip}`}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold shadow-2xs ${getWeatherToneClass(
                  editingWeatherBadge.icon
                )}`}
              >
                <WeatherIcon
                  type={editingWeatherBadge.icon}
                  className="h-4 w-4 shrink-0"
                />
                <span>{editingWeatherBadge.condition}</span>
                {editingWeatherBadge.tempLabel && (
                  <span className="font-mono-num font-extrabold">
                    {editingWeatherBadge.tempLabel}
                  </span>
                )}
                {editingWeatherBadge.regionLabel && (
                  <span className="hidden max-w-[90px] truncate text-[10px] font-semibold opacity-80 sm:inline">
                    · {editingWeatherBadge.regionLabel}
                  </span>
                )}
              </div>
            ) : (
              <span className="rounded-xl border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                尚無天氣紀錄
              </span>
            )}

            <button
              type="button"
              onClick={closeModal}
              aria-label="關閉派車單編輯視窗"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* 分頁切換列：基本排程 / 時間維護 / 物料維護 */}
        <div
          role="tablist"
          aria-label="修改派車單內容分頁"
          className="grid shrink-0 grid-cols-3 gap-1.5 border-b border-slate-200 bg-slate-100/80 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-950/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={editModalTab === 'basic'}
            onClick={() => setEditModalTab('basic')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
              editModalTab === 'basic'
                ? 'bg-violet-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
            <span>基本排程</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={editModalTab === 'time'}
            onClick={() => setEditModalTab('time')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
              editModalTab === 'time'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>時間維護</span>
            {(hasAnyDeparturePart ||
              hasAnyArrivalPart ||
              hasAnyReturnFactoryPart) && (
              <span
                className={`h-2 w-2 rounded-full ${
                  editModalTab === 'time' ? 'bg-cyan-200' : 'bg-emerald-500'
                }`}
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={editModalTab === 'cargo'}
            onClick={() => setEditModalTab('cargo')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
              editModalTab === 'cargo'
                ? 'bg-gradient-to-r from-orange-500 to-pink-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            <span>物料維護</span>
            {(editCargoBadgeCounts.outbound > 0 ||
              editCargoBadgeCounts.ret > 0) && (
              <span
                className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
                  editModalTab === 'cargo'
                    ? 'bg-white/25 text-white'
                    : 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300'
                }`}
              >
                送{editCargoBadgeCounts.outbound}/回{editCargoBadgeCounts.ret}
              </span>
            )}
          </button>
        </div>

        <form
          onSubmit={handleSaveEdit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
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

          {/* 分頁 1：基本排程資料 */}
          {editModalTab === 'basic' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="dm-edit-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                派車日期（點擊即可選取）
              </label>
              <input
                id="dm-edit-date"
                type="date"
                autoFocus
                value={editDate}
                onClick={openNativeDatePicker}
                onChange={(e) => {
                  setModalError(null);
                  setEditDate(e.target.value);
                }}
                className={`font-mono-num cursor-pointer ${inputClass}`}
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
                {vehicles.map((v) => {
                  const inMain = isVehicleInMaintenance(v);
                  const isScrapped = v.isScrapped === '是';
                  return (
                    <option
                      key={v.id}
                      value={v.id}
                      disabled={inMain || isScrapped}
                    >
                      {v.plate} ({v.brand})
                      {inMain
                        ? '（維修中・留廠檢修 · 不可派車）'
                        : isScrapped
                          ? '（已報廢 · 不可派車）'
                          : ''}
                    </option>
                  );
                })}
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
          </div>
          )}

          {/* 分頁 2：時間維護（發車時間、抵達目的地時間、回到廠區時間） */}
          {editModalTab === 'time' && (
          <div className="space-y-4">
            {/* 發車時間：年、月、日 + 上下午 + 時、分 多欄位選取 */}
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3.5 sm:col-span-2 dark:border-blue-500/30 dark:bg-blue-950/20">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-blue-800 dark:text-blue-300">
                  <Navigation className="h-4 w-4" aria-hidden="true" />
                  發車時間（可修改發車時段）
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setDepartureParts(
                        parseArrivalParts(formatClockString(new Date()))
                      );
                    }}
                    className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-blue-700 cursor-pointer"
                  >
                    帶入現在時間
                  </button>
                  {hasAnyDeparturePart && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setDepartureParts({ ...EMPTY_ARRIVAL_PARTS });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      清除時間
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                <div>
                  <label
                    htmlFor="dm-departed-year"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    年
                  </label>
                  <select
                    id="dm-departed-year"
                    value={departureParts.year}
                    onChange={(e) =>
                      updateDeparturePart('year', e.target.value)
                    }
                    className={departureSelectClass}
                  >
                    <option value="">--</option>
                    {arrivalYearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y} 年
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-departed-month"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    月
                  </label>
                  <select
                    id="dm-departed-month"
                    value={departureParts.month}
                    onChange={(e) =>
                      updateDeparturePart('month', e.target.value)
                    }
                    className={departureSelectClass}
                  >
                    <option value="">--</option>
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {parseInt(m, 10)} 月
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-departed-day"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    日
                  </label>
                  <select
                    id="dm-departed-day"
                    value={departureParts.day}
                    onChange={(e) => updateDeparturePart('day', e.target.value)}
                    className={departureSelectClass}
                  >
                    <option value="">--</option>
                    {departureDayOptions.map((d) => (
                      <option key={d} value={d}>
                        {parseInt(d, 10)} 日
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-departed-period"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    上下午
                  </label>
                  <select
                    id="dm-departed-period"
                    value={departureParts.period}
                    onChange={(e) =>
                      updateDeparturePart('period', e.target.value)
                    }
                    className={departureSelectClass}
                  >
                    <option value="">--</option>
                    <option value="AM">上午</option>
                    <option value="PM">下午</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-departed-hour"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    時
                  </label>
                  <select
                    id="dm-departed-hour"
                    value={departureParts.hour12}
                    onChange={(e) =>
                      updateDeparturePart('hour12', e.target.value)
                    }
                    className={departureSelectClass}
                  >
                    <option value="">--</option>
                    {HOUR_12_OPTIONS.map((h) => (
                      <option key={h} value={h}>
                        {h} 時
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-departed-minute"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    分
                  </label>
                  <select
                    id="dm-departed-minute"
                    value={departureParts.minute}
                    onChange={(e) =>
                      updateDeparturePart('minute', e.target.value)
                    }
                    className={departureSelectClass}
                  >
                    <option value="">--</option>
                    {MINUTE_OPTIONS.map((min) => (
                      <option key={min} value={min}>
                        {min} 分
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* 抵達目的地時間：年、月、日 + 上下午 + 時、分 多欄位選取 */}
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 sm:col-span-2 dark:border-emerald-500/30 dark:bg-emerald-950/20">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <MapPinCheck className="h-4 w-4" aria-hidden="true" />
                  抵達目的地時間
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setArrivalParts(
                        parseArrivalParts(formatClockString(new Date()))
                      );
                    }}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-700 cursor-pointer"
                  >
                    帶入現在時間
                  </button>
                  {hasAnyArrivalPart && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setArrivalParts({ ...EMPTY_ARRIVAL_PARTS });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      清除時間
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                <div>
                  <label
                    htmlFor="dm-arrived-year"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    年
                  </label>
                  <select
                    id="dm-arrived-year"
                    value={arrivalParts.year}
                    onChange={(e) => updateArrivalPart('year', e.target.value)}
                    className={arrivalSelectClass}
                  >
                    <option value="">--</option>
                    {arrivalYearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y} 年
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-arrived-month"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    月
                  </label>
                  <select
                    id="dm-arrived-month"
                    value={arrivalParts.month}
                    onChange={(e) => updateArrivalPart('month', e.target.value)}
                    className={arrivalSelectClass}
                  >
                    <option value="">--</option>
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {parseInt(m, 10)} 月
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-arrived-day"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    日
                  </label>
                  <select
                    id="dm-arrived-day"
                    value={arrivalParts.day}
                    onChange={(e) => updateArrivalPart('day', e.target.value)}
                    className={arrivalSelectClass}
                  >
                    <option value="">--</option>
                    {arrivalDayOptions.map((d) => (
                      <option key={d} value={d}>
                        {parseInt(d, 10)} 日
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-arrived-period"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    上下午
                  </label>
                  <select
                    id="dm-arrived-period"
                    value={arrivalParts.period}
                    onChange={(e) =>
                      updateArrivalPart('period', e.target.value)
                    }
                    className={arrivalSelectClass}
                  >
                    <option value="">--</option>
                    <option value="AM">上午</option>
                    <option value="PM">下午</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-arrived-hour"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    時
                  </label>
                  <select
                    id="dm-arrived-hour"
                    value={arrivalParts.hour12}
                    onChange={(e) =>
                      updateArrivalPart('hour12', e.target.value)
                    }
                    className={arrivalSelectClass}
                  >
                    <option value="">--</option>
                    {HOUR_12_OPTIONS.map((h) => (
                      <option key={h} value={h}>
                        {h} 時
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-arrived-minute"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    分
                  </label>
                  <select
                    id="dm-arrived-minute"
                    value={arrivalParts.minute}
                    onChange={(e) =>
                      updateArrivalPart('minute', e.target.value)
                    }
                    className={arrivalSelectClass}
                  >
                    <option value="">--</option>
                    {MINUTE_OPTIONS.map((min) => (
                      <option key={min} value={min}>
                        {min} 分
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {liveModalActualDuration && (
                <div
                  className={`mt-3 flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                    liveModalActualDuration.isInvalid
                      ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300'
                      : 'border-violet-300 bg-violet-50/90 text-violet-800 dark:border-violet-500/40 dark:bg-violet-950/40 dark:text-violet-200'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                    自動計算花費時間
                  </span>
                  <span className="font-mono-num">
                    {liveModalActualDuration.isInvalid
                      ? '抵達時間早於發車時間，請檢查'
                      : `${liveModalActualDuration.label}（${liveModalActualDuration.hoursText}）`}
                  </span>
                </div>
              )}
            </div>

            {/* 回到廠區時間：年、月、日 + 上下午 + 時、分 多欄位選取 */}
            <div className="rounded-2xl border border-lime-300/80 bg-lime-50/45 p-3.5 sm:col-span-2 dark:border-lime-500/35 dark:bg-lime-950/20">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-lime-800 dark:text-lime-300">
                  <Home className="h-4 w-4" aria-hidden="true" />
                  回到廠區時間（可修改回廠完成時間）
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setReturnFactoryParts(
                        parseArrivalParts(formatClockString(new Date()))
                      );
                    }}
                    className="rounded-lg border border-lime-400/70 bg-white px-2.5 py-1 text-[11px] font-bold text-lime-800 transition hover:bg-lime-100 dark:border-lime-500/40 dark:bg-slate-900 dark:text-lime-300 dark:hover:bg-lime-950/50 cursor-pointer"
                  >
                    設為現在
                  </button>
                  {hasAnyReturnFactoryPart && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setReturnFactoryParts({ ...EMPTY_ARRIVAL_PARTS });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      清除時間
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                <div>
                  <label
                    htmlFor="dm-return-year"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    年
                  </label>
                  <select
                    id="dm-return-year"
                    value={returnFactoryParts.year}
                    onChange={(e) =>
                      updateReturnFactoryPart('year', e.target.value)
                    }
                    className={returnFactorySelectClass}
                  >
                    <option value="">--</option>
                    {arrivalYearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y} 年
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-return-month"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    月
                  </label>
                  <select
                    id="dm-return-month"
                    value={returnFactoryParts.month}
                    onChange={(e) =>
                      updateReturnFactoryPart('month', e.target.value)
                    }
                    className={returnFactorySelectClass}
                  >
                    <option value="">--</option>
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {parseInt(m, 10)} 月
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-return-day"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    日
                  </label>
                  <select
                    id="dm-return-day"
                    value={returnFactoryParts.day}
                    onChange={(e) =>
                      updateReturnFactoryPart('day', e.target.value)
                    }
                    className={returnFactorySelectClass}
                  >
                    <option value="">--</option>
                    {returnFactoryDayOptions.map((d) => (
                      <option key={d} value={d}>
                        {parseInt(d, 10)} 日
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-return-period"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    上下午
                  </label>
                  <select
                    id="dm-return-period"
                    value={returnFactoryParts.period}
                    onChange={(e) =>
                      updateReturnFactoryPart('period', e.target.value)
                    }
                    className={returnFactorySelectClass}
                  >
                    <option value="">--</option>
                    <option value="AM">上午</option>
                    <option value="PM">下午</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-return-hour"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    時
                  </label>
                  <select
                    id="dm-return-hour"
                    value={returnFactoryParts.hour12}
                    onChange={(e) =>
                      updateReturnFactoryPart('hour12', e.target.value)
                    }
                    className={returnFactorySelectClass}
                  >
                    <option value="">--</option>
                    {HOUR_12_OPTIONS.map((h) => (
                      <option key={h} value={h}>
                        {h} 時
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dm-return-minute"
                    className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    分
                  </label>
                  <select
                    id="dm-return-minute"
                    value={returnFactoryParts.minute}
                    onChange={(e) =>
                      updateReturnFactoryPart('minute', e.target.value)
                    }
                    className={returnFactorySelectClass}
                  >
                    <option value="">--</option>
                    {MINUTE_OPTIONS.map((min) => (
                      <option key={min} value={min}>
                        {min} 分
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
          )}

          {/* 分頁 3：物料維護（去程送出物料 ＋ 回程順道回廠物料） */}
          {editModalTab === 'cargo' && editingDispatch && (
            <DualCargoEditor
              key={editingDispatch.id}
              vendorId={editVendorId}
              dispatchId={editingDispatch.id}
              materials={materials}
              outsourcedReturns={outsourcedReturns}
              value={editCargoValue}
              onChange={setEditCargoValue}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => openFuelModal(editVehicleId, editDate)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-700 transition hover:bg-sky-600 hover:text-white dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-600 dark:hover:text-white cursor-pointer"
            >
              <Fuel className="h-4 w-4" aria-hidden="true" />
              加油登錄
            </button>

            <div className="flex items-center gap-2.5">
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
          </div>
        </form>
      </dialog>

      {/* 彈出式「加油登錄」原生 Modal（可由清單列、頂部或修改視窗開啟） */}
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
                加油登錄
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                送出後將自動同步寫入車輛加油紀錄與最新總里程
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
                htmlFor="dm-fuel-vehicle"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                選擇車輛
              </label>
              <select
                id="dm-fuel-vehicle"
                value={selectedFuelVehicle?.id || ''}
                onChange={(e) => handleFuelVehicleChange(e.target.value)}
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
                htmlFor="dm-fuel-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                加油日期
              </label>
              <input
                id="dm-fuel-date"
                type="date"
                value={fuelDate}
                onClick={openNativeDatePicker}
                onChange={(e) => {
                  setFuelModalError(null);
                  setFuelDate(e.target.value);
                }}
                className="font-mono-num w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="dm-fuel-type"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                油料種類
              </label>
              <input
                id="dm-fuel-type"
                type="text"
                disabled
                value={selectedFuelVehicle?.fuelType || '柴油'}
                className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400"
              />
            </div>

            <div>
              <label
                htmlFor="dm-fuel-mil"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                目前里程數 (km)
              </label>
              <input
                id="dm-fuel-mil"
                type="number"
                value={fuelMileage}
                onChange={(e) => setFuelMileage(e.target.value)}
                placeholder="輸入數字"
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-sky-700 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-sky-300"
              />
            </div>

            <div>
              <label
                htmlFor="dm-fuel-lit"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                公升數 (L) <span className="text-rose-500">*</span>
              </label>
              <input
                ref={fuelLitersInputRef}
                id="dm-fuel-lit"
                type="number"
                step="any"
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
                htmlFor="dm-fuel-cost"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                加油費用 (元) <span className="text-rose-500">*</span>
              </label>
              <input
                id="dm-fuel-cost"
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
