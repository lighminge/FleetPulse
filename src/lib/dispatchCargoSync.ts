import {
  createCargoItemId,
  formatCargoSlashLine,
  getDispatchSplitCargo,
  getLinkedOutsourcedReturnIds,
  getOutsourcedReturnItems,
  summarizeCargoItems,
} from './cargoUtils';
import { formatClockString } from './dateUtils';
import type {
  CargoItem,
  Dispatch,
  MaterialContainerType,
  MaterialUnitType,
  OutsourcedReturn,
} from '../types/fleet';

export interface CargoDraftInput {
  materialId: string;
  materialName: string;
  unitType: MaterialUnitType | '';
  containerType: MaterialContainerType;
  containerQty: string;
}

export interface DualCargoEditorValue {
  outboundItems: CargoItem[];
  selectedExternalReturnIds: string[];
  manualReturnItems: CargoItem[];
  draftOutbound: CargoDraftInput;
  draftReturn: CargoDraftInput;
}

export function createEmptyDraft(
  defaultContainer: MaterialContainerType
): CargoDraftInput {
  return {
    materialId: '',
    materialName: '',
    unitType: '',
    containerType: defaultContainer,
    containerQty: '1',
  };
}

/** 從派車單與既有關聯託外回廠紀錄初始化雙向物料編輯狀態 */
export function initDualCargoEditorValue(
  dispatch: Dispatch,
  outsourcedReturns: OutsourcedReturn[]
): DualCargoEditorValue {
  const split = getDispatchSplitCargo(dispatch);
  const autoId = `OR-RT-${dispatch.id}`;
  const linkedIds = new Set(getLinkedOutsourcedReturnIds(dispatch));
  const linkedRecords = outsourcedReturns.filter(
    (r) => r.dispatchId === dispatch.id || linkedIds.has(r.id)
  );

  const manualRecord = linkedRecords.find((r) => r.id === autoId);
  const externalRecordIds = linkedRecords
    .filter((r) => r.id !== autoId)
    .map((r) => r.id);

  let manualReturnItems: CargoItem[] = [];
  if (manualRecord) {
    manualReturnItems = getOutsourcedReturnItems(manualRecord);
  } else if (externalRecordIds.length === 0 && split.returnItems.length > 0) {
    manualReturnItems = split.returnItems;
  }

  return {
    outboundItems: split.outboundItems,
    selectedExternalReturnIds: externalRecordIds,
    manualReturnItems,
    draftOutbound: createEmptyDraft('塑膠箱'),
    draftReturn: createEmptyDraft('鐵桶'),
  };
}

/** 計算指定廠商與派車單可勾選併入的既有託外回廠單 */
export function getAvailableVendorReturnsForDispatch(
  vendorId: string,
  dispatchId: string | null,
  selectedExternalReturnIds: string[],
  outsourcedReturns: OutsourcedReturn[]
): OutsourcedReturn[] {
  if (!vendorId) return [];
  const autoId = dispatchId ? `OR-RT-${dispatchId}` : '';
  return outsourcedReturns.filter((r) => {
    if (r.vendorId !== vendorId) return false;
    if (autoId && r.id === autoId) return false;
    if (r.status === 'pending') return true;
    if (
      dispatchId &&
      (r.dispatchId === dispatchId || selectedExternalReturnIds.includes(r.id))
    ) {
      return true;
    }
    return false;
  });
}

export interface SyncedCargoResult {
  dispatchPayload: Dispatch;
  returnsToSave: OutsourcedReturn[];
  returnIdsToDelete: string[];
  outboundCount: number;
  returnCount: number;
}

/**
 * 依據雙向物料編輯狀態組裝最新 Dispatch 並計算需同步寫入／刪除的 OutsourcedReturn 清單
 * 支援尚未回廠（dispatched）與已回廠（returned）兩種狀態無縫連動倉管待入庫
 */
export function buildSyncedDispatchCargo(
  baseDispatch: Dispatch,
  value: DualCargoEditorValue,
  outsourcedReturns: OutsourcedReturn[]
): SyncedCargoResult {
  const dispatchId = baseDispatch.id;
  const autoReturnId = `OR-RT-${dispatchId}`;
  const isAlreadyReturned = Boolean(baseDispatch.returnedToFactoryAt);

  // 1. 彙整去程送出物料（若草稿區已選取但未按加入，也自動納入避免遺漏）
  const finalOutboundItems: CargoItem[] = [...value.outboundItems];
  const trimmedOutDraft = value.draftOutbound.materialName.trim();
  if (trimmedOutDraft) {
    finalOutboundItems.push({
      id: createCargoItemId('cargo-draft'),
      ...(value.draftOutbound.materialId
        ? { materialId: value.draftOutbound.materialId }
        : {}),
      materialName: trimmedOutDraft,
      containerType: value.draftOutbound.containerType,
      containerQty: Math.max(
        1,
        Math.floor(Number(value.draftOutbound.containerQty) || 1)
      ),
      ...(value.draftOutbound.unitType
        ? { unitType: value.draftOutbound.unitType }
        : {}),
    });
  }

  // 2. 彙整現場補登的回程順道回廠物料
  const finalManualReturnItems: CargoItem[] = [...value.manualReturnItems];
  const trimmedRetDraft = value.draftReturn.materialName.trim();
  if (trimmedRetDraft) {
    finalManualReturnItems.push({
      id: createCargoItemId('ret-draft'),
      ...(value.draftReturn.materialId
        ? { materialId: value.draftReturn.materialId }
        : {}),
      materialName: trimmedRetDraft,
      containerType: value.draftReturn.containerType,
      containerQty: Math.max(
        1,
        Math.floor(Number(value.draftReturn.containerQty) || 1)
      ),
      ...(value.draftReturn.unitType
        ? { unitType: value.draftReturn.unitType }
        : {}),
    });
  }

  // 3. 彙整勾選併入的既有託外回廠單
  const availableExternal = getAvailableVendorReturnsForDispatch(
    baseDispatch.vendorId,
    dispatchId,
    value.selectedExternalReturnIds,
    outsourcedReturns
  );
  const validCheckedExternal = availableExternal.filter((r) =>
    value.selectedExternalReturnIds.includes(r.id)
  );
  const validCheckedExternalIds = validCheckedExternal.map((r) => r.id);

  const allLinkedReturnIds = [
    ...validCheckedExternalIds,
    ...(finalManualReturnItems.length > 0 ? [autoReturnId] : []),
  ];

  const finalReturnItems: CargoItem[] = [
    ...validCheckedExternal.flatMap((r) => getOutsourcedReturnItems(r)),
    ...finalManualReturnItems,
  ];

  const outboundSummary = summarizeCargoItems(finalOutboundItems);
  const firstOutbound = finalOutboundItems[0];

  const dispatchPayload: Dispatch = {
    id: baseDispatch.id,
    driverId: baseDispatch.driverId,
    vehicleId: baseDispatch.vehicleId,
    date: baseDispatch.date,
    startTime: baseDispatch.startTime,
    endTime: baseDispatch.endTime,
    hours: baseDispatch.hours,
    vendorId: baseDispatch.vendorId,
    color: baseDispatch.color,
    ...(baseDispatch.departedAt ? { departedAt: baseDispatch.departedAt } : {}),
    ...(baseDispatch.arrivedAt ? { arrivedAt: baseDispatch.arrivedAt } : {}),
    ...(baseDispatch.returnedToFactoryAt
      ? { returnedToFactoryAt: baseDispatch.returnedToFactoryAt }
      : {}),
    ...(baseDispatch.pendingOutboundIds?.length
      ? { pendingOutboundIds: baseDispatch.pendingOutboundIds }
      : {}),
    ...(baseDispatch.weatherLogs?.length
      ? { weatherLogs: baseDispatch.weatherLogs }
      : {}),
    ...(baseDispatch.weatherSummary
      ? { weatherSummary: baseDispatch.weatherSummary }
      : {}),
    ...(allLinkedReturnIds.length > 0
      ? {
          outsourcedReturnId: allLinkedReturnIds[0],
          outsourcedReturnIds: allLinkedReturnIds,
        }
      : {}),
    ...(finalOutboundItems.length > 0 && firstOutbound
      ? {
          cargoItems: finalOutboundItems,
          ...(finalOutboundItems.length === 1 && firstOutbound.materialId
            ? { cargoMaterialId: firstOutbound.materialId }
            : {}),
          cargoMaterialName:
            finalOutboundItems.length === 1
              ? firstOutbound.materialName
              : `${firstOutbound.materialName} 等 ${finalOutboundItems.length} 項`,
          cargoContainerType: firstOutbound.containerType,
          cargoContainerQty: outboundSummary.totalQty,
          materialSummary: formatCargoSlashLine(finalOutboundItems),
        }
      : {}),
    ...(finalReturnItems.length > 0
      ? {
          returnCargoItems: finalReturnItems,
          returnMaterialSummary: formatCargoSlashLine(finalReturnItems),
        }
      : {}),
  };

  const returnsToSave: OutsourcedReturn[] = [];
  const returnIdsToDelete: string[] = [];

  // 4. 取消勾選的外部託外回廠單（尚未入庫者恢復為 pending）
  const prevExternalLinked = outsourcedReturns.filter(
    (r) =>
      r.id !== autoReturnId &&
      r.dispatchId === dispatchId &&
      r.status !== 'warehoused'
  );
  for (const prevRet of prevExternalLinked) {
    if (!validCheckedExternalIds.includes(prevRet.id)) {
      returnsToSave.push({
        id: prevRet.id,
        vendorId: prevRet.vendorId,
        materialName: prevRet.materialName,
        containerType: prevRet.containerType,
        containerQty: prevRet.containerQty,
        ...(prevRet.items ? { items: prevRet.items } : {}),
        ...(prevRet.materialId ? { materialId: prevRet.materialId } : {}),
        ...(prevRet.unitType ? { unitType: prevRet.unitType } : {}),
        notes: prevRet.notes || '',
        createdAt: prevRet.createdAt,
        status: 'pending',
      });
    }
  }

  // 5. 勾選併入的外部託外回廠單同步車次與狀態
  for (const ret of validCheckedExternal) {
    if (ret.status === 'warehoused') continue;
    const nextStatus: OutsourcedReturn['status'] = isAlreadyReturned
      ? 'returned'
      : 'dispatched';
    returnsToSave.push({
      ...ret,
      status: nextStatus,
      dispatchId,
      dispatchedDate: baseDispatch.date,
      dispatchedStartTime: baseDispatch.startTime,
      dispatchedEndTime: baseDispatch.endTime,
      dispatchedDriverId: baseDispatch.driverId,
      dispatchedVehicleId: baseDispatch.vehicleId,
      ...(isAlreadyReturned && baseDispatch.returnedToFactoryAt
        ? {
            returnedAt: ret.returnedAt || baseDispatch.returnedToFactoryAt,
            returnedByDriverId: ret.returnedByDriverId || baseDispatch.driverId,
          }
        : {}),
    });
  }

  // 6. 現場補登的順道回廠物料：自動建立／更新／移除 OR-RT-${dispatchId} 追蹤單
  const existingAutoRet = outsourcedReturns.find((r) => r.id === autoReturnId);
  if (finalManualReturnItems.length > 0) {
    const manualSummary = summarizeCargoItems(finalManualReturnItems);
    const firstManual = finalManualReturnItems[0];
    const nextStatus: OutsourcedReturn['status'] =
      existingAutoRet?.status === 'warehoused'
        ? 'warehoused'
        : isAlreadyReturned
          ? 'returned'
          : 'dispatched';

    returnsToSave.push({
      id: autoReturnId,
      vendorId: baseDispatch.vendorId,
      materialName:
        finalManualReturnItems.length === 1
          ? firstManual.materialName
          : `${firstManual.materialName} 等 ${finalManualReturnItems.length} 項`,
      containerType: firstManual.containerType,
      containerQty: manualSummary.totalQty,
      items: finalManualReturnItems,
      ...(finalManualReturnItems.length === 1 && firstManual.materialId
        ? { materialId: firstManual.materialId }
        : {}),
      ...(finalManualReturnItems.length === 1 && firstManual.unitType
        ? { unitType: firstManual.unitType }
        : {}),
      notes: existingAutoRet?.notes || '派車單順道回廠',
      createdAt: existingAutoRet?.createdAt || formatClockString(new Date()),
      status: nextStatus,
      dispatchId,
      dispatchedDate: baseDispatch.date,
      dispatchedStartTime: baseDispatch.startTime,
      dispatchedEndTime: baseDispatch.endTime,
      dispatchedDriverId: baseDispatch.driverId,
      dispatchedVehicleId: baseDispatch.vehicleId,
      ...(isAlreadyReturned && baseDispatch.returnedToFactoryAt
        ? {
            returnedAt:
              existingAutoRet?.returnedAt || baseDispatch.returnedToFactoryAt,
            returnedByDriverId:
              existingAutoRet?.returnedByDriverId || baseDispatch.driverId,
          }
        : {}),
      ...(existingAutoRet?.warehousedAt
        ? { warehousedAt: existingAutoRet.warehousedAt }
        : {}),
      ...(existingAutoRet?.warehouseNote
        ? { warehouseNote: existingAutoRet.warehouseNote }
        : {}),
    });
  } else if (existingAutoRet && existingAutoRet.status !== 'warehoused') {
    returnIdsToDelete.push(autoReturnId);
  }

  return {
    dispatchPayload,
    returnsToSave,
    returnIdsToDelete,
    outboundCount: finalOutboundItems.length,
    returnCount: finalReturnItems.length,
  };
}
