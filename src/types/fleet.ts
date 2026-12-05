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
  changedParts: YesNo | string;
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

export type MaterialContainerType = '鐵桶' | '塑膠箱' | '紙箱';
export type OutsourcedReturnStatus = 'pending' | 'dispatched';

export interface OutsourcedReturn {
  id: string;
  vendorId: string;
  materialName: string;
  containerType: MaterialContainerType;
  containerQty: number;
  notes?: string;
  createdAt: string;
  status: OutsourcedReturnStatus;
  dispatchId?: string;
  dispatchedDate?: string;
  dispatchedStartTime?: string;
  dispatchedEndTime?: string;
  dispatchedDriverId?: string;
  dispatchedVehicleId?: string;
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
  outsourcedReturnId?: string;
  materialSummary?: string;
}

export type ConnectionStatus = 'connecting' | 'online' | 'offline';
