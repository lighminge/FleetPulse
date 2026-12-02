import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Edit3,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { Vendor } from '../types/fleet';

const EMPTY_VENDOR: Omit<Vendor, 'id'> = {
  name: '',
  taxId: '',
  nature: '',
  owner: '',
  contact: '',
  fax: '',
  phone1: '',
  phone2: '',
  address1: '',
  address2: '',
  notes: '',
};

export function VendorsPage() {
  const vendors = useFleetStore((s) => s.vendors);
  const saveVendor = useFleetStore((s) => s.saveVendor);
  const deleteVendor = useFleetStore((s) => s.deleteVendor);

  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();

  const [keyword, setKeyword] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_VENDOR });

  const [deleteTarget, setDeleteTarget] = useState<Vendor | null>(null);

  const filteredVendors = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(
      (v) =>
        (v.name || '').toLowerCase().includes(q) ||
        (v.taxId || '').toLowerCase().includes(q) ||
        (v.nature || '').toLowerCase().includes(q) ||
        (v.contact || '').toLowerCase().includes(q) ||
        (v.owner || '').toLowerCase().includes(q) ||
        (v.address1 || '').toLowerCase().includes(q) ||
        (v.phone1 || '').toLowerCase().includes(q)
    );
  }, [vendors, keyword]);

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

  const openCreateModal = () => {
    setEditingId(null);
    setModalError(null);
    setForm({ ...EMPTY_VENDOR });
    setModalOpen(true);
  };

  const openEditModal = (vendor: Vendor) => {
    setEditingId(vendor.id);
    setModalError(null);
    setForm({
      name: vendor.name || '',
      taxId: vendor.taxId || '',
      nature: vendor.nature || '',
      owner: vendor.owner || '',
      contact: vendor.contact || '',
      fax: vendor.fax || '',
      phone1: vendor.phone1 || '',
      phone2: vendor.phone2 || '',
      address1: vendor.address1 || '',
      address2: vendor.address2 || '',
      notes: vendor.notes || '',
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
      setModalError('請輸入廠商名稱');
      return;
    }

    const isNew = !editingId;
    const newId = isNew ? `V${Date.now()}` : editingId;

    const payload: Vendor = {
      id: newId,
      name: form.name.trim(),
      taxId: form.taxId,
      nature: form.nature,
      owner: form.owner,
      contact: form.contact,
      fax: form.fax,
      phone1: form.phone1,
      phone2: form.phone2,
      address1: form.address1,
      address2: form.address2,
      notes: form.notes,
    };

    await saveVendor(payload);
    closeModal();
    toast.success(isNew ? '新廠商資料已新增' : '廠商資料已儲存');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await deleteVendor(target.id);
    toast.success(`已刪除廠商「${target.name}」的資料`);
  };

  const inputClass =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="space-y-5">
      {/* 頂部搜尋與新增控制列 */}
      <section className="occ-panel relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl p-4 lg:flex-row lg:items-center lg:px-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-orange-500" aria-hidden="true" />
        <div className="flex items-center gap-2">
          <span className="occ-line-badge h-6 w-8 bg-orange-600 text-[10px] text-white dark:bg-orange-500 dark:text-slate-950">
            L7
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            廠商管理清單
          </h2>
          <span className="occ-readout font-mono-num rounded-lg px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:text-orange-300">
            共 {filteredVendors.length} 家
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜尋廠商名稱、統編、聯絡人..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 active:scale-[0.99] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            新增廠商
          </button>
        </div>
      </section>

      {/* 廠商清單表格（最前方放置「修改」與「刪除」功能按鈕） */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div
          tabIndex={0}
          role="region"
          aria-label="廠商管理清單表格"
          className="fleet-table-wrapper"
        >
          <table className="fleet-table fleet-table-responsive text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                <th className="w-36 px-4 py-3 whitespace-nowrap">操作</th>
                <th className="px-4 py-3 whitespace-nowrap">廠商名稱</th>
                <th className="px-4 py-3 whitespace-nowrap">統一編號</th>
                <th className="px-4 py-3 whitespace-nowrap">加工性質</th>
                <th className="px-4 py-3 whitespace-nowrap">負責人 / 聯絡人</th>
                <th className="px-4 py-3 whitespace-nowrap">電話 / 傳真</th>
                <th className="px-4 py-3 whitespace-nowrap">地址</th>
                <th className="px-4 py-3 whitespace-nowrap">備註</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredVendors.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    data-no-label="true"
                    className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {vendors.length === 0
                      ? '尚無廠商資料，請點擊右上方「新增廠商」建檔'
                      : '找不到符合搜尋條件的廠商資料'}
                  </td>
                </tr>
              ) : (
                filteredVendors.map((v) => (
                  <tr
                    key={v.id}
                    className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    {/* 清單前方：修改 & 刪除 */}
                    <td data-label="操作" className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5 sm:justify-start">
                        <button
                          type="button"
                          onClick={() => openEditModal(v)}
                          className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-bold text-orange-700 transition hover:bg-orange-600 hover:text-white dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-600 dark:hover:text-white cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          修改
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(v)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          刪除
                        </button>
                      </div>
                    </td>

                    <td
                      data-label="廠商名稱"
                      className="px-4 py-3 whitespace-nowrap font-bold text-orange-700 dark:text-orange-400"
                    >
                      {v.name}
                    </td>

                    <td
                      data-label="統一編號"
                      className="font-mono-num px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-200"
                    >
                      {v.taxId || '-'}
                    </td>

                    <td data-label="加工性質" className="px-4 py-3 whitespace-nowrap">
                      {v.nature ? (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {v.nature}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>

                    <td
                      data-label="負責人 / 聯絡人"
                      className="px-4 py-3 text-xs whitespace-nowrap text-slate-700 dark:text-slate-300"
                    >
                      <div className="space-y-0.5">
                        {v.owner && <div>負責人：{v.owner}</div>}
                        {v.contact && <div>聯絡人：{v.contact}</div>}
                        {!v.owner && !v.contact && '-'}
                      </div>
                    </td>

                    <td
                      data-label="電話 / 傳真"
                      className="font-mono-num px-4 py-3 text-xs whitespace-nowrap text-slate-700 dark:text-slate-300"
                    >
                      <div className="space-y-0.5">
                        {v.phone1 && <div>{v.phone1}</div>}
                        {v.phone2 && <div>{v.phone2}</div>}
                        {v.fax && (
                          <div className="text-slate-400">傳真：{v.fax}</div>
                        )}
                        {!v.phone1 && !v.phone2 && !v.fax && '-'}
                      </div>
                    </td>

                    <td
                      data-label="地址"
                      className="max-w-[240px] px-4 py-3 text-xs text-slate-600 dark:text-slate-300"
                    >
                      <div className="space-y-0.5">
                        {v.address1 && <div>{v.address1}</div>}
                        {v.address2 && (
                          <div className="text-slate-400">{v.address2}</div>
                        )}
                        {!v.address1 && !v.address2 && '-'}
                      </div>
                    </td>

                    <td
                      data-label="備註"
                      className="max-w-[180px] px-4 py-3 text-xs text-slate-500 dark:text-slate-400"
                    >
                      {v.notes || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 新增 / 修改廠商原生 Modal */}
      <dialog
        ref={modalRef}
        aria-labelledby={modalTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-2xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
              {editingId ? (
                <Edit3 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Building2 className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <h1
              id={modalTitleId}
              className="text-base font-bold text-slate-900 sm:text-lg dark:text-white"
            >
              {editingId ? '修改廠商資料' : '新增廠商資料'}
            </h1>
          </div>

          <button
            type="button"
            onClick={closeModal}
            aria-label="關閉廠商編輯視窗"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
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
                廠商名稱 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                autoFocus
                value={form.name}
                onChange={(e) => {
                  setModalError(null);
                  setForm((f) => ({ ...f, name: e.target.value }));
                }}
                className={`font-bold text-orange-700 dark:text-orange-400 ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                統一編號
              </label>
              <input
                type="text"
                value={form.taxId}
                onChange={(e) =>
                  setForm((f) => ({ ...f, taxId: e.target.value }))
                }
                className={`font-mono-num font-bold text-orange-700 dark:text-orange-400 ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                廠商加工性質
              </label>
              <input
                type="text"
                value={form.nature}
                onChange={(e) =>
                  setForm((f) => ({ ...f, nature: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                負責人
              </label>
              <input
                type="text"
                value={form.owner}
                onChange={(e) =>
                  setForm((f) => ({ ...f, owner: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                聯絡人
              </label>
              <input
                type="text"
                value={form.contact}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contact: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                傳真
              </label>
              <input
                type="text"
                value={form.fax}
                onChange={(e) => setForm((f) => ({ ...f, fax: e.target.value }))}
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                電話 1
              </label>
              <input
                type="text"
                value={form.phone1}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone1: e.target.value }))
                }
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                電話 2
              </label>
              <input
                type="text"
                value={form.phone2}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone2: e.target.value }))
                }
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                地址 1
              </label>
              <input
                type="text"
                value={form.address1}
                onChange={(e) =>
                  setForm((f) => ({ ...f, address1: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                地址 2
              </label>
              <input
                type="text"
                value={form.address2}
                onChange={(e) =>
                  setForm((f) => ({ ...f, address2: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                備註
              </label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) =>
                  setForm((f) => ({ ...f, notes: e.target.value }))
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              儲存廠商
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除廠商資料"
        description={`您確定要刪除「${deleteTarget?.name || ''}」的廠商資料嗎？刪除後將無法復原。`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
