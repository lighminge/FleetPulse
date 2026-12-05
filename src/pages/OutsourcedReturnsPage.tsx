import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  Car,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Package,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  Truck,
  UserX,
  Users,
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
} from '../lib/dateUtils';
import { getVendorRegionLabel } from '../lib/taiwanPostal';
import type {
  Dispatch,
  Driver,
  DriverLeave,
  MaterialContainerType,
  OutsourcedReturn,
} from '../types/fleet';

const CONTAINER_OPTIONS: MaterialContainerType[] = ['鐵桶', '塑膠箱', '紙箱'];

type FilterTab = 'all' | 'pending' | 'dispatched';

function getDriverLeavesOnDate(
  driver: Driver,
  targetDate: string
): DriverLeave[] {
  if (!targetDate) return [];
  return (driver.leaveLogs || []).filter((l) => l.date === targetDate);
}

function formatLeavePeriod(leave: DriverLeave): string {
  if (leave.period === '自訂時段' && leave.startTime && leave.endTime) {
    return `${leave.startTime}-${leave.endTime}`;
  }
  return leave.period || '全天';
}

function formatLeaveSummary(leaves: DriverLeave[]): string {
  return leaves
    .map(
      (l) =>
        `${l.leaveType} ${formatLeavePeriod(l)}${l.hours ? `(${l.hours}h)` : ''}`
    )
    .join('、');
}

function getContainerBadgeStyle(type: MaterialContainerType): string {
  if (type === '鐵桶') {
    return 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300';
  }
  if (type === '塑膠箱') {
    return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  return 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300';
}

function formatNowTimestamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function hasDriverDispatchConflict(
  dispatches: Dispatch[],
  driverId: string,
  date: string,
  startTime: string,
  endTime: string,
  ignoreId?: string | null
): Dispatch | undefined {
  return dispatches.find((d) => {
    if (d.id === ignoreId) return false;
    if (d.driverId !== driverId || d.date !== date) return false;
    return startTime < d.endTime && endTime > d.startTime;
  });
}

export function OutsourcedReturnsPage() {
  const vendors = useFleetStore((s) => s.vendors);
  const drivers = useFleetStore((s) => s.drivers);
  const vehicles = useFleetStore((s) => s.vehicles);
  const dispatches = useFleetStore((s) => s.dispatches);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const saveOutsourcedReturn = useFleetStore((s) => s.saveOutsourcedReturn);
  const deleteOutsourcedReturn = useFleetStore((s) => s.deleteOutsourcedReturn);
  const saveDispatch = useFleetStore((s) => s.saveDispatch);

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.isScrapped !== '是'),
    [vehicles]
  );

  // 登錄／編輯表單狀態
  const [editingReturnId, setEditingReturnId] = useState<string | null>(null);
  const [vendorSearchKeyword, setVendorSearchKeyword] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [materialName, setMaterialName] = useState('');
  const [containerType, setContainerType] =
    useState<MaterialContainerType>('鐵桶');
  const [containerQty, setContainerQty] = useState('1');
  const [notes, setNotes] = useState('');
  const materialInputRef = useRef<HTMLInputElement>(null);

  // 關鍵字篩選廠商卡片
  const matchedVendors = useMemo(() => {
    const q = vendorSearchKeyword.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter((v) => {
      const region = getVendorRegionLabel(v);
      const hay = [
        v.name,
        region,
        v.postalCode || '',
        v.address1 || '',
        v.nature || '',
        v.taxId || '',
        v.contact || '',
        v.phone1 || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [vendors, vendorSearchKeyword]);

  const selectedEntryVendor = useMemo(
    () => (vendorId ? vendors.find((v) => v.id === vendorId) : undefined),
    [vendors, vendorId]
  );

  // 清單篩選
  const [activeTab, setActiveTab] = useState<FilterTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<OutsourcedReturn | null>(
    null
  );

  // 安排派車 Dialog 狀態
  const dispatchDialogRef = useRef<HTMLDialogElement>(null);
  const dispatchTitleId = useId();
  const [dispatchTarget, setDispatchTarget] = useState<OutsourcedReturn | null>(
    null
  );
  const [planDate, setPlanDate] = useState(() => getTodayString());
  const [planStartHour, setPlanStartHour] = useState('09');
  const [planEndHour, setPlanEndHour] = useState('11');
  const [planDriverId, setPlanDriverId] = useState('');
  const [planVehicleId, setPlanVehicleId] = useState('');
  const [planError, setPlanError] = useState<string | null>(null);

  const openNativeDatePicker = (e: React.MouseEvent<HTMLInputElement>) => {
    try {
      e.currentTarget.showPicker?.();
    } catch {
      // 靜默略過不支援 showPicker 的環境
    }
  };

  // 同步原生 <dialog> 開關並鎖定誤觸外層或 Esc 關閉
  useEffect(() => {
    const dialog = dispatchDialogRef.current;
    if (!dialog) return;
    if (dispatchTarget && !dialog.open) {
      dialog.showModal();
    } else if (!dispatchTarget && dialog.open) {
      dialog.close();
    }
  }, [dispatchTarget]);

  useEffect(() => {
    const dialog = dispatchDialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
      setDispatchTarget(null);
      setPlanError(null);
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // 統計數據
  const stats = useMemo(() => {
    let pendingCount = 0;
    let dispatchedCount = 0;
    const pendingContainers: Record<MaterialContainerType, number> = {
      鐵桶: 0,
      塑膠箱: 0,
      紙箱: 0,
    };

    for (const item of outsourcedReturns) {
      const linkedExists =
        item.status === 'dispatched' &&
        item.dispatchId &&
        dispatches.some((d) => d.id === item.dispatchId);

      if (linkedExists) {
        dispatchedCount++;
      } else {
        pendingCount++;
        const qty = Math.max(0, Number(item.containerQty) || 0);
        if (item.containerType in pendingContainers) {
          pendingContainers[item.containerType] += qty;
        }
      }
    }

    return {
      total: outsourcedReturns.length,
      pendingCount,
      dispatchedCount,
      pendingContainers,
    };
  }, [outsourcedReturns, dispatches]);

  // 排序與篩選清單
  const filteredReturns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return outsourcedReturns
      .map((item) => {
        const linkedDispatch = item.dispatchId
          ? dispatches.find((d) => d.id === item.dispatchId)
          : undefined;
        const effectiveStatus: 'pending' | 'dispatched' =
          item.status === 'dispatched' && linkedDispatch
            ? 'dispatched'
            : 'pending';
        return { item, linkedDispatch, effectiveStatus };
      })
      .filter(({ item, effectiveStatus }) => {
        if (activeTab === 'pending' && effectiveStatus !== 'pending') {
          return false;
        }
        if (activeTab === 'dispatched' && effectiveStatus !== 'dispatched') {
          return false;
        }
        if (!q) return true;

        const ven = vendors.find((v) => v.id === item.vendorId);
        const region = getVendorRegionLabel(ven);
        const hay = [
          ven?.name || '',
          region,
          item.materialName,
          item.containerType,
          String(item.containerQty),
          item.notes || '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (a.effectiveStatus !== b.effectiveStatus) {
          return a.effectiveStatus === 'pending' ? -1 : 1;
        }
        return (b.item.createdAt || '').localeCompare(a.item.createdAt || '');
      });
  }, [outsourcedReturns, dispatches, activeTab, searchQuery, vendors]);

  // 安排派車視窗：依選定日期計算各司機請假狀態與已排時段
  const dayDispatchesForPlan = useMemo(
    () =>
      dispatches
        .filter((d) => d.date === planDate)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '')),
    [dispatches, planDate]
  );

  const driverLeaveMapOnPlanDate = useMemo(() => {
    const map = new Map<string, DriverLeave[]>();
    for (const d of drivers) {
      const leaves = getDriverLeavesOnDate(d, planDate);
      if (leaves.length > 0) {
        map.set(d.id, leaves);
      }
    }
    return map;
  }, [drivers, planDate]);

  const planStartTime = `${planStartHour}:00`;
  const planEndTime = `${planEndHour}:00`;
  const planHours = calculateDispatchHours(planStartHour, planEndHour);

  const existingLinkedDispatch = useMemo(() => {
    if (!dispatchTarget?.dispatchId) return undefined;
    return dispatches.find((d) => d.id === dispatchTarget.dispatchId);
  }, [dispatchTarget, dispatches]);

  const resetEntryForm = () => {
    setEditingReturnId(null);
    setVendorSearchKeyword('');
    setVendorId('');
    setMaterialName('');
    setContainerType('鐵桶');
    setContainerQty('1');
    setNotes('');
  };

  const buildValidatedEntry = (): OutsourcedReturn | null => {
    if (!vendorId) {
      toast.error('請先選擇託外物料已完工的廠商');
      return null;
    }
    const trimmedName = materialName.trim();
    if (!trimmedName) {
      toast.error('請輸入物料名稱');
      return null;
    }
    const parsedQty = Math.floor(Number(containerQty));
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      toast.error('容器數量需為大於等於 1 的整數');
      return null;
    }

    const existing = editingReturnId
      ? outsourcedReturns.find((x) => x.id === editingReturnId)
      : undefined;

    const payload: OutsourcedReturn = {
      id: existing ? existing.id : `OR-${Date.now()}`,
      vendorId,
      materialName: trimmedName,
      containerType,
      containerQty: parsedQty,
      notes: notes.trim(),
      createdAt: existing ? existing.createdAt : formatNowTimestamp(),
      status: existing?.status || 'pending',
    };

    if (existing?.dispatchId) {
      payload.dispatchId = existing.dispatchId;
      payload.dispatchedDate = existing.dispatchedDate;
      payload.dispatchedStartTime = existing.dispatchedStartTime;
      payload.dispatchedEndTime = existing.dispatchedEndTime;
      payload.dispatchedDriverId = existing.dispatchedDriverId;
      payload.dispatchedVehicleId = existing.dispatchedVehicleId;
    }

    return payload;
  };

  const handleSavePendingOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    const entry = buildValidatedEntry();
    if (!entry) return;

    await saveOutsourcedReturn(entry);
    toast.success(
      editingReturnId
        ? '已更新託外回廠物料資料'
        : '已登錄待回廠物料，可隨時於下方安排空檔派車'
    );
    resetEntryForm();
    setActiveTab('pending');
  };

  const openDispatchPlanner = (item: OutsourcedReturn) => {
    const linked = item.dispatchId
      ? dispatches.find((d) => d.id === item.dispatchId)
      : undefined;

    const initialDate = linked?.date || getTodayString();
    const initialStart = linked?.startTime
      ? linked.startTime.slice(0, 2)
      : '09';
    const initialEnd = linked?.endTime ? linked.endTime.slice(0, 2) : '11';
    const initStartStr = `${initialStart}:00`;
    const initEndStr = `${initialEnd}:00`;

    // 自動挑出當日未請假且無衝突的司機（若為編輯現有派車則保留原司機）
    const availableDriver =
      (linked?.driverId &&
      getDriverLeavesOnDate(
        drivers.find((d) => d.id === linked.driverId) || ({} as Driver),
        initialDate
      ).length === 0
        ? linked.driverId
        : '') ||
      drivers.find(
        (d) =>
          getDriverLeavesOnDate(d, initialDate).length === 0 &&
          !hasDriverDispatchConflict(
            dispatches,
            d.id,
            initialDate,
            initStartStr,
            initEndStr,
            linked?.id
          )
      )?.id ||
      drivers.find((d) => getDriverLeavesOnDate(d, initialDate).length === 0)
        ?.id ||
      '';

    // 自動挑出當日該時段無衝突的服役車輛
    const availableVehicle =
      linked?.vehicleId ||
      activeVehicles.find(
        (v) =>
          !hasDispatchConflict(dispatches, {
            date: initialDate,
            vehicleId: v.id,
            startHour: initialStart,
            endHour: initialEnd,
            excludeId: linked?.id,
          })
      )?.id ||
      activeVehicles[0]?.id ||
      '';

    setPlanDate(initialDate);
    setPlanStartHour(initialStart);
    setPlanEndHour(initialEnd);
    setPlanDriverId(availableDriver);
    setPlanVehicleId(availableVehicle);
    setPlanError(null);
    setDispatchTarget(item);
  };

  const handleSaveAndDispatchNow = async () => {
    const entry = buildValidatedEntry();
    if (!entry) return;

    await saveOutsourcedReturn(entry);
    resetEntryForm();
    openDispatchPlanner(entry);
  };

  const handleEditEntry = (item: OutsourcedReturn) => {
    setEditingReturnId(item.id);
    setVendorId(item.vendorId);
    setMaterialName(item.materialName);
    setContainerType(item.containerType);
    setContainerQty(String(item.containerQty));
    setNotes(item.notes || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlanDateChange = (nextDate: string) => {
    setPlanDate(nextDate);
    setPlanError(null);

    if (planDriverId) {
      const selectedDrv = drivers.find((d) => d.id === planDriverId);
      if (selectedDrv && getDriverLeavesOnDate(selectedDrv, nextDate).length > 0) {
        setPlanDriverId('');
      }
    }
  };

  const handlePlanStartHourChange = (nextStart: string) => {
    setPlanError(null);
    setPlanStartHour(nextStart);
    setPlanEndHour(getNextHourString(nextStart));
  };

  const closeDispatchDialog = () => {
    dispatchDialogRef.current?.close('');
    setDispatchTarget(null);
    setPlanError(null);
  };

  const handleConfirmGenerateDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchTarget) return;

    if (!planDate) {
      setPlanError('請選擇派車日期');
      return;
    }
    if (parseInt(planEndHour, 10) <= parseInt(planStartHour, 10)) {
      setPlanError('結束時間必須晚於開始時間');
      return;
    }
    if (!planDriverId) {
      setPlanError('請選擇派車司機');
      return;
    }

    const selectedDriver = drivers.find((d) => d.id === planDriverId);
    if (selectedDriver) {
      const leaves = getDriverLeavesOnDate(selectedDriver, planDate);
      if (leaves.length > 0) {
        setPlanError(
          `司機「${selectedDriver.name}」於 ${planDate} 已請假（${formatLeaveSummary(
            leaves
          )}），無法指派此司機。`
        );
        return;
      }
    }

    if (!planVehicleId) {
      setPlanError('請選擇使用車輛（若尚未建立車輛，請先至車輛資料建檔）');
      return;
    }

    const ignoreDispatchId = existingLinkedDispatch?.id || null;

    // 檢查司機時段衝突
    const driverConflict = hasDriverDispatchConflict(
      dispatches,
      planDriverId,
      planDate,
      planStartTime,
      planEndTime,
      ignoreDispatchId
    );
    if (driverConflict) {
      const conflictVendor =
        vendors.find((v) => v.id === driverConflict.vendorId)?.name || '其他廠商';
      setPlanError(
        `司機「${selectedDriver?.name || ''}」於 ${planDate} ${
          driverConflict.startTime
        }-${driverConflict.endTime} 已有派車任務（${conflictVendor}），請改選其他空檔時段或司機。`
      );
      return;
    }

    // 檢查車輛時段衝突
    if (
      hasDispatchConflict(dispatches, {
        date: planDate,
        vehicleId: planVehicleId,
        startHour: planStartHour,
        endHour: planEndHour,
        excludeId: ignoreDispatchId,
      })
    ) {
      const vehPlate =
        vehicles.find((v) => v.id === planVehicleId)?.plate || '選定車輛';
      setPlanError(
        `車輛「${vehPlate}」於 ${planDate} ${planStartTime}-${planEndTime} 已有排程衝突，請選擇其他空檔時段或車輛。`
      );
      return;
    }

    const dispatchId = existingLinkedDispatch?.id || String(Date.now());
    const materialSummary = `${dispatchTarget.materialName}｜${dispatchTarget.containerType} × ${dispatchTarget.containerQty}`;

    const dispatchPayload: Dispatch = {
      id: dispatchId,
      driverId: planDriverId,
      vehicleId: planVehicleId,
      vendorId: dispatchTarget.vendorId,
      date: planDate,
      startTime: planStartTime,
      endTime: planEndTime,
      hours: String(planHours),
      color: existingLinkedDispatch?.color || EVENT_COLORS[0],
      outsourcedReturnId: dispatchTarget.id,
      materialSummary,
    };

    if (existingLinkedDispatch?.departedAt) {
      dispatchPayload.departedAt = existingLinkedDispatch.departedAt;
    }
    if (existingLinkedDispatch?.arrivedAt) {
      dispatchPayload.arrivedAt = existingLinkedDispatch.arrivedAt;
    }

    const updatedReturn: OutsourcedReturn = {
      id: dispatchTarget.id,
      vendorId: dispatchTarget.vendorId,
      materialName: dispatchTarget.materialName,
      containerType: dispatchTarget.containerType,
      containerQty: dispatchTarget.containerQty,
      notes: dispatchTarget.notes || '',
      createdAt: dispatchTarget.createdAt,
      status: 'dispatched',
      dispatchId,
      dispatchedDate: planDate,
      dispatchedStartTime: planStartTime,
      dispatchedEndTime: planEndTime,
      dispatchedDriverId: planDriverId,
      dispatchedVehicleId: planVehicleId,
    };

    await saveDispatch(dispatchPayload);
    await saveOutsourcedReturn(updatedReturn);

    const vendorName =
      vendors.find((v) => v.id === dispatchTarget.vendorId)?.name || '廠商';
    toast.success(
      `已為「${vendorName}（${dispatchTarget.materialName}）」產生 ${planDate} ${planStartTime}-${planEndTime} 派車單`
    );
    closeDispatchDialog();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteOutsourcedReturn(deleteTarget.id);
    toast.success(`已刪除託外回廠紀錄「${deleteTarget.materialName}」`);
    if (editingReturnId === deleteTarget.id) {
      resetEntryForm();
    }
    setDeleteTarget(null);
  };

  const targetVendor = dispatchTarget
    ? vendors.find((v) => v.id === dispatchTarget.vendorId)
    : undefined;
  const targetVendorRegion = getVendorRegionLabel(targetVendor);

  return (
    <div className="space-y-6">
      {/* 1. 頂部概況指標列 */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
          <div
            className="absolute inset-x-0 top-0 h-1 bg-rose-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-rose-700 uppercase dark:text-rose-400">
                PENDING QUEUE
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                待安排空檔派車
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <Package className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold text-slate-900 dark:text-white">
              {stats.pendingCount}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              筆待回廠
            </span>
          </div>
        </div>

        <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
          <div
            className="absolute inset-x-0 top-0 h-1 bg-emerald-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-emerald-700 uppercase dark:text-emerald-400">
                DISPATCHED
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                已產生派車單
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <PackageCheck className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold text-slate-900 dark:text-white">
              {stats.dispatchedCount}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              筆已排車
            </span>
          </div>
        </div>

        <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
          <div
            className="absolute inset-x-0 top-0 h-1 bg-cyan-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-cyan-700 uppercase dark:text-cyan-400">
                PENDING CONTAINERS
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                待回廠容器合計
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
              <Truck className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
            {CONTAINER_OPTIONS.map((type) => (
              <span
                key={type}
                className={`font-mono-num rounded-lg border px-2 py-1 ${getContainerBadgeStyle(
                  type
                )}`}
              >
                {type} {stats.pendingContainers[type]}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 2. 登錄託外完工待回廠物料表單 */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <Plus className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingReturnId
                  ? '修改待回廠物料資料'
                  : '登錄託外已完工待回廠物料'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                可先登錄託外完工廠商與物料容器數量至待派車清單，待有空檔再安排日期、時段與司機產生派車單
              </p>
            </div>
          </div>
          {editingReturnId && (
            <button
              type="button"
              onClick={resetEntryForm}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            >
              取消修改
            </button>
          )}
        </div>

        <form onSubmit={handleSavePendingOnly} className="space-y-5 p-5">
          {/* 步驟 1：關鍵字查詢廠商並以卡片點選 */}
          <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="outsourced-vendor-search"
                className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                <span className="font-mono-num inline-flex h-5 w-5 items-center justify-center rounded-md bg-teal-600 text-[10px] font-bold text-white">
                  1
                </span>
                關鍵字查詢並點選託外完工廠商{' '}
                <span className="text-rose-500">*</span>
              </label>
              <div className="flex items-center gap-3">
                <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  符合 {matchedVendors.length} / {vendors.length} 家廠商
                </span>
                <Link
                  to="/vendors"
                  className="text-[11px] font-semibold text-orange-600 hover:underline dark:text-orange-400"
                >
                  管理廠商資料 →
                </Link>
              </div>
            </div>

            {/* 關鍵字搜尋列 */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="outsourced-vendor-search"
                type="text"
                value={vendorSearchKeyword}
                onChange={(e) => setVendorSearchKeyword(e.target.value)}
                placeholder="輸入關鍵字查詢廠商（支援廠商名稱、縣市／鄉鎮區、加工性質、統編或電話）..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-9 pl-10 text-sm text-slate-900 shadow-xs outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              {vendorSearchKeyword && (
                <button
                  type="button"
                  onClick={() => setVendorSearchKeyword('')}
                  aria-label="清除廠商查詢關鍵字"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* 符合條件的廠商卡片清單 */}
            {vendors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
                廠商管理目前尚無資料，請先至「廠商管理」新增廠商。
              </div>
            ) : matchedVendors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
                找不到符合「{vendorSearchKeyword}」的廠商，請調整關鍵字重新查詢。
              </div>
            ) : (
              <div className="grid max-h-60 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 custom-scrollbar">
                {matchedVendors.map((v) => {
                  const region = getVendorRegionLabel(v);
                  const isSelected = vendorId === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setVendorId(v.id);
                        setTimeout(() => {
                          materialInputRef.current?.focus();
                        }, 30);
                      }}
                      className={`group flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition cursor-pointer ${
                        isSelected
                          ? 'border-teal-500 bg-teal-50/90 ring-2 ring-teal-500/30 dark:border-teal-400 dark:bg-teal-950/45 dark:ring-teal-400/25'
                          : 'border-slate-200 bg-white hover:border-teal-400 hover:bg-teal-50/35 dark:border-slate-700/90 dark:bg-slate-900/90 dark:hover:border-teal-500/70 dark:hover:bg-teal-950/20'
                      }`}
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                          <Building2
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isSelected
                                ? 'text-teal-600 dark:text-teal-400'
                                : 'text-orange-500'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{v.name}</span>
                        </span>
                        {isSelected && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            <CheckCircle2 className="h-3 w-3" />
                            已選取
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {region && (
                          <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 font-semibold text-sky-700 dark:text-sky-300">
                            {region}
                          </span>
                        )}
                        {v.nature && (
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {v.nature}
                          </span>
                        )}
                      </div>

                      {(v.contact || v.phone1) && (
                        <div className="font-mono-num truncate w-full text-[11px] text-slate-500 dark:text-slate-400">
                          {v.contact ? `聯絡人：${v.contact}` : ''}
                          {v.contact && v.phone1 ? ' · ' : ''}
                          {v.phone1 || ''}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* 已選取廠商狀態提示列 */}
            {selectedEntryVendor ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-300 bg-teal-50/90 px-3.5 py-2 text-xs dark:border-teal-500/40 dark:bg-teal-950/40">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-teal-900 dark:text-teal-200">
                  <CheckCircle2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  <span>
                    已選取廠商：
                    <strong className="text-sm">{selectedEntryVendor.name}</strong>
                    {getVendorRegionLabel(selectedEntryVendor) && (
                      <span className="ml-1 text-sky-700 dark:text-sky-300">
                        ({getVendorRegionLabel(selectedEntryVendor)})
                      </span>
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setVendorId('')}
                  className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 transition hover:bg-teal-100 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-300 cursor-pointer"
                >
                  清除重選
                </button>
              </div>
            ) : (
              <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                請點選上方其中一張廠商卡片，即可於下方填寫回廠物料與容器數量。
              </p>
            )}
          </div>

          {/* 步驟 2：登錄回廠物料相關資料 */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
              <span className="font-mono-num inline-flex h-5 w-5 items-center justify-center rounded-md bg-teal-600 text-[10px] font-bold text-white">
                2
              </span>
              填寫回廠物料與容器資料
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              {/* 物料名稱 */}
              <div className="md:col-span-6">
                <label
                  htmlFor="outsourced-material-name"
                  className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  物料名稱 <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={materialInputRef}
                  id="outsourced-material-name"
                  type="text"
                  required
                  placeholder="例如：CNC 鋁合金外殼、電鍍螺絲組"
                  value={materialName}
                  onChange={(e) => setMaterialName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* 物料容器 */}
              <div className="md:col-span-3">
                <label
                  htmlFor="outsourced-container-type"
                  className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  物料容器 <span className="text-rose-500">*</span>
                </label>
                <select
                  id="outsourced-container-type"
                  value={containerType}
                  onChange={(e) =>
                    setContainerType(e.target.value as MaterialContainerType)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 shadow-xs outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {CONTAINER_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {/* 容器數量 */}
              <div className="md:col-span-3">
                <label
                  htmlFor="outsourced-container-qty"
                  className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  容器數量 <span className="text-rose-500">*</span>
                </label>
                <input
                  id="outsourced-container-qty"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={containerQty}
                  onChange={(e) => setContainerQty(e.target.value)}
                  className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 shadow-xs outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* 備註 */}
              <div className="md:col-span-12">
                <label
                  htmlFor="outsourced-notes"
                  className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  備註（選填）
                </label>
                <input
                  id="outsourced-notes"
                  type="text"
                  placeholder="例如：需帶棧板、廠商下午四點前取貨、工單編號等"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-4 py-2.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-500/15 dark:text-teal-200 dark:hover:bg-teal-500/25 cursor-pointer"
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              {editingReturnId
                ? '儲存物料修改'
                : '先加入待派車清單（等待空檔）'}
            </button>
            <button
              type="button"
              onClick={handleSaveAndDispatchNow}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-teal-500/25 transition hover:bg-teal-700 cursor-pointer"
            >
              <Truck className="h-4 w-4" aria-hidden="true" />
              {editingReturnId ? '儲存並安排派車' : '登錄並立即安排派車'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>

      {/* 3. 託外物料回廠清單 */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center dark:border-slate-800">
          {/* 狀態篩選 Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'pending', label: '待派車', count: stats.pendingCount },
                {
                  id: 'dispatched',
                  label: '已產生派車單',
                  count: stats.dispatchedCount,
                },
                { id: 'all', label: '全部紀錄', count: stats.total },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono-num rounded-md px-1.5 py-0.5 text-[10px] ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 搜尋欄 */}
          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              placeholder="搜尋廠商、地區、物料或容器..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-200/80 dark:divide-slate-800/90">
          {filteredReturns.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Package
                className="h-10 w-10 text-slate-300 dark:text-slate-700"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-semibold text-slate-500 dark:text-slate-400">
                {activeTab === 'pending'
                  ? '目前沒有待派車的託外回廠物料'
                  : activeTab === 'dispatched'
                    ? '尚無已產生派車單的託外回廠紀錄'
                    : '尚無託外物料回廠紀錄，可於上方表單登錄'}
              </p>
            </div>
          ) : (
            filteredReturns.map(({ item, linkedDispatch, effectiveStatus }) => {
              const ven = vendors.find((v) => v.id === item.vendorId);
              const region = getVendorRegionLabel(ven);
              const drv = linkedDispatch
                ? drivers.find((d) => d.id === linkedDispatch.driverId)
                : undefined;
              const veh = linkedDispatch
                ? vehicles.find((v) => v.id === linkedDispatch.vehicleId)
                : undefined;

              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-4 px-5 py-4 transition hover:bg-slate-50/70 lg:flex-row lg:items-center lg:justify-between dark:hover:bg-slate-800/35"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {effectiveStatus === 'pending' ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          待派車（等待空檔）
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          已產生派車單
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-900 dark:text-white">
                        <Building2
                          className="h-3.5 w-3.5 text-orange-500"
                          aria-hidden="true"
                        />
                        {ven?.name || '未知廠商'}
                        {region && (
                          <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                            ({region})
                          </span>
                        )}
                      </span>

                      <span className="font-mono-num text-[11px] text-slate-400">
                        登錄：{item.createdAt}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 text-sm">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {item.materialName}
                      </span>
                      <span
                        className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-bold ${getContainerBadgeStyle(
                          item.containerType
                        )}`}
                      >
                        <Package className="h-3 w-3" aria-hidden="true" />
                        {item.containerType} × {item.containerQty}
                      </span>
                      {item.notes && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          備註：{item.notes}
                        </span>
                      )}
                    </div>

                    {/* 已產生派車單的排程摘要 */}
                    {linkedDispatch && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cyan-500/25 bg-cyan-50/70 px-3 py-2 text-xs dark:border-cyan-500/30 dark:bg-cyan-950/35">
                        <span className="font-mono-num inline-flex items-center gap-1 font-bold text-cyan-800 dark:text-cyan-300">
                          <CalendarClock className="h-3.5 w-3.5" />
                          {linkedDispatch.date} {linkedDispatch.startTime}-
                          {linkedDispatch.endTime}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">
                          |
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                          <Users className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                          {drv?.name || '未知司機'}
                        </span>
                        <span className="occ-plate-tag inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300">
                          <Car className="h-3 w-3 text-sky-500" />
                          {veh?.plate || '未知車輛'}
                        </span>
                        {linkedDispatch.arrivedAt ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            已抵達
                          </span>
                        ) : linkedDispatch.departedAt ? (
                          <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                            已發車
                          </span>
                        ) : (
                          <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                            已排入派車單
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 右側操作按鈕 */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {effectiveStatus === 'pending' ? (
                      <button
                        type="button"
                        onClick={() => openDispatchPlanner(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 cursor-pointer"
                      >
                        <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                        安排派車
                      </button>
                    ) : (
                      <>
                        {linkedDispatch && (
                          <Link
                            to={`/daily?date=${encodeURIComponent(
                              linkedDispatch.date
                            )}&highlight=${encodeURIComponent(
                              linkedDispatch.id
                            )}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
                          >
                            <ExternalLink
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            檢視派車單
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => openDispatchPlanner(item)}
                          className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25 cursor-pointer"
                        >
                          調整派車
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => handleEditEntry(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      title="修改物料內容"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      編輯
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                      title="刪除此筆待回廠紀錄"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      刪除
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 安排派車並產生派車單原生 <dialog>（鎖定誤觸外層關閉，須按 X 或取消關閉） */}
      <dialog
        ref={dispatchDialogRef}
        closedby="none"
        aria-labelledby={dispatchTitleId}
        className="m-auto w-[calc(100%-1.5rem)] max-w-2xl max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <Truck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 id={dispatchTitleId} className="text-base font-bold">
                {existingLinkedDispatch
                  ? '調整託外回廠派車單'
                  : '安排空檔派車並產生派車單'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                選擇日期、時段、司機與車輛後將自動建立正式派車單
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeDispatchDialog}
            aria-label="關閉視窗"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleConfirmGenerateDispatch}
          className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 custom-scrollbar"
        >
          {/* 回廠物料摘要卡 */}
          {dispatchTarget && (
            <div className="rounded-xl border border-rose-200/90 bg-rose-50/70 p-3.5 dark:border-rose-500/30 dark:bg-rose-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  <Building2 className="h-4 w-4 text-orange-500" />
                  <span>{targetVendor?.name || '未知廠商'}</span>
                  {targetVendorRegion && (
                    <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                      ({targetVendorRegion})
                    </span>
                  )}
                </div>
                <span
                  className={`font-mono-num rounded-lg border px-2.5 py-0.5 text-xs font-bold ${getContainerBadgeStyle(
                    dispatchTarget.containerType
                  )}`}
                >
                  {dispatchTarget.containerType} × {dispatchTarget.containerQty}
                </span>
              </div>
              <div className="mt-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                回廠物料：{dispatchTarget.materialName}
                {dispatchTarget.notes && (
                  <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
                    （{dispatchTarget.notes}）
                  </span>
                )}
              </div>
            </div>
          )}

          {planError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{planError}</span>
            </div>
          )}

          {/* 日期與時段 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="plan-date"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                派車日期 <span className="text-rose-500">*</span>
              </label>
              <input
                id="plan-date"
                type="date"
                required
                value={planDate}
                onClick={openNativeDatePicker}
                onChange={(e) => handlePlanDateChange(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white cursor-pointer"
              />
            </div>

            <div>
              <label
                htmlFor="plan-start-hour"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                開始時間 <span className="text-rose-500">*</span>
              </label>
              <select
                id="plan-start-hour"
                value={planStartHour}
                onChange={(e) => handlePlanStartHourChange(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                htmlFor="plan-end-hour"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                結束時間（預計 {planHours}h）
              </label>
              <select
                id="plan-end-hour"
                value={planEndHour}
                onChange={(e) => {
                  setPlanError(null);
                  setPlanEndHour(e.target.value);
                }}
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {HOUR_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h}:00
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 司機與車輛 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="plan-driver"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                派車司機 <span className="text-rose-500">*</span>
              </label>
              <select
                id="plan-driver"
                value={planDriverId}
                onChange={(e) => {
                  setPlanError(null);
                  setPlanDriverId(e.target.value);
                }}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">請選擇派車司機</option>
                {drivers.map((d) => {
                  const leaves = driverLeaveMapOnPlanDate.get(d.id) || [];
                  const onLeave = leaves.length > 0;
                  const conflict = hasDriverDispatchConflict(
                    dispatches,
                    d.id,
                    planDate,
                    planStartTime,
                    planEndTime,
                    existingLinkedDispatch?.id
                  );
                  return (
                    <option key={d.id} value={d.id} disabled={onLeave}>
                      {d.name}
                      {onLeave
                        ? `（請假中：${formatLeaveSummary(leaves)}，不可派車）`
                        : conflict
                          ? `（${conflict.startTime}-${conflict.endTime} 已有排程）`
                          : '（此時段空檔）'}
                    </option>
                  );
                })}
              </select>

              {/* 本日請假司機提醒 */}
              {driverLeaveMapOnPlanDate.size > 0 && (
                <div className="mt-2 rounded-xl border border-amber-300/80 bg-amber-50/80 p-2.5 text-[11px] text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200">
                  <div className="mb-1 flex items-center gap-1 font-bold">
                    <UserX className="h-3.5 w-3.5 shrink-0" />
                    <span>{planDate} 請假司機（已自動鎖定不可選取）：</span>
                  </div>
                  <ul className="space-y-0.5 pl-4 list-disc">
                    {Array.from(driverLeaveMapOnPlanDate.entries()).map(
                      ([dId, leaves]) => {
                        const drvName =
                          drivers.find((x) => x.id === dId)?.name || '未知司機';
                        return (
                          <li key={dId}>
                            <strong>{drvName}</strong>：
                            {formatLeaveSummary(leaves)}
                          </li>
                        );
                      }
                    )}
                  </ul>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="plan-vehicle"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                指派車輛 <span className="text-rose-500">*</span>
              </label>
              <select
                id="plan-vehicle"
                value={planVehicleId}
                onChange={(e) => {
                  setPlanError(null);
                  setPlanVehicleId(e.target.value);
                }}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">請選擇使用車輛</option>
                {activeVehicles.map((v) => {
                  const busy = hasDispatchConflict(dispatches, {
                    date: planDate,
                    vehicleId: v.id,
                    startHour: planStartHour,
                    endHour: planEndHour,
                    excludeId: existingLinkedDispatch?.id,
                  });
                  return (
                    <option key={v.id} value={v.id}>
                      {v.plate} · {v.brand} {v.model}
                      {busy ? '（此時段已占用）' : '（空檔可用）'}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* 選定日期現有排程參考（方便調度員找空檔） */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {planDate} 既有排程參考（方便挑選空檔）
              </span>
              <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                共 {dayDispatchesForPlan.length} 筆
              </span>
            </div>
            {dayDispatchesForPlan.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                當日目前全時段空檔，尚未安排任何車次。
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {dayDispatchesForPlan.map((d) => {
                  const drvName =
                    drivers.find((x) => x.id === d.driverId)?.name || '未知';
                  const vehPlate =
                    vehicles.find((x) => x.id === d.vehicleId)?.plate || '未知';
                  const venName =
                    vendors.find((x) => x.id === d.vendorId)?.name || '未知';
                  return (
                    <span
                      key={d.id}
                      className="font-mono-num inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <strong className="text-cyan-700 dark:text-cyan-300">
                        {d.startTime}-{d.endTime}
                      </strong>
                      <span>{drvName}</span>
                      <span className="text-slate-400">({vehPlate})</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {venName}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeDispatchDialog}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {existingLinkedDispatch ? '更新派車單' : '確認產生派車單'}
            </button>
          </div>
        </form>
      </dialog>

      {/* 刪除確認 Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除託外物料回廠紀錄"
        description={
          deleteTarget
            ? `確定要刪除「${deleteTarget.materialName}（${deleteTarget.containerType} × ${deleteTarget.containerQty}）」的紀錄嗎？${
                deleteTarget.dispatchId
                  ? '（已產生的正式派車單仍會保留於派車單管理中）'
                  : ''
              }`
            : ''
        }
        confirmLabel="確認刪除"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
