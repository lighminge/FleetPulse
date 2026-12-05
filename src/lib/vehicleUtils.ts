import type { Vehicle } from '../types/fleet';

/** 判斷車輛是否因「留廠檢修」處於維修中狀態（已報廢車輛除外） */
export function isVehicleInMaintenance(v?: Vehicle | null): boolean {
  if (!v || v.isScrapped === '是') return false;
  return Boolean(
    v.inMaintenance || (v.maintenanceLogs || []).some((m) => m.stayInGarage)
  );
}

/** 判斷車輛目前是否可供派車（未報廢且非維修中） */
export function isVehicleDispatchable(v?: Vehicle | null): boolean {
  if (!v) return false;
  if (v.isScrapped === '是') return false;
  return !isVehicleInMaintenance(v);
}
