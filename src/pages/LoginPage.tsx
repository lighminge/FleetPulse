import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Radio,
  ShieldCheck,
  Truck,
  User,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import {
  getFirstAllowedPath,
  resolveSessionPermissions,
} from '../lib/permissions';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import {
  OccLoginBackdrop2D,
  OccMotionToggleButton,
} from '../components/ui/OccMetro2DScene';
import { useOccMotionPreference } from '../lib/occMotion';

export function LoginPage() {
  const navigate = useNavigate();
  const systemAccounts = useFleetStore((s) => s.systemAccounts);
  const connectionStatus = useFleetStore((s) => s.connectionStatus);
  const loginWithCredentials = useFleetStore((s) => s.loginWithCredentials);
  const loginAsDriverQuick = useFleetStore((s) => s.loginAsDriverQuick);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // 防止瀏覽器於載入登入畫面時自動帶入密碼（聚焦輸入時即解鎖可打字）
  const [passwordReadOnly, setPasswordReadOnly] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { motionPaused, toggleMotionPaused } = useOccMotionPreference();

  const handleAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await loginWithCredentials(username, password);
      if (!res.ok || !res.session) {
        setErrorMsg(res.error || '登入失敗，請檢查帳號與密碼');
        return;
      }

      const latestAccounts = useFleetStore.getState().systemAccounts;
      const perms = resolveSessionPermissions(res.session, latestAccounts);
      const firstPath = getFirstAllowedPath(perms);

      toast.success(`歡迎回來，${res.session.displayName}！`);

      // 若該帳號綁定司機且未開放派車排程等後台，直接帶往司機專屬檢視
      if (
        res.session.driverId &&
        !perms.dispatch.enabled &&
        !perms.system.enabled &&
        perms.daily.enabled
      ) {
        navigate(
          `/daily?tab=driver&driver=${encodeURIComponent(res.session.driverId)}`,
          { replace: true }
        );
        return;
      }

      navigate(firstPath, { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDriverQuickLogin = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await loginAsDriverQuick(undefined);
      toast.success('已免帳號密碼快速登入（預設檢視全體司機當日派車）');
      navigate('/daily?tab=driver', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="occ-canvas relative flex min-h-dvh w-full flex-col justify-between overflow-x-hidden bg-slate-100 text-slate-900 dark:bg-[#050b16] dark:text-slate-100">
      {/* 2D 捷運行控路網動態背景 */}
      <OccLoginBackdrop2D />

      {/* 頂部行控多彩識別條（附柔和流光） */}
      <div
        className="occ-metro-strip relative z-10 grid h-1.5 w-full grid-cols-11 shrink-0"
        aria-hidden="true"
      >
        <div className="bg-cyan-500" />
        <div className="bg-yellow-500" />
        <div className="bg-blue-600" />
        <div className="bg-pink-600" />
        <div className="bg-lime-500" />
        <div className="bg-violet-600" />
        <div className="bg-amber-800" />
        <div className="bg-emerald-700" />
        <div className="bg-slate-600" />
        <div className="bg-orange-500" />
        <div className="bg-red-700" />
      </div>

      {/* 頂部狀態與主題切換列 */}
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-4 pt-5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-400/50 bg-slate-950 text-cyan-400 shadow-md shadow-cyan-500/20">
            <Radio className="h-5 w-5" aria-hidden="true" />
            <span className="occ-radar-ring" aria-hidden="true" />
            <span
              className="occ-beacon absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950 bg-emerald-400"
              aria-hidden="true"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                FleetPulse
              </span>
              <span className="occ-line-badge bg-cyan-600 px-2 py-0.5 text-[10px] text-white dark:bg-cyan-500 dark:text-slate-950">
                OCC
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-500 dark:text-cyan-300/75">
              企業派車管理與捷運行控調度系統
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`hidden items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold sm:inline-flex ${
              connectionStatus === 'offline'
                ? 'border-amber-400/50 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                : 'border-emerald-400/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
            }`}
          >
            {connectionStatus === 'offline' ? (
              <>
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                單機備援模式
              </>
            ) : (
              <>
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                雲端同步就緒
              </>
            )}
          </span>
          <OccMotionToggleButton
            paused={motionPaused}
            onToggle={toggleMotionPaused}
          />
          <ThemeToggle />
        </div>
      </header>

      {/* 主登入卡片區 */}
      <main className="occ-page-enter relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-12">
          {/* 左側：系統人員帳號密碼登入 */}
          <section
            aria-label="系統帳號密碼登入"
            className="occ-panel occ-hud-corners occ-card-lift relative overflow-hidden rounded-3xl p-6 backdrop-blur-md sm:p-8 lg:col-span-7"
          >
            <div
              className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600"
              aria-hidden="true"
            />

            <div className="mb-6 flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <span className="font-mono-num text-[10px] font-bold tracking-widest text-cyan-700 uppercase dark:text-cyan-400">
                  SYSTEM ACCOUNT LOGIN
                </span>
                <h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                  人員帳號登入
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  請輸入於「系統管理」建立之帳號與密碼，登入後依帳號權限開放對應模組功能。
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                  aria-hidden="true"
                />
                <span>{errorMsg}</span>
              </div>
            )}

            <form
              onSubmit={handleAccountLogin}
              autoComplete="off"
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="login-username"
                  className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  登入帳號
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="login-username"
                    name="fleetpulse_account_id"
                    type="text"
                    autoComplete="off"
                    autoFocus
                    required
                    value={username}
                    onChange={(e) => {
                      setErrorMsg(null);
                      setUsername(e.target.value);
                    }}
                    placeholder="請輸入系統帳號"
                    className="w-full rounded-xl border border-slate-300 bg-white py-3 pr-4 pl-10 text-sm font-semibold text-slate-900 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  登入密碼
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    name="fleetpulse_secret_no_autofill"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    readOnly={passwordReadOnly}
                    onFocus={() => setPasswordReadOnly(false)}
                    onPointerDown={() => setPasswordReadOnly(false)}
                    required
                    value={password}
                    onChange={(e) => {
                      setErrorMsg(null);
                      setPassword(e.target.value);
                    }}
                    placeholder="請手動輸入密碼"
                    className="w-full rounded-xl border border-slate-300 bg-white py-3 pr-11 pl-10 text-sm font-semibold text-slate-900 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                    className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-600 to-blue-600 px-5 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-cyan-600/25 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {submitting ? '安全驗證中…' : '登入系統'}
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-4 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>
                系統已建立{' '}
                <strong className="font-mono-num text-slate-700 dark:text-slate-200">
                  {systemAccounts.filter((a) => a.active).length}
                </strong>{' '}
                組啟用帳號
              </span>
              <span>帳號與權限由「系統管理」統一控管</span>
            </div>
          </section>

          {/* 右側：司機免帳號密碼快速登入專區 */}
          <section
            aria-label="司機免帳號密碼快速登入"
            className="occ-card-lift relative flex flex-col justify-between overflow-hidden rounded-3xl border-2 border-emerald-400/60 bg-gradient-to-br from-emerald-50/95 via-teal-50/90 to-cyan-50/95 p-6 shadow-xl shadow-emerald-900/5 backdrop-blur-md sm:p-8 lg:col-span-5 dark:border-emerald-500/45 dark:from-[#06201b]/95 dark:via-[#081c24]/95 dark:to-[#071525]/95"
          >
            <div
              className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500"
              aria-hidden="true"
            />

            <div>
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/30">
                  <Truck className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <span className="font-mono-num inline-flex items-center gap-1 rounded-md bg-emerald-600/15 px-2 py-0.5 text-[10px] font-black tracking-wider text-emerald-800 uppercase dark:bg-emerald-500/20 dark:text-emerald-300">
                    <Zap className="h-3 w-3" aria-hidden="true" />
                    DRIVER EXPRESS ACCESS
                  </span>
                  <h2 className="mt-0.5 text-xl font-extrabold text-slate-900 dark:text-white">
                    司機免帳密快速登入
                  </h2>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                專為外勤司機設計的一鍵登入通道，免記帳號密碼即可迅速查看全體司機當日派車行程與即時回報。登入後<strong>僅顯示司機會使用的功能</strong>：
              </p>

              <ul className="mt-4 space-y-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>單日派車單（預設檢視全體司機、發車／抵達、加油、物料）</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>行控儀表板（即時運行軌道與一鍵「回到廠區」回報）</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleDriverQuickLogin}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-600/30 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <Zap className="h-4 w-4" aria-hidden="true" />
              免帳號密碼登入（司機專用）
            </button>
          </section>
        </div>
      </main>

      {/* 底部版權資訊 */}
      <footer className="relative z-10 pb-5 text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
        FleetPulse OCC 企業派車管理系統 · 權限控管與即時行控平台
      </footer>
    </div>
  );
}
