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
      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-xs transition hover:border-cyan-500/60 hover:bg-slate-50 dark:border-cyan-800/70 dark:bg-[#0d182b] dark:text-cyan-200 dark:hover:border-cyan-500/70 dark:hover:bg-[#13233d] cursor-pointer"
      title="切換夜間行控室 / 日間簡報模式"
    >
      <span className="theme-opt-dark items-center gap-1.5">
        <Moon className="h-3.5 w-3.5 text-cyan-600" aria-hidden="true" />
        <span className="hidden sm:inline">夜間行控</span>
        <span className="sr-only">切換至夜間行控室模式</span>
      </span>
      <span className="theme-opt-light items-center gap-1.5">
        <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        <span className="hidden sm:inline">日間簡報</span>
        <span className="sr-only">切換至日間簡報模式</span>
      </span>
    </button>
  );
}
