import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CalendarClock,
  Car,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  Filter,
  Lock,
  Package,
  Plus,
  Search,
  ShieldAlert,
  Square,
  Trash2,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PendingOutboundPanel } from '../components/dispatch/PendingOutboundPanel';
import { ScheduleTodayBoard } from '../components/dispatch/ScheduleTodayBoard';
import {
  calculateDispatchHours,
  EVENT_COLORS,
  formatClockString,
  getNextHourString,
  getTodayString,
  hasDispatchConflict,
  HOUR_OPTIONS,
  resolveDispatchAccent,
  shiftDateString,
} from '../lib/dateUtils';
import {
  getTaiwanLunarInfo,
  getTaiwanLunarInfoFromDateStr,
  getWeekdayInfoFromDateStr,
  type TaiwanLunarInfo,
} from '../lib/lunar';
import {
  isVehicleDispatchable,
  isVehicleInMaintenance,
} from '../lib/vehicleUtils';
import {
  createCargoItemId,
  formatCargoSlashLine,
  getDispatchSplitCargo,
  getLinkedOutsourcedReturnIds,
  getOutsourcedReturnItems,
  summarizeCargoItems,
} from '../lib/cargoUtils';
import type {
  CargoItem,
  Dispatch,
  Driver,
  DriverLeave,
  Material,
  MaterialContainerType,
  MaterialUnitType,
  OutsourcedReturn,
  PendingOutbound,
} from '../types/fleet';

function getCurrentClockStamp(): string {
  return formatClockString(new Date());
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function getDriverLeavesOnDate(driver: Driver, targetDate: string): DriverLeave[] {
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

export function DispatchSchedulePage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const drivers = useFleetStore((s) => s.drivers);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);
  const materials = useFleetStore((s) => s.materials);
  const containerTypes = useFleetStore((s) => s.containerTypes);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const pendingOutbounds = useFleetStore((s) => s.pendingOutbounds);
  const saveDispatch = useFleetStore((s) => s.saveDispatch);
  const deleteDispatch = useFleetStore((s) => s.deleteDispatch);
  const saveOutsourcedReturn = useFleetStore((s) => s.saveOutsourcedReturn);
  const deleteOutsourcedReturn = useFleetStore((s) => s.deleteOutsourcedReturn);
  const savePendingOutbound = useFleetStore((s) => s.savePendingOutbound);

  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();
  const guardDialogRef = useRef<HTMLDialogElement>(null);
  const guardTitleId = useId();

  const [guardAlert, setGuardAlert] = useState<{
    title: string;
    message: string;
    detail?: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  // 下方排程檢視模式：月曆顯示 / 今日當日派車狀況（支援依車輛或依司機）
  const [scheduleViewMode, setScheduleViewMode] = useState<'month' | 'today'>(
    'month'
  );
  const [todayViewDate, setTodayViewDate] = useState(() => getTodayString());
  const [todayGroupBy, setTodayGroupBy] = useState<'vehicle' | 'driver'>(
    'vehicle'
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [vendorKeyword, setVendorKeyword] = useState('');
  const [date, setDate] = useState(() => getTodayString());
  const [startHour, setStartHour] = useState('09');
  const [endHour, setEndHour] = useState('10');

  // 裝載物料方向頁籤：去程「送出物料」與回程「順道回廠物料」
  const [cargoDirectionTab, setCargoDirectionTab] = useState<
    'outbound' | 'return'
  >('outbound');

  // 去程：待送出物料勾選清單（外部清單勾選 + 派車視窗內勾選連動）
  const [checkedPendingOutboundIds, setCheckedPendingOutboundIds] = useState<
    string[]
  >([]);
  const [selectedPendingOutboundIds, setSelectedPendingOutboundIds] = useState<
    string[]
  >([]);

  // 去程：送出物料多筆清單與目前選取草稿（連動「物料管理」）
  const [cargoItems, setCargoItems] = useState<CargoItem[]>([]);
  const [cargoKeyword, setCargoKeyword] = useState('');
  const [cargoMaterialId, setCargoMaterialId] = useState('');
  const [cargoMaterialName, setCargoMaterialName] = useState('');
  const [cargoUnitType, setCargoUnitType] = useState<MaterialUnitType | ''>('');
  const [cargoContainerType, setCargoContainerType] =
    useState<MaterialContainerType>('塑膠箱');
  const [cargoContainerQty, setCargoContainerQty] = useState('1');

  // 回程：順道回廠物料（勾選既有待回廠單 + 現場補登多筆回廠物料）
  const [selectedPendingReturnIds, setSelectedPendingReturnIds] = useState<
    string[]
  >([]);
  const [returnCargoItems, setReturnCargoItems] = useState<CargoItem[]>([]);
  const [returnKeyword, setReturnKeyword] = useState('');
  const [returnMaterialId, setReturnMaterialId] = useState('');
  const [returnMaterialName, setReturnMaterialName] = useState('');
  const [returnUnitType, setReturnUnitType] = useState<MaterialUnitType | ''>(
    ''
  );
  const [returnContainerType, setReturnContainerType] =
    useState<MaterialContainerType>('鐵桶');
  const [returnContainerQty, setReturnContainerQty] = useState('1');

  const cargoSummary = useMemo(
    () => summarizeCargoItems(cargoItems),
    [cargoItems]
  );

  // 目的地廠商可順道載回的既有「託外物料回廠」待派車單（含目前已綁定於本派車單之紀錄）
  const vendorAvailableReturns = useMemo(() => {
    if (!vendorId) return [] as OutsourcedReturn[];
    const autoId = editingId ? `OR-RT-${editingId}` : '';
    return outsourcedReturns.filter((r) => {
      if (r.vendorId !== vendorId) return false;
      if (autoId && r.id === autoId) return false;
      if (r.status === 'pending') return true;
      if (
        editingId &&
        (r.dispatchId === editingId ||
          selectedPendingReturnIds.includes(r.id))
      ) {
        return true;
      }
      return false;
    });
  }, [outsourcedReturns, vendorId, editingId, selectedPendingReturnIds]);

  const checkedPendingReturnItems = useMemo(() => {
    const idSet = new Set(selectedPendingReturnIds);
    return vendorAvailableReturns
      .filter((r) => idSet.has(r.id))
      .flatMap((r) => getOutsourcedReturnItems(r));
  }, [vendorAvailableReturns, selectedPendingReturnIds]);

  const combinedReturnItems = useMemo(
    () => [...checkedPendingReturnItems, ...returnCargoItems],
    [checkedPendingReturnItems, returnCargoItems]
  );

  const combinedReturnSummary = useMemo(
    () => summarizeCargoItems(combinedReturnItems),
    [combinedReturnItems]
  );

  const matchedMaterials = useMemo(() => {
    const q = cargoKeyword.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) =>
      [
        m.code || '',
        m.name,
        m.spec || '',
        m.defaultContainerType,
        m.unitType,
        m.notes || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [materials, cargoKeyword]);

  const matchedReturnMaterials = useMemo(() => {
    const q = returnKeyword.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) =>
      [
        m.code || '',
        m.name,
        m.spec || '',
        m.defaultContainerType,
        m.unitType,
        m.notes || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [materials, returnKeyword]);

  const [searchParams] = useSearchParams();
  const [currentMonth, setCurrentMonth] = useState(() => {
    const paramDate = searchParams.get('date');
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      const [y, m] = paramDate.split('-').map(Number);
      if (y && m) return new Date(y, m - 1, 1);
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [filterVehicleId, setFilterVehicleId] = useState('');
  const [filterDriverId, setFilterDriverId] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const editingDispatch = useMemo(
    () => (editingId ? dispatches.find((x) => x.id === editingId) ?? null : null),
    [dispatches, editingId]
  );
  const isEditingReturned = Boolean(editingDispatch?.returnedToFactoryAt);

  // Sync returned-dispatch protection warning <dialog>（顯示於編輯彈窗之上層）
  useEffect(() => {
    const dialog = guardDialogRef.current;
    if (!dialog) return;
    if (guardAlert && !dialog.open) {
      dialog.showModal();
    } else if (!guardAlert && dialog.open) {
      dialog.close();
    }
  }, [guardAlert]);

  useEffect(() => {
    const dialog = guardDialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => e.preventDefault();
    const handleClose = () => {
      dialog.returnValue = '';
      setGuardAlert(null);
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const openReturnedGuardAlert = (
    action: 'delete' | 'cargo-add' | 'cargo-edit' | 'cargo-delete',
    target?: Dispatch | null
  ) => {
    const venName = target
      ? vendors.find((v) => v.id === target.vendorId)?.name || '未知廠商'
      : '';
    const detail = target
      ? `${target.date} ${target.startTime}-${target.endTime}｜${venName}｜已回廠時間：${target.returnedToFactoryAt}`
      : undefined;

    if (action === 'delete') {
      setGuardAlert({
        title: '無法刪除此派車單',
        message:
          '此派車單已有「已回廠」紀錄，整筆派車單已鎖定，不能被刪除！',
        detail,
      });
    } else if (action === 'cargo-add') {
      setGuardAlert({
        title: '無法新增派車單物料',
        message:
          '此派車單已有「已回廠」紀錄，派車單內的裝載物料已鎖定，不能再新增物料！',
        detail,
      });
    } else if (action === 'cargo-edit') {
      setGuardAlert({
        title: '無法修改派車單物料',
        message:
          '此派車單已有「已回廠」紀錄，派車單內的裝載物料已鎖定，不能修改容器或數量！',
        detail,
      });
    } else {
      setGuardAlert({
        title: '無法刪除派車單物料',
        message:
          '此派車單已有「已回廠」紀錄，派車單內的裝載物料已鎖定，不能刪除既有物料！',
        detail,
      });
    }
  };

  const requestDeleteDispatch = (d: Dispatch) => {
    if (d.returnedToFactoryAt) {
      openReturnedGuardAlert('delete', d);
      return;
    }
    setDeleteTargetId(d.id);
  };

  // Sync native <dialog> open/close state
  useEffect(() => {
    const dialog = modalRef.current;
    if (!dialog) return;
    if (modalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!modalOpen && dialog.open) {
      dialog.close();
    }
  }, [modalOpen]);

  // Handle native <dialog> close + light-dismiss fallback for browsers lacking closedby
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

  const durationHours = calculateDispatchHours(startHour, endHour);

  const handleStartHourChange = (nextStart: string) => {
    setModalError(null);
    setStartHour(nextStart);
    setEndHour(getNextHourString(nextStart));
  };

  const closeModal = () => {
    if (modalRef.current?.open) {
      modalRef.current.close();
    }
    setModalOpen(false);
    setModalError(null);
    setEditingId(null);
  };

  const findFirstFreeSlotForDriver = (
    targetDriverId: string,
    targetDateStr: string,
    excludeDispatchId: string | null = null
  ): { start: string; end: string } => {
    if (!targetDriverId || !targetDateStr) return { start: '09', end: '10' };
    const booked = dispatches
      .filter(
        (d) =>
          d.date === targetDateStr &&
          d.driverId === targetDriverId &&
          (!excludeDispatchId || d.id !== excludeDispatchId)
      )
      .map((d) => {
        const sh = parseInt((d.startTime || '00:00').split(':')[0], 10);
        let eh = parseInt((d.endTime || '01:00').split(':')[0], 10);
        if (eh <= sh) eh += 24;
        return { sh, eh };
      });
    const preferredHours = ['09', '10', '11', '13', '14', '15', '16', '08', '12', ...HOUR_OPTIONS];
    for (const hStr of preferredHours) {
      const h = parseInt(hStr, 10);
      const conflict = booked.some((b) => h >= b.sh && h < b.eh);
      if (!conflict) {
        return { start: hStr, end: getNextHourString(hStr) };
      }
    }
    return { start: '09', end: '10' };
  };

  const openCreateModalForDate = (
    targetDateStr: string,
    preset?: { vehicleId?: string; driverId?: string }
  ) => {
    setEditingId(null);
    setModalError(null);
    setDate(targetDateStr);
    const firstAvailableDriver = drivers.find(
      (d) => getDriverLeavesOnDate(d, targetDateStr).length === 0
    );
    const initDriverId =
      preset?.driverId &&
      drivers.some(
        (d) =>
          d.id === preset.driverId &&
          getDriverLeavesOnDate(d, targetDateStr).length === 0
      )
        ? preset.driverId
        : firstAvailableDriver?.id || '';
    setDriverId(initDriverId);
    const firstAvailableVehicle = vehicles.find((v) =>
      isVehicleDispatchable(v)
    );
    const initVehicleId =
      preset?.vehicleId &&
      vehicles.some(
        (v) => v.id === preset.vehicleId && isVehicleDispatchable(v)
      )
        ? preset.vehicleId
        : firstAvailableVehicle?.id || '';
    setVehicleId(initVehicleId);
    setVendorId(vendors[0]?.id || '');
    setVendorKeyword('');
    const freeSlot = findFirstFreeSlotForDriver(initDriverId, targetDateStr, null);
    setStartHour(freeSlot.start);
    setEndHour(freeSlot.end);
    setCargoDirectionTab('outbound');
    setSelectedPendingOutboundIds([]);
    setCargoItems([]);
    setCargoKeyword('');
    setCargoMaterialId('');
    setCargoMaterialName('');
    setCargoUnitType('');
    setCargoContainerType('塑膠箱');
    setCargoContainerQty('1');
    setSelectedPendingReturnIds([]);
    setReturnCargoItems([]);
    setReturnKeyword('');
    setReturnMaterialId('');
    setReturnMaterialName('');
    setReturnUnitType('');
    setReturnContainerType('鐵桶');
    setReturnContainerQty('1');
    setModalOpen(true);
  };

  // 由「待送出物料清單」勾選物料後直接開啟派車視窗（先勾選物料，再選目的地廠商、送出日期、時段與司機）
  const openCreateModalFromPendingOutbounds = (records: PendingOutbound[]) => {
    if (records.length === 0) return;
    const distinctVendorIds = Array.from(
      new Set(records.map((r) => r.vendorId).filter(Boolean) as string[])
    );
    const prefilledVendorId =
      distinctVendorIds.length === 1 ? distinctVendorIds[0] : '';
    const defaultDate = getTodayString();
    setEditingId(null);
    setModalError(null);
    setDate(defaultDate);
    const firstAvailableDriver = drivers.find(
      (d) => getDriverLeavesOnDate(d, defaultDate).length === 0
    );
    const initDriverId = firstAvailableDriver?.id || '';
    setDriverId(initDriverId);
    const firstAvailableVehicle = vehicles.find((v) =>
      isVehicleDispatchable(v)
    );
    setVehicleId(firstAvailableVehicle?.id || '');
    setVendorId(prefilledVendorId);
    setVendorKeyword('');
    const freeSlot = findFirstFreeSlotForDriver(initDriverId, defaultDate, null);
    setStartHour(freeSlot.start);
    setEndHour(freeSlot.end);
    setCargoDirectionTab('outbound');
    setSelectedPendingOutboundIds(records.map((r) => r.id));
    setCargoItems(
      records.flatMap((r) =>
        r.items.map((it) => ({
          ...it,
          id: createCargoItemId('po-cargo'),
        }))
      )
    );
    setCargoKeyword('');
    setCargoMaterialId('');
    setCargoMaterialName('');
    setCargoUnitType('');
    setCargoContainerType(containerTypes[0] || '塑膠箱');
    setCargoContainerQty('1');
    setSelectedPendingReturnIds([]);
    setReturnCargoItems([]);
    setReturnKeyword('');
    setReturnMaterialId('');
    setReturnMaterialName('');
    setReturnUnitType('');
    setReturnContainerType('鐵桶');
    setReturnContainerQty('1');
    setModalOpen(true);
  };

  // 派車視窗內可勾選的「待送出物料」清單（包含所有待派送物料，不再受廠商預綁限制）
  const vendorAvailablePendingOutbounds = useMemo(() => {
    return pendingOutbounds.filter(
      (p) =>
        p.status === 'pending' ||
        (editingId && p.dispatchId === editingId) ||
        selectedPendingOutboundIds.includes(p.id)
    );
  }, [pendingOutbounds, editingId, selectedPendingOutboundIds]);

  const handleToggleModalPendingOutbound = (rec: PendingOutbound) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-edit', editingDispatch);
      return;
    }
    const alreadyChecked = selectedPendingOutboundIds.includes(rec.id);
    if (alreadyChecked) {
      setSelectedPendingOutboundIds((prev) =>
        prev.filter((id) => id !== rec.id)
      );
      // 從目前清單移除該待送出單之物料（依名稱+容器+數量逐筆扣除）
      setCargoItems((prev) => {
        const next = [...prev];
        for (const item of rec.items) {
          const idx = next.findIndex(
            (x) =>
              x.materialName === item.materialName &&
              x.containerType === item.containerType &&
              x.containerQty === item.containerQty
          );
          if (idx >= 0) next.splice(idx, 1);
        }
        return next;
      });
    } else {
      setSelectedPendingOutboundIds((prev) => [...prev, rec.id]);
      setCargoItems((prev) => [
        ...prev,
        ...rec.items.map((it) => ({
          ...it,
          id: createCargoItemId('po-cargo'),
        })),
      ]);
    }
  };

  const openEditModal = (d: Dispatch) => {
    setEditingId(d.id);
    setModalError(null);
    setDriverId(d.driverId);
    setVehicleId(d.vehicleId || '');
    setDate(d.date);
    setStartHour((d.startTime || '09:00').split(':')[0]);
    setEndHour((d.endTime || '10:00').split(':')[0]);
    setVendorId(d.vendorId);
    setVendorKeyword('');

    const linkedPoIds = pendingOutbounds
      .filter(
        (p) =>
          p.dispatchId === d.id ||
          (d.pendingOutboundIds || []).includes(p.id)
      )
      .map((p) => p.id);
    setSelectedPendingOutboundIds(linkedPoIds);

    const split = getDispatchSplitCargo(d);
    setCargoItems(split.outboundItems);
    setCargoKeyword('');
    setCargoMaterialId('');
    setCargoMaterialName('');
    setCargoUnitType('');
    setCargoContainerType('塑膠箱');
    setCargoContainerQty('1');

    const autoId = `OR-RT-${d.id}`;
    const linkedIds = new Set(getLinkedOutsourcedReturnIds(d));
    const linkedRecords = outsourcedReturns.filter(
      (r) => r.dispatchId === d.id || linkedIds.has(r.id)
    );
    const manualRecord = linkedRecords.find((r) => r.id === autoId);
    const externalRecordIds = linkedRecords
      .filter((r) => r.id !== autoId)
      .map((r) => r.id);

    setSelectedPendingReturnIds(externalRecordIds);
    if (manualRecord) {
      setReturnCargoItems(getOutsourcedReturnItems(manualRecord));
    } else if (externalRecordIds.length === 0 && split.returnItems.length > 0) {
      setReturnCargoItems(split.returnItems);
    } else {
      setReturnCargoItems([]);
    }
    setReturnKeyword('');
    setReturnMaterialId('');
    setReturnMaterialName('');
    setReturnUnitType('');
    setReturnContainerType('鐵桶');
    setReturnContainerQty('1');
    setCargoDirectionTab(
      !split.hasOutbound && split.hasReturn ? 'return' : 'outbound'
    );
    setModalOpen(true);
  };

  const handleClearCargoMaterial = () => {
    setCargoMaterialId('');
    setCargoMaterialName('');
    setCargoUnitType('');
  };

  const handleSelectCargoMaterial = (mat: Material) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-add', editingDispatch);
      return;
    }
    const isAlreadyPicked =
      cargoMaterialId === mat.id ||
      (!cargoMaterialId && cargoMaterialName === mat.name);
    if (isAlreadyPicked) {
      handleClearCargoMaterial();
      return;
    }
    setCargoMaterialId(mat.id);
    setCargoMaterialName(mat.name);
    setCargoUnitType(mat.unitType);
    setCargoContainerType(mat.defaultContainerType);
  };

  const handleAddCargoItem = () => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-add', editingDispatch);
      return;
    }
    const trimmedName = cargoMaterialName.trim();
    if (!trimmedName) {
      toast.error('請先於上方查詢並點選要裝載的物料');
      return;
    }
    const parsedQty = Math.floor(Number(cargoContainerQty));
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      toast.error('容器數量需為大於等於 1 的整數');
      return;
    }

    const newItem: CargoItem = {
      id: createCargoItemId('cargo'),
      ...(cargoMaterialId ? { materialId: cargoMaterialId } : {}),
      materialName: trimmedName,
      containerType: cargoContainerType,
      containerQty: parsedQty,
      ...(cargoUnitType ? { unitType: cargoUnitType } : {}),
    };

    setCargoItems((prev) => [...prev, newItem]);
    setCargoMaterialId('');
    setCargoMaterialName('');
    setCargoUnitType('');
    setCargoContainerQty('1');
  };

  const handleUpdateCargoItemQty = (id: string, nextVal: string) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-edit', editingDispatch);
      return;
    }
    const parsed = Math.max(1, Math.floor(Number(nextVal) || 1));
    setCargoItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, containerQty: parsed } : it))
    );
  };

  const handleUpdateCargoItemContainer = (
    id: string,
    nextType: MaterialContainerType
  ) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-edit', editingDispatch);
      return;
    }
    setCargoItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, containerType: nextType } : it
      )
    );
  };

  const handleRemoveCargoItem = (id: string) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-delete', editingDispatch);
      return;
    }
    setCargoItems((prev) => prev.filter((it) => it.id !== id));
  };

  // --- 回程順道回廠物料操作（同樣受已回廠鎖定保護） ---
  const handleTogglePendingReturnId = (retId: string) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-edit', editingDispatch);
      return;
    }
    setSelectedPendingReturnIds((prev) =>
      prev.includes(retId) ? prev.filter((x) => x !== retId) : [...prev, retId]
    );
  };

  const handleClearReturnMaterial = () => {
    setReturnMaterialId('');
    setReturnMaterialName('');
    setReturnUnitType('');
  };

  const handleSelectReturnMaterial = (mat: Material) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-add', editingDispatch);
      return;
    }
    const isAlreadyPicked =
      returnMaterialId === mat.id ||
      (!returnMaterialId && returnMaterialName === mat.name);
    if (isAlreadyPicked) {
      handleClearReturnMaterial();
      return;
    }
    setReturnMaterialId(mat.id);
    setReturnMaterialName(mat.name);
    setReturnUnitType(mat.unitType);
    setReturnContainerType(mat.defaultContainerType);
  };

  const handleAddReturnCargoItem = () => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-add', editingDispatch);
      return;
    }
    const trimmedName = returnMaterialName.trim();
    if (!trimmedName) {
      toast.error('請先於上方查詢並點選順道回廠的物料');
      return;
    }
    const parsedQty = Math.floor(Number(returnContainerQty));
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      toast.error('容器數量需為大於等於 1 的整數');
      return;
    }

    const newItem: CargoItem = {
      id: createCargoItemId('ret-cargo'),
      ...(returnMaterialId ? { materialId: returnMaterialId } : {}),
      materialName: trimmedName,
      containerType: returnContainerType,
      containerQty: parsedQty,
      ...(returnUnitType ? { unitType: returnUnitType } : {}),
    };

    setReturnCargoItems((prev) => [...prev, newItem]);
    setReturnMaterialId('');
    setReturnMaterialName('');
    setReturnUnitType('');
    setReturnContainerQty('1');
  };

  const handleUpdateReturnCargoItemQty = (id: string, nextVal: string) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-edit', editingDispatch);
      return;
    }
    const parsed = Math.max(1, Math.floor(Number(nextVal) || 1));
    setReturnCargoItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, containerQty: parsed } : it))
    );
  };

  const handleUpdateReturnCargoItemContainer = (
    id: string,
    nextType: MaterialContainerType
  ) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-edit', editingDispatch);
      return;
    }
    setReturnCargoItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, containerType: nextType } : it
      )
    );
  };

  const handleRemoveReturnCargoItem = (id: string) => {
    if (isEditingReturned) {
      openReturnedGuardAlert('cargo-delete', editingDispatch);
      return;
    }
    setReturnCargoItems((prev) => prev.filter((it) => it.id !== id));
  };

  const liveConflict = useMemo(() => {
    if (!modalOpen || !date || !vehicleId) return false;
    return hasDispatchConflict(dispatches, {
      date,
      vehicleId,
      startHour,
      endHour,
      excludeId: editingId,
    });
  }, [modalOpen, dispatches, date, vehicleId, startHour, endHour, editingId]);

  // 同司機於同一天已排定的時段清單（用於時間下拉選單直接顯示並鎖定，並防止同司機時段重疊）
  const selectedDriverBookedSlots = useMemo(() => {
    if (!date || !driverId) return [];
    return dispatches
      .filter(
        (d) =>
          d.date === date &&
          d.driverId === driverId &&
          (!editingId || d.id !== editingId)
      )
      .map((d) => {
        const sh = parseInt((d.startTime || '00:00').split(':')[0], 10);
        let eh = parseInt((d.endTime || '01:00').split(':')[0], 10);
        if (eh <= sh) eh += 24;
        const vendorName =
          vendors.find((v) => v.id === d.vendorId)?.name || '未知廠商';
        const vehiclePlate =
          vehicles.find((v) => v.id === d.vehicleId)?.plate || '未知車輛';
        return {
          id: d.id,
          sh,
          eh,
          startTime: d.startTime,
          endTime: d.endTime,
          vendorName,
          vehiclePlate,
        };
      })
      .sort((a, b) => a.sh - b.sh);
  }, [dispatches, date, driverId, editingId, vendors, vehicles]);

  const driverBookedHourMap = useMemo(() => {
    const map = new Map<
      number,
      (typeof selectedDriverBookedSlots)[number]
    >();
    for (const slot of selectedDriverBookedSlots) {
      for (let h = slot.sh; h < Math.min(24, slot.eh); h++) {
        if (!map.has(h)) map.set(h, slot);
      }
    }
    return map;
  }, [selectedDriverBookedSlots]);

  const getDriverEndHourConflict = (endHourStr: string) => {
    const shNum = parseInt(startHour, 10);
    let ehNum = parseInt(endHourStr, 10);
    if (Number.isNaN(shNum) || Number.isNaN(ehNum)) return null;
    if (ehNum <= shNum) ehNum += 24;
    return (
      selectedDriverBookedSlots.find(
        (slot) => Math.max(shNum, slot.sh) < Math.min(ehNum, slot.eh)
      ) ?? null
    );
  };

  const selectedDriverTimeConflict = useMemo(() => {
    if (!modalOpen || !date || !driverId) return null;
    const shNum = parseInt(startHour, 10);
    let ehNum = parseInt(endHour, 10);
    if (Number.isNaN(shNum) || Number.isNaN(ehNum)) return null;
    if (ehNum <= shNum) ehNum += 24;
    return (
      selectedDriverBookedSlots.find(
        (slot) => Math.max(shNum, slot.sh) < Math.min(ehNum, slot.eh)
      ) ?? null
    );
  }, [modalOpen, date, driverId, startHour, endHour, selectedDriverBookedSlots]);

  // 目的地廠商關鍵字查詢結果（支援廠商名稱、縣市、鄉鎮市區、郵遞區號、地址、電話、聯絡人、統編）
  const filteredModalVendors = useMemo(() => {
    const q = vendorKeyword.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter((v) =>
      [
        v.name,
        v.city || '',
        v.district || '',
        v.postalCode || '',
        v.address1 || '',
        v.phone1 || '',
        v.contact || '',
        v.taxId || '',
        v.nature || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [vendors, vendorKeyword]);

  // 計算在目前所選 (日期 + 起迄時段) 內，每一位司機的已排程衝突紀錄（讓司機標籤即時顯示「空檔／已排 HH:MM-HH:MM」）
  const driverSlotConflictMap = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        startTime: string;
        endTime: string;
        vendorName: string;
      }
    >();
    if (!date) return map;
    const shNum = parseInt(startHour, 10);
    let ehNum = parseInt(endHour, 10);
    if (Number.isNaN(shNum) || Number.isNaN(ehNum)) return map;
    if (ehNum <= shNum) ehNum += 24;

    for (const d of dispatches) {
      if (d.date !== date) continue;
      if (editingId && d.id === editingId) continue;
      const dSh = parseInt((d.startTime || '00:00').split(':')[0], 10);
      let dEh = parseInt((d.endTime || '01:00').split(':')[0], 10);
      if (dEh <= dSh) dEh += 24;
      if (Math.max(shNum, dSh) < Math.min(ehNum, dEh)) {
        if (!map.has(d.driverId)) {
          map.set(d.driverId, {
            id: d.id,
            startTime: d.startTime,
            endTime: d.endTime,
            vendorName:
              vendors.find((x) => x.id === d.vendorId)?.name || '未知廠商',
          });
        }
      }
    }
    return map;
  }, [dispatches, date, startHour, endHour, editingId, vendors]);

  // 計算在目前所選 (日期 + 起迄時段) 內，每一輛車的已排程衝突紀錄（直接顯示於「派車車輛」欄位）
  const vehicleSlotConflictMap = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        id: string;
        startTime: string;
        endTime: string;
        driverName: string;
        vendorName: string;
      }>
    >();
    if (!date) return map;
    const shNum = parseInt(startHour, 10);
    let ehNum = parseInt(endHour, 10);
    if (Number.isNaN(shNum) || Number.isNaN(ehNum)) return map;
    if (ehNum <= shNum) ehNum += 24;

    for (const d of dispatches) {
      if (d.date !== date) continue;
      if (editingId && d.id === editingId) continue;
      const dSh = parseInt((d.startTime || '00:00').split(':')[0], 10);
      let dEh = parseInt((d.endTime || '01:00').split(':')[0], 10);
      if (dEh <= dSh) dEh += 24;
      if (Math.max(shNum, dSh) < Math.min(ehNum, dEh)) {
        const list = map.get(d.vehicleId) ?? [];
        list.push({
          id: d.id,
          startTime: d.startTime,
          endTime: d.endTime,
          driverName:
            drivers.find((x) => x.id === d.driverId)?.name || '未知司機',
          vendorName:
            vendors.find((x) => x.id === d.vendorId)?.name || '未知廠商',
        });
        map.set(d.vehicleId, list);
      }
    }
    return map;
  }, [dispatches, date, startHour, endHour, editingId, drivers, vendors]);

  const busyVehiclesInCurrentSlot = useMemo(() => {
    const list: Array<{
      plate: string;
      vehicleId: string;
      conflicts: Array<{
        id: string;
        startTime: string;
        endTime: string;
        driverName: string;
        vendorName: string;
      }>;
    }> = [];
    for (const v of vehicles) {
      const conflicts = vehicleSlotConflictMap.get(v.id);
      if (conflicts && conflicts.length > 0) {
        list.push({ plate: v.plate, vehicleId: v.id, conflicts });
      }
    }
    return list;
  }, [vehicles, vehicleSlotConflictMap]);

  const selectedVehicleConflicts = vehicleId
    ? vehicleSlotConflictMap.get(vehicleId) ?? []
    : [];

  const onLeaveDriversForDate = useMemo(() => {
    if (!date) return [] as Array<{ driver: Driver; leaves: DriverLeave[] }>;
    const list: Array<{ driver: Driver; leaves: DriverLeave[] }> = [];
    for (const d of drivers) {
      const leaves = getDriverLeavesOnDate(d, date);
      if (leaves.length > 0) {
        list.push({ driver: d, leaves });
      }
    }
    return list;
  }, [drivers, date]);

  const selectedDriverLeaveEntry = useMemo(
    () => onLeaveDriversForDate.find((x) => x.driver.id === driverId) ?? null,
    [onLeaveDriversForDate, driverId]
  );

  const allDriversOnLeave =
    drivers.length > 0 && onLeaveDriversForDate.length >= drivers.length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (durationHours <= 0) {
      setModalError('結束時間有誤，請重新確認起訖時段。');
      return;
    }
    if (allDriversOnLeave) {
      setModalError('當日所有司機皆已請假，無法指派派車，請改選其他日期。');
      return;
    }
    if (!driverId || !vehicleId || !vendorId || !date) {
      setModalError('請完整選擇司機、車輛、日期與目的地廠商。');
      return;
    }

    if (selectedDriverLeaveEntry) {
      setModalError(
        `警告：司機「${selectedDriverLeaveEntry.driver.name}」於 ${date} 請假（${formatLeaveSummary(
          selectedDriverLeaveEntry.leaves
        )}），不可選取派車！請更換其他司機。`
      );
      return;
    }

    const selectedVeh = vehicles.find((v) => v.id === vehicleId);
    if (selectedVeh && isVehicleInMaintenance(selectedVeh)) {
      setModalError(
        `警告：車輛「${selectedVeh.plate}」目前處於「維修中（留廠檢修）」狀態，不可派車！請更換其他車輛。`
      );
      return;
    }
    if (selectedVeh && selectedVeh.isScrapped === '是') {
      setModalError(
        `警告：車輛「${selectedVeh.plate}」已報廢，不可派車！請更換其他車輛。`
      );
      return;
    }

    if (selectedDriverTimeConflict) {
      const drvName =
        drivers.find((d) => d.id === driverId)?.name || '所選司機';
      setModalError(
        `警告：司機「${drvName}」於 ${date} 的 ${selectedDriverTimeConflict.startTime}-${selectedDriverTimeConflict.endTime} 已有派車（${selectedDriverTimeConflict.vendorName}），該時段已鎖定不可重複指派！`
      );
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
      setModalError('警告：該車輛在此時段已被預訂！請調整時間或更換車輛。');
      return;
    }

    const isNew = !editingId;
    const existing = dispatches.find((d) => d.id === editingId);
    const isLockedReturned = Boolean(existing?.returnedToFactoryAt);
    const dispatchId = isNew ? Date.now().toString() : editingId;
    const startTimeStr = `${startHour}:00`;
    const endTimeStr = `${endHour}:00`;

    // 若派車單已回廠，強制完整保留既有送出與回廠物料內容，禁止任何異動
    const existingSplit = existing ? getDispatchSplitCargo(existing) : null;
    const finalOutboundItems: CargoItem[] = isLockedReturned
      ? existingSplit?.outboundItems || []
      : [...cargoItems];

    const finalManualReturnItems: CargoItem[] = isLockedReturned
      ? []
      : [...returnCargoItems];

    if (!isLockedReturned) {
      const trimmedDraftName = cargoMaterialName.trim();
      if (trimmedDraftName) {
        const parsedDraftQty = Math.max(
          1,
          Math.floor(Number(cargoContainerQty) || 1)
        );
        finalOutboundItems.push({
          id: createCargoItemId('cargo-draft'),
          ...(cargoMaterialId ? { materialId: cargoMaterialId } : {}),
          materialName: trimmedDraftName,
          containerType: cargoContainerType,
          containerQty: parsedDraftQty,
          ...(cargoUnitType ? { unitType: cargoUnitType } : {}),
        });
      }

      const trimmedReturnDraft = returnMaterialName.trim();
      if (trimmedReturnDraft) {
        const parsedReturnDraftQty = Math.max(
          1,
          Math.floor(Number(returnContainerQty) || 1)
        );
        finalManualReturnItems.push({
          id: createCargoItemId('ret-draft'),
          ...(returnMaterialId ? { materialId: returnMaterialId } : {}),
          materialName: trimmedReturnDraft,
          containerType: returnContainerType,
          containerQty: parsedReturnDraftQty,
          ...(returnUnitType ? { unitType: returnUnitType } : {}),
        });
      }
    }

    const autoReturnId = `OR-RT-${dispatchId}`;
    const validCheckedExternalReturns = isLockedReturned
      ? []
      : vendorAvailableReturns.filter((r) =>
          selectedPendingReturnIds.includes(r.id)
        );
    const validCheckedExternalIds = validCheckedExternalReturns.map((r) => r.id);

    const allLinkedReturnIds: string[] = isLockedReturned
      ? existing
        ? getLinkedOutsourcedReturnIds(existing)
        : []
      : [
          ...validCheckedExternalIds,
          ...(finalManualReturnItems.length > 0 ? [autoReturnId] : []),
        ];

    const finalReturnItems: CargoItem[] = isLockedReturned
      ? existingSplit?.returnItems || []
      : [
          ...validCheckedExternalReturns.flatMap((r) =>
            getOutsourcedReturnItems(r)
          ),
          ...finalManualReturnItems,
        ];

    const outboundSummary = summarizeCargoItems(finalOutboundItems);
    const firstOutbound = finalOutboundItems[0];
    const validCheckedPendingOutbounds = isLockedReturned
      ? []
      : vendorAvailablePendingOutbounds.filter((p) =>
          selectedPendingOutboundIds.includes(p.id)
        );
    const validCheckedPendingOutboundIds = validCheckedPendingOutbounds.map(
      (p) => p.id
    );

    const payload: Dispatch = {
      id: dispatchId,
      driverId,
      vehicleId,
      date,
      startTime: startTimeStr,
      endTime: endTimeStr,
      hours: durationHours.toFixed(1),
      vendorId,
      color: isNew
        ? EVENT_COLORS[dispatches.length % EVENT_COLORS.length]
        : existing?.color || EVENT_COLORS[0],
      ...(existing?.departedAt ? { departedAt: existing.departedAt } : {}),
      ...(existing?.arrivedAt ? { arrivedAt: existing.arrivedAt } : {}),
      ...(existing?.returnedToFactoryAt
        ? { returnedToFactoryAt: existing.returnedToFactoryAt }
        : {}),
      ...(existing?.weatherLogs ? { weatherLogs: existing.weatherLogs } : {}),
      ...(existing?.weatherSummary
        ? { weatherSummary: existing.weatherSummary }
        : {}),
      ...(validCheckedPendingOutboundIds.length > 0
        ? { pendingOutboundIds: validCheckedPendingOutboundIds }
        : isLockedReturned && existing?.pendingOutboundIds?.length
          ? { pendingOutboundIds: existing.pendingOutboundIds }
          : {}),
      ...(allLinkedReturnIds.length > 0
        ? {
            outsourcedReturnId: allLinkedReturnIds[0],
            outsourcedReturnIds: allLinkedReturnIds,
          }
        : {}),
      ...(finalOutboundItems.length > 0 && firstOutbound
        ? {
            cargoItems: finalOutboundItems,
            ...(finalOutboundItems.length === 1 && firstOutbound.materialId
              ? { cargoMaterialId: firstOutbound.materialId }
              : {}),
            cargoMaterialName:
              finalOutboundItems.length === 1
                ? firstOutbound.materialName
                : `${firstOutbound.materialName} 等 ${finalOutboundItems.length} 項`,
            cargoContainerType: firstOutbound.containerType,
            cargoContainerQty: outboundSummary.totalQty,
            materialSummary: formatCargoSlashLine(finalOutboundItems),
          }
        : {}),
      ...(finalReturnItems.length > 0
        ? {
            returnCargoItems: finalReturnItems,
            returnMaterialSummary: formatCargoSlashLine(finalReturnItems),
          }
        : {}),
    };

    // 先關閉彈窗再寫入 store，避免樂觀更新在彈窗尚未關閉前觸發自身假衝突警告
    closeModal();
    await saveDispatch(payload);

    // 雙向同步「待送出物料」勾選派車狀態
    if (!isLockedReturned) {
      const prevLinkedPos = pendingOutbounds.filter(
        (p) =>
          p.dispatchId === dispatchId ||
          (existing?.pendingOutboundIds || []).includes(p.id)
      );
      for (const prevPo of prevLinkedPos) {
        if (!validCheckedPendingOutboundIds.includes(prevPo.id)) {
          await savePendingOutbound({
            id: prevPo.id,
            items: prevPo.items,
            materialSummary: prevPo.materialSummary,
            notes: prevPo.notes || '',
            createdAt: prevPo.createdAt,
            status: 'pending',
          });
        }
      }
      for (const po of validCheckedPendingOutbounds) {
        await savePendingOutbound({
          ...po,
          vendorId,
          status: 'dispatched',
          dispatchId,
          dispatchedDate: date,
          dispatchedStartTime: startTimeStr,
          dispatchedEndTime: endTimeStr,
          dispatchedDriverId: driverId,
          dispatchedVehicleId: vehicleId,
        });
      }
      if (validCheckedPendingOutboundIds.length > 0) {
        setCheckedPendingOutboundIds((prev) =>
          prev.filter((id) => !validCheckedPendingOutboundIds.includes(id))
        );
      }
    }

    // 雙向同步「託外物料回廠」倉管追蹤單（僅於尚未回廠結案時調整綁定）
    if (!isLockedReturned) {
      const prevExternalLinked = outsourcedReturns.filter(
        (r) =>
          r.id !== autoReturnId &&
          r.dispatchId === dispatchId &&
          r.status !== 'returned' &&
          r.status !== 'warehoused'
      );

      // 1. 取消勾選的託外回廠單，自動恢復為待派車
      for (const prevRet of prevExternalLinked) {
        if (!validCheckedExternalIds.includes(prevRet.id)) {
          await saveOutsourcedReturn({
            id: prevRet.id,
            vendorId: prevRet.vendorId,
            materialName: prevRet.materialName,
            containerType: prevRet.containerType,
            containerQty: prevRet.containerQty,
            ...(prevRet.items ? { items: prevRet.items } : {}),
            ...(prevRet.materialId ? { materialId: prevRet.materialId } : {}),
            ...(prevRet.unitType ? { unitType: prevRet.unitType } : {}),
            notes: prevRet.notes || '',
            createdAt: prevRet.createdAt,
            status: 'pending',
          });
        }
      }

      // 2. 勾選併入的託外回廠單，更新為已派車並同步車次資訊
      for (const ret of validCheckedExternalReturns) {
        if (ret.status === 'returned' || ret.status === 'warehoused') continue;
        await saveOutsourcedReturn({
          ...ret,
          status: 'dispatched',
          dispatchId,
          dispatchedDate: date,
          dispatchedStartTime: startTimeStr,
          dispatchedEndTime: endTimeStr,
          dispatchedDriverId: driverId,
          dispatchedVehicleId: vehicleId,
        });
      }

      // 3. 在派車排程現場補登的順道回廠物料：自動建立／更新追蹤單，讓司機回廠後直接交倉管入庫
      const existingAutoRet = outsourcedReturns.find(
        (r) => r.id === autoReturnId
      );
      if (finalManualReturnItems.length > 0) {
        const manualSummary = summarizeCargoItems(finalManualReturnItems);
        const firstManual = finalManualReturnItems[0];
        await saveOutsourcedReturn({
          id: autoReturnId,
          vendorId,
          materialName:
            finalManualReturnItems.length === 1
              ? firstManual.materialName
              : `${firstManual.materialName} 等 ${finalManualReturnItems.length} 項`,
          containerType: firstManual.containerType,
          containerQty: manualSummary.totalQty,
          items: finalManualReturnItems,
          ...(finalManualReturnItems.length === 1 && firstManual.materialId
            ? { materialId: firstManual.materialId }
            : {}),
          ...(finalManualReturnItems.length === 1 && firstManual.unitType
            ? { unitType: firstManual.unitType }
            : {}),
          notes: existingAutoRet?.notes || '派車排程順道回廠',
          createdAt: existingAutoRet?.createdAt || getCurrentClockStamp(),
          status:
            existingAutoRet?.status === 'returned' ||
            existingAutoRet?.status === 'warehoused'
              ? existingAutoRet.status
              : 'dispatched',
          dispatchId,
          dispatchedDate: date,
          dispatchedStartTime: startTimeStr,
          dispatchedEndTime: endTimeStr,
          dispatchedDriverId: driverId,
          dispatchedVehicleId: vehicleId,
        });
      } else if (
        existingAutoRet &&
        existingAutoRet.status !== 'returned' &&
        existingAutoRet.status !== 'warehoused'
      ) {
        await deleteOutsourcedReturn(autoReturnId);
      }
    }

    toast.success(
      finalOutboundItems.length > 0 && finalReturnItems.length > 0
        ? isNew
          ? '已送出排程（去程送出＋回程順道回廠已同步倉管追蹤）'
          : '已儲存修改（去程送出＋順道回廠同步完成）'
        : isNew
          ? '已送出排程'
          : '已儲存修改'
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    const id = deleteTargetId;
    const target = dispatches.find((d) => d.id === id);
    if (target?.returnedToFactoryAt) {
      setDeleteTargetId(null);
      openReturnedGuardAlert('delete', target);
      return;
    }
    setDeleteTargetId(null);
    await deleteDispatch(id);
    if (editingId === id) closeModal();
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
      lunar?: TaiwanLunarInfo;
      items?: Dispatch[];
      leaveEntries?: Array<{ driverName: string; summary: string }>;
    }> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(
        day
      ).padStart(2, '0')}`;
      const dayOfWeek = new Date(year, month, day).getDay();
      const lunar = getTaiwanLunarInfo(year, month + 1, day);
      const items = filteredDispatches
        .filter((d) => d.date === dateStr)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

      const leaveEntries: Array<{ driverName: string; summary: string }> = [];
      for (const drv of drivers) {
        if (filterDriverId && drv.id !== filterDriverId) continue;
        const lv = getDriverLeavesOnDate(drv, dateStr);
        if (lv.length > 0) {
          leaveEntries.push({
            driverName: drv.name,
            summary: formatLeaveSummary(lv),
          });
        }
      }

      cells.push({
        day,
        dateStr,
        isToday: dateStr === todayStr,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        lunar,
        items,
        leaveEntries,
      });
    }

    return cells;
  }, [year, month, dispatches, drivers, todayStr, filterVehicleId, filterDriverId]);

  const modalDateLunar = useMemo(
    () => getTaiwanLunarInfoFromDateStr(date),
    [date]
  );
  const modalWeekday = useMemo(() => getWeekdayInfoFromDateStr(date), [date]);

  const selectedDateExistingDispatches = useMemo(
    () =>
      dispatches
        .filter((d) => d.date === date)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '')),
    [dispatches, date]
  );

  const activeMonthKey =
    scheduleViewMode === 'today'
      ? todayViewDate.slice(0, 7)
      : `${year}-${String(month + 1).padStart(2, '0')}`;

  return (
    <div className="space-y-4">
      {/* 待送出物料登錄與先勾選物料再安排派車區塊（「已派車」與「全部」同步下方月曆所選月份） */}
      <PendingOutboundPanel
        selectedMonthKey={activeMonthKey}
        checkedIds={checkedPendingOutboundIds}
        onChangeCheckedIds={setCheckedPendingOutboundIds}
        onDispatchSelected={openCreateModalFromPendingOutbounds}
      />

      {/* 操作引導提示列 */}
      <div className="occ-panel relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl px-4 py-3.5 text-sm">
        <div className="absolute inset-x-0 top-0 h-1 bg-blue-600" aria-hidden="true" />
        <div className="flex items-center gap-2.5">
          <span className="occ-line-badge h-7 w-9 shrink-0 bg-blue-600 text-[11px] text-white dark:bg-blue-500">
            L2
          </span>
          <div>
            <span className="font-bold text-slate-900 dark:text-white">
              點選月曆日期即可登記閉塞時段派車
            </span>
            <span className="ml-2 hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
              — 自動檢核同車輛時段衝突；點擊既有車次方塊可立即修改
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openCreateModalForDate(todayStr)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          登記今日派車
        </button>
      </div>

      {/* 互動月曆／今日當日派車狀況主區塊 */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3.5 lg:flex-row lg:items-center sm:px-6 dark:border-slate-800 dark:bg-[#091224]">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* 月曆 / 今日 視圖切換 */}
            <div
              role="tablist"
              aria-label="派車排程檢視切換"
              className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
            >
              <button
                type="button"
                role="tab"
                aria-selected={scheduleViewMode === 'month'}
                onClick={() => setScheduleViewMode('month')}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  scheduleViewMode === 'month'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                月曆
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scheduleViewMode === 'today'}
                onClick={() => {
                  setTodayViewDate(todayStr);
                  setScheduleViewMode('today');
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  scheduleViewMode === 'today'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                今日
              </button>
            </div>

            {scheduleViewMode === 'month' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentMonth(new Date(year, month - 1, 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  aria-label="上一個月"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h2 className="font-mono-num min-w-[122px] text-center text-base font-bold tracking-wide text-slate-900 sm:text-lg dark:text-white">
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
                    setCurrentMonth(
                      new Date(now.getFullYear(), now.getMonth(), 1)
                    );
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                >
                  本月
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setTodayViewDate((d) => shiftDateString(d, -1))
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  aria-label="前一天"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <input
                  type="date"
                  aria-label="選擇檢視日期"
                  value={todayViewDate}
                  onChange={(e) => {
                    if (e.target.value) setTodayViewDate(e.target.value);
                  }}
                  className="font-mono-num rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setTodayViewDate((d) => shiftDateString(d, 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  aria-label="後一天"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={todayViewDate === todayStr}
                  onClick={() => setTodayViewDate(todayStr)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                >
                  回到今日
                </button>

                {/* 依車輛 / 依司機 顯示切換 */}
                <div
                  role="tablist"
                  aria-label="當日派車分組方式"
                  className="ml-1 inline-flex rounded-xl border border-cyan-300/80 bg-white p-0.5 text-xs font-bold dark:border-cyan-500/40 dark:bg-slate-950"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={todayGroupBy === 'vehicle'}
                    onClick={() => setTodayGroupBy('vehicle')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                      todayGroupBy === 'vehicle'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Car className="h-3.5 w-3.5" aria-hidden="true" />
                    依車輛
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={todayGroupBy === 'driver'}
                    onClick={() => setTodayGroupBy('driver')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                      todayGroupBy === 'driver'
                        ? 'bg-teal-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    依司機
                  </button>
                </div>
              </div>
            )}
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

        {scheduleViewMode === 'today' ? (
          <ScheduleTodayBoard
            activeDate={todayViewDate}
            groupBy={todayGroupBy}
            dispatches={dispatches}
            vehicles={vehicles}
            drivers={drivers}
            vendors={vendors}
            filterVehicleId={filterVehicleId}
            filterDriverId={filterDriverId}
            onEditDispatch={openEditModal}
            onDeleteDispatch={requestDeleteDispatch}
            onQuickCreateForVehicle={(dateStr, vehId) =>
              openCreateModalForDate(dateStr, { vehicleId: vehId })
            }
            onQuickCreateForDriver={(dateStr, drvId) =>
              openCreateModalForDate(dateStr, { driverId: drvId })
            }
          />
        ) : (
        <div className="overflow-x-auto p-3 sm:p-5 custom-scrollbar">
          <div className="min-w-[820px]">
            {/* 星期標題列（週六、週日醒目紅色顯示） */}
            <div className="mb-2.5 grid grid-cols-7 gap-2 text-center text-xs">
              {WEEKDAYS.map((label, idx) => {
                const isWeekendCol = idx === 0 || idx === 6;
                return (
                  <div
                    key={label}
                    className={`rounded-lg py-1.5 ${
                      isWeekendCol
                        ? 'bg-red-50 font-extrabold text-red-600 ring-1 ring-red-200/70 dark:bg-red-950/60 dark:text-red-400 dark:ring-red-900/60'
                        : 'font-bold text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    週{label}
                  </div>
                );
              })}
            </div>

            {/* 月曆格線 */}
            <div className="grid grid-cols-7 gap-2">
              {calendarCells.map((cell, idx) => {
                if (cell.day === null || !cell.dateStr || !cell.lunar) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[138px] rounded-xl bg-slate-50/70 dark:bg-slate-950/40"
                    />
                  );
                }

                const isSelectedDay = modalOpen && date === cell.dateStr;

                let cellStyle =
                  'border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/20 dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-indigo-500/60';
                if (cell.isWeekend) {
                  cellStyle =
                    'border-red-200/90 bg-red-50/40 hover:border-red-400 hover:bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/20 dark:hover:border-red-500/60';
                }
                if (cell.isToday) {
                  cellStyle = cell.isWeekend
                    ? 'border-red-500/80 bg-red-50/70 ring-1 ring-red-500/30 dark:border-red-500/70 dark:bg-red-950/35'
                    : 'border-blue-500/70 bg-blue-50/45 ring-1 ring-blue-500/25 dark:border-blue-500/60 dark:bg-blue-950/25';
                }
                if (isSelectedDay) {
                  cellStyle +=
                    ' ring-2 ring-indigo-500 border-indigo-500 dark:ring-indigo-400';
                }

                let dayBadgeStyle = 'text-slate-800 dark:text-slate-200';
                if (cell.isToday && cell.isWeekend) {
                  dayBadgeStyle =
                    'bg-red-600 text-white shadow-sm ring-2 ring-red-200 dark:ring-red-500/40';
                } else if (cell.isToday) {
                  dayBadgeStyle =
                    'bg-blue-600 text-white shadow-sm ring-2 ring-blue-200 dark:ring-blue-500/40';
                } else if (cell.isWeekend) {
                  dayBadgeStyle =
                    'bg-red-100/90 text-red-600 font-extrabold dark:bg-red-500/25 dark:text-red-400';
                }

                return (
                  <div
                    key={cell.dateStr}
                    role="button"
                    tabIndex={0}
                    onClick={() => openCreateModalForDate(cell.dateStr!)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openCreateModalForDate(cell.dateStr!);
                      }
                    }}
                    aria-label={`${cell.dateStr} ${cell.lunar.fullLabel}${
                      cell.lunar.solarTerm ? ` ${cell.lunar.solarTerm}` : ''
                    }，點選登記派車`}
                    className={`group/cell relative flex min-h-[138px] cursor-pointer flex-col rounded-xl border p-2 text-left transition ${cellStyle}`}
                  >
                    {/* 日期、台灣農曆與 24 節氣標頭 */}
                    <div className="mb-1.5 flex items-start gap-1.5">
                      <span
                        className={`font-mono-num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${dayBadgeStyle}`}
                      >
                        {cell.day}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col leading-tight pt-0.5">
                        <span
                          className={`whitespace-nowrap text-[11px] ${
                            cell.lunar.isFirstDay
                              ? 'font-bold text-indigo-700 dark:text-indigo-300'
                              : cell.isWeekend
                                ? 'font-medium text-red-600/90 dark:text-red-300/90'
                                : 'font-medium text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {cell.lunar.shortLabel}
                        </span>
                        {cell.lunar.solarTerm && (
                          <span className="mt-0.5 inline-flex w-fit items-center whitespace-nowrap rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] leading-none font-bold text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-300">
                            {cell.lunar.solarTerm}
                          </span>
                        )}
                      </div>

                      <span className="pointer-events-none absolute top-1.5 right-1.5 inline-flex shrink-0 items-center gap-0.5 rounded-md bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white opacity-0 shadow-xs transition group-hover/cell:opacity-100">
                        <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                        登記
                      </span>
                    </div>

                    {/* 當日司機請假提示條 */}
                    {cell.leaveEntries && cell.leaveEntries.length > 0 && (
                      <div className="mb-1.5 flex flex-wrap gap-1">
                        {cell.leaveEntries.map((lv) => (
                          <span
                            key={`${cell.dateStr}-lv-${lv.driverName}`}
                            title={`${lv.driverName} 請假：${lv.summary}`}
                            className="inline-flex max-w-full items-center gap-0.5 truncate rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-300/70 dark:bg-rose-500/20 dark:text-rose-300 dark:ring-rose-500/40"
                          >
                            <UserX
                              className="h-2.5 w-2.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              休：{lv.driverName}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* 當日派車排程清單 */}
                    <div className="max-h-44 flex-1 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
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
                        const isEditingThis = modalOpen && editingId === d.id;
                        const accent = resolveDispatchAccent(d.color);
                        const cardSplit = getDispatchSplitCargo(d);

                        return (
                          <div
                            key={d.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(d);
                            }}
                            className={`group relative cursor-pointer rounded-lg p-1.5 text-left transition select-none ${accent.chip} ${
                              isEditingThis
                                ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-900'
                                : 'opacity-95 hover:opacity-100'
                            }`}
                          >
                            <div className="font-mono-num flex items-center gap-1 truncate pr-4 text-[11px] font-bold leading-tight">
                              <span>
                                {d.startTime} - {d.endTime}
                              </span>
                              {d.returnedToFactoryAt && (
                                <span
                                  title={`已回廠 ${d.returnedToFactoryAt}（鎖定不可刪除）`}
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded bg-lime-400 px-1 py-px text-[8px] font-black text-slate-950"
                                >
                                  <Lock className="h-2 w-2" aria-hidden="true" />
                                  已回廠
                                </span>
                              )}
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
                            {cardSplit.hasOutbound && (
                              <div
                                title={`[送出] ${cardSplit.outboundText}`}
                                className="mt-0.5 flex items-center gap-1 truncate rounded bg-black/25 px-1 py-0.5 text-[9px] font-semibold leading-tight"
                              >
                                <span className="shrink-0 rounded bg-orange-500 px-1 py-[0.5px] text-[8px] font-black text-white">
                                  送出
                                </span>
                                <span className="truncate text-orange-200">
                                  {cardSplit.outboundText}
                                </span>
                              </div>
                            )}
                            {cardSplit.hasReturn && (
                              <div
                                title={`[回廠] ${cardSplit.returnText}`}
                                className="mt-0.5 flex items-center gap-1 truncate rounded bg-black/25 px-1 py-0.5 text-[9px] font-semibold leading-tight"
                              >
                                <span className="shrink-0 rounded bg-pink-600 px-1 py-[0.5px] text-[8px] font-black text-white">
                                  回廠
                                </span>
                                <span className="truncate text-pink-200">
                                  {cardSplit.returnText}
                                </span>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                requestDeleteDispatch(d);
                              }}
                              aria-label={
                                d.returnedToFactoryAt
                                  ? '此派車單已回廠不可刪除'
                                  : '刪除此排程'
                              }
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
        )}
      </section>

      {/* 點選月曆日期後開啟之登記 / 修改派車原生 Modal（加寬至 max-w-5xl，讓日期／起迄時間同行、目的地／司機／車輛同行） */}
      <dialog
        ref={modalRef}
        aria-labelledby={modalTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-5xl overflow-hidden rounded-2xl border border-cyan-500/35 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-cyan-500/40 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div className="h-1 w-full shrink-0 bg-blue-600" aria-hidden="true" />
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-[#08101f]">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                editingId
                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                  : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
              }`}
            >
              {editingId ? (
                <Edit2 className="h-5 w-5" aria-hidden="true" />
              ) : (
                <CalendarClock className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h1
                id={modalTitleId}
                className="text-base font-bold text-slate-900 sm:text-lg dark:text-white"
              >
                {editingId ? '修改派車排程' : '登記派車排程'}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span
                  className={`font-mono-num rounded-md px-2 py-0.5 font-bold ${
                    modalWeekday.isWeekend
                      ? 'bg-red-100 text-red-700 dark:bg-red-500/25 dark:text-red-300'
                      : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300'
                  }`}
                >
                  {date}（{modalWeekday.label}）
                </span>
                {modalDateLunar && (
                  <span className="rounded-md bg-slate-200/80 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {modalDateLunar.fullLabel}
                  </span>
                )}
                {modalDateLunar?.solarTerm && (
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-300">
                    節氣：{modalDateLunar.solarTerm}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={closeModal}
            aria-label="關閉派車登記視窗"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          {/* 若是由勾選待送出物料開啟派車，顯示清楚的「選廠商與送出日期」引導提示 */}
          {!editingId && selectedPendingOutboundIds.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-xl border border-orange-300 bg-orange-50 px-3.5 py-2.5 text-xs font-bold text-orange-900 dark:border-orange-500/45 dark:bg-orange-950/40 dark:text-orange-200">
              <Package className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
              <span>
                已帶入您勾選的 {selectedPendingOutboundIds.length} 筆待送出物料（共{' '}
                {cargoSummary.totalQty} 件），請接續選取「目的地（廠商）」、「送出日期」、起迄時段與司機車輛後儲存派車。
              </span>
            </div>
          )}

          {/* 彈窗內顯眼錯誤 / 衝突 / 請假警告區塊（位於 Top Layer 內，不會被遮擋） */}
          {(modalError ||
            liveConflict ||
            selectedDriverLeaveEntry ||
            selectedDriverTimeConflict) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-3 text-sm font-semibold text-rose-800 shadow-xs dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <span>
                {modalError ||
                  (selectedDriverLeaveEntry
                    ? `警告：司機「${selectedDriverLeaveEntry.driver.name}」於 ${date} 請假（${formatLeaveSummary(
                        selectedDriverLeaveEntry.leaves
                      )}），不可指派派車！請改選其他司機。`
                    : selectedDriverTimeConflict
                      ? `警告：該司機於 ${date} 的 ${selectedDriverTimeConflict.startTime}-${selectedDriverTimeConflict.endTime} 已有排程（${selectedDriverTimeConflict.vendorName}），已鎖定不可重疊選取！`
                      : '警告：該車輛在此時段已被預訂！請調整時間或更換車輛。')}
              </span>
            </div>
          )}

          {/* 當日請假司機狀況提醒區塊 */}
          {onLeaveDriversForDate.length > 0 && (
            <div className="rounded-xl border border-rose-300/90 bg-rose-50/75 p-3 dark:border-rose-500/45 dark:bg-rose-950/35">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                <UserX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                當日請假司機狀況（共 {onLeaveDriversForDate.length} 位 · 不可選取派車）
              </div>
              <div className="space-y-1.5">
                {onLeaveDriversForDate.map(({ driver, leaves }) => (
                  <div
                    key={driver.id}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-rose-200/90 bg-white/90 px-2.5 py-1.5 text-xs dark:border-rose-500/30 dark:bg-slate-900/80"
                  >
                    <span className="font-bold text-rose-700 dark:text-rose-300">
                      {driver.name}
                    </span>
                    {driver.department && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {driver.department}
                      </span>
                    )}
                    {leaves.map((lv) => (
                      <span
                        key={lv.id}
                        className="inline-flex flex-wrap items-center gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                      >
                        <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {lv.leaveType}
                        </span>
                        <span className="font-mono-num font-semibold">
                          {formatLeavePeriod(lv)}
                          {lv.hours ? ` (${lv.hours}h)` : ''}
                        </span>
                        {lv.deputy && (
                          <span className="text-slate-500 dark:text-slate-400">
                            · 代理：{lv.deputy}
                          </span>
                        )}
                        {lv.reason && (
                          <span className="text-slate-500 dark:text-slate-400">
                            · {lv.reason}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 顯示當日既有排程參考（避免衝突） */}
          {selectedDateExistingDispatches.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                當日已有 {selectedDateExistingDispatches.length} 筆排程
              </div>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto custom-scrollbar">
                {selectedDateExistingDispatches.map((item) => {
                  const vehPlate =
                    vehicles.find((v) => v.id === item.vehicleId)?.plate ||
                    '未知車輛';
                  const drvName =
                    drivers.find((d) => d.id === item.driverId)?.name || '未知';
                  const isSelf = item.id === editingId;
                  return (
                    <span
                      key={item.id}
                      className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                        isSelf
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span>
                        {item.startTime}-{item.endTime}
                      </span>
                      <span className="font-bold">{vehPlate}</span>
                      <span className="font-sans opacity-75">({drvName})</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* ===== 第一行：派車日期、開始時間、結束時間（三欄同行） ===== */}
            <div>
              <label
                htmlFor="disp-modal-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                1. 派車／送出日期 <span className="text-rose-500">*</span>
              </label>
              <input
                id="disp-modal-date"
                type="date"
                required
                value={date}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setModalError(null);
                  setDate(nextDate);
                  if (!editingId && driverId && nextDate) {
                    const freeSlot = findFirstFreeSlotForDriver(
                      driverId,
                      nextDate,
                      null
                    );
                    setStartHour(freeSlot.start);
                    setEndHour(freeSlot.end);
                  }
                }}
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="disp-modal-start"
                className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                <span>2. 開始時間 (時)</span>
                {selectedDriverBookedSlots.length > 0 && (
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    司機已排時段已鎖定
                  </span>
                )}
              </label>
              <select
                id="disp-modal-start"
                value={startHour}
                onChange={(e) => handleStartHourChange(e.target.value)}
                className={`font-mono-num w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:bg-slate-950 dark:text-slate-100 ${
                  selectedDriverTimeConflict
                    ? 'border-rose-400 ring-2 ring-rose-400/25 dark:border-rose-500'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                {HOUR_OPTIONS.map((h) => {
                  const booked = driverBookedHourMap.get(parseInt(h, 10));
                  return (
                    <option key={h} value={h} disabled={Boolean(booked)}>
                      {booked
                        ? `${h}:00（已排 ${booked.startTime}-${booked.endTime} · ${booked.vendorName}｜已鎖定）`
                        : `${h}:00`}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="disp-modal-end"
                className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                <span>3. 結束時間 (時)</span>
                <span className="font-mono-num text-indigo-600 dark:text-indigo-400">
                  排定時長：{durationHours.toFixed(1)} h
                </span>
              </label>
              <select
                id="disp-modal-end"
                value={endHour}
                onChange={(e) => {
                  setModalError(null);
                  setEndHour(e.target.value);
                }}
                className={`font-mono-num w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:bg-slate-950 dark:text-slate-100 ${
                  selectedDriverTimeConflict
                    ? 'border-rose-400 ring-2 ring-rose-400/25 dark:border-rose-500'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                {HOUR_OPTIONS.map((h) => {
                  const overlap = getDriverEndHourConflict(h);
                  return (
                    <option key={h} value={h} disabled={Boolean(overlap)}>
                      {overlap
                        ? `${h}:00（與司機 ${overlap.startTime}-${overlap.endTime} 重疊｜已鎖定）`
                        : `${h}:00`}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* 同司機當日已排時段鎖定摘要 */}
            {selectedDriverBookedSlots.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50/75 px-3 py-2 text-xs lg:col-span-3 dark:border-amber-500/40 dark:bg-amber-950/30">
                <Lock
                  className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span className="font-bold text-amber-900 dark:text-amber-200">
                  司機「
                  {drivers.find((d) => d.id === driverId)?.name || '所選司機'}
                  」於 {date} 已排時段（已鎖定選取）：
                </span>
                {selectedDriverBookedSlots.map((slot) => (
                  <span
                    key={slot.id}
                    className="font-mono-num inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200"
                  >
                    <span>
                      {slot.startTime}-{slot.endTime}
                    </span>
                    <span className="font-sans font-semibold text-slate-600 dark:text-slate-300">
                      {slot.vendorName} ({slot.vehiclePlate})
                    </span>
                  </span>
                ))}
              </div>
            )}

            {/* ===== 第二行：目的地（關鍵字查詢＋點選）、選擇司機（狀態標籤）、派車車輛（狀態標籤）（三欄同行） ===== */}
            <div
              className={`flex flex-col rounded-xl border p-3 ${
                selectedPendingOutboundIds.length > 0 && !vendorId
                  ? 'border-orange-400 bg-orange-50/40 ring-1 ring-orange-400/25 dark:border-orange-500/60 dark:bg-orange-950/20'
                  : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <label htmlFor="disp-modal-vendor-search">
                  4. 目的地 (廠商) <span className="text-rose-500">*</span>
                </label>
                {vendorId ? (
                  <span className="max-w-[58%] truncate rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                    已選：{vendors.find((v) => v.id === vendorId)?.name}
                  </span>
                ) : selectedPendingOutboundIds.length > 0 ? (
                  <span className="font-bold text-orange-600 dark:text-orange-400">
                    請先選取廠商
                  </span>
                ) : null}
              </div>

              {/* 目的地關鍵字查詢框 */}
              <div className="relative mb-2">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="disp-modal-vendor-search"
                  type="text"
                  value={vendorKeyword}
                  onChange={(e) => setVendorKeyword(e.target.value)}
                  placeholder="關鍵字查詢廠商名稱／縣市／區域／電話..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-7 pl-8 text-xs font-semibold text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                {vendorKeyword && (
                  <button
                    type="button"
                    onClick={() => setVendorKeyword('')}
                    aria-label="清除廠商關鍵字"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* 符合條件之廠商點選標籤清單 */}
              {filteredModalVendors.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white/70 px-2.5 py-4 text-center text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
                  <span>找不到符合「{vendorKeyword}」的廠商</span>
                  <button
                    type="button"
                    onClick={() => setVendorKeyword('')}
                    className="mt-1.5 rounded-md bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300 cursor-pointer"
                  >
                    顯示全部廠商（{vendors.length}）
                  </button>
                </div>
              ) : (
                <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                  {filteredModalVendors.map((v) => {
                    const isSelected = vendorId === v.id;
                    const regionTag = [v.city, v.district]
                      .filter(Boolean)
                      .join('/');
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setVendorId(v.id);
                        }}
                        title={`${v.name}${regionTag ? ` (${regionTag})` : ''}${v.address1 ? `｜${v.address1}` : ''}`}
                        className={`inline-flex max-w-full items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/40'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-400'
                        }`}
                      >
                        <span className="truncate">{v.name}</span>
                        {regionTag && (
                          <span
                            className={`shrink-0 rounded px-1 py-px text-[9px] font-bold ${
                              isSelected
                                ? 'bg-white/25 text-white'
                                : 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                            }`}
                          >
                            {regionTag}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {(() => {
                const pickedVendor = vendors.find((v) => v.id === vendorId);
                if (!pickedVendor) return null;
                const addr = [
                  pickedVendor.postalCode,
                  pickedVendor.city,
                  pickedVendor.district,
                  pickedVendor.address1,
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <div className="mt-2 space-y-0.5 border-t border-slate-200/80 pt-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {addr && <div className="truncate">地址：{addr}</div>}
                    {pickedVendor.phone1 && (
                      <div className="font-mono-num">
                        電話：{pickedVendor.phone1}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* 5. 選擇司機（與託外回廠統一的狀態標籤點選：請假 / 已排時段 / 空檔） */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>
                  5. 選擇司機 <span className="text-rose-500">*</span>
                </span>
                {driverId && (
                  <span className="rounded bg-pink-100 px-1.5 py-0.5 text-[10px] font-bold text-pink-700 dark:bg-pink-500/20 dark:text-pink-300">
                    已選：{drivers.find((d) => d.id === driverId)?.name}
                  </span>
                )}
              </div>

              {allDriversOnLeave ? (
                <div className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-xs font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300">
                  當日所有司機皆請假，無可指派人員
                </div>
              ) : (
                <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                  {drivers.map((d) => {
                    const leaves = getDriverLeavesOnDate(d, date);
                    const isOnLeave = leaves.length > 0;
                    const conflict = driverSlotConflictMap.get(d.id);
                    const isSelected = driverId === d.id;

                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={isOnLeave}
                        onClick={() => {
                          setModalError(null);
                          setDriverId(d.id);
                          if (!editingId && date) {
                            const sh = parseInt(startHour, 10);
                            const hasCollision = dispatches.some((item) => {
                              if (item.date !== date || item.driverId !== d.id) {
                                return false;
                              }
                              const dSh = parseInt(
                                (item.startTime || '00:00').split(':')[0],
                                10
                              );
                              let dEh = parseInt(
                                (item.endTime || '01:00').split(':')[0],
                                10
                              );
                              if (dEh <= dSh) dEh += 24;
                              return sh >= dSh && sh < dEh;
                            });
                            if (hasCollision) {
                              const freeSlot = findFirstFreeSlotForDriver(
                                d.id,
                                date,
                                null
                              );
                              setStartHour(freeSlot.start);
                              setEndHour(freeSlot.end);
                            }
                          }
                        }}
                        title={
                          isOnLeave
                            ? `請假中：${formatLeaveSummary(leaves)}（不可派車）`
                            : conflict
                              ? `${conflict.startTime}-${conflict.endTime} 已有排程（${conflict.vendorName}）`
                              : '此時段空檔，點擊選取'
                        }
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                          isOnLeave
                            ? 'cursor-not-allowed border-rose-200 bg-rose-50/80 text-rose-400 line-through dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-400/75'
                            : isSelected
                              ? 'border-pink-600 bg-pink-600 text-white shadow-sm ring-2 ring-pink-400/40 cursor-pointer'
                              : conflict
                                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-500 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-200 cursor-pointer'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-pink-400 hover:text-pink-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-pink-400 cursor-pointer'
                        }`}
                      >
                        <span>{d.name}</span>
                        {isOnLeave ? (
                          <span className="rounded bg-rose-600 px-1 py-px text-[9px] font-black text-white no-underline">
                            請假
                          </span>
                        ) : conflict ? (
                          <span
                            className={`font-mono-num rounded px-1 py-px text-[9px] font-bold ${
                              isSelected
                                ? 'bg-white/25 text-white'
                                : 'bg-amber-200/90 text-amber-950 dark:bg-amber-500/30 dark:text-amber-200'
                            }`}
                          >
                            已排 {conflict.startTime}-{conflict.endTime}
                          </span>
                        ) : (
                          <span
                            className={`rounded px-1 py-px text-[9px] font-bold ${
                              isSelected
                                ? 'bg-white/25 text-white'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            }`}
                          >
                            空檔
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 6. 派車車輛（與託外回廠統一的狀態標籤點選：維修中 / 報廢 / 已占用 / 可用 ＋ 已派車輛摘要） */}
            <div
              className={`flex flex-col rounded-xl border p-3 ${
                selectedVehicleConflicts.length > 0
                  ? 'border-rose-400 bg-rose-50/40 dark:border-rose-500/60 dark:bg-rose-950/20'
                  : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>
                  6. 派車車輛 <span className="text-rose-500">*</span>
                </span>
                {selectedVehicleConflicts.length > 0 ? (
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    此時段已被預訂
                  </span>
                ) : (
                  vehicleId && (
                    <span className="font-mono-num rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                      已選：{vehicles.find((v) => v.id === vehicleId)?.plate}
                    </span>
                  )
                )}
              </div>

              <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                {vehicles.map((v) => {
                  const inMain = isVehicleInMaintenance(v);
                  const isScrapped = v.isScrapped === '是';
                  const disabled = inMain || isScrapped;
                  const slotConflicts = vehicleSlotConflictMap.get(v.id) ?? [];
                  const isBusy = slotConflicts.length > 0;
                  const isSelected = vehicleId === v.id;

                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setModalError(null);
                        setVehicleId(v.id);
                      }}
                      title={`${v.plate} ${v.brand || ''} ${v.model || ''}${
                        inMain
                          ? '（維修中不可派車）'
                          : isScrapped
                            ? '（已報廢）'
                            : isBusy
                              ? `（此時段已占用：${slotConflicts
                                  .map(
                                    (c) =>
                                      `${c.startTime}-${c.endTime} ${c.driverName}`
                                  )
                                  .join('、')}）`
                              : '（空檔可用）'
                      }`}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                        disabled
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-500'
                          : isSelected
                            ? isBusy
                              ? 'border-rose-600 bg-rose-600 text-white shadow-sm ring-2 ring-rose-400/40 cursor-pointer'
                              : 'border-sky-600 bg-sky-600 text-white shadow-sm ring-2 ring-sky-400/40 cursor-pointer'
                            : isBusy
                              ? 'border-rose-300 bg-rose-50 text-rose-800 hover:border-rose-500 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200 cursor-pointer'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-sky-400 cursor-pointer'
                      }`}
                    >
                      <span className="font-mono-num">{v.plate}</span>
                      {v.brand && (
                        <span className="text-[10px] font-medium opacity-75">
                          {v.brand}
                        </span>
                      )}
                      {inMain ? (
                        <span className="rounded bg-amber-600 px-1 py-px text-[9px] font-black text-white no-underline">
                          維修中
                        </span>
                      ) : isScrapped ? (
                        <span className="rounded bg-slate-500 px-1 py-px text-[9px] font-bold text-white no-underline">
                          報廢
                        </span>
                      ) : isBusy ? (
                        <span
                          className={`rounded px-1 py-px text-[9px] font-black ${
                            isSelected
                              ? 'bg-white/25 text-white'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          已占用
                        </span>
                      ) : (
                        <span
                          className={`rounded px-1 py-px text-[9px] font-bold ${
                            isSelected
                              ? 'bg-white/25 text-white'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                          }`}
                        >
                          可用
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 於「派車車輛」欄位內直接顯示目前所選時段已被排程的車輛 */}
              {busyVehiclesInCurrentSlot.length > 0 && (
                <div className="mt-2 space-y-1 rounded-lg border border-amber-300/80 bg-amber-50/80 px-2.5 py-1.5 text-[11px] dark:border-amber-500/40 dark:bg-amber-950/35">
                  <div className="font-bold text-amber-900 dark:text-amber-200">
                    {startHour}:00-{endHour}:00 已派車輛（{busyVehiclesInCurrentSlot.length} 輛）：
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {busyVehiclesInCurrentSlot.map((bv) => {
                      const isCurrentSelected = bv.vehicleId === vehicleId;
                      return (
                        <span
                          key={bv.vehicleId}
                          className={`font-mono-num inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            isCurrentSelected
                              ? 'bg-rose-600 text-white'
                              : 'bg-amber-200/80 text-amber-950 dark:bg-amber-500/25 dark:text-amber-200'
                          }`}
                        >
                          <span>{bv.plate}</span>
                          <span className="font-sans opacity-90">
                            (
                            {bv.conflicts
                              .map(
                                (c) =>
                                  `${c.startTime}-${c.endTime} ${c.driverName}`
                              )
                              .join('、')}
                            )
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 7. 雙向裝載物料內容（去程送出物料 + 回程順道回廠物料；已回廠時鎖定不可異動） */}
            <div
              className={`space-y-3 rounded-2xl border p-3.5 lg:col-span-3 ${
                isEditingReturned
                  ? 'border-amber-400/80 bg-amber-50/45 dark:border-amber-500/45 dark:bg-amber-950/20'
                  : cargoDirectionTab === 'return'
                    ? 'border-pink-300/80 bg-pink-50/40 dark:border-pink-500/35 dark:bg-pink-950/15'
                    : 'border-orange-300/75 bg-orange-50/35 dark:border-orange-500/30 dark:bg-orange-950/15'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  {isEditingReturned ? (
                    <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  )}
                  6. 裝載物料內容（支援去程送出＋順道回廠）
                </span>
                {isEditingReturned ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    已回廠鎖定・物料不可異動
                  </span>
                ) : (
                  <Link
                    to="/materials"
                    onClick={closeModal}
                    className="text-[11px] font-bold text-indigo-700 hover:underline dark:text-indigo-400"
                  >
                    管理物料主檔 →
                  </Link>
                )}
              </div>

              {/* 雙向頁籤切換：去程送出物料 / 回程順道回廠物料 */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-white/80 p-1 dark:border-slate-800 dark:bg-slate-950/70">
                <button
                  type="button"
                  onClick={() => setCargoDirectionTab('outbound')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                    cargoDirectionTab === 'outbound'
                      ? 'bg-orange-500 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-orange-50 dark:text-slate-300 dark:hover:bg-orange-950/40'
                  }`}
                >
                  <span>去程・送出物料</span>
                  <span
                    className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
                      cargoDirectionTab === 'outbound'
                        ? 'bg-white/25 text-white'
                        : 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300'
                    }`}
                  >
                    {cargoSummary.itemCount} 項
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCargoDirectionTab('return')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                    cargoDirectionTab === 'return'
                      ? 'bg-pink-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-pink-50 dark:text-slate-300 dark:hover:bg-pink-950/40'
                  }`}
                >
                  <span>回程・順道回廠</span>
                  <span
                    className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
                      cargoDirectionTab === 'return'
                        ? 'bg-white/25 text-white'
                        : 'bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-300'
                    }`}
                  >
                    {combinedReturnSummary.itemCount} 項
                    {vendorAvailableReturns.length > 0 &&
                    selectedPendingReturnIds.length === 0
                      ? ` · ${vendorAvailableReturns.length} 待載`
                      : ''}
                  </span>
                </button>
              </div>

              {isEditingReturned && editingDispatch?.returnedToFactoryAt && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    本筆派車單已於{' '}
                    <strong className="font-mono-num">
                      {editingDispatch.returnedToFactoryAt}
                    </strong>{' '}
                    完成回到廠區，送出與順道回廠物料皆已鎖定，不可新增、修改或刪除。
                  </span>
                </div>
              )}

              {cargoDirectionTab === 'outbound' ? (
                <>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="disp-cargo-search"
                      type="text"
                      readOnly={isEditingReturned}
                      value={cargoKeyword}
                      onClick={() => {
                        if (isEditingReturned) {
                          openReturnedGuardAlert('cargo-add', editingDispatch);
                        }
                      }}
                      onChange={(e) => {
                        if (isEditingReturned) {
                          openReturnedGuardAlert('cargo-add', editingDispatch);
                          return;
                        }
                        setCargoKeyword(e.target.value);
                      }}
                      placeholder={
                        isEditingReturned
                          ? '已回廠鎖定，無法再新增送出物料'
                          : '輸入關鍵字查詢去程送出物料名稱、料號或規格...'
                      }
                      className={`w-full rounded-xl border py-2 pr-8 pl-9 text-xs outline-none ${
                        isEditingReturned
                          ? 'cursor-not-allowed border-slate-300 bg-slate-100/80 text-slate-500 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400'
                          : 'border-slate-300 bg-white text-slate-900 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
                      }`}
                    />
                    {cargoKeyword && (
                      <button
                        type="button"
                        onClick={() => setCargoKeyword('')}
                        aria-label="清除送出物料查詢關鍵字"
                        className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* 勾選已登錄的「待送出物料」快速帶入區 */}
                  {vendorAvailablePendingOutbounds.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-orange-300/80 bg-orange-50/70 p-3 dark:border-orange-500/35 dark:bg-orange-950/25">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-orange-900 dark:text-orange-200">
                          勾選已登錄的「待送出物料」（點選自動帶入下方清單）
                        </span>
                        <span className="font-mono-num rounded bg-orange-200/80 px-1.5 py-0.5 text-[10px] font-bold text-orange-900 dark:bg-orange-500/25 dark:text-orange-200">
                          已選 {selectedPendingOutboundIds.length} 筆
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {vendorAvailablePendingOutbounds.map((po) => {
                          const checked = selectedPendingOutboundIds.includes(
                            po.id
                          );
                          return (
                            <button
                              key={po.id}
                              type="button"
                              onClick={() =>
                                handleToggleModalPendingOutbound(po)
                              }
                              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                                checked
                                  ? 'border-orange-500 bg-orange-100/90 text-orange-950 dark:border-orange-400 dark:bg-orange-900/45 dark:text-orange-100'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                {checked ? (
                                  <CheckSquare className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
                                ) : (
                                  <Square className="h-4 w-4 shrink-0 text-slate-400" />
                                )}
                                <span className="truncate font-bold">
                                  {po.materialSummary}
                                </span>
                              </span>
                              <span className="font-mono-num shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
                                {po.createdAt}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {materials.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      「物料管理」尚無品項，可先至左側「物料管理」建立物料資料。
                    </p>
                  ) : matchedMaterials.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      找不到符合「{cargoKeyword}」的物料。
                    </p>
                  ) : (
                    <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 custom-scrollbar">
                      {matchedMaterials.map((mat) => {
                        const isPicked =
                          cargoMaterialId === mat.id ||
                          (!cargoMaterialId && cargoMaterialName === mat.name);
                        return (
                          <button
                            key={mat.id}
                            type="button"
                            onClick={() => handleSelectCargoMaterial(mat)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                              isPicked
                                ? 'border-orange-500 bg-orange-100/80 ring-2 ring-orange-500/25 dark:border-orange-400 dark:bg-orange-950/55'
                                : 'border-slate-200 bg-white hover:border-orange-400 dark:border-slate-800 dark:bg-slate-900'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold text-slate-900 dark:text-white">
                                {mat.name}
                              </div>
                              <div className="font-mono-num text-[10px] text-slate-500 dark:text-slate-400">
                                {mat.defaultContainerType} ·{' '}
                                {mat.unitType === 'KG'
                                  ? '重量(KG)'
                                  : '個數(PCS)'}
                              </div>
                            </div>
                            {isPicked && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 待加入的送出物料設定條 */}
                  {cargoMaterialName && (
                    <div className="space-y-2.5 rounded-xl border border-orange-400/70 bg-white/95 p-3 shadow-2xs dark:border-orange-500/40 dark:bg-slate-900/95">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-900 dark:text-orange-200">
                          <CheckCircle2 className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                          準備加入送出：{cargoMaterialName}
                        </span>
                        <button
                          type="button"
                          onClick={handleClearCargoMaterial}
                          className="inline-flex items-center gap-0.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          取消選取
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-end">
                        <div>
                          <label
                            htmlFor="disp-cargo-container"
                            className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                          >
                            物料容器
                          </label>
                          <select
                            id="disp-cargo-container"
                            value={cargoContainerType}
                            onChange={(e) =>
                              setCargoContainerType(
                                e.target.value as MaterialContainerType
                              )
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          >
                          {containerTypes.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="disp-cargo-qty"
                            className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                          >
                            物料數量
                          </label>
                          <input
                            id="disp-cargo-qty"
                            type="number"
                            min={1}
                            step={1}
                            value={cargoContainerQty}
                            onChange={(e) =>
                              setCargoContainerQty(e.target.value)
                            }
                            className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleAddCargoItem}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-orange-600 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          加入送出清單
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 已加入去程送出物料清單 + 統計數量 */}
                  <div className="space-y-2 rounded-xl border border-slate-200/90 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/70">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        去程送出物料清單
                      </span>
                      <span className="font-mono-num rounded-md bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                        共 {cargoSummary.itemCount} 項 · 總數量{' '}
                        {cargoSummary.totalQty}
                      </span>
                    </div>

                    {cargoItems.length === 0 ? (
                      <p className="py-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
                        尚未加入送出物料；點選上方物料卡片後按「加入送出清單」可新增多筆
                      </p>
                    ) : (
                      <>
                        <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                          {cargoItems.map((it, idx) => (
                            <div
                              key={it.id}
                              className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900/90"
                            >
                              <span className="font-mono-num inline-flex h-5 w-6 shrink-0 items-center justify-center rounded bg-orange-100 text-[10px] font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className="min-w-0 flex-1 truncate font-bold text-slate-900 dark:text-white">
                                {it.materialName}
                              </span>
                              <select
                                aria-label={`${it.materialName} 物料容器`}
                                value={it.containerType}
                                onMouseDown={(e) => {
                                  if (isEditingReturned) {
                                    e.preventDefault();
                                    openReturnedGuardAlert(
                                      'cargo-edit',
                                      editingDispatch
                                    );
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (isEditingReturned) {
                                    e.preventDefault();
                                    openReturnedGuardAlert(
                                      'cargo-edit',
                                      editingDispatch
                                    );
                                  }
                                }}
                                onChange={(e) =>
                                  handleUpdateCargoItemContainer(
                                    it.id,
                                    e.target.value as MaterialContainerType
                                  )
                                }
                                className={`rounded-md border px-2 py-1 text-[11px] font-bold outline-none ${
                                  isEditingReturned
                                    ? 'cursor-not-allowed border-slate-300 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                                    : 'border-slate-300 bg-white text-slate-800 focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
                                }`}
                              >
                                {Array.from(
                                  new Set([...containerTypes, it.containerType])
                                ).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                aria-label={`${it.materialName} 數量`}
                                min={1}
                                step={1}
                                readOnly={isEditingReturned}
                                value={it.containerQty}
                                onClick={() => {
                                  if (isEditingReturned) {
                                    openReturnedGuardAlert(
                                      'cargo-edit',
                                      editingDispatch
                                    );
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (isEditingReturned) {
                                    e.preventDefault();
                                    openReturnedGuardAlert(
                                      'cargo-edit',
                                      editingDispatch
                                    );
                                  }
                                }}
                                onChange={(e) =>
                                  handleUpdateCargoItemQty(
                                    it.id,
                                    e.target.value
                                  )
                                }
                                className={`font-mono-num w-16 rounded-md border px-2 py-1 text-center text-[11px] font-bold outline-none ${
                                  isEditingReturned
                                    ? 'cursor-not-allowed border-slate-300 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                                    : 'border-slate-300 bg-white text-slate-900 focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveCargoItem(it.id)}
                                aria-label={`移除 ${it.materialName}`}
                                className={`rounded-md p-1 transition cursor-pointer ${
                                  isEditingReturned
                                    ? 'text-slate-400 hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-amber-500/20'
                                    : 'text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-500/20'
                                }`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 text-[11px] dark:border-slate-800">
                          <span className="font-bold text-slate-600 dark:text-slate-300">
                            送出統計：
                          </span>
                          <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 font-bold text-amber-300 dark:bg-slate-800">
                            總數量 {cargoSummary.totalQty}
                          </span>
                          {Object.entries(cargoSummary.byContainer)
                            .filter(([, qty]) => qty > 0)
                            .map(([opt, qty]) => (
                              <span
                                key={opt}
                                className="font-mono-num rounded-md border border-orange-400/50 bg-orange-50 px-2 py-0.5 font-bold text-orange-800 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300"
                              >
                                {opt} × {qty}
                              </span>
                            ))}
                        </div>
                      </>
                    )}
                  </div>
                </>
              ) : (
                /* 回程：順道回廠物料（勾選既有待回廠託外單 + 現場補登多筆回廠物料） */
                <div className="space-y-3">
                  {/* A. 該廠商待回廠託外物料清單（一鍵勾選併車順道載回） */}
                  <div className="space-y-2 rounded-xl border border-pink-300/70 bg-white/90 p-3 dark:border-pink-500/35 dark:bg-slate-950/70">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-pink-800 dark:text-pink-300">
                        <Package className="h-3.5 w-3.5" aria-hidden="true" />
                        該廠商既有「待回廠託外單」（勾選即順道併車載回）
                      </span>
                      <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        已選 {selectedPendingReturnIds.filter((id) =>
                          vendorAvailableReturns.some((r) => r.id === id)
                        ).length}{' '}
                        / {vendorAvailableReturns.length} 單
                      </span>
                    </div>

                    {vendorAvailableReturns.length === 0 ? (
                      <p className="py-1 text-[11px] text-slate-400 dark:text-slate-500">
                        此目的地廠商目前在「託外物料回廠」無待派車紀錄，可直接於下方補登順道回廠物料。
                      </p>
                    ) : (
                      <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                        {vendorAvailableReturns.map((ret) => {
                          const checked = selectedPendingReturnIds.includes(
                            ret.id
                          );
                          const items = getOutsourcedReturnItems(ret);
                          const sum = summarizeCargoItems(items);
                          return (
                            <button
                              key={ret.id}
                              type="button"
                              onClick={() =>
                                handleTogglePendingReturnId(ret.id)
                              }
                              className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                                checked
                                  ? 'border-pink-500 bg-pink-50/90 ring-1 ring-pink-500/30 dark:border-pink-400 dark:bg-pink-950/45'
                                  : 'border-slate-200 bg-slate-50/70 hover:border-pink-300 dark:border-slate-800 dark:bg-slate-900'
                              }`}
                            >
                              <span className="mt-0.5 shrink-0 text-pink-600 dark:text-pink-400">
                                {checked ? (
                                  <CheckSquare className="h-4 w-4" />
                                ) : (
                                  <Square className="h-4 w-4 text-slate-400" />
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center justify-between gap-1">
                                  <span className="truncate font-bold text-slate-900 dark:text-white">
                                    {formatCargoSlashLine(items)}
                                  </span>
                                  <span className="font-mono-num shrink-0 rounded bg-pink-100 px-1.5 py-px text-[10px] font-bold text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                                    共 {sum.totalQty}
                                  </span>
                                </div>
                                <div className="font-mono-num mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                  登錄：{ret.createdAt}
                                  {ret.notes ? ` · ${ret.notes}` : ''}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* B. 現場補登多筆順道回廠物料（儲存後自動同步至「託外物料回廠 → 倉管入庫」） */}
                  <div className="space-y-2.5">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="disp-return-cargo-search"
                        type="text"
                        readOnly={isEditingReturned}
                        value={returnKeyword}
                        onClick={() => {
                          if (isEditingReturned) {
                            openReturnedGuardAlert(
                              'cargo-add',
                              editingDispatch
                            );
                          }
                        }}
                        onChange={(e) => {
                          if (isEditingReturned) {
                            openReturnedGuardAlert(
                              'cargo-add',
                              editingDispatch
                            );
                            return;
                          }
                          setReturnKeyword(e.target.value);
                        }}
                        placeholder={
                          isEditingReturned
                            ? '已回廠鎖定，無法再新增順道回廠物料'
                            : '或輸入關鍵字查詢補登「順道回廠物料」（自動連動倉管入庫）...'
                        }
                        className={`w-full rounded-xl border py-2 pr-8 pl-9 text-xs outline-none ${
                          isEditingReturned
                            ? 'cursor-not-allowed border-slate-300 bg-slate-100/80 text-slate-500 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400'
                            : 'border-slate-300 bg-white text-slate-900 focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
                        }`}
                      />
                      {returnKeyword && (
                        <button
                          type="button"
                          onClick={() => setReturnKeyword('')}
                          aria-label="清除順道回廠物料查詢關鍵字"
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {matchedReturnMaterials.length > 0 && (
                      <div className="grid max-h-32 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 custom-scrollbar">
                        {matchedReturnMaterials.map((mat) => {
                          const isPicked =
                            returnMaterialId === mat.id ||
                            (!returnMaterialId &&
                              returnMaterialName === mat.name);
                          return (
                            <button
                              key={mat.id}
                              type="button"
                              onClick={() => handleSelectReturnMaterial(mat)}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                                isPicked
                                  ? 'border-pink-500 bg-pink-100/80 ring-2 ring-pink-500/25 dark:border-pink-400 dark:bg-pink-950/55'
                                  : 'border-slate-200 bg-white hover:border-pink-400 dark:border-slate-800 dark:bg-slate-900'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate font-bold text-slate-900 dark:text-white">
                                  {mat.name}
                                </div>
                                <div className="font-mono-num text-[10px] text-slate-500 dark:text-slate-400">
                                  {mat.defaultContainerType} ·{' '}
                                  {mat.unitType === 'KG'
                                    ? '重量(KG)'
                                    : '個數(PCS)'}
                                </div>
                              </div>
                              {isPicked && (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-pink-600 dark:text-pink-400" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {returnMaterialName && (
                      <div className="space-y-2.5 rounded-xl border border-pink-400/70 bg-white/95 p-3 shadow-2xs dark:border-pink-500/40 dark:bg-slate-900/95">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-pink-900 dark:text-pink-200">
                            <CheckCircle2 className="h-3.5 w-3.5 text-pink-600 dark:text-pink-400" />
                            準備加入順道回廠：{returnMaterialName}
                          </span>
                          <button
                            type="button"
                            onClick={handleClearReturnMaterial}
                            className="inline-flex items-center gap-0.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                            取消選取
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-end">
                          <div>
                            <label
                              htmlFor="disp-return-container"
                              className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                            >
                              物料容器
                            </label>
                            <select
                              id="disp-return-container"
                              value={returnContainerType}
                              onChange={(e) =>
                                setReturnContainerType(
                                  e.target.value as MaterialContainerType
                                )
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            >
                              {Array.from(
                                new Set([
                                  ...containerTypes,
                                  returnContainerType,
                                ])
                              ).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor="disp-return-qty"
                              className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                            >
                              物料數量
                            </label>
                            <input
                              id="disp-return-qty"
                              type="number"
                              min={1}
                              step={1}
                              value={returnContainerQty}
                              onChange={(e) =>
                                setReturnContainerQty(e.target.value)
                              }
                              className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={handleAddReturnCargoItem}
                            className="inline-flex items-center justify-center gap-1 rounded-lg bg-pink-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-pink-700 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            加入回廠清單
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 順道回廠補登明細 + 整體回廠統計 */}
                    <div className="space-y-2 rounded-xl border border-slate-200/90 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          本車順道回廠物料清單
                        </span>
                        <span className="font-mono-num rounded-md bg-pink-100 px-2 py-0.5 text-[11px] font-bold text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                          合計 {combinedReturnSummary.itemCount} 項 · 總數量{' '}
                          {combinedReturnSummary.totalQty}
                        </span>
                      </div>

                      {returnCargoItems.length === 0 &&
                      checkedPendingReturnItems.length === 0 ? (
                        <p className="py-1.5 text-center text-[11px] text-slate-400 dark:text-slate-500">
                          尚未設定順道回廠物料；可勾選上方待回廠單，或由物料主檔補登
                        </p>
                      ) : (
                        <>
                          {returnCargoItems.length > 0 && (
                            <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                              {returnCargoItems.map((it, idx) => (
                                <div
                                  key={it.id}
                                  className="flex flex-wrap items-center gap-2 rounded-lg border border-pink-200/80 bg-pink-50/50 px-2.5 py-1.5 text-xs dark:border-pink-500/30 dark:bg-pink-950/25"
                                >
                                  <span className="font-mono-num inline-flex h-5 w-6 shrink-0 items-center justify-center rounded bg-pink-100 text-[10px] font-bold text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                                    {String(idx + 1).padStart(2, '0')}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate font-bold text-slate-900 dark:text-white">
                                    {it.materialName}
                                  </span>
                                  <select
                                    aria-label={`${it.materialName} 回廠物料容器`}
                                    value={it.containerType}
                                    onMouseDown={(e) => {
                                      if (isEditingReturned) {
                                        e.preventDefault();
                                        openReturnedGuardAlert(
                                          'cargo-edit',
                                          editingDispatch
                                        );
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (isEditingReturned) {
                                        e.preventDefault();
                                        openReturnedGuardAlert(
                                          'cargo-edit',
                                          editingDispatch
                                        );
                                      }
                                    }}
                                    onChange={(e) =>
                                      handleUpdateReturnCargoItemContainer(
                                        it.id,
                                        e.target.value as MaterialContainerType
                                      )
                                    }
                                    className={`rounded-md border px-2 py-1 text-[11px] font-bold outline-none ${
                                      isEditingReturned
                                        ? 'cursor-not-allowed border-slate-300 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                                        : 'border-slate-300 bg-white text-slate-800 focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
                                    }`}
                                  >
                                    {Array.from(
                                      new Set([
                                        ...containerTypes,
                                        it.containerType,
                                      ])
                                    ).map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="number"
                                    aria-label={`${it.materialName} 回廠數量`}
                                    min={1}
                                    step={1}
                                    readOnly={isEditingReturned}
                                    value={it.containerQty}
                                    onClick={() => {
                                      if (isEditingReturned) {
                                        openReturnedGuardAlert(
                                          'cargo-edit',
                                          editingDispatch
                                        );
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (isEditingReturned) {
                                        e.preventDefault();
                                        openReturnedGuardAlert(
                                          'cargo-edit',
                                          editingDispatch
                                        );
                                      }
                                    }}
                                    onChange={(e) =>
                                      handleUpdateReturnCargoItemQty(
                                        it.id,
                                        e.target.value
                                      )
                                    }
                                    className={`font-mono-num w-16 rounded-md border px-2 py-1 text-center text-[11px] font-bold outline-none ${
                                      isEditingReturned
                                        ? 'cursor-not-allowed border-slate-300 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                                        : 'border-slate-300 bg-white text-slate-900 focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveReturnCargoItem(it.id)
                                    }
                                    aria-label={`移除回廠 ${it.materialName}`}
                                    className={`rounded-md p-1 transition cursor-pointer ${
                                      isEditingReturned
                                        ? 'text-slate-400 hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-amber-500/20'
                                        : 'text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-500/20'
                                    }`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 text-[11px] dark:border-slate-800">
                            <span className="font-bold text-slate-600 dark:text-slate-300">
                              回廠總統計：
                            </span>
                            <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 font-bold text-pink-300 dark:bg-slate-800">
                              總數量 {combinedReturnSummary.totalQty}
                            </span>
                            {Object.entries(combinedReturnSummary.byContainer)
                              .filter(([, qty]) => qty > 0)
                              .map(([opt, qty]) => (
                                <span
                                  key={opt}
                                  className="font-mono-num rounded-md border border-pink-400/50 bg-pink-50 px-2 py-0.5 font-bold text-pink-800 dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300"
                                >
                                  {opt} × {qty}
                                </span>
                              ))}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 編輯模式允許調整派車日期 */}
            {editingId && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="disp-modal-date"
                  className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  調整派車日期（選填）
                </label>
                <input
                  id="disp-modal-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    if (editingDispatch?.returnedToFactoryAt) {
                      openReturnedGuardAlert('delete', editingDispatch);
                      return;
                    }
                    const idToDel = editingId;
                    closeModal();
                    setDeleteTargetId(idToDel);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    isEditingReturned
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                      : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
                  }`}
                >
                  {isEditingReturned ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isEditingReturned ? '刪除此排程（已回廠鎖定）' : '刪除此排程'}
                </button>
              )}
            </div>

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
                disabled={allDriversOnLeave || Boolean(selectedDriverLeaveEntry)}
                className={`rounded-xl px-5 py-2 text-sm font-bold text-white shadow-xs transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${
                  editingId
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {editingId ? '儲存修改' : '送出排程'}
              </button>
            </div>
          </div>
        </form>
      </dialog>

      {/* 已回廠派車單保護警示畫面（禁止刪除派車單及新增／修改／刪除物料） */}
      <dialog
        ref={guardDialogRef}
        aria-labelledby={guardTitleId}
        {...({ closedby: 'none' } as Record<string, string>)}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-2xl border border-rose-400/70 bg-white p-0 text-slate-900 shadow-2xl dark:border-rose-500/60 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div
          className="h-1.5 w-full bg-gradient-to-r from-rose-600 via-amber-500 to-rose-600"
          aria-hidden="true"
        />
        <div className="space-y-4 p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-300 bg-rose-100 text-rose-600 dark:border-rose-500/40 dark:bg-rose-500/20 dark:text-rose-300">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2
                id={guardTitleId}
                className="text-base font-extrabold text-rose-700 dark:text-rose-300"
              >
                {guardAlert?.title || '操作受限警示'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed font-semibold text-slate-700 dark:text-slate-200">
                {guardAlert?.message}
              </p>
              {guardAlert?.detail && (
                <div className="font-mono-num mt-2.5 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200">
                  {guardAlert.detail}
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-200 pt-3.5 dark:border-slate-800">
            <button
              type="button"
              autoFocus
              onClick={() => guardDialogRef.current?.close('')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 cursor-pointer"
            >
              我知道了
            </button>
          </div>
        </div>
      </dialog>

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
