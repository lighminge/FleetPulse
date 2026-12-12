import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Package,
  Plus,
  Search,
  Square,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../../store/useFleetStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatClockString } from '../../lib/dateUtils';
import { getVendorRegionLabel } from '../../lib/taiwanPostal';
import {
  createCargoItemId,
  formatCargoSlashLine,
  getContainerBadgeClass,
  summarizeCargoItems,
} from '../../lib/cargoUtils';
import type {
  CargoItem,
  Material,
  MaterialContainerType,
  MaterialUnitType,
  PendingOutbound,
} from '../../types/fleet';

const PAGE_SIZE_OPTIONS = [6, 12, 18, 24, 30, 60];

interface PendingOutboundPanelProps {
  /** 與下方月曆同步的月份鍵值（YYYY-MM），「已派車」與「全部」頁籤將同步只顯示該月份資料 */
  selectedMonthKey: string;
  checkedIds: string[];
  onChangeCheckedIds: (nextIds: string[]) => void;
  onDispatchSelected: (records: PendingOutbound[]) => void;
}

function formatMonthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  if (!y || !m) return monthKey;
  return `${y} 年 ${Number(m)} 月`;
}

// 取得紀錄所屬月份（YYYY-MM）：已派車優先取連動派車單日期或 dispatchedDate，待派送取登錄日期
function getPendingOutboundMonthKey(
  rec: PendingOutbound,
  dispatchDateMap: Map<string, string>
): string {
  if (rec.status === 'dispatched') {
    const linkedDate = rec.dispatchId
      ? dispatchDateMap.get(rec.dispatchId)
      : undefined;
    const dateStr = linkedDate || rec.dispatchedDate || rec.createdAt || '';
    return dateStr.slice(0, 7);
  }
  return (rec.createdAt || '').slice(0, 7);
}

export function PendingOutboundPanel({
  selectedMonthKey,
  checkedIds,
  onChangeCheckedIds,
  onDispatchSelected,
}: PendingOutboundPanelProps) {
  const pendingOutbounds = useFleetStore((s) => s.pendingOutbounds);
  const dispatches = useFleetStore((s) => s.dispatches);
  const vendors = useFleetStore((s) => s.vendors);
  const drivers = useFleetStore((s) => s.drivers);
  const materials = useFleetStore((s) => s.materials);
  const containerTypes = useFleetStore((s) => s.containerTypes);
  const savePendingOutbound = useFleetStore((s) => s.savePendingOutbound);
  const deletePendingOutbound = useFleetStore((s) => s.deletePendingOutbound);

  const [statusTab, setStatusTab] = useState<'pending' | 'dispatched' | 'all'>(
    'pending'
  );
  const [searchKeyword, setSearchKeyword] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const [deleteTarget, setDeleteTarget] = useState<PendingOutbound | null>(
    null
  );

  // 登錄／修改待送出物料 Dialog（只需選取待送出物料，派車時再選廠商與日期）
  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PendingOutbound | null>(
    null
  );
  const [formNotes, setFormNotes] = useState('');
  const [formItems, setFormItems] = useState<CargoItem[]>([]);

  // 單筆物料輸入草稿
  const [matKeyword, setMatKeyword] = useState('');
  const [draftMatId, setDraftMatId] = useState('');
  const [draftMatName, setDraftMatName] = useState('');
  const [draftUnitType, setDraftUnitType] = useState<MaterialUnitType | ''>('');
  const [draftContainerType, setDraftContainerType] =
    useState<MaterialContainerType>(() => containerTypes[0] || '塑膠箱');
  const [draftContainerQty, setDraftContainerQty] = useState('1');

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
    const handleCancel = (e: Event) => e.preventDefault();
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

  const vendorMap = useMemo(() => {
    const map = new Map<string, (typeof vendors)[number]>();
    for (const v of vendors) map.set(v.id, v);
    return map;
  }, [vendors]);

  const driverMap = useMemo(() => {
    const map = new Map<string, (typeof drivers)[number]>();
    for (const d of drivers) map.set(d.id, d);
    return map;
  }, [drivers]);

  const dispatchDateMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of dispatches) map.set(d.id, d.date);
    return map;
  }, [dispatches]);

  const selectedMonthLabel = useMemo(
    () => formatMonthKeyLabel(selectedMonthKey),
    [selectedMonthKey]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let dispatchedInMonth = 0;
    let totalInMonth = 0;
    for (const r of pendingOutbounds) {
      const inSelectedMonth =
        !selectedMonthKey ||
        getPendingOutboundMonthKey(r, dispatchDateMap) === selectedMonthKey;
      if (r.status === 'dispatched') {
        if (inSelectedMonth) dispatchedInMonth++;
      } else {
        pending++;
      }
      if (inSelectedMonth) totalInMonth++;
    }
    return {
      pending,
      dispatched: dispatchedInMonth,
      total: totalInMonth,
    };
  }, [pendingOutbounds, selectedMonthKey, dispatchDateMap]);

  const visibleRecords = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return pendingOutbounds.filter((r) => {
      if (statusTab === 'pending') {
        if (r.status !== 'pending') return false;
      } else if (statusTab === 'dispatched') {
        if (r.status !== 'dispatched') return false;
        if (
          selectedMonthKey &&
          getPendingOutboundMonthKey(r, dispatchDateMap) !== selectedMonthKey
        ) {
          return false;
        }
      } else {
        // 「全部」頁籤同步下方月曆所選取的月份
        if (
          selectedMonthKey &&
          getPendingOutboundMonthKey(r, dispatchDateMap) !== selectedMonthKey
        ) {
          return false;
        }
      }
      if (!q) return true;
      const ven = r.vendorId ? vendorMap.get(r.vendorId) : undefined;
      const region = getVendorRegionLabel(ven);
      const hay = [
        ven?.name || '',
        region,
        r.materialSummary,
        r.notes || '',
        ...(r.items || []).map((it) => `${it.materialName} ${it.containerType}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    pendingOutbounds,
    statusTab,
    searchKeyword,
    vendorMap,
    selectedMonthKey,
    dispatchDateMap,
  ]);

  const validCheckedRecords = useMemo(() => {
    const idSet = new Set(checkedIds);
    return pendingOutbounds.filter(
      (r) => r.status === 'pending' && idSet.has(r.id)
    );
  }, [pendingOutbounds, checkedIds]);

  // 當前查詢／分頁篩選下可勾選之待派送項目（供「全選」按鈕使用）
  const visiblePendingIds = useMemo(
    () =>
      visibleRecords
        .filter((r) => r.status === 'pending')
        .map((r) => r.id),
    [visibleRecords]
  );

  // 分頁切片（6 的倍數）
  const totalPages = Math.max(1, Math.ceil(visibleRecords.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const pagedRecords = useMemo(
    () =>
      visibleRecords.slice((safePage - 1) * pageSize, safePage * pageSize),
    [visibleRecords, safePage, pageSize]
  );

  const handleSelectAllVisiblePending = () => {
    if (visiblePendingIds.length === 0) return;
    const merged = Array.from(new Set([...checkedIds, ...visiblePendingIds]));
    onChangeCheckedIds(merged);
  };

  const handleClearAllChecked = () => {
    onChangeCheckedIds([]);
  };

  // 當勾選多筆後，點選任一待派卡片的「派車」即自動帶入所有已勾選物料
  const handleDispatchFromCard = (rec: PendingOutbound) => {
    if (validCheckedRecords.length > 0) {
      const includesSelf = validCheckedRecords.some((r) => r.id === rec.id);
      const targets = includesSelf
        ? validCheckedRecords
        : [...validCheckedRecords, rec];
      onDispatchSelected(targets);
      return;
    }
    onDispatchSelected([rec]);
  };

  const filteredMaterialsForModal = useMemo(() => {
    const q = matKeyword.trim().toLowerCase();
    if (!q) return materials.slice(0, 16);
    return materials
      .filter((m) =>
        [m.code || '', m.name, m.spec || '', m.defaultContainerType]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 20);
  }, [materials, matKeyword]);

  const formItemsSummary = useMemo(
    () => summarizeCargoItems(formItems),
    [formItems]
  );

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormNotes('');
    setFormItems([]);
    setMatKeyword('');
    setDraftMatId('');
    setDraftMatName('');
    setDraftUnitType('');
    setDraftContainerType(containerTypes[0] || '塑膠箱');
    setDraftContainerQty('1');
    setModalOpen(true);
  };

  const openEditModal = (rec: PendingOutbound) => {
    setEditingRecord(rec);
    setFormNotes(rec.notes || '');
    setFormItems(rec.items.map((it) => ({ ...it })));
    setMatKeyword('');
    setDraftMatId('');
    setDraftMatName('');
    setDraftUnitType('');
    setDraftContainerType(containerTypes[0] || '塑膠箱');
    setDraftContainerQty('1');
    setModalOpen(true);
  };

  const closeModal = () => {
    modalRef.current?.close('');
    setModalOpen(false);
  };

  const handlePickMaterial = (mat: Material) => {
    if (draftMatId === mat.id) {
      setDraftMatId('');
      setDraftMatName('');
      setDraftUnitType('');
      return;
    }
    setDraftMatId(mat.id);
    setDraftMatName(mat.name);
    setDraftUnitType(mat.unitType);
    setDraftContainerType(mat.defaultContainerType);
  };

  const handleAddDraftItem = () => {
    const trimmed = draftMatName.trim();
    if (!trimmed) {
      toast.error('請先選擇或輸入要送出的物料名稱');
      return;
    }
    const qty = Math.max(1, Math.floor(Number(draftContainerQty) || 1));
    setFormItems((prev) => [
      ...prev,
      {
        id: createCargoItemId('po-item'),
        ...(draftMatId ? { materialId: draftMatId } : {}),
        materialName: trimmed,
        containerType: draftContainerType,
        containerQty: qty,
        ...(draftUnitType ? { unitType: draftUnitType } : {}),
      },
    ]);
    setDraftMatId('');
    setDraftMatName('');
    setDraftUnitType('');
    setDraftContainerQty('1');
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalItems = [...formItems];
    if (draftMatName.trim()) {
      finalItems.push({
        id: createCargoItemId('po-draft'),
        ...(draftMatId ? { materialId: draftMatId } : {}),
        materialName: draftMatName.trim(),
        containerType: draftContainerType,
        containerQty: Math.max(1, Math.floor(Number(draftContainerQty) || 1)),
        ...(draftUnitType ? { unitType: draftUnitType } : {}),
      });
    }
    if (finalItems.length === 0) {
      toast.error('請至少選取或加入一筆待送出物料');
      return;
    }

    const payload: PendingOutbound = {
      id: editingRecord?.id || `PO-${Date.now()}`,
      ...(editingRecord?.vendorId ? { vendorId: editingRecord.vendorId } : {}),
      items: finalItems,
      materialSummary: formatCargoSlashLine(finalItems),
      notes: formNotes.trim(),
      createdAt: editingRecord?.createdAt || formatClockString(new Date()),
      status: editingRecord?.status || 'pending',
      ...(editingRecord?.dispatchId
        ? {
            dispatchId: editingRecord.dispatchId,
            dispatchedDate: editingRecord.dispatchedDate,
            dispatchedStartTime: editingRecord.dispatchedStartTime,
            dispatchedEndTime: editingRecord.dispatchedEndTime,
            dispatchedDriverId: editingRecord.dispatchedDriverId,
            dispatchedVehicleId: editingRecord.dispatchedVehicleId,
          }
        : {}),
    };

    closeModal();
    await savePendingOutbound(payload);
    toast.success(
      editingRecord
        ? '已更新待送出物料資料'
        : `已登錄待送出物料（共 ${finalItems.length} 項），請勾選後再選取廠商與送出日期派車`
    );
  };

  const toggleCheck = (id: string) => {
    if (checkedIds.includes(id)) {
      onChangeCheckedIds(checkedIds.filter((x) => x !== id));
    } else {
      onChangeCheckedIds([...checkedIds, id]);
    }
  };

  const handleDispatchChecked = () => {
    if (validCheckedRecords.length === 0) {
      toast.error('請先勾選至少一筆「待派送」物料');
      return;
    }
    onDispatchSelected(validCheckedRecords);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    onChangeCheckedIds(checkedIds.filter((x) => x !== id));
    await deletePendingOutbound(id);
    toast.success('已刪除待送出物料紀錄');
  };

  return (
    <>
      <section
        aria-label="待送出物料登錄與勾選派車"
        className="occ-panel relative overflow-hidden rounded-2xl p-4 sm:p-5"
      >
        <div
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 via-amber-500 to-blue-600"
          aria-hidden="true"
        />

        {/* 標題與主操作按鈕列 */}
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-orange-500/35 bg-orange-500/10 text-orange-700 dark:text-orange-300">
              <Package className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-extrabold text-slate-900 sm:text-base dark:text-white">
                  待送出物料登錄與勾選派車
                </h2>
                <span className="font-mono-num rounded-md bg-orange-100 px-2 py-0.5 text-[11px] font-extrabold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                  待派送 {counts.pending} 筆
                </span>
                <span className="font-mono-num rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                  {selectedMonthLabel}已派車 {counts.dispatched} 筆
                </span>
                {(statusTab === 'dispatched' || statusTab === 'all') && (
                  <span className="font-mono-num rounded-md border border-blue-300/80 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300">
                    同步月曆：{selectedMonthLabel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                先點擊「登錄待送出物料」選取物料；安排派車時勾選待送出物料，再選取目的地廠商、送出日期、時段與司機即可快速排程。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-orange-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              登錄待送出物料
            </button>

            <button
              type="button"
              disabled={validCheckedRecords.length === 0}
              onClick={handleDispatchChecked}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm shadow-blue-600/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              以勾選物料選廠商並派車
              {validCheckedRecords.length > 0 && (
                <span className="font-mono-num rounded bg-white/25 px-1.5 py-px text-[10px]">
                  {validCheckedRecords.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* 篩選、置中查詢欄、全選／全取消與 6 的倍數分頁控制列 */}
        <div className="mt-3.5 space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-1 items-center gap-2.5 lg:grid-cols-3">
            {/* 左：狀態切換 */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
                {(
                  [
                    { key: 'pending', label: `待派送 (${counts.pending})` },
                    { key: 'dispatched', label: `已派車 (${counts.dispatched})` },
                    { key: 'all', label: `全部 (${counts.total})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusTab(tab.key);
                      setCurrentPage(1);
                    }}
                    className={`rounded-lg px-3 py-1 transition cursor-pointer ${
                      statusTab === tab.key
                        ? 'bg-orange-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 中：置中顯示查詢欄位 */}
            <div className="flex justify-center">
              <div className="relative w-full max-w-md">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => {
                    setSearchKeyword(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="搜尋待送出物料名稱、容器或廠商..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-1.5 pr-8 pl-8 text-center text-xs text-slate-900 outline-none focus:border-orange-500 focus:text-left focus:ring-2 focus:ring-orange-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                {searchKeyword && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchKeyword('');
                      setCurrentPage(1);
                    }}
                    aria-label="清除搜尋"
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* 右：全選與全取消按鈕 */}
            <div className="flex flex-wrap items-center justify-start gap-1.5 lg:justify-end">
              <button
                type="button"
                disabled={visiblePendingIds.length === 0}
                onClick={handleSelectAllVisiblePending}
                className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-xs font-bold text-orange-800 transition hover:bg-orange-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-600 dark:hover:text-white cursor-pointer"
              >
                <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                全選
              </button>
              <button
                type="button"
                disabled={validCheckedRecords.length === 0}
                onClick={handleClearAllChecked}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                全取消
              </button>
            </div>
          </div>

          {/* 6 的倍數分頁控制列 */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-500 dark:text-slate-400">
              共{' '}
              <strong className="font-mono-num text-orange-700 dark:text-orange-300">
                {visibleRecords.length}
              </strong>{' '}
              筆（點選待派車物料區塊任一處即可勾選／取消勾選
              {validCheckedRecords.length > 0
                ? ` · 目前已勾選 ${validCheckedRecords.length} 筆`
                : ''}
              ）
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span>每頁顯示</span>
                <select
                  aria-label="待送出物料每頁筆數"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="font-mono-num rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-800 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} 筆
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="上一頁"
                className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono-num min-w-[48px] text-center font-bold text-slate-700 dark:text-slate-200">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                aria-label="下一頁"
                className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* 待送出物料卡片列表（整卡可點擊自動勾選／取消勾選） */}
        {pagedRecords.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
            {statusTab === 'pending'
              ? '目前尚無待派送物料，可點擊右上方「登錄待送出物料」選取物料，待派車時再勾選並指定廠商與送出日期。'
              : statusTab === 'dispatched'
                ? `${selectedMonthLabel}尚無已派車的待送出物料紀錄`
                : `${selectedMonthLabel}找不到符合條件的待送出物料紀錄`}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {pagedRecords.map((rec) => {
              const ven = rec.vendorId ? vendorMap.get(rec.vendorId) : undefined;
              const region = getVendorRegionLabel(ven);
              const isPending = rec.status === 'pending';
              const isChecked = isPending && checkedIds.includes(rec.id);
              const summary = summarizeCargoItems(rec.items);
              const drvName = rec.dispatchedDriverId
                ? driverMap.get(rec.dispatchedDriverId)?.name
                : '';

              return (
                <div
                  key={rec.id}
                  role={isPending ? 'checkbox' : undefined}
                  aria-checked={isPending ? isChecked : undefined}
                  tabIndex={isPending ? 0 : undefined}
                  onClick={isPending ? () => toggleCheck(rec.id) : undefined}
                  onKeyDown={
                    isPending
                      ? (e) => {
                          if (e.key === ' ' || e.key === 'Enter') {
                            e.preventDefault();
                            toggleCheck(rec.id);
                          }
                        }
                      : undefined
                  }
                  className={`flex flex-col justify-between gap-2 rounded-xl border p-3 transition select-none ${
                    isChecked
                      ? 'border-orange-500 bg-orange-50/90 ring-2 ring-orange-400/35 dark:border-orange-400 dark:bg-orange-950/35 cursor-pointer'
                      : isPending
                        ? 'border-slate-200 bg-white hover:border-orange-300 hover:bg-orange-50/25 dark:border-slate-800 dark:bg-slate-900/75 dark:hover:border-orange-500/40 cursor-pointer'
                        : 'border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-950/15'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      {isPending ? (
                        <div className="flex min-w-0 flex-1 items-start gap-2 text-left">
                          {isChecked ? (
                            <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
                          ) : (
                            <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                              {rec.items.length === 1
                                ? rec.items[0].materialName
                                : `${rec.items[0]?.materialName || '待送出物料'} 等 ${rec.items.length} 項`}
                            </div>
                            {ven ? (
                              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                                <Building2 className="h-3 w-3 shrink-0" />
                                <span className="truncate">
                                  {ven.name}
                                  {region ? `（${region}）` : ''}
                                </span>
                              </div>
                            ) : (
                              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                {isChecked
                                  ? '已勾選・點擊「派車」帶入全部勾選物料'
                                  : '點擊區塊任意處即可勾選'}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                              {ven?.name || '已排程派車'}
                            </div>
                            {region && (
                              <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                                {region}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <span className="font-mono-num shrink-0 rounded-md bg-orange-100 px-1.5 py-0.5 text-[10px] font-extrabold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                        共 {summary.totalQty} 件
                      </span>
                    </div>

                    {/* 物料項目清單 */}
                    <div className="flex flex-wrap gap-1">
                      {rec.items.map((it) => (
                        <span
                          key={it.id}
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${getContainerBadgeClass(
                            it.containerType
                          )}`}
                        >
                          <span>{it.materialName}</span>
                          <span className="opacity-75">/{it.containerType}</span>
                          <span className="font-mono-num">×{it.containerQty}</span>
                        </span>
                      ))}
                    </div>

                    {rec.notes && (
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        備註：{rec.notes}
                      </p>
                    )}

                    {!isPending && rec.dispatchedDate && (
                      <div className="font-mono-num inline-flex items-center gap-1 rounded-md bg-emerald-100/90 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                        <Truck className="h-3 w-3" />
                        已排 {rec.dispatchedDate} {rec.dispatchedStartTime}-
                        {rec.dispatchedEndTime}
                        {drvName ? ` · ${drvName}` : ''}
                      </div>
                    )}
                  </div>

                  {/* 底部操作列（阻止冒泡避免觸發整卡勾選切換） */}
                  <div className="flex items-center justify-between gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                    <span className="font-mono-num text-[10px] text-slate-400">
                      {rec.createdAt}
                    </span>
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isPending && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDispatchFromCard(rec);
                          }}
                          title={
                            validCheckedRecords.length > 1
                              ? `自動帶入已勾選的 ${validCheckedRecords.length} 筆待送出物料安排派車`
                              : '以此物料安排派車'
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2 py-1 text-[11px] font-bold text-white transition hover:bg-blue-700 cursor-pointer"
                        >
                          <CalendarClock className="h-3 w-3" />
                          {validCheckedRecords.length > 1 && isChecked
                            ? `派車 (${validCheckedRecords.length}筆)`
                            : '派車'}
                        </button>
                      )}
                      {isPending && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(rec);
                          }}
                          aria-label="修改待送出物料"
                          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 transition hover:border-orange-400 hover:text-orange-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(rec);
                        }}
                        aria-label="刪除待送出物料"
                        className="rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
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
      </section>

      {/* 登錄／修改待送出物料 Dialog（僅選取待送出物料，不綁廠商） */}
      <dialog
        ref={modalRef}
        {...({ closedby: 'none' } as Record<string, string>)}
        aria-labelledby={modalTitleId}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-hidden rounded-2xl border border-orange-400/50 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-orange-500/45 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="h-1.5 w-full shrink-0 bg-orange-500" aria-hidden="true" />
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
              <Package className="h-5 w-5" />
            </span>
            <div>
              <h3 id={modalTitleId} className="text-base font-bold">
                {editingRecord ? '修改待送出物料' : '登錄待送出物料'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                只要先選取待送出物料即可登錄；待勾選派車時再選擇目的地廠商、送出日期與司機
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="關閉視窗"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSaveForm}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          {/* 選取待送出物料（可加入多筆） */}
          <div className="space-y-3 rounded-xl border border-orange-200/80 bg-orange-50/40 p-3.5 dark:border-orange-500/30 dark:bg-orange-950/20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-orange-900 dark:text-orange-200">
                選取待送出物料（可查詢點選「物料管理」或直接輸入，支援多筆）
              </span>
              <span className="font-mono-num rounded bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                已加入 {formItemsSummary.itemCount} 項 · 共{' '}
                {formItemsSummary.totalQty} 件
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={matKeyword}
                onChange={(e) => setMatKeyword(e.target.value)}
                placeholder="輸入關鍵字查詢「物料管理」自動帶入容器..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            {filteredMaterialsForModal.length > 0 && (
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto custom-scrollbar">
                {filteredMaterialsForModal.map((m) => {
                  const picked = draftMatId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handlePickMaterial(m)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                        picked
                          ? 'border-orange-600 bg-orange-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-orange-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <span>{m.name}</span>
                      <span className="text-[10px] opacity-75">
                        ({m.defaultContainerType})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={draftMatName}
                onChange={(e) => {
                  setDraftMatId('');
                  setDraftMatName(e.target.value);
                }}
                placeholder="物料名稱（點選上方或直接輸入）"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-orange-500 sm:col-span-5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <select
                aria-label="物料容器"
                value={draftContainerType}
                onChange={(e) => setDraftContainerType(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 outline-none focus:border-orange-500 sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {Array.from(
                  new Set([...containerTypes, draftContainerType])
                ).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                step={1}
                aria-label="容器數量"
                value={draftContainerQty}
                onChange={(e) => setDraftContainerQty(e.target.value)}
                className="font-mono-num rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 outline-none focus:border-orange-500 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleAddDraftItem}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-orange-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-orange-700 sm:col-span-2 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                加入
              </button>
            </div>

            {/* 已加入清單 */}
            {formItems.length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
                {formItems.map((it, idx) => (
                  <div
                    key={it.id}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-orange-200/70 bg-orange-50/40 px-2.5 py-1.5 text-xs dark:border-orange-500/25 dark:bg-orange-950/20"
                  >
                    <span className="font-mono-num rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-bold text-slate-900 dark:text-white">
                      {it.materialName}
                    </span>
                    <select
                      aria-label={`${it.materialName} 容器`}
                      value={it.containerType}
                      onChange={(e) =>
                        setFormItems((prev) =>
                          prev.map((x) =>
                            x.id === it.id
                              ? { ...x, containerType: e.target.value }
                              : x
                          )
                        )
                      }
                      className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {Array.from(
                        new Set([...containerTypes, it.containerType])
                      ).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      aria-label={`${it.materialName} 數量`}
                      value={it.containerQty}
                      onChange={(e) =>
                        setFormItems((prev) =>
                          prev.map((x) =>
                            x.id === it.id
                              ? {
                                  ...x,
                                  containerQty: Math.max(
                                    1,
                                    Math.floor(Number(e.target.value) || 1)
                                  ),
                                }
                              : x
                          )
                        )
                      }
                      className="font-mono-num w-16 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-center text-[11px] font-bold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormItems((prev) =>
                          prev.filter((x) => x.id !== it.id)
                        )
                      }
                      aria-label={`移除 ${it.materialName}`}
                      className="rounded p-1 text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 備註（選填） */}
          <div>
            <label
              htmlFor="po-notes"
              className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              備註（選填）
            </label>
            <input
              id="po-notes"
              type="text"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="例如：急件優先送出、需附檢驗單..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-orange-700 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              {editingRecord ? '儲存修改' : '確認登錄待送出物料'}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除待送出物料"
        description={
          deleteTarget
            ? `確定要刪除待送出物料「${deleteTarget.materialSummary}」嗎？`
            : ''
        }
        confirmLabel="確認刪除"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
