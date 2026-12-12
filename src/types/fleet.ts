export type FuelType = '柴油' | '92無鉛' | '95無鉛' | '98無鉛';
export type VehicleType = '貨車' | '小客車';
export type YesNo = '否' | '是';
export type Gender = '男' | '女';
export type LeaveType =
  | '特休'
  | '事假'
  | '病假'
  | '公假'
  | '婚假'
  | '喪假'
  | '補休'
  | '其他';
export type LeavePeriod = '全天' | '上午' | '下午' | '自訂時段';

export interface DriverLeave {
  id: string;
  driverId: string;
  date: string;
  leaveType: LeaveType | string;
  period: LeavePeriod | string;
  startTime?: string;
  endTime?: string;
  hours?: string;
  deputy?: string;
  reason?: string;
}

export interface FuelLog {
  id: string;
  date: string;
  preMileage: number | string;
  type: FuelType | string;
  liters: number | string;
  cost: number | string;
}

export interface MaintenanceItem {
  name: string;
  price: number;
}

export type MaintenancePresetCategory =
  | 'purpose'
  | 'garage'
  | 'suggestion'
  | 'partItem';

export interface MaintenancePreset {
  id: string;
  category: MaintenancePresetCategory;
  label: string;
  defaultPrice?: number;
}

export interface MaintenanceLog {
  id: string;
  date: string;
  purpose: string;
  garage: string;
  /** 舊版欄位保留向下相容 */
  changedParts?: YesNo | string;
  /** 留廠檢修（勾選後車輛狀態自動變更為「維修中」且禁止派車） */
  stayInGarage?: boolean;
  /** 是否曾進行留廠檢修（完修取消勾選後保留紀錄） */
  hadStayInGarage?: boolean;
  /** 完修出廠日期 (YYYY-MM-DD) */
  repairCompletedDate?: string;
  /** 本次留廠檢修總日數 */
  garageStayDays?: number;
  items: MaintenanceItem[];
  totalCost: number;
  preMileage: number | string;
  suggestion: string;
}

export interface Vehicle {
  id: string;
  plate: string;
  type: VehicleType | string;
  brand: string;
  model: string;
  purchaseDate: string;
  purchaseCost: number | string;
  fuelType: FuelType | string;
  totalMileage: number | string;
  isScrapped: YesNo | string;
  scrapDate: string;
  /** 是否因留廠檢修處於維修中 */
  inMaintenance?: boolean;
  notes: string;
  fuelLogs: FuelLog[];
  maintenanceLogs: MaintenanceLog[];
}

export interface Driver {
  id: string;
  name: string;
  gender: Gender | string;
  department: string;
  phone: string;
  deputy: string;
  other: string;
  licenses: string;
  medical: string;
  leaveLogs?: DriverLeave[];
}

export interface Vendor {
  id: string;
  name: string;
  taxId: string;
  nature: string;
  owner: string;
  contact: string;
  fax: string;
  phone1: string;
  phone2: string;
  postalCode?: string;
  city?: string;
  district?: string;
  address1: string;
  postalCode2?: string;
  city2?: string;
  district2?: string;
  address2: string;
  notes: string;
}

export const DEFAULT_CONTAINER_TYPES: string[] = [
  '鐵桶',
  '塑膠箱',
  '紙箱',
  '折疊籠',
];

export type MaterialContainerType = string;
export type MaterialUnitType = 'PCS' | 'KG';

export interface CargoItem {
  id: string;
  materialId?: string;
  materialName: string;
  containerType: MaterialContainerType;
  containerQty: number;
  unitType?: MaterialUnitType;
}

export type OutsourcedReturnStatus =
  | 'pending'
  | 'dispatched'
  | 'returned'
  | 'warehoused';

export interface Material {
  id: string;
  code?: string;
  name: string;
  spec?: string;
  defaultContainerType: MaterialContainerType;
  unitType: MaterialUnitType;
  quantity: number;
  notes?: string;
  updatedAt?: string;
}

export interface OutsourcedReturn {
  id: string;
  vendorId: string;
  materialId?: string;
  materialName: string;
  unitType?: MaterialUnitType;
  containerType: MaterialContainerType;
  containerQty: number;
  /** 多筆託外回廠物料明細清單 */
  items?: CargoItem[];
  notes?: string;
  createdAt: string;
  status: OutsourcedReturnStatus;
  dispatchId?: string;
  dispatchedDate?: string;
  dispatchedStartTime?: string;
  dispatchedEndTime?: string;
  dispatchedDriverId?: string;
  dispatchedVehicleId?: string;
  /** 司機點選「回到廠區」並完成對應派車單的回廠時間 */
  returnedAt?: string;
  returnedByDriverId?: string;
  /** 倉管人員點選「物料入庫」的入庫時間與備註 */
  warehousedAt?: string;
  warehouseNote?: string;
}

export type PendingOutboundStatus = 'pending' | 'dispatched';

export interface PendingOutbound {
  id: string;
  /** 目的地廠商 ID（登錄待送出物料時可先留空，勾選派車時再指定廠商） */
  vendorId?: string;
  items: CargoItem[];
  materialSummary: string;
  notes?: string;
  createdAt: string;
  status: PendingOutboundStatus;
  dispatchId?: string;
  dispatchedDate?: string;
  dispatchedStartTime?: string;
  dispatchedEndTime?: string;
  dispatchedDriverId?: string;
  dispatchedVehicleId?: string;
}

export type WeatherIconType =
  | 'sunny'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'thunderstorm';

export interface HourlyWeatherEntry {
  /** 小時整點（0 ~ 23） */
  hour: number;
  /** 天氣名稱：晴、晴時多雲、陰、霧、細雨、雨、雷雨 */
  condition: string;
  icon: WeatherIconType;
  /** 溫度 (°C) */
  tempC?: number;
  /** 降雨機率 (%) */
  rainProb?: number;
  /** 對應區域（派車時段內以目的地縣市及鄉鎮市區為主） */
  regionLabel: string;
  city?: string;
  district?: string;
  /** 該小時涵蓋的派車單 ID 清單 */
  dispatchIds?: string[];
  source: 'open-meteo' | 'estimated' | 'manual';
  recordedAt: string;
}

export interface DailyWeatherRecord {
  /** YYYY-MM-DD（作為文件 ID） */
  id: string;
  date: string;
  /** 當日 0 ~ 23 時的每小時天氣紀錄（key 為 "00" ~ "23"） */
  hours: Record<string, HourlyWeatherEntry>;
  updatedAt: string;
}

export interface Dispatch {
  id: string;
  driverId: string;
  vehicleId: string;
  date: string;
  startTime: string;
  endTime: string;
  hours: string;
  vendorId: string;
  color: string;
  departedAt?: string;
  arrivedAt?: string;
  /** 司機點選「回到廠區」完成此趟派車單的時間 */
  returnedToFactoryAt?: string;
  outsourcedReturnId?: string;
  /** 關聯的「託外物料回廠」單號清單（支援一車併入多張待回廠單） */
  outsourcedReturnIds?: string[];
  materialSummary?: string;
  cargoMaterialId?: string;
  cargoMaterialName?: string;
  cargoContainerType?: MaterialContainerType;
  cargoContainerQty?: number;
  /** 去程送出物料明細清單（相容舊純回廠單） */
  cargoItems?: CargoItem[];
  /** 回程順道回廠（或純回廠）物料明細清單 */
  returnCargoItems?: CargoItem[];
  /** 關聯的「待送出物料」單號清單（於派車排程勾選派車時寫入） */
  pendingOutboundIds?: string[];
  /** 回程順道回廠物料摘要（物料名稱/容器/數量） */
  returnMaterialSummary?: string;
  /** 本筆派車單當天該時段之每小時目的地天氣紀錄（供後續查詢） */
  weatherLogs?: HourlyWeatherEntry[];
  /** 派車時段目的地天氣摘要（例如「09:00 晴 26°C · 10:00 陰 25°C」） */
  weatherSummary?: string;
}

export type ConnectionStatus = 'connecting' | 'online' | 'offline';

export type AppModuleKey =
  | 'dashboard'
  | 'daily'
  | 'dispatch'
  | 'outsourcedReturns'
  | 'materials'
  | 'dispatches'
  | 'vehicles'
  | 'statistics'
  | 'drivers'
  | 'vendors'
  | 'system';

export interface ModulePermission {
  /** 是否可使用（瀏覽）此功能 */
  enabled: boolean;
  /** 是否可新增 */
  create: boolean;
  /** 是否可修改 */
  edit: boolean;
  /** 是否可刪除 */
  delete: boolean;
}

export type AccountPermissions = Record<AppModuleKey, ModulePermission>;

export interface SystemAccount {
  id: string;
  username: string;
  /** 經 PBKDF2-SHA256 加鹽雜湊後之密碼字串（空字串表示本機快取遮罩或編輯時不變更） */
  password: string;
  displayName: string;
  roleTitle?: string;
  /** 對應的司機人事 ID（空字串表示未綁定司機） */
  driverId?: string;
  phone?: string;
  email?: string;
  /** 對應之 Firebase Auth UID（啟用 Email/Password 驗證後自動寫入） */
  firebaseUid?: string;
  active: boolean;
  /** 系統內建最高管理者（例如 admin，不可刪除、不可停用） */
  isSystemAdmin?: boolean;
  permissions: AccountPermissions;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthSession {
  mode: 'account' | 'driver-quick';
  accountId?: string;
  username: string;
  displayName: string;
  roleTitle?: string;
  driverId?: string;
  isSystemAdmin?: boolean;
  /** Firebase Auth UID（供追蹤階段對應身分） */
  firebaseUid?: string;
  /** Firebase 驗證提供者類型（password | anonymous | local） */
  authProvider?: 'password' | 'anonymous' | 'local';
  loginAt: string;
  /** 登入階段自動到期時間戳記（毫秒） */
  expiresAt?: number;
}
