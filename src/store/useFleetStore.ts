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
import type {
  ConnectionStatus,
  Dispatch,
  Driver,
  DriverLeave,
  FuelLog,
  MaintenanceLog,
  Vehicle,
  Vendor,
} from '../types/fleet';

const CACHE_KEY = 'dispatch_system_cache_v18';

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

interface CachedPayload {
  vehicles?: Vehicle[];
  drivers?: Driver[];
  vendors?: Vendor[];
  dispatches?: Dispatch[];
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

type CollectionKey = 'vehicles' | 'drivers' | 'vendors' | 'dispatches';

interface FleetState {
  user: User | null;
  connectionStatus: ConnectionStatus;
  vehicles: Vehicle[];
  drivers: Driver[];
  vendors: Vendor[];
  dispatches: Dispatch[];
  initialized: boolean;

  initSync: () => void;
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
    const { vehicles, drivers, vendors, dispatches } = get();
    saveLocalCache({ vehicles, drivers, vendors, dispatches });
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
  };

  return {
    user: null,
    connectionStatus: 'connecting',
    vehicles: cached.vehicles || [],
    drivers: cached.drivers || [],
    vendors: cached.vendors || [],
    dispatches: cached.dispatches || [],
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

    saveVehicle: async (vehicle) => {
      await upsertToCollection('vehicles', vehicle);
    },

    saveDriver: async (driver) => {
      await upsertToCollection('drivers', driver);
    },

    deleteDriver: async (id) => {
      await removeFromCollection('drivers', id);
    },

    saveDriverLeave: async (driverId, leave, isNew, previousDriverId) => {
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
      const target = get().drivers.find((d) => d.id === driverId);
      if (!target) return;

      await upsertToCollection('drivers', {
        ...target,
        leaveLogs: (target.leaveLogs || []).filter((l) => l.id !== leaveId),
      });
    },

    saveVendor: async (vendor) => {
      await upsertToCollection('vendors', vendor);
    },

    deleteVendor: async (id) => {
      await removeFromCollection('vendors', id);
    },

    saveDispatch: async (dispatch) => {
      await upsertToCollection('dispatches', dispatch);
    },

    deleteDispatch: async (id) => {
      await removeFromCollection('dispatches', id);
    },

    saveFuelLog: async (vehicleId, log, isNew) => {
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
      const target = get().vehicles.find((v) => v.id === vehicleId);
      if (!target) return;

      await upsertToCollection('vehicles', {
        ...target,
        fuelLogs: (target.fuelLogs || []).filter((l) => l.id !== logId),
      });
    },

    saveMaintenanceLog: async (vehicleId, log, isNew) => {
      const target = get().vehicles.find((v) => v.id === vehicleId);
      if (!target) return;

      const existingLogs = target.maintenanceLogs || [];
      const nextMainLogs = isNew
        ? [...existingLogs, log]
        : existingLogs.map((item) => (item.id === log.id ? log : item));

      await upsertToCollection('vehicles', {
        ...target,
        maintenanceLogs: nextMainLogs,
      });
    },

    deleteMaintenanceLog: async (vehicleId, logId) => {
      const target = get().vehicles.find((v) => v.id === vehicleId);
      if (!target) return;

      await upsertToCollection('vehicles', {
        ...target,
        maintenanceLogs: (target.maintenanceLogs || []).filter(
          (l) => l.id !== logId
        ),
      });
    },
  };
});
