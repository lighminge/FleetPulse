import { useEffect, useId, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Edit2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  MaintenancePreset,
  MaintenancePresetCategory,
} from '../../types/fleet';
import { PRESET_CATEGORY_META } from './maintenancePresetMeta';

interface MaintenancePresetModalProps {
  category: MaintenancePresetCategory | null;
  presets: MaintenancePreset[];
  onClose: () => void;
  onApply: (preset: MaintenancePreset) => void;
  onSavePreset: (preset: MaintenancePreset) => Promise<void>;
  onDeletePreset: (id: string) => Promise<void>;
}

export function MaintenancePresetModal({
  category,
  presets,
  onClose,
  onApply,
  onSavePreset,
  onDeletePreset,
}: MaintenancePresetModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [defaultPrice, setDefaultPrice] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (category && !dialog.open) {
      dialog.showModal();
    } else if (!category && dialog.open) {
      dialog.close();
    }
  }, [category]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
      setEditingId(null);
      setLabel('');
      setDefaultPrice('');
      onClose();
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  const meta = category ? PRESET_CATEGORY_META[category] : null;
  const scopedPresets = category
    ? presets.filter((p) => p.category === category)
    : [];

  const resetForm = () => {
    setEditingId(null);
    setLabel('');
    setDefaultPrice('');
  };

  const handleCloseClick = () => {
    resetForm();
    dialogRef.current?.close('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) return;
    const trimmed = label.trim();
    if (!trimmed) {
      toast.error('請輸入常用內容名稱');
      return;
    }

    const payload: MaintenancePreset = {
      id: editingId || `MP-${category}-${Date.now()}`,
      category,
      label: trimmed,
    };

    if (category === 'partItem' && defaultPrice !== '') {
      const priceNum = Number(defaultPrice);
      if (Number.isFinite(priceNum) && priceNum >= 0) {
        payload.defaultPrice = priceNum;
      }
    }

    await onSavePreset(payload);
    toast.success(
      editingId
        ? `已修改「${meta?.title}」常用內容`
        : `已新增「${meta?.title}」常用內容`
    );
    resetForm();
  };

  const handleStartEdit = (preset: MaintenancePreset) => {
    setEditingId(preset.id);
    setLabel(preset.label);
    setDefaultPrice(
      preset.defaultPrice !== undefined ? String(preset.defaultPrice) : ''
    );
  };

  const handleDelete = async (preset: MaintenancePreset) => {
    await onDeletePreset(preset.id);
    if (editingId === preset.id) resetForm();
    toast.success(`已刪除常用內容「${preset.label}」`);
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'none' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 id={titleId} className="text-base font-bold">
              管理「{meta?.title || ''}」常用內容
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              此清單獨立管理，不影響其他欄位；點選「匯入」可直接帶入表單
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCloseClick}
          aria-label="關閉常用內容管理視窗"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar">
        <form
          onSubmit={handleSubmit}
          className={`space-y-3 rounded-xl border p-3.5 transition-colors ${
            editingId
              ? 'border-amber-400 bg-amber-50/70 dark:border-amber-500/50 dark:bg-amber-950/25'
              : 'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950/60'
          }`}
        >
          <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
            {editingId ? '修改常用項目' : `新增「${meta?.title || ''}」常用項目`}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={meta?.placeholder || '輸入常用內容...'}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            {category === 'partItem' && (
              <input
                type="number"
                min={0}
                value={defaultPrice}
                onChange={(e) => setDefaultPrice(e.target.value)}
                placeholder="參考單價(選填)"
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-right text-sm text-slate-900 outline-none focus:border-sky-500 sm:w-32 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
              >
                取消編輯
              </button>
            )}
            <button
              type="submit"
              className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition cursor-pointer ${
                editingId
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-sky-600 hover:bg-sky-700'
              }`}
            >
              {editingId ? (
                <>
                  <Save className="h-3.5 w-3.5" />
                  儲存修改
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  新增常用
                </>
              )}
            </button>
          </div>
        </form>

        {/* Saved Presets List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>已儲存的「{meta?.title || ''}」常用清單</span>
            <span className="font-mono-num">共 {scopedPresets.length} 筆</span>
          </div>

          {scopedPresets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400 dark:border-slate-700">
              尚未建立常用內容，請由上方表單新增
            </div>
          ) : (
            <div className="space-y-2">
              {scopedPresets.map((preset) => (
                <div
                  key={preset.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm transition hover:border-sky-400/70 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                      {preset.label}
                    </div>
                    {category === 'partItem' &&
                      preset.defaultPrice !== undefined && (
                        <div className="font-mono-num text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          預設參考金額：NT$ {Number(preset.defaultPrice).toLocaleString()}
                        </div>
                      )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onApply(preset);
                        handleCloseClick();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      匯入
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(preset)}
                      aria-label={`修改 ${preset.label}`}
                      className="rounded-lg border border-amber-200 bg-amber-50 p-1.5 text-amber-700 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 cursor-pointer"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(preset)}
                      aria-label={`刪除 ${preset.label}`}
                      className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex shrink-0 justify-end border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/70">
        <button
          type="button"
          onClick={handleCloseClick}
          className="rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
        >
          完成關閉
        </button>
      </div>
    </dialog>
  );
}
