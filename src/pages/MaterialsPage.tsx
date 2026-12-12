import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Filter,
  Hash,
  Package,
  Plus,
  Save,
  Scale,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { formatClockString } from '../lib/dateUtils';
import { getContainerBadgeClass } from '../lib/cargoUtils';
import { computeContainerStockList } from '../lib/containerInventory';
import type {
  Material,
  MaterialContainerType,
  MaterialUnitType,
} from '../types/fleet';

const PAGE_SIZE_OPTIONS = [10, 20, 30, 40, 50, 100];

function getUnitLabel(unit: MaterialUnitType): string {
  return unit === 'KG' ? '重量 (KG)' : '個數 (PCS)';
}

function formatMaterialQty(qty: number, unit: MaterialUnitType): string {
  const num = Number(qty) || 0;
  if (unit === 'KG') {
    return `${num.toLocaleString(undefined, { maximumFractionDigits: 2 })} KG`;
  }
  return `${Math.round(num).toLocaleString()} PCS`;
}

export function MaterialsPage() {
  const materials = useFleetStore((s) => s.materials);
  const dispatches = useFleetStore((s) => s.dispatches);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const containerTypes = useFleetStore((s) => s.containerTypes);
  const containerQuantities = useFleetStore((s) => s.containerQuantities);
  const saveMaterial = useFleetStore((s) => s.saveMaterial);
  const deleteMaterial = useFleetStore((s) => s.deleteMaterial);
  const addContainerType = useFleetStore((s) => s.addContainerType);
  const renameContainerType = useFleetStore((s) => s.renameContainerType);
  const deleteContainerType = useFleetStore((s) => s.deleteContainerType);

  // 查詢、篩選與分頁狀態
  const [searchKeyword, setSearchKeyword] = useState('');
  const [filterUnit, setFilterUnit] = useState<'all' | MaterialUnitType>('all');
  const [filterContainer, setFilterContainer] = useState<
    'all' | MaterialContainerType
  >('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // 新增／修改 Dialog 狀態
  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formSpec, setFormSpec] = useState('');
  const [formContainer, setFormContainer] = useState<MaterialContainerType>(
    () => containerTypes[0] || '塑膠箱'
  );
  const [formUnitType, setFormUnitType] = useState<MaterialUnitType>('PCS');
  const [formQuantity, setFormQuantity] = useState('0');
  const [formNotes, setFormNotes] = useState('');

  // 管理物料容器 Dialog 狀態（新增、修改、刪除容器與容器數量，可疊加於物料表單上層）
  const containerModalRef = useRef<HTMLDialogElement>(null);
  const containerModalTitleId = useId();
  const [containerModalOpen, setContainerModalOpen] = useState(false);
  const [newContainerName, setNewContainerName] = useState('');
  const [newContainerQty, setNewContainerQty] = useState('0');
  const [editingContainerOld, setEditingContainerOld] = useState<string | null>(
    null
  );
  const [editingContainerDraft, setEditingContainerDraft] = useState('');
  const [editingContainerQtyDraft, setEditingContainerQtyDraft] = useState('0');

  // 刪除確認（物料主檔 / 物料容器）與容器使用中警示視窗
  const [deleteTarget, setDeleteTarget] = useState<Material | null>(null);
  const [containerDeleteConfirm, setContainerDeleteConfirm] = useState<
    string | null
  >(null);
  const containerAlertRef = useRef<HTMLDialogElement>(null);
  const containerAlertTitleId = useId();
  const [containerDeleteAlert, setContainerDeleteAlert] = useState<{
    containerName: string;
    reason: 'in_use' | 'last_one';
    usedMaterials: Material[];
  } | null>(null);

  useEffect(() => {
    const dialog = containerAlertRef.current;
    if (!dialog) return;
    if (containerDeleteAlert && !dialog.open) {
      dialog.showModal();
    } else if (!containerDeleteAlert && dialog.open) {
      dialog.close();
    }
  }, [containerDeleteAlert]);

  useEffect(() => {
    const dialog = containerAlertRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      setContainerDeleteAlert(null);
    };
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  useEffect(() => {
    const dialog = containerModalRef.current;
    if (!dialog) return;
    if (containerModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!containerModalOpen && dialog.open) {
      dialog.close();
    }
  }, [containerModalOpen]);

  useEffect(() => {
    const dialog = containerModalRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => e.preventDefault();
    const handleClose = () => {
      dialog.returnValue = '';
      setContainerModalOpen(false);
      setEditingContainerOld(null);
      setEditingContainerDraft('');
      setEditingContainerQtyDraft('0');
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // 各物料容器即時數量統計（自動與「派車排程」送出及「託外物料回廠」回廠同步計算）
  const containerStockList = useMemo(
    () =>
      computeContainerStockList(
        containerTypes,
        containerQuantities,
        dispatches,
        outsourcedReturns,
        materials
      ),
    [
      containerTypes,
      containerQuantities,
      dispatches,
      outsourcedReturns,
      materials,
    ]
  );

  const containerStockMap = useMemo(() => {
    const map = new Map<string, (typeof containerStockList)[number]>();
    for (const item of containerStockList) map.set(item.containerType, item);
    return map;
  }, [containerStockList]);

  // 下拉選單選項：含所有動態容器與目前編輯中舊容器（防遺漏）
  const formContainerOptions = useMemo(() => {
    const set = new Set<string>(containerTypes);
    if (formContainer) set.add(formContainer);
    return Array.from(set);
  }, [containerTypes, formContainer]);

  const handleAddContainer = async () => {
    const name = newContainerName.trim();
    const parsedQty = Math.max(0, Math.floor(Number(newContainerQty) || 0));
    const res = await addContainerType(name, parsedQty);
    if (!res.ok) {
      toast.error(res.error || '新增容器失敗');
      return;
    }
    setNewContainerName('');
    setNewContainerQty('0');
    if (modalOpen) {
      setFormContainer(name);
    }
    toast.success(`已新增物料容器「${name}」（基準數量 ${parsedQty}）`);
  };

  const handleSaveRenameContainer = async (oldName: string) => {
    const nextName = editingContainerDraft.trim();
    const parsedQty = Math.max(
      0,
      Math.floor(Number(editingContainerQtyDraft) || 0)
    );
    const res = await renameContainerType(oldName, nextName, parsedQty);
    if (!res.ok) {
      toast.error(res.error || '修改容器失敗');
      return;
    }
    if (formContainer === oldName) {
      setFormContainer(nextName);
    }
    if (filterContainer === oldName) {
      setFilterContainer(nextName);
    }
    setEditingContainerOld(null);
    setEditingContainerDraft('');
    setEditingContainerQtyDraft('0');
    toast.success(
      oldName === nextName
        ? `已更新物料容器「${nextName}」基準數量為 ${parsedQty}`
        : `已將物料容器「${oldName}」修改為「${nextName}」（基準數量 ${parsedQty}）`
    );
  };

  const handleRequestDeleteContainer = (name: string) => {
    const usedMaterials = materials.filter(
      (m) => m.defaultContainerType === name
    );
    if (usedMaterials.length > 0) {
      setContainerDeleteAlert({
        containerName: name,
        reason: 'in_use',
        usedMaterials,
      });
      return;
    }
    if (containerTypes.length <= 1) {
      setContainerDeleteAlert({
        containerName: name,
        reason: 'last_one',
        usedMaterials: [],
      });
      return;
    }
    setContainerDeleteConfirm(name);
  };

  const handleConfirmDeleteContainer = async () => {
    const name = containerDeleteConfirm;
    if (!name) return;
    setContainerDeleteConfirm(null);
    const res = await deleteContainerType(name);
    if (!res.ok) {
      toast.error(res.error || '刪除容器失敗');
      return;
    }
    const fallback = containerTypes.find((c) => c !== name) || '塑膠箱';
    if (formContainer === name) {
      setFormContainer(fallback);
    }
    if (filterContainer === name) {
      setFilterContainer('all');
    }
    if (editingContainerOld === name) {
      setEditingContainerOld(null);
      setEditingContainerDraft('');
    }
    toast.success(`已刪除物料容器「${name}」`);
  };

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

  // 篩選後資料
  const filteredMaterials = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return materials.filter((m) => {
      if (filterUnit !== 'all' && m.unitType !== filterUnit) return false;
      if (
        filterContainer !== 'all' &&
        m.defaultContainerType !== filterContainer
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        m.code || '',
        m.name,
        m.spec || '',
        m.defaultContainerType,
        m.unitType,
        getUnitLabel(m.unitType),
        m.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [materials, searchKeyword, filterUnit, filterContainer]);

  // 上方統計數據（依篩選結果與全體呈現）
  const stats = useMemo(() => {
    let pcsItems = 0;
    let pcsTotal = 0;
    let kgItems = 0;
    let kgTotal = 0;
    const containerCounts: Record<string, number> = {};
    for (const c of containerTypes) {
      containerCounts[c] = 0;
    }

    for (const m of filteredMaterials) {
      const qty = Number(m.quantity) || 0;
      if (m.unitType === 'KG') {
        kgItems++;
        kgTotal += qty;
      } else {
        pcsItems++;
        pcsTotal += qty;
      }
      const cKey = m.defaultContainerType || '其他';
      containerCounts[cKey] = (containerCounts[cKey] || 0) + 1;
    }

    return {
      totalItems: filteredMaterials.length,
      allItems: materials.length,
      pcsItems,
      pcsTotal,
      kgItems,
      kgTotal,
      containerCounts,
    };
  }, [filteredMaterials, materials.length, containerTypes]);

  // 分頁計算
  const totalPages = Math.max(
    1,
    Math.ceil(filteredMaterials.length / pageSize)
  );
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const pagedMaterials = filteredMaterials.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const openCreateModal = () => {
    setEditingId(null);
    setFormCode('');
    setFormName('');
    setFormSpec('');
    setFormContainer(containerTypes[0] || '塑膠箱');
    setFormUnitType('PCS');
    setFormQuantity('0');
    setFormNotes('');
    setModalOpen(true);
  };

  const openEditModal = (m: Material) => {
    setEditingId(m.id);
    setFormCode(m.code || '');
    setFormName(m.name);
    setFormSpec(m.spec || '');
    setFormContainer(m.defaultContainerType || '塑膠箱');
    setFormUnitType(m.unitType || 'PCS');
    setFormQuantity(String(m.quantity ?? 0));
    setFormNotes(m.notes || '');
    setModalOpen(true);
  };

  const closeModal = () => {
    modalRef.current?.close('');
    setModalOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formName.trim();
    if (!trimmedName) {
      toast.error('請輸入物料名稱');
      return;
    }

    const qtyNum = Number(formQuantity);
    if (!Number.isFinite(qtyNum) || qtyNum < 0) {
      toast.error('物料數量須為大於等於 0 的有效數值');
      return;
    }

    const normalizedQty =
      formUnitType === 'PCS'
        ? Math.round(qtyNum)
        : Math.round(qtyNum * 100) / 100;

    const payload: Material = {
      id: editingId || `MAT-${Date.now()}`,
      name: trimmedName,
      defaultContainerType: formContainer,
      unitType: formUnitType,
      quantity: normalizedQty,
      updatedAt: formatClockString(new Date()),
      ...(formCode.trim() ? { code: formCode.trim() } : {}),
      ...(formSpec.trim() ? { spec: formSpec.trim() } : {}),
      ...(formNotes.trim() ? { notes: formNotes.trim() } : {}),
    };

    await saveMaterial(payload);
    toast.success(
      editingId
        ? `已更新物料「${trimmedName}」`
        : `已新增物料「${trimmedName}」`
    );
    closeModal();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteMaterial(deleteTarget.id);
    toast.success(`已刪除物料「${deleteTarget.name}」`);
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-5">
      {/* 1. 上方統計摘要列 */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
          <div
            className="absolute inset-x-0 top-0 h-1 bg-lime-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-lime-700 uppercase dark:text-lime-400">
                TOTAL ITEMS
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                物料總品項數
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime-500/30 bg-lime-500/10 text-lime-700 dark:text-lime-400">
              <Boxes className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold text-slate-900 dark:text-white">
              {stats.totalItems}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              / {stats.allItems} 項
            </span>
          </div>
        </div>

        <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
          <div
            className="absolute inset-x-0 top-0 h-1 bg-sky-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-sky-700 uppercase dark:text-sky-400">
                COUNT · PCS
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                個數 (PCS) 累計
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Hash className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {Math.round(stats.pcsTotal).toLocaleString()}
            </span>
            <span className="font-mono-num text-xs font-bold text-sky-600 dark:text-sky-400">
              PCS
            </span>
            <span className="ml-auto text-[11px] font-semibold text-slate-400">
              {stats.pcsItems} 項
            </span>
          </div>
        </div>

        <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
          <div
            className="absolute inset-x-0 top-0 h-1 bg-violet-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-violet-700 uppercase dark:text-violet-400">
                WEIGHT · KG
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                重量 (KG) 累計
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-500/25 bg-violet-500/10 text-violet-600 dark:text-violet-400">
              <Scale className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {stats.kgTotal.toLocaleString(undefined, {
                maximumFractionDigits: 2,
              })}
            </span>
            <span className="font-mono-num text-xs font-bold text-violet-600 dark:text-violet-400">
              KG
            </span>
            <span className="ml-auto text-[11px] font-semibold text-slate-400">
              {stats.kgItems} 項
            </span>
          </div>
        </div>

        <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
          <div
            className="absolute inset-x-0 top-0 h-1 bg-amber-500"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between">
            <div>
              <span className="font-mono-num block text-[10px] font-bold tracking-widest text-amber-700 uppercase dark:text-amber-400">
                CONTAINERS · LIVE SYNC
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                容器即時庫存（點擊管理）
              </span>
            </div>
            <button
              type="button"
              onClick={() => setContainerModalOpen(true)}
              aria-label="開啟管理物料容器視窗"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-600 transition hover:bg-amber-500 hover:text-white dark:text-amber-400 cursor-pointer"
            >
              <Package className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-bold">
            {containerTypes.map((c) => {
              const stock = containerStockMap.get(c);
              const inPlant = stock?.inPlantQty ?? 0;
              const baseQty = stock?.baseQty ?? 0;
              const outQty = stock?.outboundQty ?? 0;
              const retQty = stock?.returnQty ?? 0;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setContainerModalOpen(true)}
                  title={`${c}｜基準總數 ${baseQty} － 派車送出 ${outQty} ＋ 回廠收回 ${retQty} ＝ 目前廠內 ${inPlant}（點擊調整基準數量）`}
                  className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 transition hover:brightness-95 cursor-pointer ${
                    inPlant < 0
                      ? 'border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-500/50 dark:bg-rose-500/20 dark:text-rose-300'
                      : getContainerBadgeClass(c)
                  }`}
                >
                  <span className="font-sans">{c}</span>
                  <span>{inPlant}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. 查詢、篩選與新增工具列 */}
      <section className="occ-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchKeyword}
                onChange={(e) => {
                  setSearchKeyword(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="查詢料號、物料名稱、規格或備註..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 outline-none transition focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Filter className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <select
                aria-label="計量方式篩選"
                value={filterUnit}
                onChange={(e) => {
                  setFilterUnit(e.target.value as 'all' | MaterialUnitType);
                  setCurrentPage(1);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-lime-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
              >
                <option value="all">全部計量方式</option>
                <option value="PCS">個數 (PCS)</option>
                <option value="KG">重量 (KG)</option>
              </select>

              <select
                aria-label="預設容器篩選"
                value={filterContainer}
                onChange={(e) => {
                  setFilterContainer(
                    e.target.value as 'all' | MaterialContainerType
                  );
                  setCurrentPage(1);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-lime-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
              >
                <option value="all">全部容器</option>
                {containerTypes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setContainerModalOpen(true)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-bold text-amber-800 shadow-2xs transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 cursor-pointer"
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              管理物料容器
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-lime-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-lime-500/25 transition hover:bg-lime-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              新增物料
            </button>
          </div>
        </div>

        {/* 分頁控制列（10 的倍數下拉選單） */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3.5 text-xs dark:border-slate-800">
          <span className="font-semibold text-slate-600 dark:text-slate-300">
            篩選結果共{' '}
            <strong className="font-mono-num text-sm text-lime-700 dark:text-lime-400">
              {filteredMaterials.length}
            </strong>{' '}
            筆物料資料
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <span>每頁顯示</span>
              <select
                aria-label="物料清單每頁筆數"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 outline-none focus:border-lime-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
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
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono-num min-w-[52px] text-center font-bold text-slate-700 dark:text-slate-200">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              aria-label="下一頁"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 3. 物料清單表格 */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div
          tabIndex={0}
          role="region"
          aria-label="物料管理清單"
          className="fleet-table-wrapper"
        >
          <table className="fleet-table fleet-table-responsive text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                <th className="px-4 py-3 whitespace-nowrap">操作</th>
                <th className="w-14 px-3 py-3 text-center">序號</th>
                <th className="px-4 py-3 whitespace-nowrap">料號</th>
                <th className="px-4 py-3 whitespace-nowrap">物料名稱</th>
                <th className="px-4 py-3 whitespace-nowrap">規格／說明</th>
                <th className="px-4 py-3 whitespace-nowrap">預設物料容器</th>
                <th className="px-4 py-3 whitespace-nowrap">計量方式</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">數量</th>
                <th className="px-4 py-3">備註</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedMaterials.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    data-no-label="true"
                    className="py-14 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {materials.length === 0
                      ? '尚無物料資料，請點擊右上方「新增物料」建立物料主檔'
                      : '找不到符合查詢條件的物料資料'}
                  </td>
                </tr>
              ) : (
                pagedMaterials.map((m, idx) => (
                  <tr
                    key={m.id}
                    className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td data-label="操作" className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5 sm:justify-start">
                        <button
                          type="button"
                          onClick={() => openEditModal(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-lime-300 bg-lime-50 px-2.5 py-1.5 text-xs font-bold text-lime-800 transition hover:bg-lime-600 hover:text-white dark:border-lime-500/35 dark:bg-lime-500/15 dark:text-lime-300 dark:hover:bg-lime-600 dark:hover:text-white cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          修改
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          刪除
                        </button>
                      </div>
                    </td>

                    <td
                      data-label="序號"
                      className="font-mono-num px-3 py-3 text-center text-xs font-semibold text-slate-400"
                    >
                      {(safePage - 1) * pageSize + idx + 1}
                    </td>

                    <td
                      data-label="料號"
                      className="font-mono-num px-4 py-3 text-xs font-bold whitespace-nowrap text-slate-600 dark:text-slate-300"
                    >
                      {m.code || '-'}
                    </td>

                    <td
                      data-label="物料名稱"
                      className="px-4 py-3 font-bold whitespace-nowrap text-slate-900 dark:text-white"
                    >
                      {m.name}
                    </td>

                    <td
                      data-label="規格／說明"
                      className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300"
                    >
                      {m.spec || '-'}
                    </td>

                    <td
                      data-label="預設物料容器"
                      className="px-4 py-3 whitespace-nowrap"
                    >
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-bold ${getContainerBadgeClass(
                          m.defaultContainerType
                        )}`}
                      >
                        <Package className="h-3 w-3" aria-hidden="true" />
                        {m.defaultContainerType}
                      </span>
                    </td>

                    <td
                      data-label="計量方式"
                      className="px-4 py-3 whitespace-nowrap"
                    >
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold ${
                          m.unitType === 'KG'
                            ? 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                            : 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {m.unitType === 'KG' ? (
                          <Scale className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Hash className="h-3 w-3" aria-hidden="true" />
                        )}
                        {getUnitLabel(m.unitType)}
                      </span>
                    </td>

                    <td
                      data-label="數量"
                      className="font-mono-num px-4 py-3 text-right font-bold whitespace-nowrap text-slate-900 dark:text-lime-300"
                    >
                      {formatMaterialQty(m.quantity, m.unitType)}
                    </td>

                    <td
                      data-label="備註"
                      className="max-w-[220px] px-4 py-3 text-xs text-slate-500 dark:text-slate-400"
                    >
                      {m.notes || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 新增／修改物料 Dialog（鎖定誤觸外層關閉） */}
      <dialog
        ref={modalRef}
        {...({ closedby: 'none' } as Record<string, string>)}
        aria-labelledby={modalTitleId}
        className="m-auto w-[calc(100%-1.5rem)] max-w-xl max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div
          className="h-1.5 w-full shrink-0 bg-lime-600"
          aria-hidden="true"
        />
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime-500/30 bg-lime-500/10 text-lime-700 dark:text-lime-400">
              <Boxes className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 id={modalTitleId} className="text-base font-bold">
                {editingId ? '修改物料資料' : '新增物料資料'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                維護物料名稱、預設容器與計量方式（個數 PCS / 重量 KG），將自動連動託外物料回廠
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="關閉物料視窗"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="mat-code"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                料號（選填）
              </label>
              <input
                id="mat-code"
                type="text"
                placeholder="例如：M-1001"
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="mat-container"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  預設物料容器 <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setContainerModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 cursor-pointer"
                >
                  <Settings2 className="h-3 w-3" aria-hidden="true" />
                  新增／管理容器
                </button>
              </div>
              <select
                id="mat-container"
                value={formContainer}
                onChange={(e) =>
                  setFormContainer(e.target.value as MaterialContainerType)
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {formContainerOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="mat-name"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                物料名稱 <span className="text-rose-500">*</span>
              </label>
              <input
                id="mat-name"
                type="text"
                required
                placeholder="例如：CNC 鋁合金外殼、不鏽鋼精密軸心"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="mat-spec"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                規格／材質說明（選填）
              </label>
              <input
                id="mat-spec"
                type="text"
                placeholder="例如：6061-T6 陽極處理、SUS304 Ø12mm"
                value={formSpec}
                onChange={(e) => setFormSpec(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="mat-unit-type"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                計量方式 <span className="text-rose-500">*</span>
              </label>
              <select
                id="mat-unit-type"
                value={formUnitType}
                onChange={(e) =>
                  setFormUnitType(e.target.value as MaterialUnitType)
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="PCS">個數 (PCS)</option>
                <option value="KG">重量 (KG)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="mat-qty"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                數量（{formUnitType}） <span className="text-rose-500">*</span>
              </label>
              <input
                id="mat-qty"
                type="number"
                min={0}
                step={formUnitType === 'KG' ? 'any' : '1'}
                required
                value={formQuantity}
                onChange={(e) => setFormQuantity(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="mat-notes"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                備註（選填）
              </label>
              <input
                id="mat-notes"
                type="text"
                placeholder="裝箱注意事項、存放區域等..."
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-lime-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-lime-700 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {editingId ? '儲存修改' : '確認新增'}
            </button>
          </div>
        </form>
      </dialog>

      {/* 管理物料容器 Dialog（可新增、修改、刪除物料容器與容器數量，自動同步派車排程送出與託外物料回廠） */}
      <dialog
        ref={containerModalRef}
        {...({ closedby: 'none' } as Record<string, string>)}
        aria-labelledby={containerModalTitleId}
        className="m-auto w-[calc(100%-1.5rem)] max-w-2xl max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-amber-400/60 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-amber-500/45 dark:bg-slate-900 dark:text-slate-100"
      >
        <div
          className="h-1.5 w-full shrink-0 bg-amber-500"
          aria-hidden="true"
        />
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400">
              <Settings2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 id={containerModalTitleId} className="text-base font-bold">
                管理物料容器與即時數量
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                目前容器數量 ＝ 基準數量 － 派車排程送出 ＋ 託外／順道回廠（全站即時自動計算同步）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => containerModalRef.current?.close('')}
            aria-label="關閉管理物料容器視窗"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar">
          {/* 新增容器與基準數量輸入列 */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newContainerName}
              onChange={(e) => setNewContainerName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleAddContainer();
                }
              }}
              placeholder="輸入新容器名稱（例如：棧板、木箱、太空包）..."
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <span className="shrink-0">容器數量</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={newContainerQty}
                  onChange={(e) => setNewContainerQty(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddContainer();
                    }
                  }}
                  aria-label="新容器基準數量"
                  className="font-mono-num w-20 bg-transparent text-right text-sm font-extrabold text-slate-900 outline-none dark:text-white"
                />
              </label>
              <button
                type="button"
                onClick={() => void handleAddContainer()}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                新增容器
              </button>
            </div>
          </div>

          {/* 既有物料容器清單與即時數量同步明細 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
              <span>現有物料容器與即時庫存同步</span>
              <span className="font-mono-num text-slate-400">
                共 {containerTypes.length} 種
              </span>
            </div>

            <div className="space-y-2.5">
              {containerTypes.map((c, idx) => {
                const isEditingThis = editingContainerOld === c;
                const stock = containerStockMap.get(c);
                const usedCount = stock?.usedMaterialCount ?? 0;
                const baseQty = stock?.baseQty ?? 0;
                const outQty = stock?.outboundQty ?? 0;
                const retQty = stock?.returnQty ?? 0;
                const pendingRetQty = stock?.pendingReturnQty ?? 0;
                const inPlantQty = stock?.inPlantQty ?? 0;

                const previewBase = Math.max(
                  0,
                  Math.floor(Number(editingContainerQtyDraft) || 0)
                );
                const previewInPlant = previewBase - outQty + retQty;

                return (
                  <div
                    key={c}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/75 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <span className="font-mono-num inline-flex h-5 w-6 shrink-0 items-center justify-center rounded bg-slate-200/80 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {isEditingThis ? (
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                            <input
                              type="text"
                              autoFocus
                              value={editingContainerDraft}
                              onChange={(e) =>
                                setEditingContainerDraft(e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveRenameContainer(c);
                                } else if (e.key === 'Escape') {
                                  setEditingContainerOld(null);
                                  setEditingContainerDraft('');
                                  setEditingContainerQtyDraft('0');
                                }
                              }}
                              aria-label="修改容器名稱"
                              className="min-w-[110px] flex-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-amber-500/20 dark:border-amber-500/60 dark:bg-slate-900 dark:text-white"
                            />
                            <label className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 dark:border-amber-500/60 dark:bg-slate-900 dark:text-slate-300">
                              <span>基準數量</span>
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={editingContainerQtyDraft}
                                onChange={(e) =>
                                  setEditingContainerQtyDraft(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSaveRenameContainer(c);
                                  }
                                }}
                                aria-label="修改容器基準數量"
                                className="font-mono-num w-16 bg-transparent text-right text-xs font-extrabold text-amber-700 outline-none dark:text-amber-300"
                              />
                            </label>
                          </div>
                        ) : (
                          <>
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-bold ${getContainerBadgeClass(
                                c
                              )}`}
                            >
                              <Package className="h-3 w-3" aria-hidden="true" />
                              {c}
                            </span>
                            <span
                              className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-extrabold ${
                                inPlantQty < 0
                                  ? 'border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-500/50 dark:bg-rose-500/20 dark:text-rose-300'
                                  : 'border-emerald-400/60 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                              }`}
                            >
                              目前數量：{inPlantQty}
                            </span>
                            <span className="font-mono-num text-[11px] text-slate-400">
                              ({usedCount} 項物料使用)
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {isEditingThis ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleSaveRenameContainer(c)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-emerald-700 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              儲存
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingContainerOld(null);
                                setEditingContainerDraft('');
                                setEditingContainerQtyDraft('0');
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingContainerOld(c);
                                setEditingContainerDraft(c);
                                setEditingContainerQtyDraft(String(baseQty));
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:border-amber-400 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" aria-hidden="true" />
                              修改
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDeleteContainer(c)}
                              title={
                                usedCount > 0
                                  ? `此容器目前有 ${usedCount} 項物料使用，無法刪除（點擊查看詳情）`
                                  : containerTypes.length <= 1
                                    ? '至少需保留 1 種物料容器'
                                    : `刪除容器「${c}」`
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                                usedCount > 0
                                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-500 hover:text-white dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500 dark:hover:text-slate-950'
                                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white'
                              }`}
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              刪除
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* 即時計算同步公式條：基準總數 - 派車送出 + 回廠收回 = 目前廠內可用 */}
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2 text-[11px] font-semibold dark:border-slate-800/80">
                      <span className="font-mono-num rounded-md bg-slate-200/70 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        基準總數：{isEditingThis ? previewBase : baseQty}
                      </span>
                      <span className="font-mono-num rounded-md bg-orange-100/90 px-2 py-0.5 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                        派車送出：-{outQty}
                      </span>
                      <span className="font-mono-num rounded-md bg-pink-100/90 px-2 py-0.5 text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                        回廠收回：+{retQty}
                      </span>
                      <span
                        className={`font-mono-num rounded-md px-2 py-0.5 font-bold ${
                          (isEditingThis ? previewInPlant : inPlantQty) < 0
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300'
                            : 'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                        }`}
                      >
                        ＝ 目前廠內：{isEditingThis ? previewInPlant : inPlantQty}
                      </span>
                      {pendingRetQty > 0 && (
                        <span className="font-mono-num rounded-md border border-amber-300/80 bg-amber-50 px-2 py-0.5 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                          待派車回廠：{pendingRetQty}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 justify-end border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => containerModalRef.current?.close('')}
            className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white cursor-pointer"
          >
            完成
          </button>
        </div>
      </dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除物料資料"
        description={
          deleteTarget
            ? `確定要刪除物料「${deleteTarget.name}」嗎？刪除後將無法復原。`
            : ''
        }
        confirmLabel="確認刪除"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* 確認刪除物料容器 Dialog（可疊加於「管理物料容器」視窗上方） */}
      <ConfirmDialog
        open={Boolean(containerDeleteConfirm)}
        title="確認刪除物料容器"
        description={
          containerDeleteConfirm
            ? `確定要刪除物料容器「${containerDeleteConfirm}」嗎？刪除後將自全系統容器選單移除，且無法復原。`
            : ''
        }
        confirmLabel="確認刪除"
        onConfirm={() => void handleConfirmDeleteContainer()}
        onCancel={() => setContainerDeleteConfirm(null)}
      />

      {/* 容器使用中／無法刪除 警示視窗 */}
      <dialog
        ref={containerAlertRef}
        aria-labelledby={containerAlertTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-2xl border border-amber-500/50 bg-white p-0 text-slate-900 shadow-2xl dark:border-amber-500/50 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div className="h-1.5 w-full bg-amber-500" aria-hidden="true" />
        <div className="flex items-start gap-3.5 border-b border-slate-200 p-5 dark:border-slate-800">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="font-mono-num text-[10px] font-bold tracking-widest text-amber-600 uppercase dark:text-amber-400">
              CONTAINER IN USE WARNING
            </span>
            <h3
              id={containerAlertTitleId}
              className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white"
            >
              {containerDeleteAlert?.reason === 'last_one'
                ? '無法刪除最後一種物料容器'
                : `無法刪除物料容器「${containerDeleteAlert?.containerName || ''}」`}
            </h3>
            {containerDeleteAlert?.reason === 'last_one' ? (
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                系統至少需保留 1 種物料容器供表單選取，無法刪除目前最後僅存的容器種類。
              </p>
            ) : (
              <>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  目前仍有{' '}
                  <strong className="font-mono-num text-rose-600 dark:text-rose-400">
                    {containerDeleteAlert?.usedMaterials.length || 0}
                  </strong>{' '}
                  項物料正在使用此容器，無法刪除。請先將下列物料的「預設物料容器」改為其他容器後再行刪除：
                </p>
                {containerDeleteAlert &&
                  containerDeleteAlert.usedMaterials.length > 0 && (
                    <ul className="mt-2.5 max-h-36 space-y-1 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs font-semibold text-amber-950 custom-scrollbar dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-100">
                      {containerDeleteAlert.usedMaterials
                        .slice(0, 8)
                        .map((mat) => (
                          <li
                            key={mat.id}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate">• {mat.name}</span>
                            {mat.code && (
                              <span className="font-mono-num shrink-0 text-[10px] opacity-75">
                                {mat.code}
                              </span>
                            )}
                          </li>
                        ))}
                      {containerDeleteAlert.usedMaterials.length > 8 && (
                        <li className="pt-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                          …以及其他{' '}
                          {containerDeleteAlert.usedMaterials.length - 8} 項物料
                        </li>
                      )}
                    </ul>
                  )}
              </>
            )}
          </div>
        </div>
        <div className="flex justify-end bg-slate-50 px-5 py-3.5 dark:bg-[#070e1c]">
          <button
            type="button"
            onClick={() => containerAlertRef.current?.close('')}
            className="rounded-xl bg-amber-600 px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-700 cursor-pointer"
          >
            我知道了
          </button>
        </div>
      </dialog>
    </div>
  );
}
