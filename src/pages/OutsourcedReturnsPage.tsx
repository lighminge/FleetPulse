import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Calendar,
  CalendarClock,
  Car,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ExternalLink,
  Home,
  Package,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  Truck,
  UserX,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ReturnToFactoryModal } from '../components/dispatch/ReturnToFactoryModal';
import {
  calculateDispatchHours,
  EVENT_COLORS,
  formatClockString,
  getNextHourString,
  getTodayString,
  hasDispatchConflict,
  HOUR_OPTIONS,
} from '../lib/dateUtils';
import { getVendorRegionLabel } from '../lib/taiwanPostal';
import {
  createCargoItemId,
  formatCargoSlashLine,
  getContainerBadgeClass,
  getDispatchSplitCargo,
  getLinkedOutsourcedReturnIds,
  getOutsourcedReturnItems,
  summarizeCargoItems,
} from '../lib/cargoUtils';
import {
  isVehicleDispatchable,
  isVehicleInMaintenance,
} from '../lib/vehicleUtils';
import type {
  CargoItem,
  Dispatch,
  Driver,
  DriverLeave,
  Material,
  MaterialContainerType,
  MaterialUnitType,
  OutsourcedReturn,
  OutsourcedReturnStatus,
} from '../types/fleet';

const RETURN_PAGE_SIZE_OPTIONS = [10, 20, 30, 40, 50, 100];

type FilterTab = 'pending' | 'dispatched' | 'returned' | 'warehoused' | 'all';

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
  return getContainerBadgeClass(type);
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

function resolveEffectiveStatus(
  item: OutsourcedReturn,
  linkedDispatch?: Dispatch
): OutsourcedReturnStatus {
  if (item.status === 'warehoused') return 'warehoused';
  if (item.status === 'returned' || linkedDispatch?.returnedToFactoryAt) {
    return 'returned';
  }
  if (item.status === 'dispatched' && linkedDispatch) return 'dispatched';
  return 'pending';
}

export function OutsourcedReturnsPage() {
  const vendors = useFleetStore((s) => s.vendors);
  const drivers = useFleetStore((s) => s.drivers);
  const vehicles = useFleetStore((s) => s.vehicles);
  const dispatches = useFleetStore((s) => s.dispatches);
  const materials = useFleetStore((s) => s.materials);
  const containerTypes = useFleetStore((s) => s.containerTypes);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const saveOutsourcedReturn = useFleetStore((s) => s.saveOutsourcedReturn);
  const deleteOutsourcedReturn = useFleetStore((s) => s.deleteOutsourcedReturn);
  const saveDispatch = useFleetStore((s) => s.saveDispatch);
  const markOutsourcedReturnWarehoused = useFleetStore(
    (s) => s.markOutsourcedReturnWarehoused
  );
  const revertOutsourcedReturnToReturned = useFleetStore(
    (s) => s.revertOutsourcedReturnToReturned
  );

  const [searchParams, setSearchParams] = useSearchParams();

  // 關鍵字查詢廠商
  const [vendorSearchKeyword, setVendorSearchKeyword] = useState('');
  const listSectionRef = useRef<HTMLElement>(null);

  // 點選廠商卡片後的「跳出登打物料視窗」狀態
  const entryDialogRef = useRef<HTMLDialogElement>(null);
  const entryTitleId = useId();
  const materialInputRef = useRef<HTMLInputElement>(null);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingReturnId, setEditingReturnId] = useState<string | null>(null);
  const [entryVendorId, setEntryVendorId] = useState('');
  const [entryItems, setEntryItems] = useState<CargoItem[]>([]);
  const [materialSearchKeyword, setMaterialSearchKeyword] = useState('');
  const [entryMaterialId, setEntryMaterialId] = useState('');
  const [materialName, setMaterialName] = useState('');
  const [entryUnitType, setEntryUnitType] = useState<MaterialUnitType | ''>('');
  const [containerType, setContainerType] =
    useState<MaterialContainerType>('鐵桶');
  const [containerQty, setContainerQty] = useState('1');
  const [notes, setNotes] = useState('');

  const entrySummary = useMemo(
    () => summarizeCargoItems(entryItems),
    [entryItems]
  );

  // 關鍵字篩選「物料管理」裡的物料資料
  const matchedMaterials = useMemo(() => {
    const q = materialSearchKeyword.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) => {
      const hay = [
        m.code || '',
        m.name,
        m.spec || '',
        m.defaultContainerType,
        m.unitType,
        m.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [materials, materialSearchKeyword]);

  // 清單篩選（支援 URL ?tab=returned 直接開啟倉管入庫佇列）
  const [activeTab, setActiveTab] = useState<FilterTab>(() => {
    const param = searchParams.get('tab');
    if (
      param === 'pending' ||
      param === 'dispatched' ||
      param === 'returned' ||
      param === 'warehoused' ||
      param === 'all'
    ) {
      return param;
    }
    return 'pending';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterMaterialName, setFilterMaterialName] = useState('');
  const [filterReturnDate, setFilterReturnDate] = useState('');
  const [filterDriverName, setFilterDriverName] = useState('');
  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState(10);
  const [deleteTarget, setDeleteTarget] = useState<OutsourcedReturn | null>(
    null
  );

  // 司機回到廠區視窗
  const [returnFactoryModalOpen, setReturnFactoryModalOpen] = useState(false);

  // 倉管批次入庫選取與入庫備註視窗
  const [selectedWarehouseIds, setSelectedWarehouseIds] = useState<string[]>(
    []
  );
  const warehouseDialogRef = useRef<HTMLDialogElement>(null);
  const warehouseTitleId = useId();
  const [warehouseTargetIds, setWarehouseTargetIds] = useState<string[]>([]);
  const [warehouseNote, setWarehouseNote] = useState('');

  // 安排派車 Dialog 狀態（支援「建立新派車單」或「併入既有派車單順道載回」）
  const dispatchDialogRef = useRef<HTMLDialogElement>(null);
  const dispatchTitleId = useId();
  const [dispatchTarget, setDispatchTarget] = useState<OutsourcedReturn | null>(
    null
  );
  // 批次勾選待派車卡片狀態（點擊卡片任一處自動勾選／再點取消）
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [dispatchBatchItems, setDispatchBatchItems] = useState<
    OutsourcedReturn[]
  >([]);
  const [planMode, setPlanMode] = useState<'new' | 'merge'>('new');
  const [mergeDispatchId, setMergeDispatchId] = useState('');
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

  // 同步「登打物料視窗」原生 <dialog>（鎖定誤觸關閉）
  useEffect(() => {
    const dialog = entryDialogRef.current;
    if (!dialog) return;
    if (entryModalOpen && !dialog.open) {
      dialog.showModal();
      setTimeout(() => materialInputRef.current?.focus(), 40);
    } else if (!entryModalOpen && dialog.open) {
      dialog.close();
    }
  }, [entryModalOpen]);

  useEffect(() => {
    const dialog = entryDialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => e.preventDefault();
    const handleClose = () => {
      dialog.returnValue = '';
      setEntryModalOpen(false);
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // 同步「安排派車視窗」原生 <dialog>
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
    const handleCancel = (e: Event) => e.preventDefault();
    const handleClose = () => {
      dialog.returnValue = '';
      setDispatchTarget(null);
      setDispatchBatchItems([]);
      setPlanError(null);
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // 同步「倉管確認入庫視窗」原生 <dialog>
  useEffect(() => {
    const dialog = warehouseDialogRef.current;
    if (!dialog) return;
    if (warehouseTargetIds.length > 0 && !dialog.open) {
      dialog.showModal();
    } else if (warehouseTargetIds.length === 0 && dialog.open) {
      dialog.close();
    }
  }, [warehouseTargetIds]);

  useEffect(() => {
    const dialog = warehouseDialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => e.preventDefault();
    const handleClose = () => {
      dialog.returnValue = '';
      setWarehouseTargetIds([]);
      setWarehouseNote('');
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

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

  const entryVendorObj = useMemo(
    () =>
      entryVendorId ? vendors.find((v) => v.id === entryVendorId) : undefined,
    [vendors, entryVendorId]
  );

  // 計算全部紀錄的實質狀態與統計
  const enrichedReturns = useMemo(() => {
    return outsourcedReturns.map((item) => {
      const linkedDispatch = item.dispatchId
        ? dispatches.find((d) => d.id === item.dispatchId)
        : undefined;
      const effectiveStatus = resolveEffectiveStatus(item, linkedDispatch);
      return { item, linkedDispatch, effectiveStatus };
    });
  }, [outsourcedReturns, dispatches]);

  const stats = useMemo(() => {
    let pendingCount = 0;
    let dispatchedCount = 0;
    let returnedCount = 0;
    let warehousedCount = 0;
    const returnedContainers: Record<string, number> = {};
    for (const c of containerTypes) {
      returnedContainers[c] = 0;
    }

    for (const { item, effectiveStatus } of enrichedReturns) {
      if (effectiveStatus === 'pending') pendingCount++;
      else if (effectiveStatus === 'dispatched') dispatchedCount++;
      else if (effectiveStatus === 'returned') {
        returnedCount++;
        const subItems = getOutsourcedReturnItems(item);
        for (const sub of subItems) {
          const qty = Math.max(0, Number(sub.containerQty) || 0);
          const key = sub.containerType || '其他';
          returnedContainers[key] = (returnedContainers[key] || 0) + qty;
        }
      } else if (effectiveStatus === 'warehoused') {
        warehousedCount++;
      }
    }

    return {
      total: enrichedReturns.length,
      pendingCount,
      dispatchedCount,
      returnedCount,
      warehousedCount,
      returnedContainers,
    };
  }, [enrichedReturns, containerTypes]);

  const hasActiveListFilters = Boolean(
    searchQuery.trim() ||
      filterStartDate ||
      filterEndDate ||
      filterMaterialName.trim() ||
      filterReturnDate ||
      filterDriverName.trim()
  );

  const handleResetListFilters = () => {
    setSearchQuery('');
    setFilterStartDate('');
    setFilterEndDate('');
    setFilterMaterialName('');
    setFilterReturnDate('');
    setFilterDriverName('');
    setListPage(1);
  };

  const filteredReturns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matQ = filterMaterialName.trim().toLowerCase();
    const drvQ = filterDriverName.trim().toLowerCase();
    const statusWeight: Record<OutsourcedReturnStatus, number> = {
      returned: 0,
      pending: 1,
      dispatched: 2,
      warehoused: 3,
    };

    return enrichedReturns
      .filter(({ item, linkedDispatch, effectiveStatus }) => {
        if (activeTab !== 'all' && effectiveStatus !== activeTab) {
          return false;
        }

        const createdDate = (item.createdAt || '').slice(0, 10);
        const dispatchDate =
          linkedDispatch?.date || item.dispatchedDate || '';
        const returnedDate = (
          item.returnedAt ||
          linkedDispatch?.returnedToFactoryAt ||
          ''
        ).slice(0, 10);

        // 1. 日期區間篩選（預設全部）
        if (filterStartDate || filterEndDate) {
          const dateCandidates = [
            returnedDate,
            dispatchDate,
            createdDate,
          ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
          const matchedRange = dateCandidates.some(
            (d) =>
              (!filterStartDate || d >= filterStartDate) &&
              (!filterEndDate || d <= filterEndDate)
          );
          if (!matchedRange) return false;
        }

        // 2. 回廠日期精準查詢
        if (filterReturnDate && returnedDate !== filterReturnDate) {
          return false;
        }

        const subItems = getOutsourcedReturnItems(item);

        // 3. 物料名稱查詢
        if (matQ) {
          const matchedMat =
            (item.materialName || '').toLowerCase().includes(matQ) ||
            subItems.some((s) => s.materialName.toLowerCase().includes(matQ));
          if (!matchedMat) return false;
        }

        // 4. 司機名稱查詢
        const drvId =
          item.returnedByDriverId ||
          linkedDispatch?.driverId ||
          item.dispatchedDriverId;
        const drvName = drvId
          ? drivers.find((d) => d.id === drvId)?.name || ''
          : '';
        if (drvQ && !drvName.toLowerCase().includes(drvQ)) {
          return false;
        }

        // 5. 綜合關鍵字搜尋
        if (!q) return true;
        const ven = vendors.find((v) => v.id === item.vendorId);
        const region = getVendorRegionLabel(ven);
        const hay = [
          ven?.name || '',
          region,
          drvName,
          item.materialName,
          item.containerType,
          String(item.containerQty),
          ...subItems.flatMap((s) => [
            s.materialName,
            s.containerType,
            String(s.containerQty),
          ]),
          item.notes || '',
          item.warehouseNote || '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (a.effectiveStatus !== b.effectiveStatus) {
          return (
            statusWeight[a.effectiveStatus] - statusWeight[b.effectiveStatus]
          );
        }
        return (b.item.createdAt || '').localeCompare(a.item.createdAt || '');
      });
  }, [
    enrichedReturns,
    activeTab,
    searchQuery,
    filterStartDate,
    filterEndDate,
    filterMaterialName,
    filterReturnDate,
    filterDriverName,
    vendors,
    drivers,
  ]);

  const listTotalPages = Math.max(
    1,
    Math.ceil(filteredReturns.length / listPageSize)
  );
  const safeListPage = Math.min(listPage, listTotalPages);
  const listStartIdx = (safeListPage - 1) * listPageSize;
  const paginatedReturns = useMemo(
    () => filteredReturns.slice(listStartIdx, listStartIdx + listPageSize),
    [filteredReturns, listStartIdx, listPageSize]
  );

  const handleTabSwitch = (tab: FilterTab) => {
    setActiveTab(tab);
    setListPage(1);
    setSelectedWarehouseIds([]);
    if (searchParams.has('tab')) {
      const next = new URLSearchParams(searchParams);
      next.set('tab', tab);
      setSearchParams(next, { replace: true });
    }
  };

  const handleStageCardClick = (tab: FilterTab) => {
    handleTabSwitch(tab);
    requestAnimationFrame(() => {
      listSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };

  // --- 點選廠商卡片後跳出登打物料視窗 ---
  const openEntryModalForVendor = (vId: string) => {
    setEditingReturnId(null);
    setEntryVendorId(vId);
    setEntryItems([]);
    setMaterialSearchKeyword('');
    setEntryMaterialId('');
    setMaterialName('');
    setEntryUnitType('');
    setContainerType('鐵桶');
    setContainerQty('1');
    setNotes('');
    setEntryModalOpen(true);
  };

  const openEditEntryModal = (item: OutsourcedReturn) => {
    setEditingReturnId(item.id);
    setEntryVendorId(item.vendorId);
    setEntryItems(getOutsourcedReturnItems(item));
    setMaterialSearchKeyword('');
    setEntryMaterialId('');
    setMaterialName('');
    setEntryUnitType('');
    setContainerType('鐵桶');
    setContainerQty('1');
    setNotes(item.notes || '');
    setEntryModalOpen(true);
  };

  const handleClearSelectedMaterial = () => {
    setEntryMaterialId('');
    setMaterialName('');
    setEntryUnitType('');
  };

  const handleSelectMaterial = (mat: Material) => {
    const isAlreadyPicked =
      entryMaterialId === mat.id ||
      (!entryMaterialId && materialName === mat.name);
    if (isAlreadyPicked) {
      handleClearSelectedMaterial();
      return;
    }
    setEntryMaterialId(mat.id);
    setMaterialName(mat.name);
    setEntryUnitType(mat.unitType);
    setContainerType(mat.defaultContainerType);
  };

  const handleAddEntryItem = () => {
    const trimmedName = materialName.trim();
    if (!trimmedName) {
      toast.error('請先於上方查詢並點選物料名稱');
      return;
    }
    const parsedQty = Math.floor(Number(containerQty));
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      toast.error('容器數量需為大於等於 1 的整數');
      return;
    }

    const newItem: CargoItem = {
      id: createCargoItemId('or-item'),
      ...(entryMaterialId ? { materialId: entryMaterialId } : {}),
      materialName: trimmedName,
      containerType,
      containerQty: parsedQty,
      ...(entryUnitType ? { unitType: entryUnitType } : {}),
    };

    setEntryItems((prev) => [...prev, newItem]);
    setEntryMaterialId('');
    setMaterialName('');
    setEntryUnitType('');
    setContainerQty('1');
  };

  const handleUpdateEntryItemQty = (id: string, nextVal: string) => {
    const parsed = Math.max(1, Math.floor(Number(nextVal) || 1));
    setEntryItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, containerQty: parsed } : it))
    );
  };

  const handleUpdateEntryItemContainer = (
    id: string,
    nextType: MaterialContainerType
  ) => {
    setEntryItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, containerType: nextType } : it
      )
    );
  };

  const handleRemoveEntryItem = (id: string) => {
    setEntryItems((prev) => prev.filter((it) => it.id !== id));
  };

  const closeEntryModal = () => {
    entryDialogRef.current?.close('');
    setEntryModalOpen(false);
    setEditingReturnId(null);
  };

  const buildValidatedEntry = (): OutsourcedReturn | null => {
    if (!entryVendorId) {
      toast.error('請先選擇廠商');
      return null;
    }

    const finalItems: CargoItem[] = [...entryItems];
    const trimmedDraftName = materialName.trim();
    if (trimmedDraftName) {
      const parsedDraftQty = Math.floor(Number(containerQty));
      if (!Number.isFinite(parsedDraftQty) || parsedDraftQty < 1) {
        toast.error('容器數量需為大於等於 1 的整數');
        return null;
      }
      finalItems.push({
        id: createCargoItemId('or-draft'),
        ...(entryMaterialId ? { materialId: entryMaterialId } : {}),
        materialName: trimmedDraftName,
        containerType,
        containerQty: parsedDraftQty,
        ...(entryUnitType ? { unitType: entryUnitType } : {}),
      });
    }

    if (finalItems.length === 0) {
      toast.error('請先透過關鍵字查詢點選物料並加入回廠物料清單');
      return null;
    }

    const summary = summarizeCargoItems(finalItems);
    const firstItem = finalItems[0];

    const existing = editingReturnId
      ? outsourcedReturns.find((x) => x.id === editingReturnId)
      : undefined;

    const payload: OutsourcedReturn = {
      id: existing ? existing.id : `OR-${Date.now()}`,
      vendorId: entryVendorId,
      materialName:
        finalItems.length === 1
          ? firstItem.materialName
          : `${firstItem.materialName} 等 ${finalItems.length} 項`,
      containerType: firstItem.containerType,
      containerQty: summary.totalQty,
      items: finalItems,
      notes: notes.trim(),
      createdAt: existing ? existing.createdAt : formatClockString(new Date()),
      status: existing?.status || 'pending',
      ...(finalItems.length === 1 && firstItem.materialId
        ? { materialId: firstItem.materialId }
        : {}),
      ...(finalItems.length === 1 && firstItem.unitType
        ? { unitType: firstItem.unitType }
        : {}),
    };

    if (existing?.dispatchId) {
      payload.dispatchId = existing.dispatchId;
      payload.dispatchedDate = existing.dispatchedDate;
      payload.dispatchedStartTime = existing.dispatchedStartTime;
      payload.dispatchedEndTime = existing.dispatchedEndTime;
      payload.dispatchedDriverId = existing.dispatchedDriverId;
      payload.dispatchedVehicleId = existing.dispatchedVehicleId;
    }
    if (existing?.returnedAt) payload.returnedAt = existing.returnedAt;
    if (existing?.returnedByDriverId) {
      payload.returnedByDriverId = existing.returnedByDriverId;
    }
    if (existing?.warehousedAt) payload.warehousedAt = existing.warehousedAt;
    if (existing?.warehouseNote) payload.warehouseNote = existing.warehouseNote;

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
    closeEntryModal();
    if (!editingReturnId) setActiveTab('pending');
  };

  const handleSaveAndDispatchNow = async () => {
    const entry = buildValidatedEntry();
    if (!entry) return;

    await saveOutsourcedReturn(entry);
    closeEntryModal();
    openDispatchPlanner(entry);
  };

  // --- 安排派車視窗 ---
  const dispatchableVehicles = useMemo(
    () => vehicles.filter((v) => isVehicleDispatchable(v)),
    [vehicles]
  );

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

  // 同廠商、尚未回廠之既有派車單（可供「併入既有派車單順道載回」選取）
  const mergeableVendorDispatches = useMemo(() => {
    if (!dispatchTarget) return [] as Dispatch[];
    return dispatches
      .filter(
        (d) =>
          d.vendorId === dispatchTarget.vendorId &&
          !d.returnedToFactoryAt
      )
      .sort((a, b) => {
        const dCmp = (b.date || '').localeCompare(a.date || '');
        if (dCmp !== 0) return dCmp;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
  }, [dispatches, dispatchTarget]);

  const openDispatchPlanner = (
    item: OutsourcedReturn,
    batchItems?: OutsourcedReturn[]
  ) => {
    const targets = batchItems && batchItems.length > 0 ? batchItems : [item];
    setDispatchBatchItems(targets);
    const linked = item.dispatchId
      ? dispatches.find((d) => d.id === item.dispatchId)
      : undefined;

    const candidateMerges = dispatches
      .filter(
        (d) => d.vendorId === item.vendorId && !d.returnedToFactoryAt
      )
      .sort((a, b) => {
        const dCmp = (b.date || '').localeCompare(a.date || '');
        if (dCmp !== 0) return dCmp;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });

    const linkedHasOutbound = linked
      ? getDispatchSplitCargo(linked).hasOutbound
      : false;
    const defaultMergeMode =
      linkedHasOutbound || (!linked && candidateMerges.length > 0);
    setPlanMode(defaultMergeMode ? 'merge' : 'new');
    setMergeDispatchId(
      linked && !linked.returnedToFactoryAt
        ? linked.id
        : candidateMerges[0]?.id || ''
    );

    const initialDate = linked?.date || getTodayString();
    const initialStart = linked?.startTime
      ? linked.startTime.slice(0, 2)
      : '09';
    const initialEnd = linked?.endTime ? linked.endTime.slice(0, 2) : '11';
    const initStartStr = `${initialStart}:00`;
    const initEndStr = `${initialEnd}:00`;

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

    const linkedVeh = linked?.vehicleId
      ? vehicles.find((v) => v.id === linked.vehicleId)
      : undefined;

    const availableVehicle =
      (linkedVeh && isVehicleDispatchable(linkedVeh) ? linkedVeh.id : '') ||
      dispatchableVehicles.find(
        (v) =>
          !hasDispatchConflict(dispatches, {
            date: initialDate,
            vehicleId: v.id,
            startHour: initialStart,
            endHour: initialEnd,
            excludeId: linked?.id,
          })
      )?.id ||
      dispatchableVehicles[0]?.id ||
      '';

    setPlanDate(initialDate);
    setPlanStartHour(initialStart);
    setPlanEndHour(initialEnd);
    setPlanDriverId(availableDriver);
    setPlanVehicleId(availableVehicle);
    setPlanError(null);
    setDispatchTarget(item);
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
    setDispatchBatchItems([]);
    setPlanError(null);
  };

  const togglePendingSelect = (id: string) => {
    setSelectedPendingIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleOpenBatchPendingDispatch = (itemsToDispatch: OutsourcedReturn[]) => {
    if (itemsToDispatch.length === 0) {
      toast.error('請先點選要安排派車的待派車物料卡片');
      return;
    }
    const vendorIds = new Set(itemsToDispatch.map((r) => r.vendorId));
    if (vendorIds.size > 1) {
      toast.error(
        '已勾選的待派車物料包含不同廠商，請先勾選同一廠商的待派車項目合併派車！'
      );
      return;
    }
    openDispatchPlanner(itemsToDispatch[0], itemsToDispatch);
  };

  const handleConfirmGenerateDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchTarget) return;

    const batchList =
      dispatchBatchItems.length > 0 ? dispatchBatchItems : [dispatchTarget];
    const batchIds = batchList.map((r) => r.id);
    const returnItems = batchList.flatMap((r) => getOutsourcedReturnItems(r));
    const materialSummary = formatCargoSlashLine(returnItems);
    const vendorName =
      vendors.find((v) => v.id === dispatchTarget.vendorId)?.name || '廠商';

    // 模式 A：併入同廠商既有的未回廠派車單（順道載回，保留原本去程送出物料）
    if (planMode === 'merge') {
      const targetDispatch = mergeableVendorDispatches.find(
        (d) => d.id === mergeDispatchId
      );
      if (!targetDispatch) {
        setPlanError('請選擇要併入順道載回的既有派車單，或切換至「建立新派車單」。');
        return;
      }

      const prevLinkedIds = getLinkedOutsourcedReturnIds(targetDispatch);
      const nextLinkedIds = Array.from(new Set([...prevLinkedIds, ...batchIds]));
      const batchIdSet = new Set(batchIds);

      // 彙整該派車單已綁定的所有託外回廠單（含本次併入）
      const otherLinkedReturns = outsourcedReturns.filter(
        (r) =>
          !batchIdSet.has(r.id) &&
          (r.dispatchId === targetDispatch.id || nextLinkedIds.includes(r.id))
      );
      const mergedReturnItems = [
        ...otherLinkedReturns.flatMap((r) => getOutsourcedReturnItems(r)),
        ...returnItems,
      ];

      const existingSplit = getDispatchSplitCargo(targetDispatch);
      const outboundSummary = summarizeCargoItems(existingSplit.outboundItems);
      const firstOutbound = existingSplit.outboundItems[0];

      const mergedDispatchPayload: Dispatch = {
        id: targetDispatch.id,
        driverId: targetDispatch.driverId,
        vehicleId: targetDispatch.vehicleId,
        vendorId: targetDispatch.vendorId,
        date: targetDispatch.date,
        startTime: targetDispatch.startTime,
        endTime: targetDispatch.endTime,
        hours: targetDispatch.hours,
        color: targetDispatch.color,
        ...(targetDispatch.departedAt
          ? { departedAt: targetDispatch.departedAt }
          : {}),
        ...(targetDispatch.arrivedAt
          ? { arrivedAt: targetDispatch.arrivedAt }
          : {}),
        ...(existingSplit.outboundItems.length > 0 && firstOutbound
          ? {
              cargoItems: existingSplit.outboundItems,
              ...(existingSplit.outboundItems.length === 1 &&
              firstOutbound.materialId
                ? { cargoMaterialId: firstOutbound.materialId }
                : {}),
              cargoMaterialName:
                existingSplit.outboundItems.length === 1
                  ? firstOutbound.materialName
                  : `${firstOutbound.materialName} 等 ${existingSplit.outboundItems.length} 項`,
              cargoContainerType: firstOutbound.containerType,
              cargoContainerQty: outboundSummary.totalQty,
              materialSummary: formatCargoSlashLine(existingSplit.outboundItems),
            }
          : {}),
        outsourcedReturnId: nextLinkedIds[0],
        outsourcedReturnIds: nextLinkedIds,
        returnCargoItems: mergedReturnItems,
        returnMaterialSummary: formatCargoSlashLine(mergedReturnItems),
      };

      await saveDispatch(mergedDispatchPayload);
      for (const retItem of batchList) {
        const subItems = getOutsourcedReturnItems(retItem);
        const subSummary = summarizeCargoItems(subItems);
        await saveOutsourcedReturn({
          id: retItem.id,
          vendorId: retItem.vendorId,
          materialName: retItem.materialName,
          containerType: retItem.containerType,
          containerQty: subSummary.totalQty,
          items: subItems,
          ...(retItem.materialId ? { materialId: retItem.materialId } : {}),
          ...(retItem.unitType ? { unitType: retItem.unitType } : {}),
          notes: retItem.notes || '',
          createdAt: retItem.createdAt,
          status: 'dispatched',
          dispatchId: targetDispatch.id,
          dispatchedDate: targetDispatch.date,
          dispatchedStartTime: targetDispatch.startTime,
          dispatchedEndTime: targetDispatch.endTime,
          dispatchedDriverId: targetDispatch.driverId,
          dispatchedVehicleId: targetDispatch.vehicleId,
        });
      }

      setSelectedPendingIds((prev) => prev.filter((id) => !batchIdSet.has(id)));
      toast.success(
        batchList.length > 1
          ? `已將「${vendorName}」共 ${batchList.length} 筆待回廠物料併入 ${targetDispatch.date} ${targetDispatch.startTime}-${targetDispatch.endTime} 派車單順道回廠`
          : `已將「${vendorName}（${dispatchTarget.materialName}）」併入 ${targetDispatch.date} ${targetDispatch.startTime}-${targetDispatch.endTime} 派車單順道回廠`
      );
      closeDispatchDialog();
      return;
    }

    // 模式 B：建立新派車單（純回廠專車，或更新原純回廠派車單）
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
      setPlanError('請選擇可用車輛');
      return;
    }

    const selectedVeh = vehicles.find((v) => v.id === planVehicleId);
    if (selectedVeh && isVehicleInMaintenance(selectedVeh)) {
      setPlanError(
        `車輛「${selectedVeh.plate}」目前處於「維修中（留廠檢修）」狀態，不可派車！請更換其他車輛。`
      );
      return;
    }
    if (selectedVeh && selectedVeh.isScrapped === '是') {
      setPlanError(`車輛「${selectedVeh.plate}」已報廢，不可派車！`);
      return;
    }

    const reuseExistingPureReturn =
      existingLinkedDispatch &&
      !getDispatchSplitCargo(existingLinkedDispatch).hasOutbound;
    const ignoreDispatchId = reuseExistingPureReturn
      ? existingLinkedDispatch.id
      : null;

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

    const dispatchId = reuseExistingPureReturn
      ? existingLinkedDispatch.id
      : String(Date.now());

    const dispatchPayload: Dispatch = {
      id: dispatchId,
      driverId: planDriverId,
      vehicleId: planVehicleId,
      vendorId: dispatchTarget.vendorId,
      date: planDate,
      startTime: planStartTime,
      endTime: planEndTime,
      hours: String(planHours),
      color: reuseExistingPureReturn
        ? existingLinkedDispatch.color
        : EVENT_COLORS[0],
      outsourcedReturnId: batchIds[0],
      outsourcedReturnIds: batchIds,
      returnCargoItems: returnItems,
      returnMaterialSummary: materialSummary,
      materialSummary,
    };

    if (reuseExistingPureReturn && existingLinkedDispatch.departedAt) {
      dispatchPayload.departedAt = existingLinkedDispatch.departedAt;
    }
    if (reuseExistingPureReturn && existingLinkedDispatch.arrivedAt) {
      dispatchPayload.arrivedAt = existingLinkedDispatch.arrivedAt;
    }
    if (reuseExistingPureReturn && existingLinkedDispatch.returnedToFactoryAt) {
      dispatchPayload.returnedToFactoryAt =
        existingLinkedDispatch.returnedToFactoryAt;
    }

    await saveDispatch(dispatchPayload);
    for (const retItem of batchList) {
      const subItems = getOutsourcedReturnItems(retItem);
      const subSummary = summarizeCargoItems(subItems);
      await saveOutsourcedReturn({
        id: retItem.id,
        vendorId: retItem.vendorId,
        materialName: retItem.materialName,
        containerType: retItem.containerType,
        containerQty: subSummary.totalQty,
        items: subItems,
        ...(retItem.materialId ? { materialId: retItem.materialId } : {}),
        ...(retItem.unitType ? { unitType: retItem.unitType } : {}),
        notes: retItem.notes || '',
        createdAt: retItem.createdAt,
        status: 'dispatched',
        dispatchId,
        dispatchedDate: planDate,
        dispatchedStartTime: planStartTime,
        dispatchedEndTime: planEndTime,
        dispatchedDriverId: planDriverId,
        dispatchedVehicleId: planVehicleId,
      });
    }

    const batchIdSet = new Set(batchIds);
    setSelectedPendingIds((prev) => prev.filter((id) => !batchIdSet.has(id)));

    toast.success(
      `已為「${vendorName}（${dispatchTarget.materialName}）」產生 ${planDate} ${planStartTime}-${planEndTime} 派車單`
    );
    closeDispatchDialog();
  };

  // --- 倉管人員物料入庫操作 ---
  const returnedRowsInView = useMemo(
    () => filteredReturns.filter((r) => r.effectiveStatus === 'returned'),
    [filteredReturns]
  );

  const toggleWarehouseSelect = (id: string) => {
    setSelectedWarehouseIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allReturnedChecked =
    returnedRowsInView.length > 0 &&
    returnedRowsInView.every((r) => selectedWarehouseIds.includes(r.item.id));

  const handleToggleAllReturned = () => {
    if (allReturnedChecked) {
      setSelectedWarehouseIds([]);
    } else {
      setSelectedWarehouseIds(returnedRowsInView.map((r) => r.item.id));
    }
  };

  const openWarehouseConfirm = (ids: string[]) => {
    if (ids.length === 0) return;
    setWarehouseNote('');
    setWarehouseTargetIds(ids);
  };

  const handleConfirmWarehouseIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (warehouseTargetIds.length === 0) return;
    const nowStr = formatClockString(new Date());
    await markOutsourcedReturnWarehoused(
      warehouseTargetIds,
      nowStr,
      warehouseNote
    );
    toast.success(
      `已完成 ${warehouseTargetIds.length} 筆回廠物料入庫作業（${nowStr.slice(
        11
      )}）`
    );
    setSelectedWarehouseIds((prev) =>
      prev.filter((id) => !warehouseTargetIds.includes(id))
    );
    warehouseDialogRef.current?.close('');
  };

  const handleRevertWarehouse = async (item: OutsourcedReturn) => {
    await revertOutsourcedReturnToReturned(item.id);
    toast.success(`已將「${item.materialName}」退回待倉管入庫狀態`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteOutsourcedReturn(deleteTarget.id);
    toast.success(`已刪除託外回廠紀錄「${deleteTarget.materialName}」`);
    setDeleteTarget(null);
  };

  const targetVendor = dispatchTarget
    ? vendors.find((v) => v.id === dispatchTarget.vendorId)
    : undefined;
  const targetVendorRegion = getVendorRegionLabel(targetVendor);

  return (
    <div className="space-y-6">
      {/* 1. 頂部四階段進度儀表 + 司機「回到廠區」快捷入口 */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => handleStageCardClick('pending')}
          className={`occ-panel relative overflow-hidden rounded-2xl p-4 text-left transition hover:shadow-md cursor-pointer ${
            activeTab === 'pending' ? 'ring-2 ring-amber-500/40' : ''
          }`}
        >
          <div
            className="absolute inset-x-0 top-0 h-1 bg-amber-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-amber-700 uppercase dark:text-amber-400">
                STAGE 01 · PENDING
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                待安排空檔派車
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold text-slate-900 dark:text-white">
              {stats.pendingCount}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              筆待排車
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleStageCardClick('dispatched')}
          className={`occ-panel relative overflow-hidden rounded-2xl p-4 text-left transition hover:shadow-md cursor-pointer ${
            activeTab === 'dispatched' ? 'ring-2 ring-blue-500/40' : ''
          }`}
        >
          <div
            className="absolute inset-x-0 top-0 h-1 bg-blue-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-blue-700 uppercase dark:text-blue-400">
                STAGE 02 · IN TRANSIT
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                已派車（待回廠）
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Truck className="h-4 w-4" aria-hidden="true" />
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
        </button>

        <button
          type="button"
          onClick={() => handleStageCardClick('returned')}
          className={`occ-panel relative overflow-hidden rounded-2xl p-4 text-left transition hover:shadow-md cursor-pointer ${
            activeTab === 'returned' ? 'ring-2 ring-pink-500/50' : ''
          }`}
        >
          <div
            className="absolute inset-x-0 top-0 h-1 bg-pink-600"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-pink-700 uppercase dark:text-pink-400">
                STAGE 03 · WAREHOUSE IN
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                已回廠・待倉管入庫
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-pink-500/30 bg-pink-500/10 text-pink-600 dark:text-pink-400">
              <Warehouse className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold text-pink-600 dark:text-pink-400">
              {stats.returnedCount}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              筆待點選入庫
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleStageCardClick('warehoused')}
          className={`occ-panel relative overflow-hidden rounded-2xl p-4 text-left transition hover:shadow-md cursor-pointer ${
            activeTab === 'warehoused' ? 'ring-2 ring-emerald-500/40' : ''
          }`}
        >
          <div
            className="absolute inset-x-0 top-0 h-1 bg-emerald-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-emerald-700 uppercase dark:text-emerald-400">
                STAGE 04 · STOCKED
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                已完成物料入庫
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <PackageCheck className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold text-slate-900 dark:text-white">
              {stats.warehousedCount}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              筆已入庫
            </span>
          </div>
        </button>
      </section>

      {/* 2. 登錄託外已完工待回廠物料（關鍵字查詢廠商 → 點選卡片跳窗登打物料資料） */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-pink-500/30 bg-pink-500/10 text-pink-600 dark:text-pink-400">
              <Plus className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                登錄託外已完工待回廠物料
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                輸入關鍵字查詢廠商後，點選下方廠商卡片即跳出畫面登打物料、容器與數量
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReturnFactoryModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-500/25 transition hover:bg-emerald-700 cursor-pointer"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              司機回到廠區
            </button>
            <Link
              to="/vendors"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-orange-500 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              管理廠商資料 →
            </Link>
          </div>
        </div>

        <div className="space-y-3.5 p-5">
          {/* 關鍵字搜尋輸入列 */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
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
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-9 pl-10 text-sm text-slate-900 shadow-xs outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
            <span className="font-mono-num shrink-0 text-xs font-semibold text-slate-500 dark:text-slate-400">
              符合 {matchedVendors.length} / {vendors.length} 家廠商
            </span>
          </div>

          {/* 廠商卡片清單（點選卡片即跳窗登打物料資料） */}
          {vendors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
              廠商管理目前尚無資料，請先至「廠商管理」新增廠商。
            </div>
          ) : matchedVendors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
              找不到符合「{vendorSearchKeyword}」的廠商，請調整關鍵字重新查詢。
            </div>
          ) : (
            <div className="grid max-h-64 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 custom-scrollbar">
              {matchedVendors.map((v) => {
                const region = getVendorRegionLabel(v);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => openEntryModalForVendor(v.id)}
                    className="group flex flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left shadow-2xs transition hover:border-pink-400 hover:bg-pink-50/40 hover:shadow-sm dark:border-slate-700/90 dark:bg-slate-900/90 dark:hover:border-pink-400/70 dark:hover:bg-pink-950/25 cursor-pointer"
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                        <Building2
                          className="h-3.5 w-3.5 shrink-0 text-orange-500"
                          aria-hidden="true"
                        />
                        <span className="truncate">{v.name}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-pink-300/70 bg-pink-50 px-2 py-0.5 text-[10px] font-bold text-pink-700 transition group-hover:bg-pink-600 group-hover:text-white dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300 dark:group-hover:bg-pink-500 dark:group-hover:text-white">
                        <Plus className="h-3 w-3" />
                        登打物料
                      </span>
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
                      <div className="font-mono-num w-full truncate text-[11px] text-slate-500 dark:text-slate-400">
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
        </div>
      </section>

      {/* 3. 託外物料回廠與倉管入庫作業清單 */}
      <section
        ref={listSectionRef}
        className="occ-panel scroll-mt-4 overflow-hidden rounded-2xl"
      >
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center dark:border-slate-800">
          {/* 狀態篩選 Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'pending',
                  label: '待派車',
                  count: stats.pendingCount,
                  activeClass: 'bg-amber-600 text-white shadow-xs',
                },
                {
                  id: 'dispatched',
                  label: '已派車',
                  count: stats.dispatchedCount,
                  activeClass: 'bg-blue-600 text-white shadow-xs',
                },
                {
                  id: 'returned',
                  label: '已回廠・待入庫',
                  count: stats.returnedCount,
                  activeClass: 'bg-pink-600 text-white shadow-xs',
                },
                {
                  id: 'warehoused',
                  label: '已入庫',
                  count: stats.warehousedCount,
                  activeClass: 'bg-emerald-600 text-white shadow-xs',
                },
                {
                  id: 'all',
                  label: '全部紀錄',
                  count: stats.total,
                  activeClass: 'bg-slate-800 text-white shadow-xs dark:bg-slate-200 dark:text-slate-950',
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabSwitch(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    active
                      ? tab.activeClass
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono-num rounded-md px-1.5 py-0.5 text-[10px] ${
                      active
                        ? 'bg-white/20 text-current'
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
          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              placeholder="綜合搜尋廠商、地區、容器或備註..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setListPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        {/* 進階查詢列：日期區間（預設全部）+ 物料名稱 + 回廠日期 + 司機名稱 */}
        <div className="border-b border-slate-200/90 bg-slate-50/75 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/45">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-12 xl:items-end">
            {/* 日期區間（預設全部） */}
            <div className="sm:col-span-2 xl:col-span-4">
              <div className="mb-1 flex items-center justify-between gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-pink-500" aria-hidden="true" />
                  日期區間
                </span>
                <span className="font-mono-num text-[10px] font-semibold text-slate-400">
                  {!filterStartDate && !filterEndDate ? '預設：全部' : '已套用區間'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="篩選起始日期"
                  value={filterStartDate}
                  onClick={openNativeDatePicker}
                  onChange={(e) => {
                    setFilterStartDate(e.target.value);
                    setListPage(1);
                  }}
                  className="font-mono-num min-w-0 flex-1 cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <span className="shrink-0 text-xs font-bold text-slate-400">～</span>
                <input
                  type="date"
                  aria-label="篩選結束日期"
                  value={filterEndDate}
                  onClick={openNativeDatePicker}
                  onChange={(e) => {
                    setFilterEndDate(e.target.value);
                    setListPage(1);
                  }}
                  className="font-mono-num min-w-0 flex-1 cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* 物料名稱查詢 */}
            <div className="xl:col-span-3">
              <label
                htmlFor="filter-outsourced-material"
                className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300"
              >
                <Package className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400" aria-hidden="true" />
                物料名稱
              </label>
              <input
                id="filter-outsourced-material"
                type="search"
                placeholder="輸入物料名稱查詢..."
                value={filterMaterialName}
                onChange={(e) => {
                  setFilterMaterialName(e.target.value);
                  setListPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            {/* 回廠日期查詢 */}
            <div className="xl:col-span-2">
              <label
                htmlFor="filter-outsourced-return-date"
                className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300"
              >
                <Home className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                回廠日期
              </label>
              <input
                id="filter-outsourced-return-date"
                type="date"
                value={filterReturnDate}
                onClick={openNativeDatePicker}
                onChange={(e) => {
                  setFilterReturnDate(e.target.value);
                  setListPage(1);
                }}
                className="font-mono-num w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            {/* 司機名稱查詢 */}
            <div className="xl:col-span-2">
              <label
                htmlFor="filter-outsourced-driver"
                className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300"
              >
                <Users className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                司機名稱
              </label>
              <input
                id="filter-outsourced-driver"
                type="search"
                list="outsourced-driver-filter-list"
                placeholder="輸入或選取司機..."
                value={filterDriverName}
                onChange={(e) => {
                  setFilterDriverName(e.target.value);
                  setListPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <datalist id="outsourced-driver-filter-list">
                {drivers.map((d) => (
                  <option key={d.id} value={d.name} />
                ))}
              </datalist>
            </div>

            {/* 清除篩選按鈕 */}
            <div className="flex items-center justify-end xl:col-span-1">
              <button
                type="button"
                disabled={!hasActiveListFilters}
                onClick={handleResetListFilters}
                className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                title="重設全部查詢條件"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                重設
              </button>
            </div>
          </div>
        </div>

        {/* 待派車卡片批次勾選操作列（於「待派車」分頁顯示） */}
        {activeTab === 'pending' && filteredReturns.length > 0 && (() => {
          const pendingItemsInView = filteredReturns
            .filter((r) => r.effectiveStatus === 'pending')
            .map((r) => r.item);
          const pendingIdSet = new Set(pendingItemsInView.map((x) => x.id));
          const checkedPendingItems = pendingItemsInView.filter((x) =>
            selectedPendingIds.includes(x.id)
          );
          const allPendingChecked =
            pendingItemsInView.length > 0 &&
            checkedPendingItems.length === pendingItemsInView.length;

          return (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/80 bg-amber-50/70 px-5 py-3 dark:border-amber-500/25 dark:bg-amber-950/25">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (allPendingChecked) {
                      setSelectedPendingIds((prev) =>
                        prev.filter((id) => !pendingIdSet.has(id))
                      );
                    } else {
                      setSelectedPendingIds(
                        Array.from(
                          new Set([
                            ...selectedPendingIds,
                            ...pendingItemsInView.map((x) => x.id),
                          ])
                        )
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-bold text-amber-800 transition hover:bg-amber-600 hover:text-white dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-300 cursor-pointer"
                >
                  {allPendingChecked ? (
                    <CheckSquare className="h-3.5 w-3.5" />
                  ) : (
                    <Square className="h-3.5 w-3.5" />
                  )}
                  {allPendingChecked ? '全取消' : `全選 (${pendingItemsInView.length})`}
                </button>
                {checkedPendingItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedPendingIds([])}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    清除勾選
                  </button>
                )}
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  點選下方待派車卡片任意處即可勾選／取消（已勾選{' '}
                  <strong className="font-mono-num text-amber-700 dark:text-amber-300">
                    {checkedPendingItems.length}
                  </strong>{' '}
                  筆）
                </span>
              </div>

              <button
                type="button"
                disabled={checkedPendingItems.length === 0}
                onClick={() =>
                  handleOpenBatchPendingDispatch(checkedPendingItems)
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-pink-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                以勾選項目安排派車（{checkedPendingItems.length} 筆）
              </button>
            </div>
          );
        })()}

        {/* 倉管人員專用批次入庫操作列（當有「已回廠・待入庫」項目時顯示） */}
        {returnedRowsInView.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pink-200/80 bg-pink-50/70 px-5 py-3 dark:border-pink-500/25 dark:bg-pink-950/25">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={handleToggleAllReturned}
                className="inline-flex items-center gap-1.5 font-bold text-pink-800 hover:underline dark:text-pink-300 cursor-pointer"
              >
                {allReturnedChecked ? (
                  <CheckSquare className="h-4 w-4" />
                ) : (
                  <Square className="h-4 w-4" />
                )}
                {allReturnedChecked
                  ? '取消全選待入庫項目'
                  : `全選待入庫（${returnedRowsInView.length} 筆）`}
              </button>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                待入庫容器合計：
                {Object.entries(stats.returnedContainers)
                  .map(([t, qty]) => `${t} ${qty}`)
                  .join(' · ')}
              </span>
            </div>
            <button
              type="button"
              disabled={selectedWarehouseIds.length === 0}
              onClick={() => openWarehouseConfirm(selectedWarehouseIds)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <Warehouse className="h-3.5 w-3.5" aria-hidden="true" />
              批次物料入庫（{selectedWarehouseIds.length} 筆）
            </button>
          </div>
        )}

        {activeTab === 'pending' ? (
          <div className="p-5">
            {filteredReturns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <Package
                  className="h-10 w-10 text-slate-300 dark:text-slate-700"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-semibold text-slate-500 dark:text-slate-400">
                  目前沒有待派車的託外回廠物料
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {paginatedReturns.map(({ item }, idx) => {
                  const serialNumber = listStartIdx + idx + 1;
                  const ven = vendors.find((v) => v.id === item.vendorId);
                  const region = getVendorRegionLabel(ven);
                  const isChecked = selectedPendingIds.includes(item.id);
                  const subItems = getOutsourcedReturnItems(item);
                  const subSummary = summarizeCargoItems(subItems);
                  const checkedPendingList = filteredReturns
                    .filter(
                      (r) =>
                        r.effectiveStatus === 'pending' &&
                        selectedPendingIds.includes(r.item.id)
                    )
                    .map((r) => r.item);

                  return (
                    <div
                      key={item.id}
                      role="checkbox"
                      aria-checked={isChecked}
                      tabIndex={0}
                      onClick={() => togglePendingSelect(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === ' ' || e.key === 'Enter') {
                          e.preventDefault();
                          togglePendingSelect(item.id);
                        }
                      }}
                      className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition select-none cursor-pointer ${
                        isChecked
                          ? 'border-pink-500 bg-pink-50/85 ring-2 ring-pink-400/35 dark:border-pink-400 dark:bg-pink-950/35'
                          : 'border-slate-200 bg-white hover:border-amber-400 hover:bg-amber-50/30 dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-amber-500/45'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            {isChecked ? (
                              <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-pink-600 dark:text-pink-400" />
                            ) : (
                              <Square className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  #{String(serialNumber).padStart(2, '0')}
                                </span>
                                <span className="inline-flex items-center gap-1 truncate text-sm font-extrabold text-slate-900 dark:text-white">
                                  <Building2
                                    className="h-3.5 w-3.5 shrink-0 text-orange-500"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    {ven?.name || '未知廠商'}
                                  </span>
                                </span>
                              </div>
                              {region && (
                                <span className="mt-0.5 inline-block text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                                  {region}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono-num shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            共 {subSummary.totalQty} 件
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {subItems.map((sub) => (
                            <span
                              key={sub.id}
                              className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold ${getContainerBadgeStyle(
                                sub.containerType
                              )}`}
                            >
                              <Package className="h-3 w-3 shrink-0" />
                              <span className="font-sans">
                                {sub.materialName}
                              </span>
                              <span>
                                {sub.containerType} × {sub.containerQty}
                              </span>
                            </span>
                          ))}
                        </div>

                        {item.notes && (
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            備註：{item.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                        <span className="font-mono-num text-[10px] text-slate-400">
                          登錄：{item.createdAt}
                        </span>
                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (
                                checkedPendingList.length > 0 &&
                                checkedPendingList.some((x) => x.id === item.id)
                              ) {
                                handleOpenBatchPendingDispatch(
                                  checkedPendingList
                                );
                              } else {
                                openDispatchPlanner(item);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-pink-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-pink-700 cursor-pointer"
                          >
                            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                            {isChecked && checkedPendingList.length > 1
                              ? `安排派車 (${checkedPendingList.length})`
                              : '安排派車'}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditEntryModal(item);
                            }}
                            aria-label="編輯待回廠物料"
                            className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(item);
                            }}
                            aria-label="刪除待回廠物料"
                            className="rounded-xl border border-rose-200 bg-rose-50 p-1.5 text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800/90">
          {filteredReturns.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Package
                className="h-10 w-10 text-slate-300 dark:text-slate-700"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-semibold text-slate-500 dark:text-slate-400">
                {activeTab === 'dispatched'
                  ? '尚無已派車運送中的託外物料'
                  : activeTab === 'returned'
                    ? '目前沒有待倉管入庫的已回廠物料（司機點選「回到廠區」後將自動匯入此處）'
                    : activeTab === 'warehoused'
                      ? '尚無已完成入庫的物料紀錄'
                      : '尚無託外物料回廠紀錄，請點選上方廠商卡片登打物料'}
              </p>
            </div>
          ) : (
            paginatedReturns.map(({ item, linkedDispatch, effectiveStatus }, idx) => {
              const serialNumber = listStartIdx + idx + 1;
              const ven = vendors.find((v) => v.id === item.vendorId);
              const region = getVendorRegionLabel(ven);
              const drvId =
                item.returnedByDriverId ||
                linkedDispatch?.driverId ||
                item.dispatchedDriverId;
              const drv = drvId
                ? drivers.find((d) => d.id === drvId)
                : undefined;
              const vehId =
                linkedDispatch?.vehicleId || item.dispatchedVehicleId;
              const veh = vehId
                ? vehicles.find((v) => v.id === vehId)
                : undefined;
              const isReturnedSelected = selectedWarehouseIds.includes(item.id);
              const subItems = getOutsourcedReturnItems(item);
              const subSummary = summarizeCargoItems(subItems);

              return (
                <div
                  key={item.id}
                  className={`flex flex-col gap-4 px-5 py-4 transition lg:flex-row lg:items-center lg:justify-between ${
                    isReturnedSelected
                      ? 'bg-pink-50/50 dark:bg-pink-950/20'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/35'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {/* 前置序號 */}
                    <span className="font-mono-num mt-0.5 inline-flex h-6 min-w-[2rem] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 px-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {String(serialNumber).padStart(2, '0')}
                    </span>

                    {/* 倉管勾選框（僅已回廠待入庫顯示） */}
                    {effectiveStatus === 'returned' && (
                      <button
                        type="button"
                        onClick={() => toggleWarehouseSelect(item.id)}
                        aria-label={`選取 ${item.materialName} 進行批次入庫`}
                        className="mt-1 shrink-0 text-pink-600 dark:text-pink-400 cursor-pointer"
                      >
                        {isReturnedSelected ? (
                          <CheckSquare className="h-5 w-5" />
                        ) : (
                          <Square className="h-5 w-5 text-slate-400" />
                        )}
                      </button>
                    )}

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {effectiveStatus === 'pending' && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            待派車（等待空檔）
                          </span>
                        )}
                        {effectiveStatus === 'dispatched' && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-blue-500/40 bg-blue-500/10 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                            <Truck className="h-3 w-3" aria-hidden="true" />
                            已派車（運送中）
                          </span>
                        )}
                        {effectiveStatus === 'returned' && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-pink-500/45 bg-pink-500/15 px-2 py-0.5 text-[11px] font-bold text-pink-700 dark:text-pink-300">
                            <Home className="h-3 w-3" aria-hidden="true" />
                            已回廠・待倉管入庫
                          </span>
                        )}
                        {effectiveStatus === 'warehoused' && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            已完成入庫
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

                      {subItems.length <= 1 ? (
                        <div className="flex flex-wrap items-center gap-2.5 text-sm">
                          <span className="font-bold text-slate-800 dark:text-slate-100">
                            {subItems[0]?.materialName || item.materialName}
                          </span>
                          <span
                            className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-bold ${getContainerBadgeStyle(
                              subItems[0]?.containerType || item.containerType
                            )}`}
                          >
                            <Package className="h-3 w-3" aria-hidden="true" />
                            {subItems[0]?.containerType || item.containerType} ×{' '}
                            {subItems[0]?.containerQty || item.containerQty}
                          </span>
                          {item.notes && (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              備註：{item.notes}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {subItems.map((sub, idx) => (
                              <span
                                key={sub.id}
                                className={`font-mono-num inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-xs font-bold ${getContainerBadgeStyle(
                                  sub.containerType
                                )}`}
                              >
                                <span className="opacity-70">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span className="font-sans">
                                  {sub.materialName}
                                </span>
                                <span>
                                  {sub.containerType} × {sub.containerQty}
                                </span>
                              </span>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-amber-300 dark:bg-slate-800">
                              合計 {subSummary.itemCount} 項 · 總數量{' '}
                              {subSummary.totalQty}
                            </span>
                            {item.notes && (
                              <span className="text-slate-500 dark:text-slate-400">
                                備註：{item.notes}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* 派車 / 回廠 / 倉管入庫完整時間軸條 */}
                      {(linkedDispatch ||
                        item.returnedAt ||
                        item.warehousedAt) && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                          {(linkedDispatch || item.dispatchedDate) && (
                            <span className="font-mono-num inline-flex items-center gap-1 font-bold text-cyan-800 dark:text-cyan-300">
                              <CalendarClock className="h-3.5 w-3.5" />
                              {linkedDispatch?.date || item.dispatchedDate}{' '}
                              {linkedDispatch?.startTime ||
                                item.dispatchedStartTime}
                              -
                              {linkedDispatch?.endTime ||
                                item.dispatchedEndTime}
                            </span>
                          )}
                          {drv && (
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                              <Users className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                              {drv.name}
                            </span>
                          )}
                          {veh && (
                            <span className="occ-plate-tag inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300">
                              <Car className="h-3 w-3 text-sky-500" />
                              {veh.plate}
                            </span>
                          )}
                          {(item.returnedAt ||
                            linkedDispatch?.returnedToFactoryAt) && (
                            <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-pink-400/40 bg-pink-50 px-2 py-0.5 text-[11px] font-bold text-pink-700 dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300">
                              <Home className="h-3 w-3" />
                              司機回廠：
                              {item.returnedAt ||
                                linkedDispatch?.returnedToFactoryAt}
                            </span>
                          )}
                          {item.warehousedAt && (
                            <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
                              <Warehouse className="h-3 w-3" />
                              倉管入庫：{item.warehousedAt}
                              {item.warehouseNote
                                ? `（${item.warehouseNote}）`
                                : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 右側依階段動態操作按鈕 */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {effectiveStatus === 'pending' && (
                      <button
                        type="button"
                        onClick={() => openDispatchPlanner(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-pink-700 cursor-pointer"
                      >
                        <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                        安排派車
                      </button>
                    )}

                    {effectiveStatus === 'dispatched' && (
                      <>
                        {linkedDispatch && (
                          <Link
                            to={`/daily?date=${encodeURIComponent(
                              linkedDispatch.date
                            )}&highlight=${encodeURIComponent(
                              linkedDispatch.id
                            )}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300"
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
                          className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 cursor-pointer"
                        >
                          調整派車
                        </button>
                      </>
                    )}

                    {effectiveStatus === 'returned' && (
                      <button
                        type="button"
                        onClick={() => openWarehouseConfirm([item.id])}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-500/25 transition hover:bg-emerald-700 cursor-pointer"
                      >
                        <Warehouse className="h-4 w-4" aria-hidden="true" />
                        物料入庫
                      </button>
                    )}

                    {effectiveStatus === 'warehoused' && (
                      <button
                        type="button"
                        onClick={() => handleRevertWarehouse(item)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                        title="退回待入庫狀態"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        撤銷入庫
                      </button>
                    )}

                    {effectiveStatus !== 'warehoused' && (
                      <button
                        type="button"
                        onClick={() => openEditEntryModal(item)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        title="修改物料內容"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        編輯
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                      title="刪除此筆紀錄"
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
        )}

        {/* 分頁控制列（以 10 的倍數下拉選擇每頁筆數） */}
        {filteredReturns.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs dark:border-slate-800 dark:bg-slate-950/45">
            <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
              <span className="font-mono-num font-semibold">
                共 {filteredReturns.length} 筆 · 顯示第 {listStartIdx + 1}–
                {Math.min(listStartIdx + listPageSize, filteredReturns.length)} 筆
              </span>
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <span>每頁</span>
                <select
                  aria-label="每頁顯示筆數"
                  value={listPageSize}
                  onChange={(e) => {
                    setListPageSize(Number(e.target.value));
                    setListPage(1);
                  }}
                  className="font-mono-num rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {RETURN_PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} 筆
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeListPage <= 1}
                onClick={() => setListPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                上一頁
              </button>
              <span className="font-mono-num px-2 font-bold text-slate-700 dark:text-slate-200">
                第 {safeListPage} / {listTotalPages} 頁
              </span>
              <button
                type="button"
                disabled={safeListPage >= listTotalPages}
                onClick={() =>
                  setListPage((p) => Math.min(listTotalPages, p + 1))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                下一頁
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 彈窗 A：點選廠商卡片後跳出登打物料資料 <dialog> */}
      <dialog
        ref={entryDialogRef}
        {...({ closedby: 'none' } as Record<string, string>)}
        aria-labelledby={entryTitleId}
        className="m-auto w-[calc(100%-1.5rem)] max-w-xl max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div
          className="h-1.5 w-full shrink-0 bg-pink-600"
          aria-hidden="true"
        />
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-pink-500/30 bg-pink-500/10 text-pink-600 dark:text-pink-400">
              <Package className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 id={entryTitleId} className="text-base font-bold">
                {editingReturnId
                  ? '修改託外回廠物料資料'
                  : '登錄託外回廠物料資料'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                填寫完工物料、容器類型與數量，可先存待派車清單或直接安排空檔派車
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeEntryModal}
            aria-label="關閉登打物料視窗"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSavePendingOnly}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          {/* 已選取廠商資訊卡 */}
          {entryVendorObj && (
            <div className="rounded-xl border border-pink-200/90 bg-pink-50/70 p-3.5 dark:border-pink-500/30 dark:bg-pink-950/25">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  <Building2 className="h-4 w-4 text-orange-500" />
                  <span>{entryVendorObj.name}</span>
                  {getVendorRegionLabel(entryVendorObj) && (
                    <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                      ({getVendorRegionLabel(entryVendorObj)})
                    </span>
                  )}
                </div>
                {entryVendorObj.nature && (
                  <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {entryVendorObj.nature}
                  </span>
                )}
              </div>
              {(entryVendorObj.contact || entryVendorObj.phone1) && (
                <div className="font-mono-num mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {entryVendorObj.contact
                    ? `聯絡人：${entryVendorObj.contact}`
                    : ''}
                  {entryVendorObj.contact && entryVendorObj.phone1 ? ' · ' : ''}
                  {entryVendorObj.phone1 || ''}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* 連動「物料管理」：關鍵字查詢並點選物料，選取後自動帶入預設物料容器 */}
            <div className="space-y-2.5 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="modal-material-search"
                  className="text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  物料名稱（連動「物料管理」關鍵字查詢點選）{' '}
                  <span className="text-rose-500">*</span>
                </label>
                <Link
                  to="/materials"
                  onClick={closeEntryModal}
                  className="text-[11px] font-bold text-lime-700 hover:underline dark:text-lime-400"
                >
                  管理物料主檔 →
                </Link>
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={materialInputRef}
                  id="modal-material-search"
                  type="text"
                  placeholder="輸入關鍵字查詢物料名稱、料號、規格或容器..."
                  value={materialSearchKeyword}
                  onChange={(e) => setMaterialSearchKeyword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-9 pl-10 text-sm text-slate-900 shadow-xs outline-none transition focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                {materialSearchKeyword && (
                  <button
                    type="button"
                    onClick={() => setMaterialSearchKeyword('')}
                    aria-label="清除物料查詢關鍵字"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* 查詢結果物料清單（點選即帶入名稱與預設容器） */}
              {materials.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
                  「物料管理」尚無資料，請先至左側「物料管理」新增物料。
                </div>
              ) : matchedMaterials.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
                  找不到符合「{materialSearchKeyword}」的物料，請調整關鍵字。
                </div>
              ) : (
                <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/50 custom-scrollbar">
                  {matchedMaterials.map((mat) => {
                    const isPicked =
                      entryMaterialId === mat.id ||
                      (!entryMaterialId && materialName === mat.name);
                    return (
                      <button
                        key={mat.id}
                        type="button"
                        onClick={() => handleSelectMaterial(mat)}
                        className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                          isPicked
                            ? 'border-lime-500 bg-lime-50/90 ring-2 ring-lime-500/25 dark:border-lime-400 dark:bg-lime-950/40'
                            : 'border-slate-200 bg-white hover:border-lime-400 hover:bg-lime-50/35 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-lime-500/60'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1.5">
                          <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {mat.name}
                          </span>
                          {isPicked && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-lime-600 dark:text-lime-400" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                          {mat.code && (
                            <span className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {mat.code}
                            </span>
                          )}
                          <span
                            className={`rounded border px-1.5 py-0.5 font-bold ${getContainerBadgeStyle(
                              mat.defaultContainerType
                            )}`}
                          >
                            {mat.defaultContainerType}
                          </span>
                          <span className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            {mat.unitType === 'KG' ? '重量(KG)' : '個數(PCS)'}
                          </span>
                        </div>
                        {mat.spec && (
                          <span className="w-full truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {mat.spec}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 已選取物料設定條 + 加入回廠物料清單按鈕 */}
              {materialName ? (
                <div className="space-y-3 rounded-xl border border-lime-400/70 bg-lime-50/75 p-3 dark:border-lime-500/40 dark:bg-lime-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-lime-900 dark:text-lime-200">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-lime-600 dark:text-lime-400" />
                      <span>準備加入：{materialName}</span>
                      {entryUnitType && (
                        <span className="font-mono-num rounded bg-white/80 px-1.5 py-0.5 text-[10px] text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                          {entryUnitType === 'KG' ? '重量(KG)' : '個數(PCS)'}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleClearSelectedMaterial}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-50 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      取消選取
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:items-end">
                    <div>
                      <label
                        htmlFor="modal-container-type"
                        className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300"
                      >
                        物料容器 <span className="text-rose-500">*</span>
                      </label>
                      <select
                        id="modal-container-type"
                        value={containerType}
                        onChange={(e) =>
                          setContainerType(
                            e.target.value as MaterialContainerType
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 shadow-xs outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        {Array.from(
                          new Set([...containerTypes, containerType])
                        ).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="modal-container-qty"
                        className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300"
                      >
                        容器數量 <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="modal-container-qty"
                        type="number"
                        min={1}
                        step={1}
                        value={containerQty}
                        onChange={(e) => setContainerQty(e.target.value)}
                        className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 shadow-xs outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleAddEntryItem}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-pink-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-pink-700 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      加入回廠物料清單
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  請點選上方物料卡片（可重複挑選加入多筆，再次點選或按「取消選取」可取消），系統將自動帶入預設容器。
                </p>
              )}

              {/* 已加入的多筆回廠物料清單與統計數量 */}
              <div className="space-y-2 rounded-xl border border-pink-200/90 bg-white p-3 dark:border-pink-500/30 dark:bg-slate-950/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    已登錄回廠物料清單
                  </span>
                  <span className="font-mono-num rounded-md bg-pink-100 px-2 py-0.5 text-[11px] font-bold text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                    共 {entrySummary.itemCount} 項 · 總數量 {entrySummary.totalQty}
                  </span>
                </div>

                {entryItems.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
                    尚未加入任何回廠物料；請於上方選取物料並點「加入回廠物料清單」
                  </p>
                ) : (
                  <>
                    <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                      {entryItems.map((it, idx) => (
                        <div
                          key={it.id}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                        >
                          <span className="font-mono-num inline-flex h-5 w-6 shrink-0 items-center justify-center rounded bg-pink-100 text-[10px] font-bold text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-bold text-slate-900 dark:text-white">
                            {it.materialName}
                          </span>
                          <select
                            aria-label={`${it.materialName} 物料容器`}
                            value={it.containerType}
                            onChange={(e) =>
                              handleUpdateEntryItemContainer(
                                it.id,
                                e.target.value as MaterialContainerType
                              )
                            }
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
                            aria-label={`${it.materialName} 容器數量`}
                            min={1}
                            step={1}
                            value={it.containerQty}
                            onChange={(e) =>
                              handleUpdateEntryItemQty(it.id, e.target.value)
                            }
                            className="font-mono-num w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-center text-[11px] font-bold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveEntryItem(it.id)}
                            aria-label={`移除 ${it.materialName}`}
                            className="rounded-md p-1 text-rose-500 transition hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* 所有物料統計數量明細列 */}
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 text-[11px] dark:border-slate-800">
                      <span className="font-bold text-slate-600 dark:text-slate-300">
                        物料統計：
                      </span>
                      <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 font-bold text-amber-300 dark:bg-slate-800">
                        總數量 {entrySummary.totalQty}
                      </span>
                      {Object.entries(entrySummary.byContainer)
                        .filter(([, qty]) => qty > 0)
                        .map(([opt, qty]) => (
                          <span
                            key={opt}
                            className={`font-mono-num rounded-md border px-2 py-0.5 font-bold ${getContainerBadgeStyle(
                              opt
                            )}`}
                          >
                            {opt} × {qty}
                          </span>
                        ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="modal-notes"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                備註（選填）
              </label>
              <input
                id="modal-notes"
                type="text"
                placeholder="例如：需帶棧板、工單編號、廠商交貨窗口提醒..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-xs outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeEntryModal}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl border border-pink-300 bg-pink-50 px-4 py-2 text-xs font-bold text-pink-800 transition hover:bg-pink-100 dark:border-pink-500/40 dark:bg-pink-500/15 dark:text-pink-200 dark:hover:bg-pink-500/25 cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {editingReturnId ? '儲存修改' : '加入待派車清單（等待空檔）'}
            </button>
            <button
              type="button"
              onClick={handleSaveAndDispatchNow}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-pink-500/25 transition hover:bg-pink-700 cursor-pointer"
            >
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              {editingReturnId ? '儲存並安排派車' : '登錄並立即安排派車'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </dialog>

      {/* 彈窗 B：安排派車並產生派車單 <dialog> */}
      <dialog
        ref={dispatchDialogRef}
        {...({ closedby: 'none' } as Record<string, string>)}
        aria-labelledby={dispatchTitleId}
        className="m-auto w-[calc(100%-1.5rem)] max-w-2xl max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-pink-500/30 bg-pink-500/10 text-pink-600 dark:text-pink-400">
              <Truck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 id={dispatchTitleId} className="text-base font-bold">
                {existingLinkedDispatch
                  ? '調整託外回廠派車單'
                  : '安排空檔派車並產生派車單'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                選擇日期、時段、司機與車輛後將自動建立正式派車單（請假司機與維修中車輛已鎖定）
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
          {dispatchTarget && (() => {
            const targetItems = getOutsourcedReturnItems(dispatchTarget);
            const targetSummary = summarizeCargoItems(targetItems);
            return (
              <div className="space-y-2 rounded-xl border border-pink-200/90 bg-pink-50/70 p-3.5 dark:border-pink-500/30 dark:bg-pink-950/30">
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
                  <span className="font-mono-num rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-amber-300 dark:bg-slate-800">
                    共 {targetSummary.itemCount} 項 · 總數量 {targetSummary.totalQty}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {targetItems.map((it) => (
                    <span
                      key={it.id}
                      className={`font-mono-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-bold ${getContainerBadgeStyle(
                        it.containerType
                      )}`}
                    >
                      <span className="font-sans">{it.materialName}</span>
                      <span>
                        {it.containerType} × {it.containerQty}
                      </span>
                    </span>
                  ))}
                </div>
                {dispatchTarget.notes && (
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    備註：{dispatchTarget.notes}
                  </div>
                )}
              </div>
            );
          })()}

          {planError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{planError}</span>
            </div>
          )}

          {/* 排車方式切換：併入既有派車單（順道載回） / 建立新派車單 */}
          <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-100/80 p-1.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/70">
            <button
              type="button"
              onClick={() => {
                setPlanMode('merge');
                setPlanError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                planMode === 'merge'
                  ? 'bg-gradient-to-r from-orange-500 to-pink-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>併入既有派車單（順道載回）</span>
              <span
                className={`font-mono-num rounded px-1.5 py-px text-[10px] ${
                  planMode === 'merge'
                    ? 'bg-white/25 text-white'
                    : 'bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-300'
                }`}
              >
                {mergeableVendorDispatches.length} 筆
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlanMode('new');
                setPlanError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                planMode === 'new'
                  ? 'bg-pink-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>建立新派車單（專車回廠）</span>
            </button>
          </div>

          {planMode === 'merge' ? (
            <div className="space-y-3">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                選擇要順道載回的既有派車單（同廠商・尚未回廠）：
              </div>
              {mergeableVendorDispatches.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-400">
                  <p className="font-semibold">
                    「{targetVendor?.name || '此廠商'}」目前沒有尚未回廠的既有派車單可供順道併車。
                  </p>
                  <button
                    type="button"
                    onClick={() => setPlanMode('new')}
                    className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-pink-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-pink-700 cursor-pointer"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    改為建立新派車單
                  </button>
                </div>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5 custom-scrollbar">
                  {mergeableVendorDispatches.map((d) => {
                    const selected = mergeDispatchId === d.id;
                    const drvName =
                      drivers.find((x) => x.id === d.driverId)?.name || '未知司機';
                    const vehPlate =
                      vehicles.find((x) => x.id === d.vehicleId)?.plate || '未知車輛';
                    const split = getDispatchSplitCargo(d);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setMergeDispatchId(d.id);
                          setPlanError(null);
                        }}
                        className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                          selected
                            ? 'border-pink-500 bg-pink-50/80 ring-2 ring-pink-500/25 dark:border-pink-400 dark:bg-pink-950/35'
                            : 'border-slate-200 bg-white hover:border-pink-300 dark:border-slate-800 dark:bg-slate-950/60'
                        }`}
                      >
                        <span className="mt-0.5 shrink-0 text-pink-600 dark:text-pink-400">
                          {selected ? (
                            <CheckSquare className="h-5 w-5" />
                          ) : (
                            <Square className="h-5 w-5 text-slate-400" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-cyan-300">
                              {d.date} {d.startTime}-{d.endTime}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800 dark:text-slate-100">
                              <Users className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                              {drvName}
                            </span>
                            <span className="occ-plate-tag inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300">
                              <Car className="h-3 w-3 text-sky-500" />
                              {vehPlate}
                            </span>
                          </div>
                          {split.hasOutbound && (
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span className="shrink-0 rounded bg-orange-500 px-1.5 py-px text-[10px] font-extrabold text-white">
                                去程送出
                              </span>
                              <span className="truncate font-semibold text-orange-800 dark:text-orange-300">
                                {split.outboundText}
                              </span>
                            </div>
                          )}
                          {split.hasReturn && (
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span className="shrink-0 rounded bg-pink-600 px-1.5 py-px text-[10px] font-extrabold text-white">
                                已有回廠
                              </span>
                              <span className="truncate font-semibold text-pink-800 dark:text-pink-300">
                                {split.returnText}
                              </span>
                            </div>
                          )}
                          {!split.hasAny && (
                            <div className="text-[11px] text-slate-400">
                              尚無登錄物料（併入後將標記為順道回廠）
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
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
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white cursor-pointer"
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
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {HOUR_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h}:00
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* 派車司機（標籤點選方式） */}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  派車司機 <span className="text-rose-500">*</span>
                </span>
                {planDriverId && (
                  <span className="rounded bg-pink-100 px-1.5 py-0.5 text-[10px] font-bold text-pink-700 dark:bg-pink-500/20 dark:text-pink-300">
                    已選：{drivers.find((x) => x.id === planDriverId)?.name}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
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
                  const isSelected = planDriverId === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      disabled={onLeave}
                      onClick={() => {
                        setPlanError(null);
                        setPlanDriverId(d.id);
                      }}
                      title={
                        onLeave
                          ? `請假中：${formatLeaveSummary(leaves)}（不可派車）`
                          : conflict
                            ? `${conflict.startTime}-${conflict.endTime} 已有排程`
                            : '此時段空檔，點擊選取'
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                        onLeave
                          ? 'cursor-not-allowed border-rose-200 bg-rose-50/80 text-rose-400 line-through dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-400/75'
                          : isSelected
                            ? 'border-pink-600 bg-pink-600 text-white shadow-sm ring-2 ring-pink-400/40 cursor-pointer'
                            : conflict
                              ? 'border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-500 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-200 cursor-pointer'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-pink-400 hover:text-pink-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-pink-400 cursor-pointer'
                      }`}
                    >
                      <span>{d.name}</span>
                      {onLeave ? (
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

              {driverLeaveMapOnPlanDate.size > 0 && (
                <div className="mt-2 rounded-xl border border-amber-300/80 bg-amber-50/80 p-2.5 text-[11px] text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200">
                  <div className="mb-1 flex items-center gap-1 font-bold">
                    <UserX className="h-3.5 w-3.5 shrink-0" />
                    <span>{planDate} 請假司機（已自動鎖定不可選取）：</span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4">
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

            {/* 指派車輛（標籤點選方式） */}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  指派車輛 <span className="text-rose-500">*</span>
                </span>
                {planVehicleId && (
                  <span className="font-mono-num rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                    已選：{vehicles.find((x) => x.id === planVehicleId)?.plate}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {vehicles.map((v) => {
                  const inMain = isVehicleInMaintenance(v);
                  const isScrapped = v.isScrapped === '是';
                  const disabled = inMain || isScrapped;
                  const busy = hasDispatchConflict(dispatches, {
                    date: planDate,
                    vehicleId: v.id,
                    startHour: planStartHour,
                    endHour: planEndHour,
                    excludeId: existingLinkedDispatch?.id,
                  });
                  const isSelected = planVehicleId === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setPlanError(null);
                        setPlanVehicleId(v.id);
                      }}
                      title={`${v.plate} ${v.brand || ''} ${v.model || ''}${inMain ? '（維修中不可派車）' : isScrapped ? '（已報廢）' : busy ? '（此時段已占用）' : '（空檔可用）'}`}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                        disabled
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-500'
                          : isSelected
                            ? 'border-sky-600 bg-sky-600 text-white shadow-sm ring-2 ring-sky-400/40 cursor-pointer'
                            : busy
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
                        <span className="rounded bg-amber-600 px-1 py-px text-[9px] font-black text-white">
                          維修中
                        </span>
                      ) : isScrapped ? (
                        <span className="rounded bg-slate-500 px-1 py-px text-[9px] font-bold text-white">
                          報廢
                        </span>
                      ) : busy ? (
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
            </div>
          </div>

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
            </>
          )}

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
              disabled={planMode === 'merge' && !mergeDispatchId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-pink-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {planMode === 'merge'
                ? '確認併入派車單（順道載回）'
                : existingLinkedDispatch
                  ? '更新派車單'
                  : '確認產生派車單'}
            </button>
          </div>
        </form>
      </dialog>

      {/* 彈窗 C：倉管人員確認物料入庫 <dialog> */}
      <dialog
        ref={warehouseDialogRef}
        {...({ closedby: 'none' } as Record<string, string>)}
        aria-labelledby={warehouseTitleId}
        className="m-auto w-[calc(100%-1.5rem)] max-w-lg max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-emerald-500/40 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-emerald-500/45 dark:bg-slate-900 dark:text-slate-100"
      >
        <div
          className="h-1.5 w-full shrink-0 bg-emerald-600"
          aria-hidden="true"
        />
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 id={warehouseTitleId} className="text-base font-bold">
                倉管物料入庫確認
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                確認以下 {warehouseTargetIds.length} 筆已回廠物料點收完成並入庫
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => warehouseDialogRef.current?.close('')}
            aria-label="關閉倉管入庫視窗"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleConfirmWarehouseIn}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60 custom-scrollbar">
            {warehouseTargetIds.map((id) => {
              const ret = outsourcedReturns.find((x) => x.id === id);
              if (!ret) return null;
              const venName =
                vendors.find((v) => v.id === ret.vendorId)?.name || '未知廠商';
              const retItems = getOutsourcedReturnItems(ret);
              const retSummary = summarizeCargoItems(retItems);
              return (
                <div
                  key={id}
                  className="space-y-1 rounded-lg bg-white px-2.5 py-2 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-900 dark:text-white">
                        {venName}
                      </div>
                    </div>
                    <span className="font-mono-num shrink-0 rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-amber-300 dark:bg-slate-800">
                      {retSummary.itemCount} 項 · 共 {retSummary.totalQty}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {retItems.map((it) => (
                      <span
                        key={it.id}
                        className={`font-mono-num rounded border px-1.5 py-0.5 text-[10px] font-bold ${getContainerBadgeStyle(
                          it.containerType
                        )}`}
                      >
                        {it.materialName}/{it.containerType}/{it.containerQty}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="warehouse-note-input"
              className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              倉位／入庫備註（選填）
            </label>
            <input
              id="warehouse-note-input"
              type="text"
              placeholder="例：A 區 03 儲位、點收無誤、倉管陳小姐"
              value={warehouseNote}
              onChange={(e) => setWarehouseNote(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => warehouseDialogRef.current?.close('')}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 cursor-pointer"
            >
              <Warehouse className="h-4 w-4" aria-hidden="true" />
              確認物料入庫
            </button>
          </div>
        </form>
      </dialog>

      {/* 司機回到廠區回報視窗 */}
      <ReturnToFactoryModal
        open={returnFactoryModalOpen}
        onClose={() => setReturnFactoryModalOpen(false)}
      />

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
