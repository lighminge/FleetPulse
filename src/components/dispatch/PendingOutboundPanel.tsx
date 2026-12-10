import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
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

interface PendingOutboundPanelProps {
  checkedIds: string[];
  onChangeCheckedIds: (nextIds: string[]) => void;
  onDispatchSelected: (records: PendingOutbound[]) => void;
}

export function PendingOutboundPanel({
  checkedIds,
  onChangeCheckedIds,
  onDispatchSelected,
}: PendingOutboundPanelProps) {
  const pendingOutbounds = useFleetStore((s) => s.pendingOutbounds);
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
  const [deleteTarget, setDeleteTarget] = useState<PendingOutbound | null>(
    null
  );

  // 登錄／修改待送出物料 Dialog
  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PendingOutbound | null>(
    null
  );
  const [vendorKeyword, setVendorKeyword] = useState('');
  const [formVendorId, setFormVendorId] = useState('');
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

  const counts = useMemo(() => {
    let pending = 0;
    let dispatched = 0;
    for (const r of pendingOutbounds) {
      if (r.status === 'dispatched') dispatched++;
      else pending++;
    }
    return { pending, dispatched, total: pendingOutbounds.length };
  }, [pendingOutbounds]);

  const visibleRecords = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return pendingOutbounds.filter((r) => {
      if (statusTab !== 'all' && r.status !== statusTab) return false;
      if (!q) return true;
      const ven = vendorMap.get(r.vendorId);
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
  }, [pendingOutbounds, statusTab, searchKeyword, vendorMap]);

  const validCheckedRecords = useMemo(() => {
    const idSet = new Set(checkedIds);
    return pendingOutbounds.filter(
      (r) => r.status === 'pending' && idSet.has(r.id)
    );
  }, [pendingOutbounds, checkedIds]);

  const filteredVendorsForModal = useMemo(() => {
    const q = vendorKeyword.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter((v) =>
      [v.name, v.city || '', v.district || '', v.nature || '', v.contact || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [vendors, vendorKeyword]);

  const filteredMaterialsForModal = useMemo(() => {
    const q = matKeyword.trim().toLowerCase();
    if (!q) return materials.slice(0, 12);
    return materials
      .filter((m) =>
        [m.code || '', m.name, m.spec || '', m.defaultContainerType]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 16);
  }, [materials, matKeyword]);

  const formItemsSummary = useMemo(
    () => summarizeCargoItems(formItems),
    [formItems]
  );

  const openCreateModal = () => {
    if (vendors.length === 0) {
      toast.error('請先至「廠商管理」新增廠商資料！');
      return;
    }
    setEditingRecord(null);
    setVendorKeyword('');
    setFormVendorId(vendors[0]?.id || '');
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
    setVendorKeyword('');
    setFormVendorId(rec.vendorId);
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
    if (!formVendorId) {
      toast.error('請選擇目的地廠商');
      return;
    }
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
      toast.error('請至少加入一筆待送出物料');
      return;
    }

    const payload: PendingOutbound = {
      id: editingRecord?.id || `PO-${Date.now()}`,
      vendorId: formVendorId,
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
        : `已登錄待送出物料（共 ${finalItems.length} 項），可勾選直接安排派車`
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
    const vendorIds = new Set(validCheckedRecords.map((r) => r.vendorId));
    if (vendorIds.size > 1) {
      toast.error(
        '勾選的待送出物料包含不同廠商，請先勾選同一目的地廠商的物料合併派車！'
      );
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
                  已派車 {counts.dispatched} 筆
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                可先登錄需送往廠商的物料，派車時勾選要送出的物料後，點選「以勾選物料安排派車」再選擇日期、時段與司機即可快速完成排程。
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
              以勾選物料安排派車
              {validCheckedRecords.length > 0 && (
                <span className="font-mono-num rounded bg-white/25 px-1.5 py-px text-[10px]">
                  {validCheckedRecords.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* 篩選與搜尋列 */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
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
                onClick={() => setStatusTab(tab.key)}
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

          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="搜尋廠商或待送出物料名稱..."
              className="w-full rounded-xl border border-slate-300 bg-white py-1.5 pr-8 pl-8 text-xs text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            {searchKeyword && (
              <button
                type="button"
                onClick={() => setSearchKeyword('')}
                aria-label="清除搜尋"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 待送出物料卡片列表 */}
        {visibleRecords.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
            {statusTab === 'pending'
              ? '目前尚無待派送物料，可點擊右上方「登錄待送出物料」預先登記，待派車時再勾選排程。'
              : '找不到符合條件的待送出物料紀錄'}
          </div>
        ) : (
          <div className="mt-3 grid max-h-64 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 custom-scrollbar">
            {visibleRecords.map((rec) => {
              const ven = vendorMap.get(rec.vendorId);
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
                  className={`flex flex-col justify-between gap-2 rounded-xl border p-3 transition ${
                    isChecked
                      ? 'border-orange-500 bg-orange-50/90 ring-2 ring-orange-400/35 dark:border-orange-400 dark:bg-orange-950/35'
                      : isPending
                        ? 'border-slate-200 bg-white hover:border-orange-300 dark:border-slate-800 dark:bg-slate-900/75'
                        : 'border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-950/15'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      {isPending ? (
                        <button
                          type="button"
                          onClick={() => toggleCheck(rec.id)}
                          className="flex min-w-0 flex-1 items-start gap-2 text-left cursor-pointer"
                        >
                          {isChecked ? (
                            <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
                          ) : (
                            <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                              {ven?.name || '未知廠商'}
                            </div>
                            {region && (
                              <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                                {region}
                              </div>
                            )}
                          </div>
                        </button>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                              {ven?.name || '未知廠商'}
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

                  {/* 底部操作列 */}
                  <div className="flex items-center justify-between gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                    <span className="font-mono-num text-[10px] text-slate-400">
                      {rec.createdAt}
                    </span>
                    <div className="flex items-center gap-1">
                      {isPending && (
                        <button
                          type="button"
                          onClick={() => onDispatchSelected([rec])}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2 py-1 text-[11px] font-bold text-white transition hover:bg-blue-700 cursor-pointer"
                        >
                          <CalendarClock className="h-3 w-3" />
                          直接派車
                        </button>
                      )}
                      {isPending && (
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          aria-label="修改待送出物料"
                          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 transition hover:border-orange-400 hover:text-orange-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(rec)}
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

      {/* 登錄／修改待送出物料 Dialog */}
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
                先登錄預計送往廠商的物料明細，稍後於派車排程勾選即可快速產生派車單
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
          {/* 1. 選擇目的地廠商 */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="po-vendor-select"
                className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-white"
              >
                <Building2 className="h-3.5 w-3.5 text-orange-600" />
                步驟 1：選擇目的地廠商 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={vendorKeyword}
                onChange={(e) => setVendorKeyword(e.target.value)}
                placeholder="關鍵字快篩廠商..."
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <select
              id="po-vendor-select"
              required
              value={formVendorId}
              onChange={(e) => setFormVendorId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {filteredVendorsForModal.map((v) => {
                const reg = getVendorRegionLabel(v);
                return (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {reg ? `（${reg}）` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* 2. 多筆待送出物料登錄 */}
          <div className="space-y-3 rounded-xl border border-orange-200/80 bg-orange-50/40 p-3.5 dark:border-orange-500/30 dark:bg-orange-950/20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-orange-900 dark:text-orange-200">
                步驟 2：選取或輸入要送出的物料（可加入多筆）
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
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto custom-scrollbar">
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

          {/* 3. 備註 */}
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
            ? `確定要刪除「${vendorMap.get(deleteTarget.vendorId)?.name || '未知廠商'}」的待送出物料（${deleteTarget.materialSummary}）嗎？`
            : ''
        }
        confirmLabel="確認刪除"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
