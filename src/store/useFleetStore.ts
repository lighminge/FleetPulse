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
  DEFAULT_CONTAINER_TYPES,
  type ConnectionStatus,
  type Dispatch,
  type Driver,
  type DriverLeave,
  type FuelLog,
  type MaintenanceLog,
  type MaintenancePreset,
  type Material,
  type OutsourcedReturn,
  type Vehicle,
  type Vendor,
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
    name: string
  ) => Promise<{ ok: boolean; error?: string }>;
  renameContainerType: (
    oldName: string,
    newName: string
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
    });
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

    // 物料容器主檔：優先雲端同步；若規則未開放則維持本機持久化
    const unsubContainers = onSnapshot(
      doc(db, 'materialContainers', 'list'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { items?: unknown };
          if (Array.isArray(data.items) && data.items.length > 0) {
            const cleaned = data.items
              .map((x) => String(x || '').trim())
              .filter(Boolean);
            if (cleaned.length > 0) {
              set({ containerTypes: cleaned });
              persistCache();
            }
          }
        }
      },
      (err) => {
        console.warn('materialContainers 雲端監聽改用本機備援:', err);
      }
    );
    unsubscribers.push(unsubContainers);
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
      const targetDispatch = get().dispatches.find((d) => d.id === id);
      const linkedIds = targetDispatch
        ? new Set(getLinkedOutsourcedReturnIds(targetDispatch))
        : new Set<string>();

      await removeFromCollection('dispatches', id);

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

    saveOutsourcedReturn: async (item) => {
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

    addContainerType: async (rawName) => {
      const name = rawName.trim();
      if (!name) return { ok: false, error: '請輸入物料容器名稱' };
      const current = get().containerTypes;
      if (current.includes(name)) {
        return { ok: false, error: `容器「${name}」已存在` };
      }
      const nextList = [...current, name];
      set({ containerTypes: nextList });
      persistCache();
      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'materialContainers', 'list'), {
            items: nextList,
          });
        } catch (e) {
          console.warn('materialContainers 雲端寫入改存本機:', e);
        }
      }
      return { ok: true };
    },

    renameContainerType: async (oldName, rawNewName) => {
      const newName = rawNewName.trim();
      if (!newName) return { ok: false, error: '請輸入新的物料容器名稱' };
      const current = get().containerTypes;
      if (oldName === newName) return { ok: true };
      if (current.includes(newName)) {
        return { ok: false, error: `容器「${newName}」已存在` };
      }
      const nextList = current.map((c) => (c === oldName ? newName : c));
      set({ containerTypes: nextList });
      persistCache();

      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'materialContainers', 'list'), {
            items: nextList,
          });
        } catch (e) {
          console.warn('materialContainers 雲端更新改存本機:', e);
        }
      }

      // 同步更新使用舊容器名稱的物料主檔
      const affectedMaterials = get().materials.filter(
        (m) => m.defaultContainerType === oldName
      );
      for (const mat of affectedMaterials) {
        await get().saveMaterial({
          ...mat,
          defaultContainerType: newName,
        });
      }

      return { ok: true };
    },

    deleteContainerType: async (name) => {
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
      set({ containerTypes: nextList });
      persistCache();
      if (get().connectionStatus !== 'offline') {
        try {
          await setDoc(doc(db, 'materialContainers', 'list'), {
            items: nextList,
          });
        } catch (e) {
          console.warn('materialContainers 雲端刪除改存本機:', e);
        }
      }
      return { ok: true };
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
