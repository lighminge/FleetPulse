import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Plus,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { Driver } from '../types/fleet';

const EMPTY_DRIVER: Omit<Driver, 'id'> = {
  name: '',
  gender: '男',
  department: '',
  phone: '',
  deputy: '',
  other: '',
  licenses: '',
  medical: '',
};

export function DriversPage() {
  const drivers = useFleetStore((s) => s.drivers);
  const saveDriver = useFleetStore((s) => s.saveDriver);
  const deleteDriver = useFleetStore((s) => s.deleteDriver);

  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();

  const [deptFilter, setDeptFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_DRIVER });

  const [deleteTarget, setDeleteTarget] = useState<Driver | null>(null);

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

  // 代理人動態候選：同所屬單位且非本人
  const deputyCandidates = useMemo(() => {
    const currentId = editingId || '';
    return drivers.filter(
      (d) =>
        d.department &&
        d.department === form.department.trim() &&
        d.id !== currentId
    );
  }, [drivers, form.department, editingId]);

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

  const inputClass =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="space-y-5">
      {/* 頂部篩選、搜尋與新增控制列 */}
      <section className="occ-panel relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl p-4 lg:flex-row lg:items-center lg:px-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-teal-500" aria-hidden="true" />
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="occ-line-badge h-6 w-8 bg-teal-600 text-[10px] text-white dark:bg-teal-500 dark:text-slate-950">
              L6
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-500/25 bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              司機人事清單
            </h2>
            <span className="occ-readout font-mono-num rounded-lg px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:text-teal-300">
              共 {filteredDrivers.length} 位
            </span>
          </div>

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
                <th className="px-4 py-3 whitespace-nowrap text-center">性別</th>
                <th className="px-4 py-3 whitespace-nowrap">所屬單位</th>
                <th className="px-4 py-3 whitespace-nowrap">手機號碼</th>
                <th className="px-4 py-3 whitespace-nowrap">代理人</th>
                <th className="px-4 py-3 whitespace-nowrap">持有執照</th>
                <th className="px-4 py-3 whitespace-nowrap">疾病史 / 備註</th>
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
                    {/* 清單前方：修改 & 刪除 */}
                    <td data-label="操作" className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5 sm:justify-start">
                        <button
                          type="button"
                          onClick={() => openEditModal(d)}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-600 hover:text-white dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          修改
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(d)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          刪除
                        </button>
                      </div>
                    </td>

                    <td
                      data-label="姓名"
                      className="px-4 py-3 whitespace-nowrap font-bold text-teal-700 dark:text-teal-400"
                    >
                      {d.name}
                    </td>

                    <td
                      data-label="性別"
                      className="px-4 py-3 text-center whitespace-nowrap text-slate-600 dark:text-slate-300"
                    >
                      {d.gender || '-'}
                    </td>

                    <td data-label="所屬單位" className="px-4 py-3 whitespace-nowrap">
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

      {/* 新增 / 修改司機原生 Modal */}
      <dialog
        ref={modalRef}
        aria-labelledby={modalTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-2xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-950/60">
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除司機人事資料"
        description={`您確定要刪除「${deleteTarget?.name || ''}」的人事資料嗎？刪除後將無法復原。`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
