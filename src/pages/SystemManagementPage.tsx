import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  Filter,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Truck,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import {
  ALL_MODULE_KEYS,
  APP_MODULES,
  createDispatcherPermissions,
  createDriverQuickPermissions,
  createEmptyPermissions,
  createFullPermissions,
  createViewOnlyPermissions,
  isProtectedAdminAccount,
  isViewOnlyPermission,
  normalizePermissions,
  resolveSessionPermissions,
  summarizeAccountPermissions,
} from '../lib/permissions';
import type {
  AccountPermissions,
  AppModuleKey,
  SystemAccount,
} from '../types/fleet';

type SystemTab = 'accounts' | 'permissions';
type PermissionPresetKey =
  | 'dispatcher'
  | 'driver'
  | 'viewOnly'
  | 'full'
  | 'empty';

const PAGE_SIZE_OPTIONS = [10, 20, 30, 40, 50, 100];

function buildPresetPermissions(preset: PermissionPresetKey): AccountPermissions {
  switch (preset) {
    case 'full':
      return createFullPermissions();
    case 'driver':
      return createDriverQuickPermissions();
    case 'viewOnly':
      return createViewOnlyPermissions(false);
    case 'empty':
      return createEmptyPermissions();
    case 'dispatcher':
    default:
      return createDispatcherPermissions();
  }
}

export function SystemManagementPage() {
  const systemAccounts = useFleetStore((s) => s.systemAccounts);
  const drivers = useFleetStore((s) => s.drivers);
  const authSession = useFleetStore((s) => s.authSession);
  const saveSystemAccount = useFleetStore((s) => s.saveSystemAccount);
  const deleteSystemAccount = useFleetStore((s) => s.deleteSystemAccount);
  const updateAccountPermissions = useFleetStore(
    (s) => s.updateAccountPermissions
  );

  // 當前登入者對「系統管理」的細粒度權限
  const mySystemPerm = useMemo(
    () => resolveSessionPermissions(authSession, systemAccounts).system,
    [authSession, systemAccounts]
  );

  // 分頁切換：帳號管理清單 / 權限維護
  const [activeTab, setActiveTab] = useState<SystemTab>('accounts');

  // 查詢、篩選與列表分頁狀態
  const [searchKeyword, setSearchKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>(
    'all'
  );
  const [driverBindFilter, setDriverBindFilter] = useState<
    'all' | 'bound' | 'unbound'
  >('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // 新增／修改帳號 Modal 狀態
  const accountModalRef = useRef<HTMLDialogElement>(null);
  const accountModalTitleId = useId();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<SystemAccount | null>(
    null
  );
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [formDisplayName, setFormDisplayName] = useState('');
  const [formRoleTitle, setFormRoleTitle] = useState('');
  const [formDriverId, setFormDriverId] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [formNotes, setFormNotes] = useState('');
  const [formInitialPreset, setFormInitialPreset] =
    useState<PermissionPresetKey>('dispatcher');

  // 刪除確認與 admin 刪除禁止警示
  const [deleteTarget, setDeleteTarget] = useState<SystemAccount | null>(null);
  const adminAlertRef = useRef<HTMLDialogElement>(null);
  const adminAlertTitleId = useId();
  const [adminAlertOpen, setAdminAlertOpen] = useState(false);

  // 第二分頁「權限維護」狀態
  const [permAccountId, setPermAccountId] = useState<string>(
    () => systemAccounts[0]?.id || ''
  );
  const [permAccountSearch, setPermAccountSearch] = useState('');
  const [draftPermissions, setDraftPermissions] = useState<AccountPermissions>(
    () =>
      systemAccounts[0]
        ? normalizePermissions(systemAccounts[0].permissions)
        : createFullPermissions()
  );
  const [permDirty, setPermDirty] = useState(false);

  const selectedPermAccount = useMemo(() => {
    const found = systemAccounts.find((a) => a.id === permAccountId);
    return found ?? systemAccounts[0] ?? null;
  }, [systemAccounts, permAccountId]);

  const selectedPermIsAdmin = isProtectedAdminAccount(selectedPermAccount);

  const selectAccountForPermissions = (acc: SystemAccount) => {
    setPermAccountId(acc.id);
    setDraftPermissions(
      isProtectedAdminAccount(acc)
        ? createFullPermissions()
        : normalizePermissions(acc.permissions)
    );
    setPermDirty(false);
  };

  // Modal sync
  useEffect(() => {
    const dialog = accountModalRef.current;
    if (!dialog) return;
    if (modalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!modalOpen && dialog.open) {
      dialog.close();
    }
  }, [modalOpen]);

  useEffect(() => {
    const dialog = accountModalRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => e.preventDefault();
    const handleClose = () => {
      dialog.returnValue = '';
      setModalOpen(false);
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  useEffect(() => {
    const dialog = adminAlertRef.current;
    if (!dialog) return;
    if (adminAlertOpen && !dialog.open) {
      dialog.showModal();
    } else if (!adminAlertOpen && dialog.open) {
      dialog.close();
    }
  }, [adminAlertOpen]);

  useEffect(() => {
    const dialog = adminAlertRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      setAdminAlertOpen(false);
    };
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // 司機查詢 Map
  const driverMap = useMemo(() => {
    const map = new Map<string, (typeof drivers)[number]>();
    for (const d of drivers) {
      map.set(d.id, d);
    }
    return map;
  }, [drivers]);

  // 上方統計指標
  const stats = useMemo(() => {
    let activeCount = 0;
    let inactiveCount = 0;
    let boundDriverCount = 0;
    let viewOnlyAccountCount = 0;
    let adminCount = 0;

    for (const acc of systemAccounts) {
      if (acc.active) activeCount++;
      else inactiveCount++;
      if (acc.driverId && driverMap.has(acc.driverId)) boundDriverCount++;
      if (isProtectedAdminAccount(acc)) {
        adminCount++;
      } else {
        const s = summarizeAccountPermissions(
          normalizePermissions(acc.permissions)
        );
        if (s.enabledCount > 0 && s.viewOnlyCount === s.enabledCount) {
          viewOnlyAccountCount++;
        }
      }
    }

    return {
      total: systemAccounts.length,
      activeCount,
      inactiveCount,
      boundDriverCount,
      viewOnlyAccountCount,
      adminCount,
    };
  }, [systemAccounts, driverMap]);

  // 篩選後帳號清單
  const filteredAccounts = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return systemAccounts.filter((acc) => {
      if (statusFilter === 'active' && !acc.active) return false;
      if (statusFilter === 'inactive' && acc.active) return false;
      const hasBoundDriver = Boolean(acc.driverId && driverMap.has(acc.driverId));
      if (driverBindFilter === 'bound' && !hasBoundDriver) return false;
      if (driverBindFilter === 'unbound' && hasBoundDriver) return false;
      if (!q) return true;
      const drv = acc.driverId ? driverMap.get(acc.driverId) : undefined;
      const hay = [
        acc.username,
        acc.displayName,
        acc.roleTitle || '',
        acc.phone || '',
        acc.email || '',
        acc.notes || '',
        drv?.name || '',
        drv?.department || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [systemAccounts, searchKeyword, statusFilter, driverBindFilter, driverMap]);

  // 分頁切片
  const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const pagedAccounts = filteredAccounts.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  // 權限維護分頁左側帳號清單篩選
  const permFilteredAccounts = useMemo(() => {
    const q = permAccountSearch.trim().toLowerCase();
    if (!q) return systemAccounts;
    return systemAccounts.filter((acc) => {
      const drv = acc.driverId ? driverMap.get(acc.driverId) : undefined;
      return [acc.username, acc.displayName, acc.roleTitle || '', drv?.name || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [systemAccounts, permAccountSearch, driverMap]);

  const openCreateModal = () => {
    if (!mySystemPerm.create) {
      toast.error('權限不足：您的帳號於「系統管理」沒有新增權限');
      return;
    }
    setEditingAccount(null);
    setFormUsername('');
    setFormPassword('');
    setShowFormPassword(false);
    setFormDisplayName('');
    setFormRoleTitle('調度人員');
    setFormDriverId('');
    setFormPhone('');
    setFormEmail('');
    setFormActive(true);
    setFormNotes('');
    setFormInitialPreset('dispatcher');
    setModalOpen(true);
  };

  const openEditModal = (acc: SystemAccount) => {
    if (!mySystemPerm.edit) {
      toast.error('權限不足：您的帳號於「系統管理」沒有修改權限');
      return;
    }
    setEditingAccount(acc);
    setFormUsername(acc.username);
    // 安全性：不回填既有密碼雜湊或明文至輸入框，留空即代表維持原密碼不變
    setFormPassword('');
    setShowFormPassword(false);
    setFormDisplayName(acc.displayName);
    setFormRoleTitle(acc.roleTitle || '');
    setFormDriverId(acc.driverId || '');
    setFormPhone(acc.phone || '');
    setFormEmail(acc.email || '');
    setFormActive(acc.active);
    setFormNotes(acc.notes || '');
    setModalOpen(true);
  };

  const closeAccountModal = () => {
    accountModalRef.current?.close('');
    setModalOpen(false);
  };

  const handleDriverSelectInForm = (nextDriverId: string) => {
    setFormDriverId(nextDriverId);
    if (!nextDriverId) return;
    const drv = driverMap.get(nextDriverId);
    if (!drv) return;
    // 新增帳號選取對應司機時，若姓名／電話尚未填寫則貼心自動帶入
    if (!editingAccount) {
      if (!formDisplayName.trim()) setFormDisplayName(drv.name);
      if (!formPhone.trim() && drv.phone) setFormPhone(drv.phone);
      if (!formRoleTitle.trim() || formRoleTitle === '調度人員') {
        setFormRoleTitle('司機員');
      }
      setFormInitialPreset('driver');
    }
  };

  const handleSubmitAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const isAdmin = isProtectedAdminAccount(editingAccount);
    const payload: SystemAccount = {
      id: editingAccount?.id || `ACC-${Date.now()}`,
      username: isAdmin ? 'admin' : formUsername.trim(),
      password: formPassword,
      displayName: formDisplayName.trim(),
      roleTitle: formRoleTitle.trim() || (isAdmin ? '最高管理者' : '一般人員'),
      driverId: formDriverId,
      phone: formPhone.trim(),
      email: formEmail.trim(),
      active: isAdmin ? true : formActive,
      isSystemAdmin: isAdmin,
      permissions: editingAccount
        ? isAdmin
          ? createFullPermissions()
          : normalizePermissions(editingAccount.permissions)
        : buildPresetPermissions(formInitialPreset),
      notes: formNotes.trim(),
      createdAt: editingAccount?.createdAt,
    };

    const res = await saveSystemAccount(payload);
    if (!res.ok) {
      toast.error(res.error || '儲存帳號失敗');
      return;
    }

    toast.success(
      editingAccount
        ? `已更新系統帳號「${payload.username}」`
        : `已新增系統帳號「${payload.username}」`
    );
    closeAccountModal();
  };

  const handleRequestDeleteAccount = (acc: SystemAccount) => {
    if (isProtectedAdminAccount(acc)) {
      setAdminAlertOpen(true);
      return;
    }
    if (!mySystemPerm.delete) {
      toast.error('權限不足：您的帳號於「系統管理」沒有刪除權限');
      return;
    }
    setDeleteTarget(acc);
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const res = await deleteSystemAccount(target.id);
    if (!res.ok) {
      toast.error(res.error || '刪除帳號失敗');
      return;
    }
    toast.success(`已刪除系統帳號「${target.username}」`);
    if (permAccountId === target.id) {
      const next = systemAccounts.find((a) => a.id !== target.id);
      if (next) selectAccountForPermissions(next);
    }
  };

  // === 權限維護分頁操作 ===
  const updateSingleModulePerm = (
    moduleKey: AppModuleKey,
    updater: (
      prev: AccountPermissions[AppModuleKey]
    ) => AccountPermissions[AppModuleKey]
  ) => {
    if (selectedPermIsAdmin || !mySystemPerm.edit) return;
    setDraftPermissions((prev) => ({
      ...prev,
      [moduleKey]: updater(prev[moduleKey]),
    }));
    setPermDirty(true);
  };

  const handleToggleEnabled = (moduleKey: AppModuleKey, enabled: boolean) => {
    updateSingleModulePerm(moduleKey, (prev) =>
      enabled
        ? { ...prev, enabled: true }
        : { enabled: false, create: false, edit: false, delete: false }
    );
  };

  const handleToggleCrud = (
    moduleKey: AppModuleKey,
    field: 'create' | 'edit' | 'delete',
    checked: boolean
  ) => {
    updateSingleModulePerm(moduleKey, (prev) => ({
      ...prev,
      enabled: checked ? true : prev.enabled,
      [field]: checked,
    }));
  };

  const handleSetModuleViewOnly = (moduleKey: AppModuleKey) => {
    updateSingleModulePerm(moduleKey, () => ({
      enabled: true,
      create: false,
      edit: false,
      delete: false,
    }));
  };

  const handleApplyPermissionPreset = (preset: PermissionPresetKey) => {
    if (selectedPermIsAdmin || !mySystemPerm.edit) return;
    setDraftPermissions(buildPresetPermissions(preset));
    setPermDirty(true);
  };

  const handleToggleColumnAll = (
    field: 'enabled' | 'create' | 'edit' | 'delete' | 'viewOnly'
  ) => {
    if (selectedPermIsAdmin || !mySystemPerm.edit) return;
    setDraftPermissions((prev) => {
      const next = { ...prev };
      if (field === 'viewOnly') {
        for (const key of ALL_MODULE_KEYS) {
          next[key] = {
            enabled: true,
            create: false,
            edit: false,
            delete: false,
          };
        }
        return next;
      }
      const allChecked = ALL_MODULE_KEYS.every((k) => prev[k]?.[field]);
      const targetVal = !allChecked;
      for (const key of ALL_MODULE_KEYS) {
        if (field === 'enabled') {
          next[key] = targetVal
            ? { ...prev[key], enabled: true }
            : { enabled: false, create: false, edit: false, delete: false };
        } else {
          next[key] = {
            ...prev[key],
            enabled: targetVal ? true : prev[key].enabled,
            [field]: targetVal,
          };
        }
      }
      return next;
    });
    setPermDirty(true);
  };

  const handleSavePermissions = async () => {
    if (!selectedPermAccount || selectedPermIsAdmin) return;
    const res = await updateAccountPermissions(
      selectedPermAccount.id,
      draftPermissions
    );
    if (!res.ok) {
      toast.error(res.error || '儲存權限設定失敗');
      return;
    }
    setPermDirty(false);
    toast.success(
      `已儲存帳號「${selectedPermAccount.username}（${selectedPermAccount.displayName}）」的功能權限`
    );
  };

  const editingIsAdmin = isProtectedAdminAccount(editingAccount);

  // 檢查編輯表單中選擇的司機是否已被其他帳號綁定
  const driverAlreadyBoundTo = useMemo(() => {
    if (!formDriverId) return null;
    return (
      systemAccounts.find(
        (a) => a.driverId === formDriverId && a.id !== editingAccount?.id
      ) ?? null
    );
  }, [systemAccounts, formDriverId, editingAccount]);

  return (
    <div className="space-y-6">
      {/* 1. 頂部分頁切換列（帳號管理清單 / 權限維護） */}
      <section className="occ-panel relative overflow-hidden rounded-2xl p-4 sm:px-5">
        <div
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-red-700 via-rose-600 to-amber-500"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="occ-line-badge h-7 w-10 bg-red-700 text-[10px] text-white">
              SYS
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
                系統管理中心
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                集中管理系統登入帳號、司機帳號對應與各功能權限（可使用／新增／修改／刪除／僅瀏覽）
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="系統管理功能分頁"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'accounts'}
              onClick={() => setActiveTab('accounts')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition cursor-pointer ${
                activeTab === 'accounts'
                  ? 'bg-red-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <UserCog className="h-3.5 w-3.5" aria-hidden="true" />
              帳號管理清單
              <span
                className={`font-mono-num rounded px-1.5 py-px text-[10px] ${
                  activeTab === 'accounts'
                    ? 'bg-white/25 text-white'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {systemAccounts.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'permissions'}
              onClick={() => {
                setActiveTab('permissions');
                if (selectedPermAccount) {
                  selectAccountForPermissions(selectedPermAccount);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition cursor-pointer ${
                activeTab === 'permissions'
                  ? 'bg-red-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white/80 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              權限維護
            </button>
          </div>
        </div>
      </section>

      {/* ==================== 分頁 1：帳號管理清單 ==================== */}
      {activeTab === 'accounts' && (
        <>
          {/* 上方統計卡片 */}
          <section
            aria-label="系統帳號統計指標"
            className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
          >
            <div className="occ-panel rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>系統帳號總數</span>
                <Users className="h-4 w-4 text-red-600 dark:text-red-400" />
              </div>
              <div className="font-mono-num mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                {stats.total}
              </div>
              <p className="font-mono-num mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                啟用{' '}
                <span className="text-emerald-600 dark:text-emerald-400">
                  {stats.activeCount}
                </span>{' '}
                · 停用{' '}
                <span className="text-rose-600 dark:text-rose-400">
                  {stats.inactiveCount}
                </span>
              </p>
            </div>

            <div className="occ-panel rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>已對應司機帳號</span>
                <Truck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              </div>
              <div className="font-mono-num mt-2 text-2xl font-extrabold text-teal-700 dark:text-teal-300">
                {stats.boundDriverCount}
              </div>
              <p className="font-mono-num mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                司機編制共 {drivers.length} 位
              </p>
            </div>

            <div className="occ-panel rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>內建管理者帳號</span>
                <Shield className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="font-mono-num mt-2 text-2xl font-extrabold text-amber-700 dark:text-amber-300">
                {stats.adminCount}
              </div>
              <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                admin 永久受保護不可刪除
              </p>
            </div>

            <div className="occ-panel rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>全唯讀瀏覽帳號</span>
                <Eye className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              </div>
              <div className="font-mono-num mt-2 text-2xl font-extrabold text-sky-700 dark:text-sky-300">
                {stats.viewOnlyAccountCount}
              </div>
              <p className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                僅限瀏覽無異動權限
              </p>
            </div>
          </section>

          {/* 查詢篩選與分頁工具列 */}
          <section className="occ-panel rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <div className="relative min-w-[220px] flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchKeyword}
                    onChange={(e) => {
                      setSearchKeyword(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="搜尋登入帳號、人員姓名、職稱、對應司機、電話..."
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-9 pl-10 text-sm text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  {searchKeyword && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchKeyword('');
                        setCurrentPage(1);
                      }}
                      aria-label="清除搜尋關鍵字"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <Filter
                    className="h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <select
                    aria-label="依帳號狀態篩選"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(
                        e.target.value as 'all' | 'active' | 'inactive'
                      );
                      setCurrentPage(1);
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="all">全部狀態</option>
                    <option value="active">僅顯示啟用中</option>
                    <option value="inactive">僅顯示已停用</option>
                  </select>

                  <select
                    aria-label="依司機對應篩選"
                    value={driverBindFilter}
                    onChange={(e) => {
                      setDriverBindFilter(
                        e.target.value as 'all' | 'bound' | 'unbound'
                      );
                      setCurrentPage(1);
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="all">全部司機對應</option>
                    <option value="bound">已綁定司機</option>
                    <option value="unbound">未綁定司機</option>
                  </select>
                </div>
              </div>

              {mySystemPerm.create && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-red-700/25 transition hover:bg-red-800 cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  新增帳號
                </button>
              )}
            </div>

            {/* 分頁控制列（10 的倍數下拉選單） */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3.5 text-xs dark:border-slate-800">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                查詢結果共{' '}
                <strong className="font-mono-num text-sm text-red-700 dark:text-red-400">
                  {filteredAccounts.length}
                </strong>{' '}
                筆系統帳號
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span>每頁顯示</span>
                  <select
                    aria-label="系統帳號清單每頁筆數"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 outline-none focus:border-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size} 筆
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="上一頁"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-mono-num min-w-[52px] text-center font-bold text-slate-700 dark:text-slate-200">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  aria-label="下一頁"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>

          {/* 帳號清單表格 */}
          <section className="occ-panel overflow-hidden rounded-2xl">
            <div
              tabIndex={0}
              role="region"
              aria-label="系統帳號清單"
              className="fleet-table-wrapper"
            >
              <table className="fleet-table fleet-table-responsive text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                    <th className="px-4 py-3 whitespace-nowrap">操作</th>
                    <th className="w-14 px-3 py-3 text-center">序號</th>
                    <th className="px-4 py-3 whitespace-nowrap">登入帳號</th>
                    <th className="px-4 py-3 whitespace-nowrap">
                      人員姓名／職稱
                    </th>
                    <th className="px-4 py-3 whitespace-nowrap">對應司機</th>
                    <th className="px-4 py-3 whitespace-nowrap">權限摘要</th>
                    <th className="px-4 py-3 whitespace-nowrap">聯絡資訊</th>
                    <th className="px-4 py-3 whitespace-nowrap">狀態</th>
                    <th className="px-4 py-3">備註</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedAccounts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        data-no-label="true"
                        className="py-14 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        找不到符合查詢條件的系統帳號
                      </td>
                    </tr>
                  ) : (
                    pagedAccounts.map((acc, idx) => {
                      const isAdmin = isProtectedAdminAccount(acc);
                      const boundDriver = acc.driverId
                        ? driverMap.get(acc.driverId)
                        : undefined;
                      const permSummary = summarizeAccountPermissions(
                        isAdmin
                          ? createFullPermissions()
                          : normalizePermissions(acc.permissions)
                      );

                      return (
                        <tr
                          key={acc.id}
                          className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td
                            data-label="操作"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            <div className="flex items-center justify-end gap-1.5 sm:justify-start">
                              {mySystemPerm.edit && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(acc)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-600 hover:text-white dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-600 dark:hover:text-white cursor-pointer"
                                >
                                  <Edit3
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  修改
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  selectAccountForPermissions(acc);
                                  setActiveTab('permissions');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-xs font-bold text-violet-700 transition hover:bg-violet-600 hover:text-white dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-600 dark:hover:text-white cursor-pointer"
                              >
                                <ShieldCheck
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                權限
                              </button>
                              {mySystemPerm.delete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRequestDeleteAccount(acc)
                                  }
                                  title={
                                    isAdmin
                                      ? '管理者帳號 admin 受保護不可刪除'
                                      : `刪除帳號「${acc.username}」`
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                                    isAdmin
                                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-500 hover:text-white dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300'
                                      : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white'
                                  }`}
                                >
                                  {isAdmin ? (
                                    <Lock
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Trash2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                  刪除
                                </button>
                              )}
                            </div>
                          </td>

                          <td
                            data-label="序號"
                            className="font-mono-num px-3 py-3 text-center text-xs font-semibold text-slate-400"
                          >
                            {(safePage - 1) * pageSize + idx + 1}
                          </td>

                          <td
                            data-label="登入帳號"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">
                                {acc.username}
                              </span>
                              {isAdmin && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-red-700 px-1.5 py-0.5 text-[10px] font-black text-white">
                                  <Lock className="h-2.5 w-2.5" />
                                  內建管理
                                </span>
                              )}
                            </div>
                          </td>

                          <td
                            data-label="人員姓名／職稱"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            <div className="font-bold text-slate-900 dark:text-white">
                              {acc.displayName}
                            </div>
                            {acc.roleTitle && (
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {acc.roleTitle}
                              </div>
                            )}
                          </td>

                          <td
                            data-label="對應司機"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            {boundDriver ? (
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 dark:border-teal-500/40 dark:bg-teal-500/15 dark:text-teal-300">
                                <Truck className="h-3.5 w-3.5" />
                                {boundDriver.name}
                                {boundDriver.department && (
                                  <span className="text-[10px] opacity-75">
                                    ({boundDriver.department})
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400 dark:text-slate-500">
                                未對應司機
                              </span>
                            )}
                          </td>

                          <td
                            data-label="權限摘要"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            {isAdmin ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                全模組完整權限 ({APP_MODULES.length})
                              </span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1 text-xs">
                                <span className="font-mono-num rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                  可用 {permSummary.enabledCount}/
                                  {APP_MODULES.length}
                                </span>
                                {permSummary.viewOnlyCount > 0 && (
                                  <span className="font-mono-num rounded-md bg-sky-100 px-1.5 py-0.5 text-[11px] font-bold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                                    僅瀏覽 {permSummary.viewOnlyCount}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td
                            data-label="聯絡資訊"
                            className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300"
                          >
                            <div>{acc.phone || '-'}</div>
                            {acc.email && (
                              <div className="text-[11px] text-slate-400">
                                {acc.email}
                              </div>
                            )}
                          </td>

                          <td
                            data-label="狀態"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            {acc.active ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                <UserCheck className="h-3 w-3" />
                                啟用中
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                已停用
                              </span>
                            )}
                          </td>

                          <td
                            data-label="備註"
                            className="max-w-[200px] px-4 py-3 text-xs text-slate-500 dark:text-slate-400"
                          >
                            {acc.notes || '-'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* ==================== 分頁 2：權限維護 ==================== */}
      {activeTab === 'permissions' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 左側：選擇要設定權限的帳號 */}
          <aside className="occ-panel flex flex-col overflow-hidden rounded-2xl lg:col-span-4">
            <div className="border-b border-slate-200 p-4 dark:border-slate-800">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Users className="h-4 w-4 text-red-600 dark:text-red-400" />
                選擇帳號進行權限維護
              </h3>
              <div className="relative mt-2.5">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={permAccountSearch}
                  onChange={(e) => setPermAccountSearch(e.target.value)}
                  placeholder="搜尋帳號或姓名..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="max-h-[540px] flex-1 space-y-1.5 overflow-y-auto p-3 custom-scrollbar">
              {permFilteredAccounts.map((acc) => {
                const isSelected = selectedPermAccount?.id === acc.id;
                const isAdmin = isProtectedAdminAccount(acc);
                const drv = acc.driverId
                  ? driverMap.get(acc.driverId)
                  : undefined;
                const summary = summarizeAccountPermissions(
                  isAdmin
                    ? createFullPermissions()
                    : normalizePermissions(acc.permissions)
                );

                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => selectAccountForPermissions(acc)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-red-600 bg-red-50/90 ring-1 ring-red-600/30 dark:border-red-500 dark:bg-red-950/35'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                          {acc.displayName}
                        </span>
                        <span className="font-mono-num rounded bg-slate-200/80 px-1.5 py-px text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {acc.username}
                        </span>
                        {isAdmin && (
                          <Lock className="h-3 w-3 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{acc.roleTitle || '一般人員'}</span>
                        {drv && (
                          <span className="rounded bg-teal-100 px-1.5 py-px text-[10px] font-bold text-teal-800 dark:bg-teal-500/20 dark:text-teal-300">
                            司機：{drv.name}
                          </span>
                        )}
                        {!acc.active && (
                          <span className="rounded bg-slate-200 px-1.5 py-px text-[10px] font-bold text-slate-600">
                            已停用
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="font-mono-num shrink-0 text-right text-[11px] font-bold">
                      <div className="text-slate-700 dark:text-slate-200">
                        {summary.enabledCount}/{APP_MODULES.length}
                      </div>
                      <div className="text-[10px] font-medium text-slate-400">
                        可用功能
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* 右側：功能權限勾選矩陣 */}
          <section className="occ-panel overflow-hidden rounded-2xl lg:col-span-8">
            {!selectedPermAccount ? (
              <div className="py-16 text-center text-sm text-slate-500">
                請先於左側選擇一個帳號
              </div>
            ) : (
              <>
                <div className="border-b border-slate-200 p-4 sm:p-5 dark:border-slate-800">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                          {selectedPermAccount.displayName}
                        </h3>
                        <span className="font-mono-num rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {selectedPermAccount.username}
                        </span>
                        {selectedPermAccount.driverId &&
                          driverMap.get(selectedPermAccount.driverId) && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-teal-100 px-2 py-0.5 text-xs font-bold text-teal-800 dark:bg-teal-500/20 dark:text-teal-300">
                              <Truck className="h-3 w-3" />
                              對應司機：
                              {
                                driverMap.get(selectedPermAccount.driverId)
                                  ?.name
                              }
                            </span>
                          )}
                        {permDirty && (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            尚未儲存變更
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        勾選各系統功能是否開放使用，以及可執行的「新增、修改、刪除」或「只有瀏覽」權限。
                      </p>
                    </div>

                    {!selectedPermIsAdmin && mySystemPerm.edit && (
                      <div className="flex items-center gap-2">
                        {permDirty && (
                          <button
                            type="button"
                            onClick={() =>
                              selectAccountForPermissions(selectedPermAccount)
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            還原
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleSavePermissions()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-red-700/25 transition hover:bg-red-800 cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" />
                          儲存權限設定
                        </button>
                      </div>
                    )}
                  </div>

                  {selectedPermIsAdmin ? (
                    <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-200">
                      <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>
                        管理者帳號（admin）為系統內建最高權限帳號，固定保有所有功能之完整新增／修改／刪除與系統管理權限。
                      </span>
                    </div>
                  ) : (
                    mySystemPerm.edit && (
                      <div className="mt-4 flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                          快速套用範本：
                        </span>
                        <button
                          type="button"
                          onClick={() => handleApplyPermissionPreset('full')}
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 transition hover:bg-emerald-600 hover:text-white dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300 cursor-pointer"
                        >
                          全部完整權限
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyPermissionPreset('dispatcher')
                          }
                          className="rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800 transition hover:bg-blue-600 hover:text-white dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300 cursor-pointer"
                        >
                          排程調度常用
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyPermissionPreset('driver')}
                          className="rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 transition hover:bg-teal-600 hover:text-white dark:border-teal-500/35 dark:bg-teal-500/15 dark:text-teal-300 cursor-pointer"
                        >
                          司機專屬功能
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyPermissionPreset('viewOnly')
                          }
                          className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800 transition hover:bg-sky-600 hover:text-white dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-300 cursor-pointer"
                        >
                          全功能僅瀏覽
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyPermissionPreset('empty')}
                          className="rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-600 hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                        >
                          全部停用
                        </button>
                      </div>
                    )
                  )}
                </div>

                {/* 11 項功能權限矩陣表格 */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100/90 font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
                        <th className="px-4 py-3">系統功能模組</th>
                        <th className="px-3 py-3 text-center">
                          <button
                            type="button"
                            disabled={selectedPermIsAdmin || !mySystemPerm.edit}
                            onClick={() => handleToggleColumnAll('enabled')}
                            className="underline decoration-dotted underline-offset-4 hover:text-red-700 disabled:no-underline cursor-pointer disabled:cursor-default"
                            title="點擊全選或取消全選「可使用」"
                          >
                            可使用
                          </button>
                        </th>
                        <th className="px-3 py-3 text-center">
                          <button
                            type="button"
                            disabled={selectedPermIsAdmin || !mySystemPerm.edit}
                            onClick={() => handleToggleColumnAll('create')}
                            className="underline decoration-dotted underline-offset-4 hover:text-emerald-700 disabled:no-underline cursor-pointer disabled:cursor-default"
                            title="點擊全選或取消全選「新增」"
                          >
                            新增
                          </button>
                        </th>
                        <th className="px-3 py-3 text-center">
                          <button
                            type="button"
                            disabled={selectedPermIsAdmin || !mySystemPerm.edit}
                            onClick={() => handleToggleColumnAll('edit')}
                            className="underline decoration-dotted underline-offset-4 hover:text-blue-700 disabled:no-underline cursor-pointer disabled:cursor-default"
                            title="點擊全選或取消全選「修改」"
                          >
                            修改
                          </button>
                        </th>
                        <th className="px-3 py-3 text-center">
                          <button
                            type="button"
                            disabled={selectedPermIsAdmin || !mySystemPerm.edit}
                            onClick={() => handleToggleColumnAll('delete')}
                            className="underline decoration-dotted underline-offset-4 hover:text-rose-700 disabled:no-underline cursor-pointer disabled:cursor-default"
                            title="點擊全選或取消全選「刪除」"
                          >
                            刪除
                          </button>
                        </th>
                        <th className="px-3 py-3 text-center">
                          <button
                            type="button"
                            disabled={selectedPermIsAdmin || !mySystemPerm.edit}
                            onClick={() => handleToggleColumnAll('viewOnly')}
                            className="underline decoration-dotted underline-offset-4 hover:text-sky-700 disabled:no-underline cursor-pointer disabled:cursor-default"
                            title="一鍵全部設為僅瀏覽"
                          >
                            只有瀏覽
                          </button>
                        </th>
                        <th className="px-4 py-3 text-right">目前權限狀態</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {APP_MODULES.map((mod) => {
                        const perm = selectedPermIsAdmin
                          ? {
                              enabled: true,
                              create: true,
                              edit: true,
                              delete: true,
                            }
                          : draftPermissions[mod.key];
                        const viewOnly = isViewOnlyPermission(perm);
                        const locked = selectedPermIsAdmin || !mySystemPerm.edit;

                        return (
                          <tr
                            key={mod.key}
                            className={`transition ${
                              perm.enabled
                                ? 'bg-white hover:bg-slate-50 dark:bg-slate-900/40 dark:hover:bg-slate-800/40'
                                : 'bg-slate-50/70 opacity-65 dark:bg-slate-950/40'
                            }`}
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="font-mono-num inline-flex h-5 w-8 shrink-0 items-center justify-center rounded bg-slate-200 text-[10px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                  {mod.lineCode}
                                </span>
                                <div>
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {mod.label}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {mod.description}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="px-3 py-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`${mod.label} 可使用`}
                                checked={perm.enabled}
                                disabled={locked}
                                onChange={(e) =>
                                  handleToggleEnabled(mod.key, e.target.checked)
                                }
                                className="h-4 w-4 accent-red-700 cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>

                            <td className="px-3 py-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`${mod.label} 新增權限`}
                                checked={perm.create}
                                disabled={locked}
                                onChange={(e) =>
                                  handleToggleCrud(
                                    mod.key,
                                    'create',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 accent-emerald-600 cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>

                            <td className="px-3 py-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`${mod.label} 修改權限`}
                                checked={perm.edit}
                                disabled={locked}
                                onChange={(e) =>
                                  handleToggleCrud(
                                    mod.key,
                                    'edit',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 accent-blue-600 cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>

                            <td className="px-3 py-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`${mod.label} 刪除權限`}
                                checked={perm.delete}
                                disabled={locked}
                                onChange={(e) =>
                                  handleToggleCrud(
                                    mod.key,
                                    'delete',
                                    e.target.checked
                                  )
                                }
                                className="h-4 w-4 accent-rose-600 cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>

                            <td className="px-3 py-3 text-center">
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => handleSetModuleViewOnly(mod.key)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                                  viewOnly
                                    ? 'border-sky-500 bg-sky-600 text-white shadow-xs'
                                    : 'border-slate-300 bg-white text-slate-600 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                <Eye className="h-3 w-3" />
                                僅瀏覽
                              </button>
                            </td>

                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {!perm.enabled ? (
                                <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                  未開放
                                </span>
                              ) : viewOnly ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                                  <Eye className="h-3 w-3" />
                                  只有瀏覽
                                </span>
                              ) : perm.create && perm.edit && perm.delete ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                                  <Check className="h-3 w-3" />
                                  完整權限
                                </span>
                              ) : (
                                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                  {[
                                    perm.create ? '增' : '',
                                    perm.edit ? '修' : '',
                                    perm.delete ? '刪' : '',
                                  ]
                                    .filter(Boolean)
                                    .join('／')}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* ==================== 新增／修改系統帳號 Dialog ==================== */}
      <dialog
        ref={accountModalRef}
        {...({ closedby: 'none' } as Record<string, string>)}
        aria-labelledby={accountModalTitleId}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div
          className="h-1.5 w-full shrink-0 bg-red-700"
          aria-hidden="true"
        />
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400">
              <UserCog className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 id={accountModalTitleId} className="text-base font-bold">
                {editingAccount
                  ? `修改系統帳號：${editingAccount.username}`
                  : '新增系統登入帳號'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                設定登入帳號密碼、對應司機與人員基本資料；細項權限可於「權限維護」分頁調整
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAccountModal}
            aria-label="關閉帳號視窗"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmitAccount}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sys-username"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                登入帳號 <span className="text-rose-500">*</span>
              </label>
              <input
                id="sys-username"
                type="text"
                required
                disabled={editingIsAdmin}
                value={formUsername}
                onChange={(e) => setFormUsername(e.target.value)}
                placeholder="例如：driver01、dispatch01"
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:disabled:bg-slate-800/50"
              />
              {editingIsAdmin && (
                <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  系統內建管理者帳號名稱固定為 admin
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="sys-password"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                {editingAccount ? '重設登入密碼（選填）' : '登入密碼'}{' '}
                {!editingAccount && <span className="text-rose-500">*</span>}
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="sys-password"
                  type={showFormPassword ? 'text' : 'password'}
                  required={!editingAccount}
                  minLength={formPassword ? 6 : undefined}
                  autoComplete="new-password"
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder={
                    editingAccount
                      ? '留空則維持原密碼不變（新密碼至少 6 碼）'
                      : '請輸入登入密碼（至少 6 碼）'
                  }
                  className="font-mono-num w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-9 text-sm font-bold text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowFormPassword((v) => !v)}
                  aria-label={showFormPassword ? '隱藏密碼' : '顯示密碼'}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {showFormPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                密碼將以 PBKDF2-SHA256 加鹽雜湊加密保存，無法反向還原明文。
              </p>
            </div>

            <div>
              <label
                htmlFor="sys-display-name"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                人員姓名 <span className="text-rose-500">*</span>
              </label>
              <input
                id="sys-display-name"
                type="text"
                required
                value={formDisplayName}
                onChange={(e) => setFormDisplayName(e.target.value)}
                placeholder="例如：王大明"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="sys-role-title"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                職稱／角色說明
              </label>
              <input
                id="sys-role-title"
                type="text"
                value={formRoleTitle}
                onChange={(e) => setFormRoleTitle(e.target.value)}
                placeholder="例如：調度主管、司機員、倉管人員"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {/* 司機對應設定 */}
            <div className="sm:col-span-2">
              <label
                htmlFor="sys-driver-bind"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                對應司機（連結「司機人事」名單，登入後自動帶入司機身分）
              </label>
              <select
                id="sys-driver-bind"
                value={formDriverId}
                onChange={(e) => handleDriverSelectInForm(e.target.value)}
                className="w-full rounded-xl border border-teal-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 dark:border-teal-500/40 dark:bg-slate-800 dark:text-white"
              >
                <option value="">不對應司機（一般管理／調度／倉管人員）</option>
                {drivers.map((drv) => (
                  <option key={drv.id} value={drv.id}>
                    {drv.name}
                    {drv.department ? ` — ${drv.department}` : ''}
                    {drv.phone ? ` (${drv.phone})` : ''}
                  </option>
                ))}
              </select>
              {driverAlreadyBoundTo && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  提醒：此司機目前已對應帳號「{driverAlreadyBoundTo.username}
                  （{driverAlreadyBoundTo.displayName}）」，請確認是否要重複對應。
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="sys-phone"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                聯絡電話
              </label>
              <input
                id="sys-phone"
                type="text"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="例如：0912-345-678"
                className="font-mono-num w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="sys-email"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                電子信箱
              </label>
              <input
                id="sys-email"
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="example@company.com"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {!editingAccount && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="sys-init-preset"
                  className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  初始權限範本（建立後可至「權限維護」分頁逐項微調）
                </label>
                <select
                  id="sys-init-preset"
                  value={formInitialPreset}
                  onChange={(e) =>
                    setFormInitialPreset(e.target.value as PermissionPresetKey)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="dispatcher">
                    排程調度常用（除系統管理外皆可維護）
                  </option>
                  <option value="driver">
                    司機專屬權限（僅開放行控儀表板與單日派車單）
                  </option>
                  <option value="viewOnly">
                    全功能僅瀏覽（所有業務頁面唯讀瀏覽）
                  </option>
                  <option value="full">完整管理者權限（全部功能可增刪修）</option>
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={editingIsAdmin ? true : formActive}
                  disabled={editingIsAdmin}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600 cursor-pointer disabled:cursor-not-allowed"
                />
                <span>啟用此帳號（取消勾選後將無法登入系統）</span>
              </label>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="sys-notes"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                備註（選填）
              </label>
              <input
                id="sys-notes"
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="例如：夜班調度專用、倉管人員..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeAccountModal}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-red-800 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {editingAccount ? '儲存修改' : '確認新增帳號'}
            </button>
          </div>
        </form>
      </dialog>

      {/* 刪除一般帳號確認視窗 */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除系統帳號"
        description={
          deleteTarget
            ? `確定要刪除系統帳號「${deleteTarget.username}（${deleteTarget.displayName}）」嗎？刪除後該帳號將立即無法登入系統，且無法復原。`
            : ''
        }
        confirmLabel="確認刪除"
        onConfirm={() => void handleConfirmDeleteAccount()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* admin 管理者不可刪除警示視窗 */}
      <dialog
        ref={adminAlertRef}
        aria-labelledby={adminAlertTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-2xl border border-amber-500/50 bg-white p-0 text-slate-900 shadow-2xl dark:border-amber-500/50 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div className="h-1.5 w-full bg-amber-500" aria-hidden="true" />
        <div className="flex items-start gap-3.5 border-b border-slate-200 p-5 dark:border-slate-800">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="font-mono-num text-[10px] font-bold tracking-widest text-amber-600 uppercase dark:text-amber-400">
              PROTECTED ADMIN ACCOUNT
            </span>
            <h3
              id={adminAlertTitleId}
              className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white"
            >
              無法刪除管理者帳號「admin」
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              帳號「<strong>admin</strong>」為系統內建最高管理者帳號，受系統保護<strong>不能被刪除或停用</strong>。
            </p>
          </div>
        </div>
        <div className="flex justify-end bg-slate-50 px-5 py-3.5 dark:bg-[#070e1c]">
          <button
            type="button"
            onClick={() => adminAlertRef.current?.close('')}
            className="rounded-xl bg-amber-600 px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-700 cursor-pointer"
          >
            我知道了
          </button>
        </div>
      </dialog>
    </div>
  );
}
