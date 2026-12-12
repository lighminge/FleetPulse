import { create } from 'zustand';
import { signInAnonymously, onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { auth, db, ensureAppCheck } from '../lib/firebase';
import {
  formatCargoSlashLine,
  getDispatchSplitCargo,
  getLinkedOutsourcedReturnIds,
  getOutsourcedReturnItems,
  summarizeCargoItems,
} from '../lib/cargoUtils';
import {
  createFullPermissions,
  getModuleLabel,
  isProtectedAdminAccount,
  normalizePermissions,
  resolveSessionPermissions,
  SYSTEM_ADMIN_ID,
  SYSTEM_ADMIN_USERNAME,
} from '../lib/permissions';
import { formatClockString } from '../lib/dateUtils';
import { syncDateAndDispatchesWeather } from '../lib/weatherService';
import {
  DEFAULT_CONTAINER_TYPES,
  type AccountPermissions,
  type AppModuleKey,
  type AuthSession,
  type ConnectionStatus,
  type DailyWeatherRecord,
  type Dispatch,
  type Driver,
  type DriverLeave,
  type FuelLog,
  type MaintenanceLog,
  type MaintenancePreset,
  type Material,
  type OutsourcedReturn,
  type PendingOutbound,
  type SystemAccount,
  type Vehicle,
  type Vendor,
} from '../types/fleet';

const CACHE_KEY = 'dispatch_system_cache_v18';
const AUTH_SESSION_KEY = 'fleetpulse_auth_session_v1';
const LAST_DAILY_DRIVER_KEY = 'fleetpulse_daily_selected_driver_v1';

export const DEFAULT_ADMIN_ACCOUNT: SystemAccount = {
  id: SYSTEM_ADMIN_ID,
  username: SYSTEM_ADMIN_USERNAME,
  password: 'Avon5210',
  displayName: '系統管理員',
  roleTitle: '最高管理者',
  driverId: '',
  phone: '',
  email: '',
  active: true,
  isSystemAdmin: true,
  permissions: createFullPermissions(),
  notes: '系統內建最高權限管理者帳號（不可刪除）',
};

function ensureAdminAccount(accounts?: SystemAccount[]): SystemAccount[] {
  const list = Array.isArray(accounts) ? accounts : [];
  const normalized: SystemAccount[] = list.map((acc) => {
    const isAdmin = isProtectedAdminAccount(acc);
    return {
      ...acc,
      active: isAdmin ? true : acc.active !== false,
      isSystemAdmin: isAdmin,
      permissions: isAdmin
        ? createFullPermissions()
        : normalizePermissions(acc.permissions),
    };
  });
  const hasAdmin = normalized.some((a) => isProtectedAdminAccount(a));
  if (!hasAdmin) {
    return [DEFAULT_ADMIN_ACCOUNT, ...normalized];
  }
  return normalized;
}

function loadAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (
      parsed &&
      (parsed.mode === 'account' || parsed.mode === 'driver-quick') &&
      typeof parsed.username === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveAuthSession(session: AuthSession | null): void {
  try {
    if (session) {
      localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(AUTH_SESSION_KEY);
    }
  } catch {
    // 靜默略過儲存空間受限情況
  }
}

const INITIAL_DRIVERS: Driver[] = [
  {
    id: 'D001',
    name: '王大明',
    gender: '男',
    department: '物流一部',
    phone: '0912-345-678',
    deputy: '李小華',
    licenses: '職業大客車',
    medical: '無',
    other: '優良',
  },
  {
    id: 'D002',
    name: '李小華',
    gender: '女',
    department: '物流二部',
    phone: '0987-654-321',
    deputy: '王大明',
    licenses: '職業小客車',
    medical: '無',
    other: '',
  },
];

const INITIAL_VENDORS: Vendor[] = [
  {
    id: 'V001',
    name: '永續科技',
    taxId: '87654321',
    nature: '零件',
    postalCode: '110',
    city: '臺北市',
    district: '信義區',
    address1: '',
    postalCode2: '',
    city2: '',
    district2: '',
    address2: '',
    phone1: '02-2345-6789',
    phone2: '',
    fax: '',
    owner: '張',
    contact: '陳',
    notes: '',
  },
];

const INITIAL_VEHICLES: Vehicle[] = [
  {
    id: 'C001',
    type: '貨車',
    plate: 'ABC-1234',
    brand: 'Toyota',
    model: 'Hino 300',
    purchaseDate: '2020-05-15',
    purchaseCost: 1200000,
    fuelType: '柴油',
    isScrapped: '否',
    scrapDate: '',
    totalMileage: 150000,
    notes: '',
    fuelLogs: [],
    maintenanceLogs: [],
  },
];

const INITIAL_MAINTENANCE_PRESETS: MaintenancePreset[] = [
  { id: 'MP-P1', category: 'purpose', label: '5000公里定期保養' },
  { id: 'MP-P2', category: 'purpose', label: '10000公里定期保養' },
  { id: 'MP-P3', category: 'purpose', label: '煞車系統檢修' },
  { id: 'MP-P4', category: 'purpose', label: '輪胎更換與定位' },
  { id: 'MP-G1', category: 'garage', label: '原廠服務廠' },
  { id: 'MP-G2', category: 'garage', label: '特約保養廠' },
  { id: 'MP-S1', category: 'suggestion', label: '下次保養檢查來令片厚度' },
  { id: 'MP-S2', category: 'suggestion', label: '下次保養檢查電瓶電壓與胎紋' },
  { id: 'MP-I1', category: 'partItem', label: '機油更換', defaultPrice: 1800 },
  { id: 'MP-I2', category: 'partItem', label: '機油濾芯', defaultPrice: 350 },
  { id: 'MP-I3', category: 'partItem', label: '空氣濾芯', defaultPrice: 550 },
];

const INITIAL_MATERIALS: Material[] = [
  {
    id: 'MAT-001',
    code: 'M-1001',
    name: 'CNC 鋁合金外殼',
    spec: '6061-T6 陽極處理',
    defaultContainerType: '塑膠箱',
    unitType: 'PCS',
    quantity: 500,
    notes: '標準防撞塑膠箱裝載',
  },
  {
    id: 'MAT-002',
    code: 'M-1002',
    name: '不鏽鋼精密軸心',
    spec: 'SUS304 Ø12mm',
    defaultContainerType: '鐵桶',
    unitType: 'KG',
    quantity: 120.5,
    notes: '重型防鏽鐵桶裝載',
  },
  {
    id: 'MAT-003',
    code: 'M-1003',
    name: '電鍍扣件螺絲組',
    spec: 'M6 × 25mm',
    defaultContainerType: '紙箱',
    unitType: 'PCS',
    quantity: 2000,
    notes: '乾燥紙箱分裝',
  },
];

interface CachedPayload {
  vehicles?: Vehicle[];
  drivers?: Driver[];
  vendors?: Vendor[];
  dispatches?: Dispatch[];
  outsourcedReturns?: OutsourcedReturn[];
  maintenancePresets?: MaintenancePreset[];
  materials?: Material[];
  containerTypes?: string[];
  containerQuantities?: Record<string, number>;
  systemAccounts?: SystemAccount[];
  pendingOutbounds?: PendingOutbound[];
  dailyWeatherRecords?: Record<string, DailyWeatherRecord>;
}

function loadLocalCache(): CachedPayload {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as CachedPayload) : {};
  } catch {
    return {};
  }
}

function saveLocalCache(payload: CachedPayload): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn('本地快取寫入失敗:', e);
  }
}

type CollectionKey =
  | 'vehicles'
  | 'drivers'
  | 'vendors'
  | 'dispatches'
  | 'outsourcedReturns';

interface FleetState {
  user: User | null;
  connectionStatus: ConnectionStatus;
  vehicles: Vehicle[];
  drivers: Driver[];
  vendors: Vendor[];
  dispatches: Dispatch[];
  outsourcedReturns: OutsourcedReturn[];
  maintenancePresets: MaintenancePreset[];
  materials: Material[];
  containerTypes: string[];
  containerQuantities: Record<string, number>;
  systemAccounts: SystemAccount[];
  pendingOutbounds: PendingOutbound[];
  dailyWeatherRecords: Record<string, DailyWeatherRecord>;
  authSession: AuthSession | null;
  initialized: boolean;

  initSync: () => void;
  savePendingOutbound: (item: PendingOutbound) => Promise<void>;
  deletePendingOutbound: (id: string) => Promise<void>;
  syncWeatherForDate: (
    dateStr: string,
    forceRefresh?: boolean
  ) => Promise<DailyWeatherRecord | null>;
  loginWithCredentials: (
    username: string,
    password: string
  ) => { ok: boolean; error?: string; session?: AuthSession };
  loginAsDriverQuick: (driverId?: string) => AuthSession;
  logout: () => void;
  saveSystemAccount: (
    account: SystemAccount
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteSystemAccount: (
    id: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateAccountPermissions: (
    accountId: string,
    permissions: AccountPermissions
  ) => Promise<{ ok: boolean; error?: string }>;
  saveVehicle: (vehicle: Vehicle) => Promise<void>;
  saveDriver: (driver: Driver) => Promise<void>;
  deleteDriver: (id: string) => Promise<void>;
  saveDriverLeave: (
    driverId: string,
    leave: DriverLeave,
    isNew: boolean,
    previousDriverId?: string
  ) => Promise<void>;
  deleteDriverLeave: (driverId: string, leaveId: string) => Promise<void>;
  saveVendor: (vendor: Vendor) => Promise<void>;
  deleteVendor: (id: string) => Promise<void>;
  saveDispatch: (dispatch: Dispatch) => Promise<void>;
  deleteDispatch: (id: string) => Promise<void>;
  saveOutsourcedReturn: (item: OutsourcedReturn) => Promise<void>;
  deleteOutsourcedReturn: (id: string) => Promise<void>;
  completeReturnToFactory: (
    dispatchIds: string[],
    returnedAt: string
  ) => Promise<{ completedDispatches: number; returnedMaterials: number }>;
  markOutsourcedReturnWarehoused: (
    ids: string[],
    warehousedAt: string,
    warehouseNote?: string
  ) => Promise<void>;
  revertOutsourcedReturnToReturned: (id: string) => Promise<void>;
  saveMaintenancePreset: (preset: MaintenancePreset) => Promise<void>;
  deleteMaintenancePreset: (id: string) => Promise<void>;
  saveMaterial: (material: Material) => Promise<void>;
  deleteMaterial: (id: string) => Promise<void>;
  addContainerType: (
    name: string,
    initialQty?: number
  ) => Promise<{ ok: boolean; error?: string }>;
  renameContainerType: (
    oldName: string,
    newName: string,
    nextBaseQty?: number
  ) => Promise<{ ok: boolean; error?: string }>;
  updateContainerQuantity: (
    name: string,
    baseQty: number
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteContainerType: (
    name: string
  ) => Promise<{ ok: boolean; error?: string }>;
  saveFuelLog: (vehicleId: string, log: FuelLog, isNew: boolean) => Promise<void>;
  deleteFuelLog: (vehicleId: string, logId: string) => Promise<void>;
  saveMaintenanceLog: (
    vehicleId: string,
    log: MaintenanceLog,
    isNew: boolean
  ) => Promise<void>;
  deleteMaintenanceLog: (vehicleId: string, logId: string) => Promise<void>;
}

const cached = loadLocalCache();
let unsubscribers: Unsubscribe[] = [];
let syncStarted = false;

export const useFleetStore = create<FleetState>((set, get) => {
  const persistCache = () => {
    const {
      vehicles,
      drivers,
      vendors,
      dispatches,
      outsourcedReturns,
      maintenancePresets,
      materials,
      containerTypes,
      containerQuantities,
      systemAccounts,
      pendingOutbounds,
      dailyWeatherRecords,
    } = get();
    saveLocalCache({
      vehicles,
      drivers,
      vendors,
      dispatches,
      outsourcedReturns,
      maintenancePresets,
      materials,
      containerTypes,
      containerQuantities,
      systemAccounts,
      pendingOutbounds,
      dailyWeatherRecords,
    });
  };

  const guardPermission = (
    modules: AppModuleKey[],
    action: 'create' | 'edit' | 'delete'
  ): boolean => {
    const { authSession, systemAccounts } = get();
    if (!authSession) {
      toast.error('請先登入系統後再執行操作');
      return false;
    }
    const perms = resolveSessionPermissions(authSession, systemAccounts);
    const allowed = modules.some((m) => perms[m]?.enabled && perms[m]?.[action]);
    if (!allowed) {
      const actionText =
        action === 'create' ? '新增' : action === 'edit' ? '修改' : '刪除';
      const primaryLabel = getModuleLabel(modules[0]);
      toast.error(
        `權限不足：您的帳號於「${primaryLabel}」沒有${actionText}權限`
      );
      return false;
    }
    return true;
  };

  const handleFirebaseError = (error: unknown, actionName: string) => {
    console.warn(`Firebase ${actionName}錯誤:`, error);
    if (get().connectionStatus !== 'offline') {
      set({ connectionStatus: 'offline' });
      toast.error('雲端連線異常，已切換為「單機離線模式」');
    }
  };

  const upsertToCollection = async <T extends { id: string }>(
    colName: CollectionKey,
    item: T
  ) => {
    set((state) => {
      const list = state[colName] as unknown as T[];
      const idx = list.findIndex((x) => x.id === item.id);
      const nextList =
        idx >= 0
          ? list.map((x, i) => (i === idx ? item : x))
          : [...list, item];
      return { [colName]: nextList } as Partial<FleetState>;
    });
    persistCache();

    if (get().connectionStatus === 'offline') return;

    try {
      await setDoc(doc(db, colName, item.id), item);
    } catch (e) {
      handleFirebaseError(e, '儲存資料');
    }
  };

  const removeFromCollection = async (colName: CollectionKey, id: string) => {
    set((state) => {
      const list = state[colName] as unknown as Array<{ id: string }>;
      return {
        [colName]: list.filter((x) => x.id !== id),
      } as Partial<FleetState>;
    });
    persistCache();

    if (get().connectionStatus === 'offline') return;

    try {
      await deleteDoc(doc(db, colName, id));
    } catch (e) {
      handleFirebaseError(e, '刪除資料');
    }
  };

  const startSnapshotListeners = () => {
    if (get().connectionStatus === 'offline') return;

    unsubscribers.forEach((fn) => fn());
    unsubscribers = [];

    const setupSync = <T extends { id: string }>(
      colName: CollectionKey,
      seedData: T[] | null
    ) => {
      let isFirstLoad = true;
      const unsub = onSnapshot(
        collection(db, colName),
        (snap) => {
          const data = snap.docs.map(
            (d) => ({ id: d.id, ...d.data() }) as T
          );

          if (data.length === 0 && seedData && isFirstLoad) {
            set({
              [colName]: seedData,
              connectionStatus: 'online',
            } as Partial<FleetState>);
            seedData.forEach((item) => {
              setDoc(doc(db, colName, item.id), item).catch((e) =>
                console.warn(e)
              );
            });
          } else {
            set({
              [colName]: data,
              connectionStatus: 'online',
            } as Partial<FleetState>);
          }

          persistCache();
          isFirstLoad = false;
        },
        (err) => {
          handleFirebaseError(err, `讀取 ${colName}`);
        }
      );
      unsubscribers.push(unsub);
    };

    setupSync<Vehicle>('vehicles', INITIAL_VEHICLES);
    setupSync<Driver>('drivers', INITIAL_DRIVERS);
    setupSync<Vendor>('vendors', INITIAL_VENDORS);
    setupSync<Dispatch>('dispatches', null);

    // 託外物料回廠：優先同步雲端集合；若遠端 Firestore 規則尚未開放此集合，則靜默改用本機持久化且不影響主系統連線狀態
    const unsubOutsourced = onSnapshot(
      collection(db, 'outsourcedReturns'),
      (snap) => {
        const data = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as OutsourcedReturn
        );
        set({ outsourcedReturns: data });
        persistCache();
      },
      (err) => {
        console.warn('outsourcedReturns 雲端監聽改用本機備援:', err);
      }
    );
    unsubscribers.push(unsubOutsourced);

    // 保養常用內容：優先雲端同步；若規則未開放則維持本機持久化，不影響主系統連線狀態
    const unsubPresets = onSnapshot(
      collection(db, 'maintenancePresets'),
      (snap) => {
        if (snap.docs.length > 0) {
          const data = snap.docs.map(
            (d) => ({ id: d.id, ...d.data() }) as MaintenancePreset
          );
          set({ maintenancePresets: data });
          persistCache();
        }
      },
      (err) => {
        console.warn('maintenancePresets 雲端監聽改用本機備援:', err);
      }
    );
    unsubscribers.push(unsubPresets);

    // 物料管理：優先雲端同步；若規則未開放則維持本機持久化，不影響主系統連線狀態
    const unsubMaterials = onSnapshot(
      collection(db, 'materials'),
      (snap) => {
        if (snap.docs.length > 0) {
          const data = snap.docs.map(
            (d) => ({ id: d.id, ...d.data() }) as Material
          );
          set({ materials: data });
          persistCache();
        }
      },
      (err) => {
        console.warn('materials 雲端監聽改用本機備援:', err);
      }
    );
    unsubscribers.push(unsubMaterials);

    // 物料容器主檔（含各容器基準數量）：優先雲端同步；若規則未開放則維持本機持久化
    const unsubContainers = onSnapshot(
      doc(db, 'materialContainers', 'list'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as {
            items?: unknown;
            quantities?: unknown;
          };
          const patch: Partial<FleetState> = {};
          if (Array.isArray(data.items) && data.items.length > 0) {
            const cleaned = data.items
              .map((x) => String(x || '').trim())
              .filter(Boolean);
            if (cleaned.length > 0) {
              patch.containerTypes = cleaned;
            }
          }
          if (
            data.quantities &&
            typeof data.quantities === 'object' &&
            !Array.isArray(data.quantities)
          ) {
            const cleanedQty: Record<string, number> = {};
            for (const [k, v] of Object.entries(
              data.quantities as Record<string, unknown>
            )) {
              const num = Math.max(0, Math.floor(Number(v) || 0));
              if (k.trim()) cleanedQty[k.trim()] = num;
            }
            patch.containerQuantities = cleanedQty;
          }
          if (Object.keys(patch).length > 0) {
            set(patch);
            persistCache();
          }
        }
      },
      (err) => {
        console.warn('materialContainers 雲端監聽改用本機備援:', err);
      }
    );
    unsubscribers.push(unsubContainers);

    // 系統帳號與權限主檔：優先雲端同步，且永遠保證內建 admin 管理者帳號存在
    const unsubAccounts = onSnapshot(
      collection(db, 'systemAccounts'),
      (snap) => {
        if (snap.docs.length > 0) {
          const data = snap.docs.map(
            (d) => ({ id: d.id, ...d.data() }) as SystemAccount
          );
          set({ systemAccounts: ensureAdminAccount(data) });
          persistCache();
        }
      },
      (err) => {
        console.warn('systemAccounts 雲端監聽改用本機備援:', err);
      }
    );
    unsubscribers.push(unsubAccounts);

    // 待送出物料：優先雲端同步，若規則未開放則維持本機持久化
    const unsubPendingOutbounds = onSnapshot(
      collection(db, 'pendingOutbounds'),
      (snap) => {
        const data = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as PendingOutbound
        );
        set({ pendingOutbounds: data });
        persistCache();
      },
      (err) => {
        console.warn('pendingOutbounds 雲端監聽改用本機備援:', err);
      }
    );
    unsubscribers.push(unsubPendingOutbounds);

    // 每日每小時天氣紀錄：優先雲端同步，若規則未開放則維持本機持久化
    const unsubDailyWeather = onSnapshot(
      collection(db, 'dailyWeather'),
      (snap) => {
        if (snap.docs.length > 0) {
          const map: Record<string, DailyWeatherRecord> = {
            ...get().dailyWeatherRecords,
          };
          for (const d of snap.docs) {
            const rec = { id: d.id, ...d.data() } as DailyWeatherRecord;
            if (rec.date) map[rec.date] = rec;
          }
          set({ dailyWeatherRecords: map });
          persistCache();
        }
      },
      (err) => {
        console.warn('dailyWeather 雲端監聽改用本機備援:', err);
      }
    );
    unsubscribers.push(unsubDailyWeather);
  };

  return {
    user: null,
    connectionStatus: 'connecting',
    vehicles: cached.vehicles || [],
    drivers: cached.drivers || [],
    vendors: cached.vendors || [],
    dispatches: cached.dispatches || [],
    outsourcedReturns: cached.outsourcedReturns || [],
    maintenancePresets:
      cached.maintenancePresets !== undefined
        ? cached.maintenancePresets
        : INITIAL_MAINTENANCE_PRESETS,
    materials:
      cached.materials !== undefined ? cached.materials : INITIAL_MATERIALS,
    containerTypes:
      Array.isArray(cached.containerTypes) && cached.containerTypes.length > 0
        ? cached.containerTypes
        : [...DEFAULT_CONTAINER_TYPES],
    containerQuantities:
      cached.containerQuantities &&
      typeof cached.containerQuantities === 'object'
        ? cached.containerQuantities
        : {},
    systemAccounts: ensureAdminAccount(cached.systemAccounts),
    pendingOutbounds: cached.pendingOutbounds || [],
    dailyWeatherRecords: cached.dailyWeatherRecords || {},
    authSession: loadAuthSession(),
    initialized: false,

    initSync: () => {
      if (syncStarted) return;
      syncStarted = true;
      set({ initialized: true });

      ensureAppCheck();

      signInAnonymously(auth).catch((e) => {
        handleFirebaseError(e, '登入驗證');
      });

      onAuthStateChanged(auth, (user) => {
        set({ user });
        if (user) {
          startSnapshotListeners();
        }
      });
    },

    loginWithCredentials: (rawUsername, rawPassword) => {
      const username = rawUsername.trim();
      if (!username || !rawPassword) {
        return { ok: false, error: '請輸入帳號與密碼' };
      }
      const accounts = ensureAdminAccount(get().systemAccounts);
      const matched = accounts.find(
        (a) => a.username.trim().toLowerCase() === username.toLowerCase()
      );
      if (!matched || matched.password !== rawPassword) {
        return { ok: false, error: '帳號或密碼不正確，請確認後再試' };
      }
      if (!matched.active && !isProtectedAdminAccount(matched)) {
        return { ok: false, error: '此帳號目前已被停用，請洽系統管理員' };
      }

      const session: AuthSession = {
        mode: 'account',
        accountId: matched.id,
        username: matched.username,
        displayName: matched.displayName || matched.username,
        roleTitle: matched.roleTitle || (matched.isSystemAdmin ? '最高管理者' : '系統使用者'),
        driverId: matched.driverId || '',
        isSystemAdmin: isProtectedAdminAccount(matched),
        loginAt: formatClockString(new Date()),
      };
      set({ authSession: session, systemAccounts: accounts });
      saveAuthSession(session);

      if (matched.driverId) {
        try {
          localStorage.setItem(LAST_DAILY_DRIVER_KEY, matched.driverId);
        } catch {
          // ignore
        }
      }
      return { ok: true, session };
    },

    loginAsDriverQuick: (driverId) => {
      const drv = driverId
        ? get().drivers.find((d) => d.id === driverId)
        : undefined;
      const session: AuthSession = {
        mode: 'driver-quick',
        username: drv ? `driver:${drv.id}` : 'driver-guest',
        displayName: drv ? `${drv.name}（司機快速登入）` : '司機快速登入',
        roleTitle: '司機專用通道',
        driverId: drv?.id || '',
        isSystemAdmin: false,
        loginAt: formatClockString(new Date()),
      };
      set({ authSession: session });
      saveAuthSession(session);

      try {
        if (drv?.id) {
          localStorage.setItem(LAST_DAILY_DRIVER_KEY, drv.id);
        } else {
          localStorage.removeItem(LAST_DAILY_DRIVER_KEY);
        }
      } catch {
        // ignore
      }
      return session;
    },

    logout: () => {
      set({ authSession: null });
      saveAuthSession(null);
    },

    saveSystemAccount: async (account) => {
      const currentList = ensureAdminAccount(get().systemAccounts);
      const existing = currentList.find((a) => a.id === account.id);
      const action: 'create' | 'edit' = existing ? 'edit' : 'create';
      if (!guardPermission(['system'], action)) {
        return { ok: false, error: '權限不足，無法變更系統帳號' };
      }

      const trimmedUsername = account.username.trim();
      if (!trimmedUsername) {
        return { ok: false, error: '請輸入登入帳號' };
      }
      if (!account.password) {
        return { ok: false, error: '請輸入登入密碼' };
      }
      if (!account.displayName.trim()) {
        return { ok: false, error: '請輸入人員名稱' };
      }

      const duplicate = currentList.find(
        (a) =>
          a.id !== account.id &&
          a.username.trim().toLowerCase() === trimmedUsername.toLowerCase()
      );
      if (duplicate) {
        return { ok: false, error: `帳號「${trimmedUsername}」已存在，請使用其他帳號` };
      }

      const isAdmin = isProtectedAdminAccount(existing || account);
      const sanitized: SystemAccount = {
        ...account,
        username: isAdmin ? SYSTEM_ADMIN_USERNAME : trimmedUsername,
        displayName: account.displayName.trim(),
        roleTitle: account.roleTitle?.trim() || (isAdmin ? '最高管理者' : '一般人員'),
        driverId: account.driverId || '',
        phone: account.phone?.trim() || '',
        email: account.email?.trim() || '',
        notes: account.notes?.trim() || '',
        active: isAdmin ? true : Boolean(account.active),
        isSystemAdmin: isAdmin,
        permissions: isAdmin
          ? createFullPermissions()
          : normalizePermissions(account.permissions),
        createdAt: existing?.createdAt || account.createdAt || formatClockString(new Date()),
        updatedAt: formatClockString(new Date()),
      };

      const nextList = existing
        ? currentList.map((a) => (a.id === sanitized.id ? sanitized : a))
        : [...currentList, sanitized];

      set({ systemAccounts: ensureAdminAccount(nextList) });

      // 若目前登入者就是剛修改的帳號，即時同步顯示名稱與對應司機
      const curSession = get().authSession;
      if (curSession?.mode === 'account' && curSession.accountId === sanitized.id) {
        const updatedSession: AuthSession = {
          ...curSession,
          displayName: sanitized.displayName,
          roleTitle: sanitized.roleTitle,
          driverId: sanitized.driverId,
        };
        set({ authSession: updatedSession });
        saveAuthSession(updatedSession);
      }

      persistCache();

      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'systemAccounts', sanitized.id), sanitized);
        } catch (e) {
          console.warn('systemAccounts 雲端寫入改存本機:', e);
        }
      }
      return { ok: true };
    },

    deleteSystemAccount: async (id) => {
      const currentList = ensureAdminAccount(get().systemAccounts);
      const target = currentList.find((a) => a.id === id);
      if (!target) {
        return { ok: false, error: '找不到指定的帳號資料' };
      }
      if (isProtectedAdminAccount(target)) {
        return {
          ok: false,
          error: '系統內建管理者帳號（admin）受保護，不能被刪除！',
        };
      }
      if (!guardPermission(['system'], 'delete')) {
        return { ok: false, error: '權限不足，無法刪除系統帳號' };
      }

      const nextList = ensureAdminAccount(
        currentList.filter((a) => a.id !== id)
      );
      set({ systemAccounts: nextList });
      persistCache();

      if (get().connectionStatus !== 'offline') {
        try {
          await deleteDoc(doc(db, 'systemAccounts', id));
        } catch (e) {
          console.warn('systemAccounts 雲端刪除僅套用本機:', e);
        }
      }
      return { ok: true };
    },

    updateAccountPermissions: async (accountId, permissions) => {
      if (!guardPermission(['system'], 'edit')) {
        return { ok: false, error: '權限不足，無法修改帳號權限' };
      }
      const currentList = ensureAdminAccount(get().systemAccounts);
      const target = currentList.find((a) => a.id === accountId);
      if (!target) {
        return { ok: false, error: '找不到指定的帳號' };
      }
      if (isProtectedAdminAccount(target)) {
        return {
          ok: false,
          error: '系統管理者帳號（admin）固定保有完整最高權限，無法降權',
        };
      }

      const updated: SystemAccount = {
        ...target,
        permissions: normalizePermissions(permissions),
        updatedAt: formatClockString(new Date()),
      };
      const nextList = currentList.map((a) =>
        a.id === accountId ? updated : a
      );
      set({ systemAccounts: ensureAdminAccount(nextList) });
      persistCache();

      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'systemAccounts', updated.id), updated);
        } catch (e) {
          console.warn('systemAccounts 權限雲端寫入改存本機:', e);
        }
      }
      return { ok: true };
    },

    saveVehicle: async (vehicle) => {
      const exists = get().vehicles.some((v) => v.id === vehicle.id);
      if (!guardPermission(['vehicles'], exists ? 'edit' : 'create')) return;
      await upsertToCollection('vehicles', vehicle);
    },

    saveDriver: async (driver) => {
      const exists = get().drivers.some((d) => d.id === driver.id);
      if (!guardPermission(['drivers'], exists ? 'edit' : 'create')) return;
      await upsertToCollection('drivers', driver);
    },

    deleteDriver: async (id) => {
      if (!guardPermission(['drivers'], 'delete')) return;
      await removeFromCollection('drivers', id);
    },

    saveDriverLeave: async (driverId, leave, isNew, previousDriverId) => {
      if (!guardPermission(['drivers'], isNew ? 'create' : 'edit')) return;
      // 若編輯時變更了請假人員，先從原人員的 leaveLogs 移除
      if (previousDriverId && previousDriverId !== driverId) {
        const prevDriver = get().drivers.find((d) => d.id === previousDriverId);
        if (prevDriver) {
          await upsertToCollection('drivers', {
            ...prevDriver,
            leaveLogs: (prevDriver.leaveLogs || []).filter(
              (l) => l.id !== leave.id
            ),
          });
        }
      }

      const target = get().drivers.find((d) => d.id === driverId);
      if (!target) return;

      const existingLeaves = target.leaveLogs || [];
      const existsInTarget = existingLeaves.some((l) => l.id === leave.id);
      const nextLeaves =
        isNew || !existsInTarget
          ? [...existingLeaves, { ...leave, driverId }]
          : existingLeaves.map((item) =>
              item.id === leave.id ? { ...leave, driverId } : item
            );

      await upsertToCollection('drivers', {
        ...target,
        leaveLogs: nextLeaves,
      });
    },

    deleteDriverLeave: async (driverId, leaveId) => {
      if (!guardPermission(['drivers'], 'delete')) return;
      const target = get().drivers.find((d) => d.id === driverId);
      if (!target) return;

      await upsertToCollection('drivers', {
        ...target,
        leaveLogs: (target.leaveLogs || []).filter((l) => l.id !== leaveId),
      });
    },

    saveVendor: async (vendor) => {
      const exists = get().vendors.some((v) => v.id === vendor.id);
      if (!guardPermission(['vendors'], exists ? 'edit' : 'create')) return;
      await upsertToCollection('vendors', vendor);
    },

    deleteVendor: async (id) => {
      if (!guardPermission(['vendors'], 'delete')) return;
      await removeFromCollection('vendors', id);
    },

    saveDispatch: async (dispatch) => {
      const exists = get().dispatches.some((d) => d.id === dispatch.id);
      if (
        !guardPermission(
          exists
            ? ['dispatch', 'dispatches', 'daily', 'outsourcedReturns']
            : ['dispatch', 'outsourcedReturns'],
          exists ? 'edit' : 'create'
        )
      ) {
        return;
      }
      await upsertToCollection('dispatches', dispatch);
      // 派車單儲存後，背景自動補錄當天每小時及本筆派車單目的地時段天氣紀錄
      void get().syncWeatherForDate(dispatch.date, false);
    },

    deleteDispatch: async (id) => {
      if (!guardPermission(['dispatch', 'dispatches'], 'delete')) return;
      const targetDispatch = get().dispatches.find((d) => d.id === id);
      const linkedIds = targetDispatch
        ? new Set(getLinkedOutsourcedReturnIds(targetDispatch))
        : new Set<string>();
      const linkedPendingOutboundIds = new Set(
        targetDispatch?.pendingOutboundIds || []
      );

      await removeFromCollection('dispatches', id);

      // 若該派車單關聯了「待送出物料」，自動恢復為待派送狀態以便重新安排派車
      const linkedPendingOutbounds = get().pendingOutbounds.filter(
        (p) => p.dispatchId === id || linkedPendingOutboundIds.has(p.id)
      );
      for (const po of linkedPendingOutbounds) {
        await get().savePendingOutbound({
          id: po.id,
          items: po.items,
          materialSummary: po.materialSummary,
          notes: po.notes || '',
          createdAt: po.createdAt,
          status: 'pending',
        });
      }

      // 若該派車單關聯了「託外物料回廠」且尚未回廠入庫，自動恢復為待派車以便重新安排空檔（完整保留多筆 items）
      const linkedReturns = get().outsourcedReturns.filter(
        (r) =>
          (r.dispatchId === id || linkedIds.has(r.id)) &&
          r.status !== 'returned' &&
          r.status !== 'warehoused'
      );
      for (const ret of linkedReturns) {
        await get().saveOutsourcedReturn({
          id: ret.id,
          vendorId: ret.vendorId,
          materialName: ret.materialName,
          containerType: ret.containerType,
          containerQty: ret.containerQty,
          ...(ret.items ? { items: ret.items } : {}),
          ...(ret.materialId ? { materialId: ret.materialId } : {}),
          ...(ret.unitType ? { unitType: ret.unitType } : {}),
          notes: ret.notes || '',
          createdAt: ret.createdAt,
          status: 'pending',
        });
      }
    },

    savePendingOutbound: async (item) => {
      const exists = get().pendingOutbounds.some((x) => x.id === item.id);
      if (
        !guardPermission(
          ['dispatch', 'dispatches'],
          exists ? 'edit' : 'create'
        )
      ) {
        return;
      }
      set((state) => {
        const idx = state.pendingOutbounds.findIndex((x) => x.id === item.id);
        const nextList =
          idx >= 0
            ? state.pendingOutbounds.map((x, i) => (i === idx ? item : x))
            : [item, ...state.pendingOutbounds];
        return { pendingOutbounds: nextList };
      });
      persistCache();

      if (get().connectionStatus === 'offline') return;
      try {
        await setDoc(doc(db, 'pendingOutbounds', item.id), item);
      } catch (e) {
        console.warn('pendingOutbounds 雲端寫入改存本機:', e);
      }
    },

    deletePendingOutbound: async (id) => {
      if (!guardPermission(['dispatch', 'dispatches'], 'delete')) return;
      set((state) => ({
        pendingOutbounds: state.pendingOutbounds.filter((x) => x.id !== id),
      }));
      persistCache();

      if (get().connectionStatus === 'offline') return;
      try {
        await deleteDoc(doc(db, 'pendingOutbounds', id));
      } catch (e) {
        console.warn('pendingOutbounds 雲端刪除僅套用本機:', e);
      }
    },

    syncWeatherForDate: async (dateStr, forceRefresh = false) => {
      if (!dateStr) return null;
      const { dispatches, vendors, dailyWeatherRecords } = get();
      const dayDispatches = dispatches
        .filter((d) => d.date === dateStr)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

      // 僅於當日有派車單時，自動紀錄該日每小時及每筆派車單目的地時段天氣
      if (dayDispatches.length === 0) return dailyWeatherRecords[dateStr] ?? null;

      const existingRecord = dailyWeatherRecords[dateStr];
      const allDispatchesHaveWeather = dayDispatches.every(
        (d) => Array.isArray(d.weatherLogs) && d.weatherLogs.length > 0
      );

      // 若當日每小時天氣與每筆派車單皆已有紀錄且非強制更新，直接沿用避免重複呼叫 API
      if (
        !forceRefresh &&
        existingRecord &&
        Object.keys(existingRecord.hours || {}).length >= 24 &&
        allDispatchesHaveWeather
      ) {
        return existingRecord;
      }

      const { dailyRecord, dispatchUpdates } =
        await syncDateAndDispatchesWeather(
          dateStr,
          dayDispatches,
          vendors,
          forceRefresh
        );

      // 1. 寫入當日每小時天氣紀錄（本機快取 + Firestore dailyWeather）
      set((state) => ({
        dailyWeatherRecords: {
          ...state.dailyWeatherRecords,
          [dateStr]: dailyRecord,
        },
      }));

      // 2. 將每筆派車單對應時段之目的地縣市／區域天氣確實回寫至該派車單（供後續查詢）
      const updateMap = new Map(
        dispatchUpdates.map((u) => [u.dispatchId, u])
      );
      const updatedDispatchesToPersist: Dispatch[] = [];

      set((state) => ({
        dispatches: state.dispatches.map((d) => {
          const upd = updateMap.get(d.id);
          if (!upd) return d;
          const nextDispatch: Dispatch = {
            ...d,
            weatherLogs: upd.weatherLogs,
            weatherSummary: upd.weatherSummary,
          };
          updatedDispatchesToPersist.push(nextDispatch);
          return nextDispatch;
        }),
      }));

      persistCache();

      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'dailyWeather', dailyRecord.id), dailyRecord);
        } catch (e) {
          console.warn('dailyWeather 雲端寫入改存本機:', e);
        }
        for (const d of updatedDispatchesToPersist) {
          try {
            await setDoc(doc(db, 'dispatches', d.id), d);
          } catch (e) {
            console.warn('dispatch 天氣欄位雲端寫入改存本機:', e);
          }
        }
      }

      return dailyRecord;
    },

    saveOutsourcedReturn: async (item) => {
      const exists = get().outsourcedReturns.some((x) => x.id === item.id);
      if (
        !guardPermission(
          ['outsourcedReturns', 'dispatch', 'dispatches', 'daily'],
          exists ? 'edit' : 'create'
        )
      ) {
        return;
      }
      set((state) => {
        const idx = state.outsourcedReturns.findIndex((x) => x.id === item.id);
        const nextList =
          idx >= 0
            ? state.outsourcedReturns.map((x, i) => (i === idx ? item : x))
            : [item, ...state.outsourcedReturns];
        return { outsourcedReturns: nextList };
      });
      persistCache();

      if (get().connectionStatus === 'offline') return;

      try {
        await setDoc(doc(db, 'outsourcedReturns', item.id), item);
      } catch (e) {
        console.warn('outsourcedReturns 雲端寫入改存本機:', e);
      }
    },

    deleteOutsourcedReturn: async (id) => {
      if (
        !guardPermission(
          ['outsourcedReturns', 'dispatch', 'dispatches', 'daily'],
          'delete'
        )
      ) {
        return;
      }
      const targetRet = get().outsourcedReturns.find((x) => x.id === id);

      set((state) => ({
        outsourcedReturns: state.outsourcedReturns.filter((x) => x.id !== id),
      }));
      persistCache();

      if (get().connectionStatus !== 'offline') {
        try {
          await deleteDoc(doc(db, 'outsourcedReturns', id));
        } catch (e) {
          console.warn('outsourcedReturns 雲端刪除僅套用本機:', e);
        }
      }

      // 若該託外回廠紀錄曾併入某張未回廠派車單，同步更新該派車單的回程物料清單
      if (targetRet?.dispatchId) {
        const linkedDispatch = get().dispatches.find(
          (d) => d.id === targetRet.dispatchId
        );
        if (linkedDispatch && !linkedDispatch.returnedToFactoryAt) {
          const remainingIds = getLinkedOutsourcedReturnIds(
            linkedDispatch
          ).filter((rid) => rid !== id);
          const remainingReturns = get().outsourcedReturns.filter(
            (r) => r.dispatchId === linkedDispatch.id || remainingIds.includes(r.id)
          );
          const nextReturnItems = remainingReturns.flatMap((r) =>
            getOutsourcedReturnItems(r)
          );
          const split = getDispatchSplitCargo(linkedDispatch);
          const nextDispatch: Dispatch = {
            id: linkedDispatch.id,
            driverId: linkedDispatch.driverId,
            vehicleId: linkedDispatch.vehicleId,
            date: linkedDispatch.date,
            startTime: linkedDispatch.startTime,
            endTime: linkedDispatch.endTime,
            hours: linkedDispatch.hours,
            vendorId: linkedDispatch.vendorId,
            color: linkedDispatch.color,
            ...(linkedDispatch.departedAt
              ? { departedAt: linkedDispatch.departedAt }
              : {}),
            ...(linkedDispatch.arrivedAt
              ? { arrivedAt: linkedDispatch.arrivedAt }
              : {}),
            ...(split.outboundItems.length > 0
              ? {
                  cargoItems: split.outboundItems,
                  materialSummary: formatCargoSlashLine(split.outboundItems),
                  cargoMaterialName:
                    split.outboundItems.length === 1
                      ? split.outboundItems[0].materialName
                      : `${split.outboundItems[0].materialName} 等 ${split.outboundItems.length} 項`,
                  cargoContainerType: split.outboundItems[0].containerType,
                  cargoContainerQty: summarizeCargoItems(split.outboundItems)
                    .totalQty,
                }
              : {}),
            ...(remainingIds.length > 0
              ? {
                  outsourcedReturnId: remainingIds[0],
                  outsourcedReturnIds: remainingIds,
                }
              : {}),
            ...(nextReturnItems.length > 0
              ? {
                  returnCargoItems: nextReturnItems,
                  returnMaterialSummary: formatCargoSlashLine(nextReturnItems),
                }
              : {}),
          };
          await upsertToCollection('dispatches', nextDispatch);
        }
      }
    },

    completeReturnToFactory: async (dispatchIds, returnedAt) => {
      const idSet = new Set(dispatchIds);
      const targetDispatches = get().dispatches.filter((d) => idSet.has(d.id));

      for (const d of targetDispatches) {
        await upsertToCollection('dispatches', {
          ...d,
          returnedToFactoryAt: returnedAt,
        });
      }

      const linkedReturnIds = new Set<string>();
      for (const d of targetDispatches) {
        for (const rid of getLinkedOutsourcedReturnIds(d)) {
          linkedReturnIds.add(rid);
        }
      }

      let returnedMaterials = 0;
      const matchedDispatchIdsWithReturnRecord = new Set<string>();
      const currentReturns = get().outsourcedReturns;
      for (const ret of currentReturns) {
        const isLinked =
          (ret.dispatchId && idSet.has(ret.dispatchId)) ||
          linkedReturnIds.has(ret.id);
        if (!isLinked) continue;

        const linkedDispatch = targetDispatches.find(
          (d) =>
            d.id === ret.dispatchId ||
            getLinkedOutsourcedReturnIds(d).includes(ret.id)
        );
        if (linkedDispatch) {
          matchedDispatchIdsWithReturnRecord.add(linkedDispatch.id);
        }

        if (ret.status === 'warehoused') continue;

        const nextRet: OutsourcedReturn = {
          ...ret,
          status: 'returned',
          returnedAt,
          ...(linkedDispatch?.driverId
            ? { returnedByDriverId: linkedDispatch.driverId }
            : {}),
        };
        await get().saveOutsourcedReturn(nextRet);
        returnedMaterials++;
      }

      // 防漏機制：若派車單有直接登錄的順道回廠物料，但尚未有對應託外回廠紀錄，自動建立一筆待倉管入庫
      for (const d of targetDispatches) {
        if (matchedDispatchIdsWithReturnRecord.has(d.id)) continue;
        const split = getDispatchSplitCargo(d);
        if (split.returnItems.length === 0) continue;

        const summary = summarizeCargoItems(split.returnItems);
        const first = split.returnItems[0];
        const autoReturnId = `OR-RT-${d.id}`;
        const autoRet: OutsourcedReturn = {
          id: autoReturnId,
          vendorId: d.vendorId,
          materialName:
            split.returnItems.length === 1
              ? first.materialName
              : `${first.materialName} 等 ${split.returnItems.length} 項`,
          containerType: first.containerType,
          containerQty: summary.totalQty,
          items: split.returnItems,
          ...(split.returnItems.length === 1 && first.materialId
            ? { materialId: first.materialId }
            : {}),
          ...(split.returnItems.length === 1 && first.unitType
            ? { unitType: first.unitType }
            : {}),
          notes: '由派車單順道回廠自動匯入',
          createdAt: returnedAt,
          status: 'returned',
          dispatchId: d.id,
          dispatchedDate: d.date,
          dispatchedStartTime: d.startTime,
          dispatchedEndTime: d.endTime,
          dispatchedDriverId: d.driverId,
          dispatchedVehicleId: d.vehicleId,
          returnedAt,
          returnedByDriverId: d.driverId,
        };
        await get().saveOutsourcedReturn(autoRet);
        await upsertToCollection('dispatches', {
          ...d,
          returnedToFactoryAt: returnedAt,
          outsourcedReturnId: autoReturnId,
          outsourcedReturnIds: [autoReturnId],
        });
        returnedMaterials++;
      }

      return {
        completedDispatches: targetDispatches.length,
        returnedMaterials,
      };
    },

    markOutsourcedReturnWarehoused: async (ids, warehousedAt, warehouseNote) => {
      const idSet = new Set(ids);
      const targets = get().outsourcedReturns.filter((r) => idSet.has(r.id));
      for (const ret of targets) {
        const nextRet: OutsourcedReturn = {
          ...ret,
          status: 'warehoused',
          warehousedAt,
          ...(warehouseNote?.trim()
            ? { warehouseNote: warehouseNote.trim() }
            : ret.warehouseNote
              ? { warehouseNote: ret.warehouseNote }
              : {}),
        };
        await get().saveOutsourcedReturn(nextRet);
      }
    },

    revertOutsourcedReturnToReturned: async (id) => {
      const ret = get().outsourcedReturns.find((r) => r.id === id);
      if (!ret) return;
      const rest: OutsourcedReturn = {
        id: ret.id,
        vendorId: ret.vendorId,
        materialName: ret.materialName,
        containerType: ret.containerType,
        containerQty: ret.containerQty,
        ...(ret.items ? { items: ret.items } : {}),
        ...(ret.materialId ? { materialId: ret.materialId } : {}),
        ...(ret.unitType ? { unitType: ret.unitType } : {}),
        notes: ret.notes || '',
        createdAt: ret.createdAt,
        status: 'returned',
        ...(ret.dispatchId ? { dispatchId: ret.dispatchId } : {}),
        ...(ret.dispatchedDate ? { dispatchedDate: ret.dispatchedDate } : {}),
        ...(ret.dispatchedStartTime
          ? { dispatchedStartTime: ret.dispatchedStartTime }
          : {}),
        ...(ret.dispatchedEndTime
          ? { dispatchedEndTime: ret.dispatchedEndTime }
          : {}),
        ...(ret.dispatchedDriverId
          ? { dispatchedDriverId: ret.dispatchedDriverId }
          : {}),
        ...(ret.dispatchedVehicleId
          ? { dispatchedVehicleId: ret.dispatchedVehicleId }
          : {}),
        ...(ret.returnedAt ? { returnedAt: ret.returnedAt } : {}),
        ...(ret.returnedByDriverId
          ? { returnedByDriverId: ret.returnedByDriverId }
          : {}),
      };
      await get().saveOutsourcedReturn(rest);
    },

    saveMaintenancePreset: async (preset) => {
      const exists = get().maintenancePresets.some((x) => x.id === preset.id);
      if (!guardPermission(['vehicles'], exists ? 'edit' : 'create')) return;
      set((state) => {
        const idx = state.maintenancePresets.findIndex(
          (x) => x.id === preset.id
        );
        const nextList =
          idx >= 0
            ? state.maintenancePresets.map((x, i) => (i === idx ? preset : x))
            : [...state.maintenancePresets, preset];
        return { maintenancePresets: nextList };
      });
      persistCache();

      if (get().connectionStatus === 'offline') return;

      try {
        await setDoc(doc(db, 'maintenancePresets', preset.id), preset);
      } catch (e) {
        console.warn('maintenancePresets 雲端寫入改存本機:', e);
      }
    },

    deleteMaintenancePreset: async (id) => {
      if (!guardPermission(['vehicles'], 'delete')) return;
      set((state) => ({
        maintenancePresets: state.maintenancePresets.filter((x) => x.id !== id),
      }));
      persistCache();

      if (get().connectionStatus === 'offline') return;

      try {
        await deleteDoc(doc(db, 'maintenancePresets', id));
      } catch (e) {
        console.warn('maintenancePresets 雲端刪除僅套用本機:', e);
      }
    },

    saveMaterial: async (material) => {
      const exists = get().materials.some((x) => x.id === material.id);
      if (!guardPermission(['materials'], exists ? 'edit' : 'create')) return;
      set((state) => {
        const idx = state.materials.findIndex((x) => x.id === material.id);
        const nextList =
          idx >= 0
            ? state.materials.map((x, i) => (i === idx ? material : x))
            : [material, ...state.materials];
        return { materials: nextList };
      });
      persistCache();

      if (get().connectionStatus === 'offline') return;

      try {
        await setDoc(doc(db, 'materials', material.id), material);
      } catch (e) {
        console.warn('materials 雲端寫入改存本機:', e);
      }
    },

    deleteMaterial: async (id) => {
      if (!guardPermission(['materials'], 'delete')) return;
      set((state) => ({
        materials: state.materials.filter((x) => x.id !== id),
      }));
      persistCache();

      if (get().connectionStatus === 'offline') return;

      try {
        await deleteDoc(doc(db, 'materials', id));
      } catch (e) {
        console.warn('materials 雲端刪除僅套用本機:', e);
      }
    },

    addContainerType: async (rawName, initialQty = 0) => {
      if (!guardPermission(['materials'], 'create')) {
        return { ok: false, error: '權限不足，無法新增物料容器' };
      }
      const name = rawName.trim();
      if (!name) return { ok: false, error: '請輸入物料容器名稱' };
      const current = get().containerTypes;
      if (current.includes(name)) {
        return { ok: false, error: `容器「${name}」已存在` };
      }
      const safeQty = Math.max(0, Math.floor(Number(initialQty) || 0));
      const nextList = [...current, name];
      const nextQuantities = {
        ...get().containerQuantities,
        [name]: safeQty,
      };
      set({
        containerTypes: nextList,
        containerQuantities: nextQuantities,
      });
      persistCache();
      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'materialContainers', 'list'), {
            items: nextList,
            quantities: nextQuantities,
          });
        } catch (e) {
          console.warn('materialContainers 雲端寫入改存本機:', e);
        }
      }
      return { ok: true };
    },

    renameContainerType: async (oldName, rawNewName, nextBaseQty) => {
      if (!guardPermission(['materials'], 'edit')) {
        return { ok: false, error: '權限不足，無法修改物料容器' };
      }
      const newName = rawNewName.trim();
      if (!newName) return { ok: false, error: '請輸入新的物料容器名稱' };
      const current = get().containerTypes;
      if (oldName !== newName && current.includes(newName)) {
        return { ok: false, error: `容器「${newName}」已存在` };
      }
      const nextList = current.map((c) => (c === oldName ? newName : c));
      const nextQuantities = { ...get().containerQuantities };
      const existingQty = nextQuantities[oldName] ?? 0;
      if (oldName !== newName) {
        delete nextQuantities[oldName];
      }
      nextQuantities[newName] =
        nextBaseQty !== undefined
          ? Math.max(0, Math.floor(Number(nextBaseQty) || 0))
          : existingQty;

      set({
        containerTypes: nextList,
        containerQuantities: nextQuantities,
      });
      persistCache();

      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'materialContainers', 'list'), {
            items: nextList,
            quantities: nextQuantities,
          });
        } catch (e) {
          console.warn('materialContainers 雲端更新改存本機:', e);
        }
      }

      // 若名稱異動，同步更新使用舊容器名稱的物料主檔
      if (oldName !== newName) {
        const affectedMaterials = get().materials.filter(
          (m) => m.defaultContainerType === oldName
        );
        for (const mat of affectedMaterials) {
          await get().saveMaterial({
            ...mat,
            defaultContainerType: newName,
          });
        }
      }

      return { ok: true };
    },

    updateContainerQuantity: async (name, baseQty) => {
      if (!guardPermission(['materials'], 'edit')) {
        return { ok: false, error: '權限不足，無法修改容器數量' };
      }
      const safeQty = Math.max(0, Math.floor(Number(baseQty) || 0));
      const nextList = get().containerTypes;
      const nextQuantities = {
        ...get().containerQuantities,
        [name]: safeQty,
      };
      set({ containerQuantities: nextQuantities });
      persistCache();
      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'materialContainers', 'list'), {
            items: nextList,
            quantities: nextQuantities,
          });
        } catch (e) {
          console.warn('materialContainers 數量雲端更新改存本機:', e);
        }
      }
      return { ok: true };
    },

    deleteContainerType: async (name) => {
      if (!guardPermission(['materials'], 'delete')) {
        return { ok: false, error: '權限不足，無法刪除物料容器' };
      }
      const usedMaterials = get().materials.filter(
        (m) => m.defaultContainerType === name
      );
      if (usedMaterials.length > 0) {
        return {
          ok: false,
          error: `物料容器「${name}」目前有 ${usedMaterials.length} 項物料正在使用，無法刪除！`,
        };
      }
      const current = get().containerTypes;
      if (current.length <= 1) {
        return { ok: false, error: '系統至少需保留 1 種物料容器，無法全部刪除' };
      }
      const nextList = current.filter((c) => c !== name);
      const nextQuantities = { ...get().containerQuantities };
      delete nextQuantities[name];
      set({
        containerTypes: nextList,
        containerQuantities: nextQuantities,
      });
      persistCache();
      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'materialContainers', 'list'), {
            items: nextList,
            quantities: nextQuantities,
          });
        } catch (e) {
          console.warn('materialContainers 雲端刪除改存本機:', e);
        }
      }
      return { ok: true };
    },

    saveFuelLog: async (vehicleId, log, isNew) => {
      if (
        !guardPermission(
          ['vehicles', 'daily', 'dispatches'],
          isNew ? 'create' : 'edit'
        )
      ) {
        return;
      }
      const target = get().vehicles.find((v) => v.id === vehicleId);
      if (!target) return;

      const inputMil = Number(log.preMileage || 0);
      const nextMileage =
        inputMil > Number(target.totalMileage || 0)
          ? inputMil
          : target.totalMileage;

      const existingLogs = target.fuelLogs || [];
      const nextFuelLogs = isNew
        ? [...existingLogs, log]
        : existingLogs.map((item) => (item.id === log.id ? log : item));

      await upsertToCollection('vehicles', {
        ...target,
        totalMileage: nextMileage,
        fuelLogs: nextFuelLogs,
      });
    },

    deleteFuelLog: async (vehicleId, logId) => {
      if (!guardPermission(['vehicles'], 'delete')) return;
      const target = get().vehicles.find((v) => v.id === vehicleId);
      if (!target) return;

      await upsertToCollection('vehicles', {
        ...target,
        fuelLogs: (target.fuelLogs || []).filter((l) => l.id !== logId),
      });
    },

    saveMaintenanceLog: async (vehicleId, log, isNew) => {
      if (!guardPermission(['vehicles'], isNew ? 'create' : 'edit')) return;
      const target = get().vehicles.find((v) => v.id === vehicleId);
      if (!target) return;

      const inputMil = Number(log.preMileage || 0);
      const currentTotalMil = Number(target.totalMileage || 0);
      const nextMileage =
        Number.isFinite(inputMil) && inputMil > currentTotalMil
          ? inputMil
          : target.totalMileage;

      const existingLogs = target.maintenanceLogs || [];
      const nextMainLogs = isNew
        ? [...existingLogs, log]
        : existingLogs.map((item) => (item.id === log.id ? log : item));

      const nextInMaintenance = nextMainLogs.some((m) =>
        Boolean(m.stayInGarage)
      );

      await upsertToCollection('vehicles', {
        ...target,
        totalMileage: nextMileage,
        inMaintenance: nextInMaintenance,
        maintenanceLogs: nextMainLogs,
      });
    },

    deleteMaintenanceLog: async (vehicleId, logId) => {
      if (!guardPermission(['vehicles'], 'delete')) return;
      const target = get().vehicles.find((v) => v.id === vehicleId);
      if (!target) return;

      const nextMainLogs = (target.maintenanceLogs || []).filter(
        (l) => l.id !== logId
      );
      const nextInMaintenance = nextMainLogs.some((m) =>
        Boolean(m.stayInGarage)
      );

      await upsertToCollection('vehicles', {
        ...target,
        inMaintenance: nextInMaintenance,
        maintenanceLogs: nextMainLogs,
      });
    },
  };
});
