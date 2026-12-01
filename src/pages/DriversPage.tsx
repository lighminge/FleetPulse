import { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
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

  const departments = useMemo(
    () => Array.from(new Set(drivers.map((d) => d.department).filter(Boolean))),
    [drivers]
  );

  const [selectedDept, setSelectedDept] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_DRIVER });

  const deptDrivers = useMemo(
    () => drivers.filter((d) => d.department === selectedDept),
    [drivers, selectedDept]
  );

  // Auto-select department when loaded
  useEffect(() => {
    if (isCreating) return;
    if (departments.length > 0) {
      if (!selectedDept || !departments.includes(selectedDept)) {
        setSelectedDept(departments[0]);
      }
    }
  }, [departments, selectedDept, isCreating]);

  // Auto-select driver in department
  useEffect(() => {
    if (isCreating) return;
    if (deptDrivers.length > 0) {
      if (!selectedId || !deptDrivers.some((d) => d.id === selectedId)) {
        setSelectedId(deptDrivers[0].id);
      }
    }
  }, [deptDrivers, selectedId, isCreating]);

  const currentDriver = useMemo(
    () => drivers.find((d) => d.id === selectedId),
    [drivers, selectedId]
  );

  useEffect(() => {
    if (isCreating || !currentDriver) return;
    setForm({
      name: currentDriver.name || '',
      gender: currentDriver.gender || '男',
      department: currentDriver.department || '',
      phone: currentDriver.phone || '',
      deputy: currentDriver.deputy || '',
      other: currentDriver.other || '',
      licenses: currentDriver.licenses || '',
      medical: currentDriver.medical || '',
    });
    setIsEditing(false);
  }, [currentDriver, isCreating]);

  // 代理人動態候選：同所屬單位且非本人
  const deputyCandidates = useMemo(() => {
    const currentId = isCreating ? '' : selectedId;
    return drivers.filter(
      (d) => d.department === form.department && d.id !== currentId
    );
  }, [drivers, form.department, selectedId, isCreating]);

  const handleStartCreate = () => {
    setIsCreating(true);
    setIsEditing(true);
    setForm({ ...EMPTY_DRIVER });
  };

  const handleCancelCreate = () => {
    setIsCreating(false);
    setIsEditing(false);
    if (departments.length > 0) {
      const dept = selectedDept || departments[0];
      setSelectedDept(dept);
      const first = drivers.find((d) => d.department === dept);
      if (first) setSelectedId(first.id);
    }
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    if (!currentDriver) return;
    setForm({
      name: currentDriver.name || '',
      gender: currentDriver.gender || '男',
      department: currentDriver.department || '',
      phone: currentDriver.phone || '',
      deputy: currentDriver.deputy || '',
      other: currentDriver.other || '',
      licenses: currentDriver.licenses || '',
      medical: currentDriver.medical || '',
    });
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error('請輸入司機姓名');
      return;
    }

    const newId = isCreating ? `D${Date.now()}` : selectedId || `D${Date.now()}`;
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

    setIsCreating(false);
    setIsEditing(false);
    await saveDriver(payload);

    if (payload.department) setSelectedDept(payload.department);
    setSelectedId(newId);
    toast.success('人事資料已成功儲存');
  };

  const inputClass = (disabled: boolean) =>
    disabled
      ? 'w-full cursor-default rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200'
      : 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* 頂部單位 / 人員兩層聯動控制列 */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:px-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <span className="shrink-0 text-base font-bold text-teal-700 dark:text-teal-400">
            人事資料
          </span>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="選擇所屬單位"
              disabled={isEditing || isCreating}
              value={selectedDept}
              onChange={(e) => {
                setSelectedDept(e.target.value);
                setSelectedId('');
              }}
              className="min-w-[130px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-teal-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
            <select
              aria-label="選擇司機姓名"
              disabled={isEditing || isCreating}
              value={isCreating ? '' : selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="min-w-[130px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-teal-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {isCreating && <option value="">（新進人員建檔中...）</option>}
              {deptDrivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!isEditing && !isCreating && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-700 transition hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-300 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-teal-700 cursor-pointer"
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
              新進人員
            </button>
          )}
        </div>
      </section>

      {/* 人事表單面板 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              姓名 <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className={`text-base font-bold text-teal-700 dark:text-teal-400 ${inputClass(!isEditing)}`}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              性別
            </label>
            <select
              disabled={!isEditing}
              value={form.gender}
              onChange={(e) =>
                setForm((f) => ({ ...f, gender: e.target.value }))
              }
              className={inputClass(!isEditing)}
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
              disabled={!isEditing}
              value={form.department}
              onChange={(e) =>
                setForm((f) => ({ ...f, department: e.target.value }))
              }
              placeholder="例如：物流一部"
              className={inputClass(!isEditing)}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              手機號碼
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={form.phone}
              onChange={(e) =>
                setForm((f) => ({ ...f, phone: e.target.value }))
              }
              className={`font-mono-num ${inputClass(!isEditing)}`}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              代理人（依同所屬單位篩選）
            </label>
            <select
              disabled={!isEditing}
              value={
                deputyCandidates.some((c) => c.name === form.deputy)
                  ? form.deputy
                  : ''
              }
              onChange={(e) =>
                setForm((f) => ({ ...f, deputy: e.target.value }))
              }
              className={inputClass(!isEditing)}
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
              disabled={!isEditing}
              value={form.other}
              onChange={(e) =>
                setForm((f) => ({ ...f, other: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              相關持有執照
            </label>
            <textarea
              rows={2}
              disabled={!isEditing}
              value={form.licenses}
              onChange={(e) =>
                setForm((f) => ({ ...f, licenses: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
              疾病史記錄
            </label>
            <textarea
              rows={2}
              disabled={!isEditing}
              value={form.medical}
              onChange={(e) =>
                setForm((f) => ({ ...f, medical: e.target.value }))
              }
              className={inputClass(!isEditing)}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
