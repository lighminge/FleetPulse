import { useEffect, useId, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title = '確認刪除',
  description = '您確定要移除這筆資料嗎？刪除後將無法復原。',
  confirmLabel = '確認刪除',
  cancelLabel = '取消',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      const value = dialog.returnValue;
      dialog.returnValue = '';
      if (value === 'confirm') {
        onConfirm();
      } else {
        onCancel();
      }
    };

    dialog.addEventListener('close', handleClose);

    // Fallback for browsers without native <dialog closedby="any">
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
  }, [onConfirm, onCancel]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="no-print m-auto w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-2xl border border-rose-500/40 bg-white p-0 text-slate-900 shadow-2xl dark:border-rose-500/45 dark:bg-[#0b1426] dark:text-slate-100"
    >
      {/* Top Signal Alert Strip */}
      <div className="h-1 w-full bg-rose-600" aria-hidden="true" />

      <div className="flex items-start gap-3.5 border-b border-slate-200 p-5 dark:border-slate-800">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <span className="font-mono-num text-[10px] font-bold tracking-widest text-rose-600 uppercase dark:text-rose-400">
            OCC SAFETY CONFIRMATION
          </span>
          <h1
            id={titleId}
            className="mt-0.5 text-lg font-bold tracking-tight text-slate-900 dark:text-white"
          >
            {title}
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {description}
          </p>
        </div>
      </div>

      <form
        method="dialog"
        className="flex justify-end gap-2.5 bg-slate-50 px-5 py-3.5 dark:bg-[#070e1c]"
      >
        <button
          type="submit"
          value="cancel"
          autoFocus
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
        >
          {cancelLabel}
        </button>
        <button
          type="submit"
          value="confirm"
          className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700 cursor-pointer"
        >
          {confirmLabel}
        </button>
      </form>
    </dialog>
  );
}
