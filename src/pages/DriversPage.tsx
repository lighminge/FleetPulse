import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  Car,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Filter,
  Plus,
  Save,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { getTodayString, HOUR_OPTIONS } from '../lib/dateUtils';
import {
  getTaiwanLunarInfo,
  getTaiwanLunarInfoFromDateStr,
  getWeekdayInfoFromDateStr,
  type TaiwanLunarInfo,
} from '../lib/lunar';
import type {
  Dispatch,
  Driver,
  DriverLeave,
  LeavePeriod,
  LeaveType,
} from '../types/fleet';

type DriversTab = 'list' | 'leave';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

const LEAVE_TYPES: LeaveType[] = [
  '特休',
  '事假',
  '病假',
  '公假',
  '婚假',
  '喪假',
  '補休',
  '其他',
];

const LEAVE_PERIODS: LeavePeriod[] = ['全天', '上午', '下午', '自訂時段'];

const LEAVE_END_HOUR_OPTIONS: string[] = Array.from({ length: 24 }, (_, i) =>
  String(i + 1).padStart(2, '0')
);

function formatLeavePeriodDisplay(leave: {
  period: string;
  startTime?: string;
  endTime?: string;
}): string {
  if (leave.period === '自訂時段' && leave.startTime && leave.endTime) {
    return `${leave.startTime}-${leave.endTime}`;
  }
  return leave.period;
}

function getLeaveBadgeClasses(leaveType: string): string {
  switch (leaveType) {
    case '特休':
      return 'bg-emerald-600 hover:bg-emerald-700 text-white';
    case '事假':
      return 'bg-amber-600 hover:bg-amber-700 text-white';
    case '病假':
      return 'bg-rose-600 hover:bg-rose-700 text-white';
    case '公假':
      return 'bg-sky-600 hover:bg-sky-700 text-white';
    case '婚假':
    case '喪假':
      return 'bg-violet-600 hover:bg-violet-700 text-white';
    case '補休':
      return 'bg-teal-600 hover:bg-teal-700 text-white';
    default:
      return 'bg-slate-600 hover:bg-slate-700 text-white';
  }
}

const EMPTY_DRIVER: Omit<Driver, 'id' | 'leaveLogs'> = {
  name: '',
  gender: '男',
  department: '',
  phone: '',
  deputy: '',
  other: '',
  licenses: '',
  medical: '',
};

interface FlattenedLeave extends DriverLeave {
  driverName: string;
  department: string;
}

export function DriversPage() {
  const navigate = useNavigate();
  const drivers = useFleetStore((s) => s.drivers);
  const dispatches = useFleetStore((s) => s.dispatches);
  const vehicles = useFleetStore((s) => s.vehicles);
  const vendors = useFleetStore((s) => s.vendors);
  const saveDriver = useFleetStore((s) => s.saveDriver);
  const deleteDriver = useFleetStore((s) => s.deleteDriver);
  const saveDriverLeave = useFleetStore((s) => s.saveDriverLeave);
  const deleteDriverLeave = useFleetStore((s) => s.deleteDriverLeave);

  const listTabId = useId();
  const leaveTabId = useId();
  const listTabRef = useRef<HTMLButtonElement>(null);
  const leaveTabRef = useRef<HTMLButtonElement>(null);

  const [activeTab, setActiveTab] = useState<DriversTab>('list');

  // ==================== 分頁一：司機人事清單狀態 ====================
  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();

  const [deptFilter, setDeptFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_DRIVER });

  const [deleteTarget, setDeleteTarget] = useState<Driver | null>(null);

  // ==================== 分頁二：請假管理月曆狀態 ====================
  const leaveModalRef = useRef<HTMLDialogElement>(null);
  const leaveModalTitleId = useId();
  const leaveDateInputRef = useRef<HTMLInputElement>(null);
  const conflictDialogRef = useRef<HTMLDialogElement>(null);
  const conflictDialogTitleId = useId();

  const [leaveMonth, setLeaveMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [leaveFilterDriverId, setLeaveFilterDriverId] = useState('');
  const [leaveFilterType, setLeaveFilterType] = useState('');

  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveModalError, setLeaveModalError] = useState<string | null>(null);
  const [editingLeave, setEditingLeave] = useState<{
    id: string;
    originalDriverId: string;
  } | null>(null);
  const [leaveDate, setLeaveDate] = useState(() => getTodayString());
  const [leaveDriverId, setLeaveDriverId] = useState('');
  const [leaveType, setLeaveType] = useState<string>('特休');
  const [leavePeriod, setLeavePeriod] = useState<string>('全天');
  const [leaveStartHour, setLeaveStartHour] = useState<string>('09');
  const [leaveEndHour, setLeaveEndHour] = useState<string>('10');
  const [leaveHours, setLeaveHours] = useState<string>('8');
  const [leaveDeputy, setLeaveDeputy] = useState<string>('');
  const [leaveReason, setLeaveReason] = useState<string>('');

  // 請假當天與既有派車衝突時的跳窗狀態
  const [pendingConflictLeave, setPendingConflictLeave] = useState<{
    payload: DriverLeave;
    isNew: boolean;
    prevDriverId?: string;
    driverName: string;
    conflicts: Dispatch[];
  } | null>(null);

  const [deleteLeaveTarget, setDeleteLeaveTarget] =
    useState<FlattenedLeave | null>(null);

  const todayStr = getTodayString();

  // 攤平所有司機的請假紀錄供月曆呈現
  const allLeaves = useMemo<FlattenedLeave[]>(() => {
    const list: FlattenedLeave[] = [];
    for (const d of drivers) {
      for (const l of d.leaveLogs || []) {
        list.push({
          ...l,
          driverId: l.driverId || d.id,
          driverName: d.name || '未知司機',
          department: d.department || '',
        });
      }
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [drivers]);

  const leaveYear = leaveMonth.getFullYear();
  const leaveMonthIdx = leaveMonth.getMonth();
  const currentLeaveMonthPrefix = `${leaveYear}-${String(
    leaveMonthIdx + 1
  ).padStart(2, '0')}`;

  const currentMonthLeaveCount = useMemo(
    () =>
      allLeaves.filter((l) => l.date.startsWith(currentLeaveMonthPrefix))
        .length,
    [allLeaves, currentLeaveMonthPrefix]
  );

  // 部門清單與司機篩選
  const departments = useMemo(
    () => Array.from(new Set(drivers.map((d) => d.department).filter(Boolean))),
    [drivers]
  );

  const filteredDrivers = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return drivers.filter((d) => {
      if (deptFilter && d.department !== deptFilter) return false;
      if (!q) return true;
      return (
        (d.name || '').toLowerCase().includes(q) ||
        (d.department || '').toLowerCase().includes(q) ||
        (d.phone || '').toLowerCase().includes(q) ||
        (d.licenses || '').toLowerCase().includes(q) ||
        (d.deputy || '').toLowerCase().includes(q)
      );
    });
  }, [drivers, deptFilter, keyword]);

  // 司機人事表單：代理人動態候選（同所屬單位且非本人）
  const deputyCandidates = useMemo(() => {
    const currentId = editingId || '';
    return drivers.filter(
      (d) =>
        d.department &&
        d.department === form.department.trim() &&
        d.id !== currentId
    );
  }, [drivers, form.department, editingId]);

  // 請假表單：代理人候選（優先同單位，否則顯示其他司機）
  const leaveDeputyCandidates = useMemo(() => {
    const selectedDriver = drivers.find((d) => d.id === leaveDriverId);
    const others = drivers.filter((d) => d.id !== leaveDriverId);
    if (!selectedDriver?.department) return others;
    const sameDept = others.filter(
      (d) => d.department === selectedDriver.department
    );
    const diffDept = others.filter(
      (d) => d.department !== selectedDriver.department
    );
    return [...sameDept, ...diffDept];
  }, [drivers, leaveDriverId]);

  // 同步「新增/編輯司機」原生 <dialog>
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

  // 同步「請假登記/修改」原生 <dialog>
  useEffect(() => {
    const dialog = leaveModalRef.current;
    if (!dialog) return;
    if (leaveModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!leaveModalOpen && dialog.open) {
      dialog.close();
    }
  }, [leaveModalOpen]);

  // 請假視窗禁止點擊外部或 Esc 關閉：僅能按下「X」或「取消」按鈕關閉
  useEffect(() => {
    const dialog = leaveModalRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
      setLeaveModalOpen(false);
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // 同步「請假與派車衝突提醒」原生 <dialog>（顯示於請假視窗之上層）
  useEffect(() => {
    const dialog = conflictDialogRef.current;
    if (!dialog) return;
    if (pendingConflictLeave && !dialog.open) {
      dialog.showModal();
    } else if (!pendingConflictLeave && dialog.open) {
      dialog.close();
    }
  }, [pendingConflictLeave]);

  useEffect(() => {
    const dialog = conflictDialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, []);

  // 鍵盤左右鍵切換分頁（遵循 ARIA tablist 互動規範）
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next: DriversTab = activeTab === 'list' ? 'leave' : 'list';
      setActiveTab(next);
      (next === 'list' ? listTabRef : leaveTabRef).current?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveTab('list');
      listTabRef.current?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveTab('leave');
      leaveTabRef.current?.focus();
    }
  };

  // ==================== 司機人事 CRUD ====================
  const openCreateModal = () => {
    setEditingId(null);
    setModalError(null);
    setForm({ ...EMPTY_DRIVER, department: deptFilter || '' });
    setModalOpen(true);
  };

  const openEditModal = (driver: Driver) => {
    setEditingId(driver.id);
    setModalError(null);
    setForm({
      name: driver.name || '',
      gender: driver.gender || '男',
      department: driver.department || '',
      phone: driver.phone || '',
      deputy: driver.deputy || '',
      other: driver.other || '',
      licenses: driver.licenses || '',
      medical: driver.medical || '',
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setModalError(null);
    setEditingId(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!form.name.trim()) {
      setModalError('請輸入司機姓名');
      return;
    }

    const isNew = !editingId;
    const newId = isNew ? `D${Date.now()}` : editingId;
    const existing = drivers.find((d) => d.id === newId);
    const validDeputy = deputyCandidates.some((c) => c.name === form.deputy)
      ? form.deputy
      : '';

    const payload: Driver = {
      id: newId,
      name: form.name.trim(),
      gender: form.gender,
      department: form.department.trim(),
      phone: form.phone,
      deputy: validDeputy,
      other: form.other,
      licenses: form.licenses,
      medical: form.medical,
      leaveLogs: existing?.leaveLogs || [],
    };

    await saveDriver(payload);
    closeModal();
    toast.success(isNew ? '新進人員資料已新增' : '人事資料已成功儲存');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await deleteDriver(target.id);
    toast.success(`已刪除司機「${target.name}」的資料`);
  };

  // ==================== 請假管理 CRUD & 月曆資料 ====================
  const openCreateLeaveForDate = (targetDateStr: string) => {
    if (drivers.length === 0) {
      toast.error('請先於「司機人事清單」新增司機資料後，再登記請假！');
      return;
    }
    const defaultDriver =
      drivers.find((d) => d.id === leaveFilterDriverId) ?? drivers[0];
    setEditingLeave(null);
    setLeaveModalError(null);
    setLeaveDate(targetDateStr);
    setLeaveDriverId(defaultDriver?.id || '');
    setLeaveType('特休');
    setLeavePeriod('全天');
    setLeaveStartHour('09');
    setLeaveEndHour('10');
    setLeaveHours('8');
    setLeaveDeputy(defaultDriver?.deputy || '');
    setLeaveReason('');
    setLeaveModalOpen(true);
  };

  const openEditLeaveModal = (item: FlattenedLeave) => {
    setEditingLeave({ id: item.id, originalDriverId: item.driverId });
    setLeaveModalError(null);
    setLeaveDate(item.date);
    setLeaveDriverId(item.driverId);
    setLeaveType(item.leaveType || '特休');
    setLeavePeriod(item.period || '全天');
    setLeaveStartHour((item.startTime || '09:00').split(':')[0]);
    setLeaveEndHour((item.endTime || '10:00').split(':')[0]);
    setLeaveHours(item.hours || '8');
    setLeaveDeputy(item.deputy || '');
    setLeaveReason(item.reason || '');
    setLeaveModalOpen(true);
  };

  const closeLeaveModal = () => {
    if (leaveModalRef.current?.open) {
      leaveModalRef.current.close();
    }
    setLeaveModalOpen(false);
    setLeaveModalError(null);
    setEditingLeave(null);
  };

  const handleLeaveDriverChange = (nextDriverId: string) => {
    setLeaveModalError(null);
    setLeaveDriverId(nextDriverId);
    const drv = drivers.find((d) => d.id === nextDriverId);
    if (drv && !editingLeave) {
      setLeaveDeputy(drv.deputy || '');
    }
  };

  const handleLeavePeriodChange = (nextPeriod: string) => {
    setLeaveModalError(null);
    setLeavePeriod(nextPeriod);
    if (nextPeriod === '全天') {
      setLeaveHours('8');
    } else if (nextPeriod === '上午' || nextPeriod === '下午') {
      setLeaveHours('4');
    } else if (nextPeriod === '自訂時段') {
      const sh = parseInt(leaveStartHour, 10);
      let eh = parseInt(leaveEndHour, 10);
      if (Number.isNaN(eh) || eh <= sh) {
        eh = Math.min(24, (Number.isNaN(sh) ? 9 : sh) + 1);
        setLeaveEndHour(String(eh).padStart(2, '0'));
      }
      setLeaveHours(String(Math.max(1, eh - (Number.isNaN(sh) ? 9 : sh))));
    }
  };

  const handleLeaveStartHourChange = (nextStart: string) => {
    setLeaveModalError(null);
    setLeaveStartHour(nextStart);
    const sh = parseInt(nextStart, 10);
    let eh = parseInt(leaveEndHour, 10);
    if (eh <= sh) {
      eh = Math.min(24, sh + 1);
      setLeaveEndHour(String(eh).padStart(2, '0'));
    }
    setLeaveHours(String(Math.max(1, eh - sh)));
  };

  const handleLeaveEndHourChange = (nextEnd: string) => {
    setLeaveModalError(null);
    setLeaveEndHour(nextEnd);
    const sh = parseInt(leaveStartHour, 10);
    const eh = parseInt(nextEnd, 10);
    if (eh > sh) {
      setLeaveHours(String(eh - sh));
    }
  };

  const selectedDriverDispatchesOnLeaveDate = useMemo(() => {
    if (!leaveDate || !leaveDriverId) return [] as Dispatch[];
    return dispatches
      .filter((d) => d.date === leaveDate && d.driverId === leaveDriverId)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [dispatches, leaveDate, leaveDriverId]);

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeaveModalError(null);

    if (!leaveDate) {
      setLeaveModalError('請選擇請假日期');
      return;
    }
    if (!leaveDriverId) {
      setLeaveModalError('請選擇請假人員');
      return;
    }
    if (!leaveType) {
      setLeaveModalError('請選擇假別');
      return;
    }

    const isCustomPeriod = leavePeriod === '自訂時段';
    const customStartNum = parseInt(leaveStartHour, 10);
    const customEndNum = parseInt(leaveEndHour, 10);
    if (isCustomPeriod && customEndNum <= customStartNum) {
      setLeaveModalError('自訂時段的結束時間必須晚於開始時間，請重新選擇。');
      return;
    }

    const isNew = !editingLeave;
    const computedCustomHours = isCustomPeriod
      ? String(customEndNum - customStartNum)
      : leavePeriod === '全天'
        ? '8'
        : '4';

    const payload: DriverLeave = {
      id: isNew ? `LV${Date.now()}` : editingLeave.id,
      driverId: leaveDriverId,
      date: leaveDate,
      leaveType,
      period: leavePeriod,
      ...(isCustomPeriod
        ? {
            startTime: `${leaveStartHour}:00`,
            endTime: `${leaveEndHour}:00`,
          }
        : { startTime: '', endTime: '' }),
      hours: leaveHours.trim() || computedCustomHours,
      deputy: leaveDeputy,
      reason: leaveReason.trim(),
    };

    const prevDriverId = editingLeave?.originalDriverId;

    // 檢查請假當天該司機是否已有派車排程：若有則跳出提醒視窗讓使用者決定
    if (selectedDriverDispatchesOnLeaveDate.length > 0) {
      const driverName =
        drivers.find((d) => d.id === leaveDriverId)?.name || '該司機';
      setPendingConflictLeave({
        payload,
        isNew,
        prevDriverId,
        driverName,
        conflicts: selectedDriverDispatchesOnLeaveDate,
      });
      return;
    }

    closeLeaveModal();
    await saveDriverLeave(leaveDriverId, payload, isNew, prevDriverId);
    toast.success(isNew ? '請假紀錄已登記' : '請假紀錄已更新');
  };

  // 衝突處理 1：返回請假視窗更改請假日期
  const handleConflictChangeDate = () => {
    setPendingConflictLeave(null);
    toast.info('請於請假視窗內重新選取請假日期');
    setTimeout(() => {
      leaveDateInputRef.current?.focus();
    }, 80);
  };

  // 衝突處理 2：先登記請假並立即跳轉至「派車排程」重新安排派車
  const handleConflictGoReschedule = async () => {
    if (!pendingConflictLeave) return;
    const { payload, isNew, prevDriverId } = pendingConflictLeave;
    setPendingConflictLeave(null);
    closeLeaveModal();
    await saveDriverLeave(payload.driverId, payload, isNew, prevDriverId);
    toast.success('已登記請假，正在前往「派車排程」重新安排當日派車');
    navigate(`/dispatch?date=${encodeURIComponent(payload.date)}`);
  };

  // 衝突處理 3：僅先登記請假，稍後再調整派車
  const handleConflictSaveOnly = async () => {
    if (!pendingConflictLeave) return;
    const { payload, isNew, prevDriverId } = pendingConflictLeave;
    setPendingConflictLeave(null);
    closeLeaveModal();
    await saveDriverLeave(payload.driverId, payload, isNew, prevDriverId);
    toast.warning('已登記請假，請記得前往「派車排程」重新指派當日派車人員');
  };

  const handleConfirmDeleteLeave = async () => {
    if (!deleteLeaveTarget) return;
    const target = deleteLeaveTarget;
    setDeleteLeaveTarget(null);
    await deleteDriverLeave(target.driverId, target.id);
    if (editingLeave?.id === target.id) closeLeaveModal();
    toast.success(`已刪除「${target.driverName}」於 ${target.date} 的請假紀錄`);
  };

  const leaveCalendarCells = useMemo(() => {
    const daysInMonth = new Date(leaveYear, leaveMonthIdx + 1, 0).getDate();
    const firstDay = new Date(leaveYear, leaveMonthIdx, 1).getDay();

    const filteredLeaves = allLeaves.filter((l) => {
      if (leaveFilterDriverId && l.driverId !== leaveFilterDriverId) {
        return false;
      }
      if (leaveFilterType && l.leaveType !== leaveFilterType) {
        return false;
      }
      return true;
    });

    const cells: Array<{
      day: number | null;
      dateStr?: string;
      isToday?: boolean;
      isWeekend?: boolean;
      lunar?: TaiwanLunarInfo;
      items?: FlattenedLeave[];
    }> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${leaveYear}-${String(leaveMonthIdx + 1).padStart(
        2,
        '0'
      )}-${String(day).padStart(2, '0')}`;
      const dow = new Date(leaveYear, leaveMonthIdx, day).getDay();
      const lunar = getTaiwanLunarInfo(leaveYear, leaveMonthIdx + 1, day);
      const items = filteredLeaves.filter((l) => l.date === dateStr);

      cells.push({
        day,
        dateStr,
        isToday: dateStr === todayStr,
        isWeekend: dow === 0 || dow === 6,
        lunar,
        items,
      });
    }

    return cells;
  }, [
    leaveYear,
    leaveMonthIdx,
    allLeaves,
    leaveFilterDriverId,
    leaveFilterType,
    todayStr,
  ]);

  const leaveModalLunar = useMemo(
    () => getTaiwanLunarInfoFromDateStr(leaveDate),
    [leaveDate]
  );
  const leaveModalWeekday = useMemo(
    () => getWeekdayInfoFromDateStr(leaveDate),
    [leaveDate]
  );
  const selectedDateExistingLeaves = useMemo(
    () => allLeaves.filter((l) => l.date === leaveDate),
    [allLeaves, leaveDate]
  );

  const inputClass =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="space-y-5">
      {/* 頂部模組標頭 + 雙分頁切換（司機人事清單 / 請假管理） */}
      <section className="occ-panel relative overflow-hidden rounded-2xl">
        <div
          className="absolute inset-x-0 top-0 h-1 bg-teal-500"
          aria-hidden="true"
        />
        <div className="flex flex-col justify-between gap-3 px-4 pt-4 pb-3 sm:flex-row sm:items-center lg:px-6">
          <div className="flex items-center gap-2.5">
            <span className="occ-line-badge h-6 w-8 bg-teal-600 text-[10px] text-white dark:bg-teal-500 dark:text-slate-950">
              L6
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-500/25 bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                司機人事與請假管理
              </h2>
              <p className="font-mono-num text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                DRIVER PERSONNEL & LEAVE SCHEDULE
              </p>
            </div>
          </div>

          {/* 遵循 modern-web-guidance tabs 規範之可存取分頁列 */}
          <div
            role="tablist"
            aria-label="司機人事功能分頁"
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100/90 p-1 no-scrollbar dark:border-slate-700 dark:bg-slate-950"
          >
            <button
              ref={listTabRef}
              id={listTabId}
              type="button"
              role="tab"
              aria-selected={activeTab === 'list'}
              tabIndex={activeTab === 'list' ? 0 : -1}
              onClick={() => setActiveTab('list')}
              className={`occ-tab inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm cursor-pointer ${
                activeTab === 'list'
                  ? 'bg-white text-teal-700 shadow-xs dark:bg-slate-800 dark:text-teal-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>司機人事清單</span>
              <span className="font-mono-num rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[11px] text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                {drivers.length}
              </span>
            </button>

            <button
              ref={leaveTabRef}
              id={leaveTabId}
              type="button"
              role="tab"
              aria-selected={activeTab === 'leave'}
              tabIndex={activeTab === 'leave' ? 0 : -1}
              onClick={() => setActiveTab('leave')}
              className={`occ-tab inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm cursor-pointer ${
                activeTab === 'leave'
                  ? 'bg-white text-teal-700 shadow-xs dark:bg-slate-800 dark:text-teal-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>請假管理</span>
              <span className="font-mono-num rounded-md bg-teal-500/15 px-1.5 py-0.5 text-[11px] text-teal-700 dark:text-teal-300">
                {currentMonthLeaveCount}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* ==================== 分頁內容 1：司機人事清單 ==================== */}
      {activeTab === 'list' && (
        <div
          role="tabpanel"
          aria-labelledby={listTabId}
          className="space-y-5"
        >
          {/* 篩選、搜尋與新增控制列 */}
          <section className="occ-panel flex flex-col justify-between gap-4 rounded-2xl p-4 lg:flex-row lg:items-center lg:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="occ-readout font-mono-num rounded-lg px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-teal-300">
                符合人員：共 {filteredDrivers.length} 位
              </span>

              <select
                aria-label="依所屬單位篩選"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-teal-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="">全部單位</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:w-56 sm:flex-initial">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜尋姓名、單位、手機..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-teal-700 active:scale-[0.99] cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                新進人員
              </button>
            </div>
          </section>

          {/* 人員清單表格（最前方放置「修改」與「刪除」功能按鈕） */}
          <section className="occ-panel overflow-hidden rounded-2xl">
            <div
              tabIndex={0}
              role="region"
              aria-label="司機人事清單表格"
              className="fleet-table-wrapper"
            >
              <table className="fleet-table fleet-table-responsive text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                    <th className="w-36 px-4 py-3 whitespace-nowrap">操作</th>
                    <th className="px-4 py-3 whitespace-nowrap">姓名</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">
                      性別
                    </th>
                    <th className="px-4 py-3 whitespace-nowrap">所屬單位</th>
                    <th className="px-4 py-3 whitespace-nowrap">手機號碼</th>
                    <th className="px-4 py-3 whitespace-nowrap">代理人</th>
                    <th className="px-4 py-3 whitespace-nowrap">持有執照</th>
                    <th className="px-4 py-3 whitespace-nowrap">
                      疾病史 / 備註
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredDrivers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        data-no-label="true"
                        className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        {drivers.length === 0
                          ? '尚無司機人事資料，請點擊右上方「新進人員」新增'
                          : '找不到符合條件的司機資料'}
                      </td>
                    </tr>
                  ) : (
                    filteredDrivers.map((d) => (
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
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-600 hover:text-white dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white cursor-pointer"
                            >
                              <Edit3
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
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
                          data-label="姓名"
                          className="px-4 py-3 font-bold whitespace-nowrap text-teal-700 dark:text-teal-400"
                        >
                          {d.name}
                        </td>

                        <td
                          data-label="性別"
                          className="px-4 py-3 text-center whitespace-nowrap text-slate-600 dark:text-slate-300"
                        >
                          {d.gender || '-'}
                        </td>

                        <td
                          data-label="所屬單位"
                          className="px-4 py-3 whitespace-nowrap"
                        >
                          {d.department ? (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {d.department}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>

                        <td
                          data-label="手機號碼"
                          className="font-mono-num px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-200"
                        >
                          {d.phone || '-'}
                        </td>

                        <td
                          data-label="代理人"
                          className="px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-300"
                        >
                          {d.deputy || '無'}
                        </td>

                        <td
                          data-label="持有執照"
                          className="max-w-[200px] px-4 py-3 text-xs text-slate-600 dark:text-slate-300"
                        >
                          {d.licenses || '-'}
                        </td>

                        <td
                          data-label="疾病史 / 備註"
                          className="max-w-[220px] px-4 py-3 text-xs text-slate-500 dark:text-slate-400"
                        >
                          <div className="space-y-0.5">
                            {d.medical && (
                              <div>
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  疾病史：
                                </span>
                                {d.medical}
                              </div>
                            )}
                            {d.other && (
                              <div>
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  備註：
                                </span>
                                {d.other}
                              </div>
                            )}
                            {!d.medical && !d.other && '-'}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ==================== 分頁內容 2：請假管理（月曆＋農曆＋24節氣＋紅字六日） ==================== */}
      {activeTab === 'leave' && (
        <div
          role="tabpanel"
          aria-labelledby={leaveTabId}
          className="space-y-4"
        >
          {/* 操作引導列 */}
          <div className="occ-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-sm">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-teal-500/30 bg-teal-500/10 text-teal-600 dark:text-teal-400">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <span className="font-bold text-slate-900 dark:text-white">
                  先點選月曆日期，即可登記請假人員與假別資料
                </span>
                <span className="ml-2 hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
                  — 支援台灣農曆與 24 節氣標示；點選既有請假卡片可立即修改或刪除
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openCreateLeaveForDate(todayStr)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              登記今日請假
            </button>
          </div>

          {/* 請假互動月曆主體 */}
          <section className="occ-panel overflow-hidden rounded-2xl">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3.5 sm:flex-row sm:items-center sm:px-6 dark:border-slate-800 dark:bg-[#091224]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setLeaveMonth(new Date(leaveYear, leaveMonthIdx - 1, 1))
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  aria-label="上一個月"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h3 className="font-mono-num min-w-[130px] text-center text-lg font-bold tracking-wide text-slate-900 dark:text-white">
                  {leaveYear} 年 {leaveMonthIdx + 1} 月
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setLeaveMonth(new Date(leaveYear, leaveMonthIdx + 1, 1))
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  aria-label="下一個月"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setLeaveMonth(
                      new Date(now.getFullYear(), now.getMonth(), 1)
                    );
                  }}
                  className="ml-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                >
                  本月
                </button>
              </div>

              {/* 篩選器：司機與假別 */}
              <div className="flex flex-wrap items-center gap-2">
                <Filter
                  className="h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <select
                  aria-label="篩選請假司機"
                  value={leaveFilterDriverId}
                  onChange={(e) => setLeaveFilterDriverId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="">全部司機</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="篩選假別"
                  value={leaveFilterType}
                  onChange={(e) => setLeaveFilterType(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-teal-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="">全部假別</option>
                  {LEAVE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                {(leaveFilterDriverId || leaveFilterType) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLeaveFilterDriverId('');
                      setLeaveFilterType('');
                    }}
                    className="rounded-lg bg-slate-200/80 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto p-3 sm:p-5 custom-scrollbar">
              <div className="min-w-[820px]">
                {/* 星期標題列（週六、週日明顯紅色醒目標示） */}
                <div className="mb-2.5 grid grid-cols-7 gap-2 text-center text-xs">
                  {WEEKDAYS.map((label, idx) => {
                    const isWeekendCol = idx === 0 || idx === 6;
                    return (
                      <div
                        key={label}
                        className={`rounded-lg py-2 ${
                          isWeekendCol
                            ? 'bg-red-600 font-extrabold text-white shadow-xs ring-1 ring-red-700/40 dark:bg-red-600/90 dark:text-white dark:ring-red-400/50'
                            : 'bg-slate-100/80 font-bold text-slate-600 dark:bg-slate-800/70 dark:text-slate-300'
                        }`}
                      >
                        週{label}
                      </div>
                    );
                  })}
                </div>

                {/* 月曆格線 */}
                <div className="grid grid-cols-7 gap-2">
                  {leaveCalendarCells.map((cell, idx) => {
                    if (cell.day === null || !cell.dateStr || !cell.lunar) {
                      return (
                        <div
                          key={`leave-empty-${idx}`}
                          className="min-h-[138px] rounded-xl bg-slate-50/70 dark:bg-slate-950/40"
                        />
                      );
                    }

                    const isSelectedDay =
                      leaveModalOpen && leaveDate === cell.dateStr;

                    let cellStyle =
                      'border-slate-200 bg-white hover:border-teal-400 hover:bg-teal-50/20 dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-teal-500/60';
                    if (cell.isWeekend) {
                      cellStyle =
                        'border-red-300 bg-red-50/70 hover:border-red-500 hover:bg-red-100/60 dark:border-red-700/80 dark:bg-red-950/35 dark:hover:border-red-400';
                    }
                    if (cell.isToday) {
                      cellStyle = cell.isWeekend
                        ? 'border-red-600 bg-red-100/75 ring-2 ring-red-500/40 dark:border-red-500 dark:bg-red-950/55'
                        : 'border-cyan-500 bg-cyan-50/50 ring-2 ring-cyan-500/30 dark:border-cyan-400 dark:bg-cyan-950/30';
                    }
                    if (isSelectedDay) {
                      cellStyle +=
                        ' ring-2 ring-teal-500 border-teal-500 dark:ring-teal-400';
                    }

                    let dayBadgeStyle = 'text-slate-800 dark:text-slate-200';
                    if (cell.isToday && cell.isWeekend) {
                      dayBadgeStyle =
                        'bg-red-600 text-white shadow-sm ring-2 ring-red-300 dark:ring-red-400/60';
                    } else if (cell.isToday) {
                      dayBadgeStyle =
                        'bg-cyan-600 text-white shadow-sm ring-2 ring-cyan-200 dark:bg-cyan-500 dark:text-slate-950 dark:ring-cyan-400/50';
                    } else if (cell.isWeekend) {
                      dayBadgeStyle =
                        'bg-red-600 text-white font-extrabold shadow-xs dark:bg-red-600 dark:text-white';
                    }

                    return (
                      <div
                        key={cell.dateStr}
                        role="button"
                        tabIndex={0}
                        onClick={() => openCreateLeaveForDate(cell.dateStr!)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openCreateLeaveForDate(cell.dateStr!);
                          }
                        }}
                        aria-label={`${cell.dateStr} ${cell.lunar.fullLabel}${
                          cell.lunar.solarTerm ? ` ${cell.lunar.solarTerm}` : ''
                        }，點選登記請假`}
                        className={`group/cell relative flex min-h-[138px] cursor-pointer flex-col rounded-xl border p-2 text-left transition ${cellStyle}`}
                      >
                        {/* 日期、台灣農曆與 24 節氣標頭 */}
                        <div className="mb-1.5 flex items-start gap-1.5">
                          <span
                            className={`font-mono-num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${dayBadgeStyle}`}
                          >
                            {cell.day}
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col pt-0.5 leading-tight">
                            <span
                              className={`whitespace-nowrap text-[11px] ${
                                cell.lunar.isFirstDay
                                  ? 'font-bold text-teal-700 dark:text-teal-300'
                                  : cell.isWeekend
                                    ? 'font-bold text-red-700 dark:text-red-300'
                                    : 'font-medium text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {cell.lunar.shortLabel}
                            </span>
                            {cell.lunar.solarTerm && (
                              <span className="mt-0.5 inline-flex w-fit items-center rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] leading-none font-bold whitespace-nowrap text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-300">
                                {cell.lunar.solarTerm}
                              </span>
                            )}
                          </div>

                          <span className="pointer-events-none absolute top-1.5 right-1.5 inline-flex shrink-0 items-center gap-0.5 rounded-md bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-0 shadow-xs transition group-hover/cell:opacity-100">
                            <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                            請假
                          </span>
                        </div>

                        {/* 當日請假人員清單 */}
                        <div className="max-h-44 flex-1 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                          {(cell.items || []).map((lv) => {
                            const isEditingThis =
                              leaveModalOpen && editingLeave?.id === lv.id;
                            return (
                              <div
                                key={lv.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditLeaveModal(lv);
                                }}
                                className={`group relative cursor-pointer rounded-lg p-1.5 text-left transition select-none ${getLeaveBadgeClasses(
                                  lv.leaveType
                                )} ${
                                  isEditingThis
                                    ? 'ring-2 ring-amber-300 ring-offset-1 dark:ring-offset-slate-900'
                                    : 'opacity-95 hover:opacity-100'
                                }`}
                              >
                                <div className="flex items-center gap-1 pr-4 text-[11px] leading-tight font-bold">
                                  <span className="truncate">
                                    {lv.driverName}
                                  </span>
                                  <span className="shrink-0 rounded bg-black/20 px-1 py-0.5 text-[10px]">
                                    {lv.leaveType}
                                  </span>
                                </div>
                                <div className="mt-0.5 truncate text-[10px] leading-tight opacity-90">
                                  <span className="font-mono-num">
                                    {formatLeavePeriodDisplay(lv)}
                                  </span>
                                  {lv.hours ? ` (${lv.hours}h)` : ''}
                                  {lv.deputy ? ` · 代:${lv.deputy}` : ''}
                                </div>
                                {lv.reason && (
                                  <div className="truncate text-[10px] leading-tight opacity-80">
                                    {lv.reason}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteLeaveTarget(lv);
                                  }}
                                  aria-label={`刪除 ${lv.driverName} 的請假紀錄`}
                                  className="absolute top-1 right-1 rounded-full bg-black/30 p-0.5 text-white opacity-100 transition hover:bg-rose-700 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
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
        </div>
      )}

      {/* ==================== 原生 Modal 1：新增 / 修改司機人事資料 ==================== */}
      <dialog
        ref={modalRef}
        aria-labelledby={modalTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-2xl border border-teal-500/35 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-teal-500/40 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div className="h-1 w-full shrink-0 bg-teal-500" aria-hidden="true" />
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-[#08101f]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300">
              {editingId ? (
                <Edit3 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Users className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <h1
              id={modalTitleId}
              className="text-base font-bold text-slate-900 sm:text-lg dark:text-white"
            >
              {editingId ? '修改司機人事資料' : '新增新進人員'}
            </h1>
          </div>

          <button
            type="button"
            onClick={closeModal}
            aria-label="關閉人事編輯視窗"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          {modalError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-800 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <span>{modalError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                姓名 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                autoFocus
                value={form.name}
                onChange={(e) => {
                  setModalError(null);
                  setForm((f) => ({ ...f, name: e.target.value }));
                }}
                className={`font-bold text-teal-700 dark:text-teal-400 ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                性別
              </label>
              <select
                value={form.gender}
                onChange={(e) =>
                  setForm((f) => ({ ...f, gender: e.target.value }))
                }
                className={inputClass}
              >
                <option value="男">男</option>
                <option value="女">女</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                所屬單位
              </label>
              <input
                type="text"
                value={form.department}
                onChange={(e) =>
                  setForm((f) => ({ ...f, department: e.target.value }))
                }
                placeholder="例如：物流一部"
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                手機號碼
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone: e.target.value }))
                }
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                代理人（依同所屬單位篩選）
              </label>
              <select
                value={
                  deputyCandidates.some((c) => c.name === form.deputy)
                    ? form.deputy
                    : ''
                }
                onChange={(e) =>
                  setForm((f) => ({ ...f, deputy: e.target.value }))
                }
                className={inputClass}
              >
                <option value="">無</option>
                {deputyCandidates.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                其他備註
              </label>
              <input
                type="text"
                value={form.other}
                onChange={(e) =>
                  setForm((f) => ({ ...f, other: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                相關持有執照
              </label>
              <textarea
                rows={2}
                value={form.licenses}
                onChange={(e) =>
                  setForm((f) => ({ ...f, licenses: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                疾病史記錄
              </label>
              <textarea
                rows={2}
                value={form.medical}
                onChange={(e) =>
                  setForm((f) => ({ ...f, medical: e.target.value }))
                }
                className={inputClass}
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-teal-700 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              儲存資料
            </button>
          </div>
        </form>
      </dialog>

      {/* ==================== 原生 Modal 2：點選月曆日期登記／修改請假 ==================== */}
      <dialog
        ref={leaveModalRef}
        aria-labelledby={leaveModalTitleId}
        {...({ closedby: 'none' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl border border-teal-500/35 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-teal-500/40 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div className="h-1 w-full shrink-0 bg-teal-500" aria-hidden="true" />
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-[#08101f]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300">
              {editingLeave ? (
                <Edit3 className="h-5 w-5" aria-hidden="true" />
              ) : (
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h1
                id={leaveModalTitleId}
                className="text-base font-bold text-slate-900 sm:text-lg dark:text-white"
              >
                {editingLeave ? '修改請假紀錄' : '登記司機請假'}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span
                  className={`font-mono-num rounded-md px-2 py-0.5 font-bold ${
                    leaveModalWeekday.isWeekend
                      ? 'bg-red-600 text-white'
                      : 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-300'
                  }`}
                >
                  {leaveDate}（{leaveModalWeekday.label}）
                </span>
                {leaveModalLunar && (
                  <span className="rounded-md bg-slate-200/80 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {leaveModalLunar.fullLabel}
                  </span>
                )}
                {leaveModalLunar?.solarTerm && (
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-300">
                    節氣：{leaveModalLunar.solarTerm}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={closeLeaveModal}
            aria-label="關閉請假登記視窗"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleLeaveSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          {leaveModalError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-800 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <span>{leaveModalError}</span>
            </div>
          )}

          {/* 當日該司機已有派車排程的即時衝突警示 */}
          {selectedDriverDispatchesOnLeaveDate.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border-2 border-amber-400/90 bg-amber-50/90 p-3.5 text-xs dark:border-amber-500/60 dark:bg-amber-950/45"
            >
              <div className="flex items-start gap-2 font-bold text-amber-900 dark:text-amber-200">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>
                  注意：「
                  {drivers.find((d) => d.id === leaveDriverId)?.name || '該司機'}
                  」於 {leaveDate} 當天已有{' '}
                  {selectedDriverDispatchesOnLeaveDate.length}{' '}
                  筆已排定之派車！送出時將跳出提醒，供您選擇重新安排派車或更改請假日期。
                </span>
              </div>
              <div className="mt-2 space-y-1 pl-6">
                {selectedDriverDispatchesOnLeaveDate.map((dp) => {
                  const plate =
                    vehicles.find((v) => v.id === dp.vehicleId)?.plate ||
                    '未知車輛';
                  const venName =
                    vendors.find((v) => v.id === dp.vendorId)?.name ||
                    '未知廠商';
                  return (
                    <div
                      key={dp.id}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200/80 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:border-amber-500/30 dark:bg-slate-900/75 dark:text-slate-200"
                    >
                      <span className="font-mono-num font-bold text-amber-700 dark:text-amber-300">
                        {dp.startTime} - {dp.endTime}
                      </span>
                      <span className="font-mono-num inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                        <Car className="h-3 w-3" aria-hidden="true" />
                        {plate}
                      </span>
                      <span className="truncate">{venName}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 當日既有請假人員參考 */}
          {selectedDateExistingLeaves.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 text-teal-500" aria-hidden="true" />
                當日已有 {selectedDateExistingLeaves.length} 筆請假紀錄
              </div>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto custom-scrollbar">
                {selectedDateExistingLeaves.map((item) => {
                  const isSelf = editingLeave?.id === item.id;
                  return (
                    <span
                      key={item.id}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${
                        isSelf
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span>{item.driverName}</span>
                      <span className="font-mono-num opacity-75">
                        ({item.leaveType} · {formatLeavePeriodDisplay(item)})
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="leave-modal-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                請假日期 <span className="text-rose-500">*</span>
              </label>
              <input
                ref={leaveDateInputRef}
                id="leave-modal-date"
                type="date"
                value={leaveDate}
                onChange={(e) => {
                  setLeaveModalError(null);
                  setLeaveDate(e.target.value);
                }}
                className={`font-mono-num cursor-pointer ${inputClass}`}
              />
            </div>

            <div>
              <label
                htmlFor="leave-modal-driver"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                1. 請假人員 <span className="text-rose-500">*</span>
              </label>
              <select
                id="leave-modal-driver"
                autoFocus
                value={leaveDriverId}
                onChange={(e) => handleLeaveDriverChange(e.target.value)}
                className={inputClass}
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.department ? `（${d.department}）` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="leave-modal-type"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                2. 假別 <span className="text-rose-500">*</span>
              </label>
              <select
                id="leave-modal-type"
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className={inputClass}
              >
                {LEAVE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="leave-modal-period"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                3. 請假時段
              </label>
              <select
                id="leave-modal-period"
                value={leavePeriod}
                onChange={(e) => handleLeavePeriodChange(e.target.value)}
                className={inputClass}
              >
                {LEAVE_PERIODS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="leave-modal-hours"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                4. 請假時數 (小時)
              </label>
              <input
                id="leave-modal-hours"
                type="number"
                step="0.5"
                min="0.5"
                max="24"
                value={leaveHours}
                onChange={(e) => setLeaveHours(e.target.value)}
                placeholder="例如：8"
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            {leavePeriod === '自訂時段' && (
              <div className="sm:col-span-2 rounded-xl border border-teal-300/80 bg-teal-50/60 p-3.5 dark:border-teal-500/40 dark:bg-teal-950/30">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-teal-800 dark:text-teal-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    自訂請假時段（以 1 小時為單位）
                  </span>
                  <span className="font-mono-num rounded-md bg-teal-600/15 px-2 py-0.5 text-[11px] text-teal-800 dark:bg-teal-400/15 dark:text-teal-300">
                    {leaveStartHour}:00 - {leaveEndHour}:00
                    {parseInt(leaveEndHour, 10) > parseInt(leaveStartHour, 10)
                      ? `（共 ${
                          parseInt(leaveEndHour, 10) -
                          parseInt(leaveStartHour, 10)
                        } 小時）`
                      : '（請確認結束時間）'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="leave-modal-start-hour"
                      className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      開始時間 (整點)
                    </label>
                    <select
                      id="leave-modal-start-hour"
                      value={leaveStartHour}
                      onChange={(e) =>
                        handleLeaveStartHourChange(e.target.value)
                      }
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
                      htmlFor="leave-modal-end-hour"
                      className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      結束時間 (整點)
                    </label>
                    <select
                      id="leave-modal-end-hour"
                      value={leaveEndHour}
                      onChange={(e) => handleLeaveEndHourChange(e.target.value)}
                      className={`font-mono-num text-center font-bold ${inputClass}`}
                    >
                      {LEAVE_END_HOUR_OPTIONS.map((h) => (
                        <option
                          key={h}
                          value={h}
                          disabled={
                            parseInt(h, 10) <= parseInt(leaveStartHour, 10)
                          }
                        >
                          {h}:00
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div className="sm:col-span-2">
              <label
                htmlFor="leave-modal-deputy"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                5. 職務代理人
              </label>
              <select
                id="leave-modal-deputy"
                value={leaveDeputy}
                onChange={(e) => setLeaveDeputy(e.target.value)}
                className={inputClass}
              >
                <option value="">無指定代理人</option>
                {leaveDeputyCandidates.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                    {c.department ? `（${c.department}）` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="leave-modal-reason"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                6. 請假事由 / 備註
              </label>
              <textarea
                id="leave-modal-reason"
                rows={2}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="輸入請假事由或交接備註（選填）"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              {editingLeave && (
                <button
                  type="button"
                  onClick={() => {
                    const current = allLeaves.find(
                      (l) => l.id === editingLeave.id
                    );
                    if (current) setDeleteLeaveTarget(current);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  刪除此筆請假
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={closeLeaveModal}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-teal-700 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {editingLeave ? '儲存修改' : '確認登記請假'}
              </button>
            </div>
          </div>
        </form>
      </dialog>

      {/* 確認刪除司機人事 */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除司機人事資料"
        description={`您確定要刪除「${deleteTarget?.name || ''}」的人事資料嗎？刪除後將無法復原。`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* 確認刪除請假紀錄 */}
      <ConfirmDialog
        open={Boolean(deleteLeaveTarget)}
        title="確認刪除請假紀錄"
        description={`您確定要移除「${deleteLeaveTarget?.driverName || ''}」於 ${deleteLeaveTarget?.date || ''} 的${deleteLeaveTarget?.leaveType || '請假'}紀錄嗎？`}
        onConfirm={handleConfirmDeleteLeave}
        onCancel={() => setDeleteLeaveTarget(null)}
      />

      {/* 請假當天與既有派車衝突提醒跳窗 */}
      <dialog
        ref={conflictDialogRef}
        aria-labelledby={conflictDialogTitleId}
        {...({ closedby: 'none' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-hidden rounded-2xl border-2 border-amber-500/70 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-amber-400/70 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div className="h-1.5 w-full shrink-0 bg-amber-500" aria-hidden="true" />
        <div className="flex shrink-0 items-start gap-3 border-b border-slate-200 bg-amber-50/70 px-5 py-4 dark:border-slate-800 dark:bg-amber-950/35">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="font-mono-num text-[10px] font-bold tracking-widest text-amber-700 uppercase dark:text-amber-400">
              OCC DISPATCH CONFLICT ALERT
            </span>
            <h1
              id={conflictDialogTitleId}
              className="mt-0.5 text-base font-bold text-slate-900 sm:text-lg dark:text-white"
            >
              請假與既有派車排程衝突提醒
            </h1>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar">
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
            司機{' '}
            <strong className="text-teal-700 dark:text-teal-300">
              {pendingConflictLeave?.driverName}
            </strong>{' '}
            於{' '}
            <strong className="font-mono-num text-amber-700 dark:text-amber-300">
              {pendingConflictLeave?.payload.date}
            </strong>{' '}
            當天已有{' '}
            <strong className="font-mono-num text-rose-600 dark:text-rose-400">
              {pendingConflictLeave?.conflicts.length || 0}
            </strong>{' '}
            筆已排定之派車任務：
          </p>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            {(pendingConflictLeave?.conflicts || []).map((dp) => {
              const plate =
                vehicles.find((v) => v.id === dp.vehicleId)?.plate ||
                '未知車輛';
              const venName =
                vendors.find((v) => v.id === dp.vendorId)?.name || '未知廠商';
              return (
                <div
                  key={dp.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num rounded bg-slate-900 px-2 py-0.5 font-bold text-cyan-300">
                      {dp.startTime} - {dp.endTime}
                    </span>
                    <span className="font-mono-num text-sky-700 dark:text-sky-300">
                      {plate}
                    </span>
                  </div>
                  <span className="text-slate-700 dark:text-slate-200">
                    {venName}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            請確認您要「先登記請假並前往重新安排派車」，或是「更改請假的日期」：
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:flex-wrap sm:justify-end dark:border-slate-800 dark:bg-[#070e1c]">
          <button
            type="button"
            autoFocus
            onClick={handleConflictChangeDate}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            更改請假日期
          </button>
          <button
            type="button"
            onClick={handleConflictSaveOnly}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25 cursor-pointer"
          >
            僅先登記請假
          </button>
          <button
            type="button"
            onClick={handleConflictGoReschedule}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 cursor-pointer"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            登記請假並前往重新安排派車
          </button>
        </div>
      </dialog>
    </div>
  );
}
