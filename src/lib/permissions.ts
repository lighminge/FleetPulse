import type {
  AccountPermissions,
  AppModuleKey,
  AuthSession,
  ModulePermission,
  SystemAccount,
} from '../types/fleet';

export interface AppModuleMeta {
  key: AppModuleKey;
  path: string;
  lineCode: string;
  label: string;
  description: string;
  driverAccessible?: boolean;
}

export const APP_MODULES: AppModuleMeta[] = [
  {
    key: 'dashboard',
    path: '/',
    lineCode: 'OCC',
    label: '行控儀表板',
    description: '車隊即時運行軌道模擬盤、營運 KPI 與回到廠區操作',
    driverAccessible: true,
  },
  {
    key: 'daily',
    path: '/daily',
    lineCode: 'L1',
    label: '單日派車單',
    description: '當日派車明細、司機專屬檢視、發車／抵達／回廠與加油登錄',
    driverAccessible: true,
  },
  {
    key: 'dispatch',
    path: '/dispatch',
    lineCode: 'L2',
    label: '派車排程',
    description: '月曆閉塞區間排班、時段衝突檢查與送出／順道回廠物料排程',
  },
  {
    key: 'outsourcedReturns',
    path: '/outsourced-returns',
    lineCode: 'L3',
    label: '託外物料回廠',
    description: '託外完工待回廠登錄、派車排程與倉管物料入庫管理',
  },
  {
    key: 'materials',
    path: '/materials',
    lineCode: 'L4',
    label: '物料管理',
    description: '物料主檔維護、PCS／KG 計量與物料容器種類管理',
  },
  {
    key: 'dispatches',
    path: '/dispatches',
    lineCode: 'L5',
    label: '派車單管理',
    description: '全域派車紀錄查詢、日期篩選、時間校時與物料維護',
  },
  {
    key: 'vehicles',
    path: '/vehicles',
    lineCode: 'L6',
    label: '車輛資料',
    description: '車籍資料建檔、留廠維修管制、加油與保養紀錄管理',
  },
  {
    key: 'statistics',
    path: '/statistics',
    lineCode: 'L7',
    label: '統計作業',
    description: '油料能耗、保養明細、廠商派車與物料送出／回廠統計分析',
  },
  {
    key: 'drivers',
    path: '/drivers',
    lineCode: 'L8',
    label: '司機人事',
    description: '司機編制管理、請假登錄與執照健康管理',
  },
  {
    key: 'vendors',
    path: '/vendors',
    lineCode: 'L9',
    label: '廠商管理',
    description: '廠商資料、聯絡窗口與郵遞區號地址建檔',
  },
  {
    key: 'system',
    path: '/system',
    lineCode: 'SYS',
    label: '系統管理',
    description: '系統登入帳號維護、司機帳號對應與各功能權限維護',
  },
];

export const ALL_MODULE_KEYS: AppModuleKey[] = APP_MODULES.map((m) => m.key);

export const SYSTEM_ADMIN_USERNAME = 'admin';
export const SYSTEM_ADMIN_ID = 'ACC-ADMIN';

export function createModulePermission(
  enabled: boolean,
  create = false,
  edit = false,
  del = false
): ModulePermission {
  if (!enabled) {
    return { enabled: false, create: false, edit: false, delete: false };
  }
  return { enabled: true, create, edit, delete: del };
}

export function createFullPermissions(): AccountPermissions {
  const result = {} as AccountPermissions;
  for (const key of ALL_MODULE_KEYS) {
    result[key] = createModulePermission(true, true, true, true);
  }
  return result;
}

export function createViewOnlyPermissions(
  includeSystem = false
): AccountPermissions {
  const result = {} as AccountPermissions;
  for (const key of ALL_MODULE_KEYS) {
    result[key] = createModulePermission(
      key === 'system' ? includeSystem : true,
      false,
      false,
      false
    );
  }
  return result;
}

export function createDispatcherPermissions(): AccountPermissions {
  const result = {} as AccountPermissions;
  for (const key of ALL_MODULE_KEYS) {
    if (key === 'system') {
      result[key] = createModulePermission(false);
    } else if (key === 'statistics') {
      result[key] = createModulePermission(true, false, false, false);
    } else {
      result[key] = createModulePermission(true, true, true, true);
    }
  }
  return result;
}

/** 司機快速登入／司機專屬權限：僅開放司機會使用的行控儀表板與單日派車單 */
export function createDriverQuickPermissions(): AccountPermissions {
  const result = {} as AccountPermissions;
  for (const key of ALL_MODULE_KEYS) {
    if (key === 'dashboard') {
      result[key] = createModulePermission(true, false, true, false);
    } else if (key === 'daily') {
      result[key] = createModulePermission(true, true, true, false);
    } else {
      result[key] = createModulePermission(false);
    }
  }
  return result;
}

export function createEmptyPermissions(): AccountPermissions {
  const result = {} as AccountPermissions;
  for (const key of ALL_MODULE_KEYS) {
    result[key] = createModulePermission(false);
  }
  return result;
}

export function normalizePermissions(
  raw?: Partial<Record<AppModuleKey, Partial<ModulePermission>>>
): AccountPermissions {
  const result = {} as AccountPermissions;
  for (const key of ALL_MODULE_KEYS) {
    const item = raw?.[key];
    const enabled = Boolean(item?.enabled);
    result[key] = enabled
      ? {
          enabled: true,
          create: Boolean(item?.create),
          edit: Boolean(item?.edit),
          delete: Boolean(item?.delete),
        }
      : { enabled: false, create: false, edit: false, delete: false };
  }
  return result;
}

export function isViewOnlyPermission(perm?: ModulePermission): boolean {
  if (!perm || !perm.enabled) return false;
  return !perm.create && !perm.edit && !perm.delete;
}

export function isProtectedAdminAccount(
  acc?: Pick<SystemAccount, 'id' | 'username' | 'isSystemAdmin'> | null
): boolean {
  if (!acc) return false;
  return (
    Boolean(acc.isSystemAdmin) ||
    acc.id === SYSTEM_ADMIN_ID ||
    acc.username.trim().toLowerCase() === SYSTEM_ADMIN_USERNAME
  );
}

/** 依登入階段與最新帳號權限表解析目前有效權限（拒絕信任未經驗證的 localStorage 旗標） */
export function resolveSessionPermissions(
  session: AuthSession | null,
  accounts: SystemAccount[]
): AccountPermissions {
  if (!session) return createEmptyPermissions();
  if (
    typeof session.expiresAt === 'number' &&
    Number.isFinite(session.expiresAt) &&
    Date.now() > session.expiresAt
  ) {
    return createEmptyPermissions();
  }
  if (session.mode === 'driver-quick') {
    return createDriverQuickPermissions();
  }
  const acc =
    accounts.find((a) => a.id === session.accountId) ||
    accounts.find(
      (a) => a.username.toLowerCase() === session.username.toLowerCase()
    );
  // 安全性：若系統帳號清單中查無此帳號或帳號已停用，絕不回退信任 session.isSystemAdmin
  if (!acc) {
    return createEmptyPermissions();
  }
  if (!acc.active && !isProtectedAdminAccount(acc)) {
    return createEmptyPermissions();
  }
  if (isProtectedAdminAccount(acc)) {
    return createFullPermissions();
  }
  return normalizePermissions(acc.permissions);
}

export function getFirstAllowedPath(perms: AccountPermissions): string {
  for (const mod of APP_MODULES) {
    if (perms[mod.key]?.enabled) {
      return mod.path;
    }
  }
  return '/';
}

export function getModuleLabel(key: AppModuleKey): string {
  return APP_MODULES.find((m) => m.key === key)?.label || key;
}

export function getModuleKeyByPath(pathname: string): AppModuleKey | null {
  const matched = APP_MODULES.find((m) =>
    m.path === '/'
      ? pathname === '/'
      : pathname === m.path || pathname.startsWith(`${m.path}/`)
  );
  return matched?.key ?? null;
}

export function summarizeAccountPermissions(perms: AccountPermissions): {
  enabledCount: number;
  fullCount: number;
  viewOnlyCount: number;
} {
  let enabledCount = 0;
  let fullCount = 0;
  let viewOnlyCount = 0;
  for (const key of ALL_MODULE_KEYS) {
    const p = perms[key];
    if (!p?.enabled) continue;
    enabledCount++;
    if (p.create && p.edit && p.delete) fullCount++;
    else if (!p.create && !p.edit && !p.delete) viewOnlyCount++;
  }
  return { enabledCount, fullCount, viewOnlyCount };
}
