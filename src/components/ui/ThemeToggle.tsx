import { useEffect } from 'react';
import { Moon, Sun } from 'lucide-react';

const STORAGE_KEY = 'color-scheme';

function applyColorScheme(value: string | null): void {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]'
  );
  if (!meta) return;
  meta.content = value === 'light' || value === 'dark' ? value : 'light dark';
}

function getSystemScheme(): 'light' | 'dark' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function getStoredScheme(): 'light' | 'dark' | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

export function ThemeToggle() {
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        applyColorScheme(e.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const handleToggle = () => {
    const systemScheme = getSystemScheme();
    const stored = getStoredScheme();
    const renderedScheme = stored ?? systemScheme;
    const targetScheme: 'light' | 'dark' =
      renderedScheme === 'dark' ? 'light' : 'dark';

    if (targetScheme === systemScheme) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Storage blocked; still apply in DOM
      }
      applyColorScheme(null);
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, targetScheme);
      } catch {
        // Storage blocked; still apply in DOM
      }
      applyColorScheme(targetScheme);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
      title="切換日間 / 夜間模式"
    >
      <span className="theme-opt-dark items-center gap-1.5">
        <Moon className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
        <span className="hidden sm:inline">暗黑模式</span>
        <span className="sr-only">切換至暗黑戰情模式</span>
      </span>
      <span className="theme-opt-light items-center gap-1.5">
        <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        <span className="hidden sm:inline">日間模式</span>
        <span className="sr-only">切換至日間商務模式</span>
      </span>
    </button>
  );
}
