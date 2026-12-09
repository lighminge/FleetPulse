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
  /** 回程順道回廠物料摘要（物料名稱/容器/數量） */
  returnMaterialSummary?: string;
}

export type ConnectionStatus = 'connecting' | 'online' | 'offline';
