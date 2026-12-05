import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Boxes,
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
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { formatClockString } from '../lib/dateUtils';
import type {
  Material,
  MaterialContainerType,
  MaterialUnitType,
} from '../types/fleet';

const CONTAINER_OPTIONS: MaterialContainerType[] = [
  '鐵桶',
  '塑膠箱',
  '紙箱',
  '折疊籠',
];
const PAGE_SIZE_OPTIONS = [10, 20, 30, 40, 50, 100];

function getContainerBadgeClass(type: MaterialContainerType): string {
  if (type === '鐵桶') {
    return 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300';
  }
  if (type === '塑膠箱') {
    return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  if (type === '折疊籠') {
    return 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300';
  }
  return 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300';
}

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
  const saveMaterial = useFleetStore((s) => s.saveMaterial);
  const deleteMaterial = useFleetStore((s) => s.deleteMaterial);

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
  const [formContainer, setFormContainer] =
    useState<MaterialContainerType>('塑膠箱');
  const [formUnitType, setFormUnitType] = useState<MaterialUnitType>('PCS');
  const [formQuantity, setFormQuantity] = useState('0');
  const [formNotes, setFormNotes] = useState('');

  // 刪除確認
  const [deleteTarget, setDeleteTarget] = useState<Material | null>(null);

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
    const containerCounts: Record<MaterialContainerType, number> = {
      鐵桶: 0,
      塑膠箱: 0,
      紙箱: 0,
      折疊籠: 0,
    };

    for (const m of filteredMaterials) {
      const qty = Number(m.quantity) || 0;
      if (m.unitType === 'KG') {
        kgItems++;
        kgTotal += qty;
      } else {
        pcsItems++;
        pcsTotal += qty;
      }
      if (m.defaultContainerType in containerCounts) {
        containerCounts[m.defaultContainerType]++;
      }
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
  }, [filteredMaterials, materials.length]);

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
    setFormContainer('塑膠箱');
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
                CONTAINERS
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                預設容器分布
              </span>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Package className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-bold">
            {CONTAINER_OPTIONS.map((c) => (
              <span
                key={c}
                className={`font-mono-num rounded-lg border px-2 py-0.5 ${getContainerBadgeClass(
                  c
                )}`}
              >
                {c} {stats.containerCounts[c]}
              </span>
            ))}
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
                {CONTAINER_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-lime-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-lime-500/25 transition hover:bg-lime-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            新增物料
          </button>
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
              <label
                htmlFor="mat-container"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                預設物料容器 <span className="text-rose-500">*</span>
              </label>
              <select
                id="mat-container"
                value={formContainer}
                onChange={(e) =>
                  setFormContainer(e.target.value as MaterialContainerType)
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-lime-500 focus:ring-2 focus:ring-lime-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {CONTAINER_OPTIONS.map((c) => (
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
    </div>
  );
}
