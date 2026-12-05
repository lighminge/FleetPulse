import type { MaintenancePresetCategory } from '../../types/fleet';

export const PRESET_CATEGORY_META: Record<
  MaintenancePresetCategory,
  { title: string; placeholder: string; badgeClass: string }
> = {
  purpose: {
    title: '保養目的',
    placeholder: '例：5000公里定期保養、煞車檢查',
    badgeClass:
      'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  garage: {
    title: '保養車廠',
    placeholder: '例：原廠服務廠、順益保養廠',
    badgeClass:
      'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  },
  suggestion: {
    title: '車廠建議事項',
    placeholder: '例：下次保養更換輪胎、注意煞車油液面',
    badgeClass:
      'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  },
  partItem: {
    title: '更換明細',
    placeholder: '例：全合成機油、機油濾芯、雨刷片',
    badgeClass:
      'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
};
