import { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Save, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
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

  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_VENDOR });

  const filteredVendors = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(
      (v) =>
        (v.name || '').toLowerCase().includes(q) ||
        (v.taxId || '').toLowerCase().includes(q)
    );
  }, [vendors, keyword]);

  useEffect(() => {
    if (isCreating) return;
    if (filteredVendors.length > 0) {
      if (!selectedId || !filteredVendors.some((v) => v.id === selectedId)) {
        setSelectedId(filteredVendors[0].id);
      }
    }
  }, [filteredVendors, selectedId, isCreating]);

  const currentVendor = useMemo(
    () => vendors.find((v) => v.id === selectedId),
    [vendors, selectedId]
  );

  useEffect(() => {
    if (isCreating || !currentVendor) return;
    setForm({
      name: currentVendor.name || '',
      taxId: currentVendor.taxId || '',
      nature: currentVendor.nature || '',
      owner: currentVendor.owner || '',
      contact: currentVendor.contact || '',
      fax: currentVendor.fax || '',
      phone1: currentVendor.phone1 || '',
      phone2: currentVendor.phone2 || '',
      address1: currentVendor.address1 || '',
      address2: currentVendor.address2 || '',
      notes: currentVendor.notes || '',
    });
    setIsEditing(false);
  }, [currentVendor, isCreating]);

  const handleStartCreate = () => {
    setIsCreating(true);
    setIsEditing(true);
    setForm({ ...EMPTY_VENDOR });
  };

  const handleCancelCreate = () => {
    setIsCreating(false);
    setIsEditing(false);
    if (vendors.length > 0) setSelectedId(vendors[0].id);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    if (!currentVendor) return;
    setForm({
      name: currentVendor.name || '',
      taxId: currentVendor.taxId || '',
      nature: currentVendor.nature || '',
      owner: currentVendor.owner || '',
      contact: currentVendor.contact || '',
      fax: currentVendor.fax || '',
      phone1: currentVendor.phone1 || '',
      phone2: currentVendor.phone2 || '',
      address1: currentVendor.address1 || '',
      address2: currentVendor.address2 || '',
      notes: currentVendor.notes || '',
    });
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error('請輸入廠商名稱');
      return;
    }

    const newId = isCreating ? `V${Date.now()}` : selectedId || `V${Date.now()}`;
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

    setIsCreating(false);
    setIsEditing(false);
    setKeyword('');
    await saveVendor(payload);
    setSelectedId(newId);
    toast.success('廠商資料已儲存');
  };

  const inputClass = (disabled: boolean) =>
    disabled
      ? 'w-full cursor-default rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200'
      : 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* 頂部廠商選擇與搜尋列 */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:px-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <span className="shrink-0 text-base font-bold text-orange-600 dark:text-orange-400">
            廠商管理
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="選擇廠商"
              disabled={isCreating}
              value={isCreating ? '' : selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="min-w-[190px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-orange-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {isCreating && <option value="">（新增廠商建檔中...）</option>}
              {filteredVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            {!isCreating && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜尋名稱或統編"
                  className="w-36 rounded-xl border border-slate-200 bg-slate-50 py-2 pr-2.5 pl-8 text-xs text-slate-800 outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!isEditing && !isCreating && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-700 transition hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300 cursor-pointer"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              修改
            </button>
          )}

          {isEditing && !isCreating && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              取消修改
            </button>
          )}

          {(isEditing || isCreating) && (
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              儲存
            </button>
          )}

          {isCreating ? (
            <button
              type="button"
              onClick={handleCancelCreate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              取消新增
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartCreate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              新增廠商
            </button>
          )}
        </div>
      </section>

      {/* 廠商表單面板 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              廠商名稱 <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className={`text-base font-bold text-orange-700 dark:text-orange-400 ${inputClass(!isEditing)}`}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              統一編號
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.taxId}
              onChange={(e) =>
                setForm((f) => ({ ...f, taxId: e.target.value }))
              }
              className={`font-mono-num text-base font-bold text-orange-700 dark:text-orange-400 ${inputClass(!isEditing)}`}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              廠商加工性質
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.nature}
              onChange={(e) =>
                setForm((f) => ({ ...f, nature: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              負責人
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.owner}
              onChange={(e) =>
                setForm((f) => ({ ...f, owner: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              聯絡人
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.contact}
              onChange={(e) =>
                setForm((f) => ({ ...f, contact: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              傳真
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.fax}
              onChange={(e) => setForm((f) => ({ ...f, fax: e.target.value }))}
              className={`font-mono-num ${inputClass(!isEditing)}`}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              電話 1
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.phone1}
              onChange={(e) =>
                setForm((f) => ({ ...f, phone1: e.target.value }))
              }
              className={`font-mono-num ${inputClass(!isEditing)}`}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              電話 2
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.phone2}
              onChange={(e) =>
                setForm((f) => ({ ...f, phone2: e.target.value }))
              }
              className={`font-mono-num ${inputClass(!isEditing)}`}
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              地址 1
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.address1}
              onChange={(e) =>
                setForm((f) => ({ ...f, address1: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              地址 2
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.address2}
              onChange={(e) =>
                setForm((f) => ({ ...f, address2: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              備註
            </label>
            <textarea
              rows={2}
              disabled={!isEditing}
              value={form.notes}
              onChange={(e) =>
                setForm((f) => ({ ...f, notes: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
