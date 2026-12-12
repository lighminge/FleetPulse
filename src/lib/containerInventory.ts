import {
  getDispatchSplitCargo,
  getLinkedOutsourcedReturnIds,
  getOutsourcedReturnItems,
} from './cargoUtils';
import type { Dispatch, Material, OutsourcedReturn } from '../types/fleet';

export interface ContainerStockSummary {
  containerType: string;
  /** 於「管理物料容器」設定的廠內期初／基準總數 */
  baseQty: number;
  /** 來自「派車排程」累計送出數量（出廠扣除） */
  outboundQty: number;
  /** 來自「託外物料回廠」（已派車／已回廠／已入庫）及「派車排程」順道回廠累計數量（回廠加回，已自動去重） */
  returnQty: number;
  /** 尚於「託外物料回廠」待派車之未回廠參考數量 */
  pendingReturnQty: number;
  /** 自動計算之目前廠內可用容器數量 = baseQty - outboundQty + returnQty */
  inPlantQty: number;
  /** 在外流轉數量（送出大於回廠之淨在外數） */
  outsideQty: number;
  /** 使用此容器為預設容器之物料項目數 */
  usedMaterialCount: number;
}

/**
 * 依據「管理物料容器基準數量」、「派車排程送出／順道回廠」與「託外物料回廠」即時計算各物料容器庫存。
 * 採事件彙整自動推算，新增／修改／刪除任何派車單或託外回廠單都會即時同步且不重複計算。
 */
export function computeContainerStockList(
  containerTypes: string[],
  containerQuantities: Record<string, number>,
  dispatches: Dispatch[],
  outsourcedReturns: OutsourcedReturn[],
  materials: Material[]
): ContainerStockSummary[] {
  const outboundMap = new Map<string, number>();
  const returnMap = new Map<string, number>();
  const pendingReturnMap = new Map<string, number>();
  const usedMatMap = new Map<string, number>();

  const dispatchIdSet = new Set<string>();
  const coveredReturnIds = new Set<string>();

  for (const m of materials) {
    const t = m.defaultContainerType;
    if (!t) continue;
    usedMatMap.set(t, (usedMatMap.get(t) ?? 0) + 1);
  }

  // 1. 彙整「派車排程」所有派車單之去程送出（-）與回程回廠（+）數量
  for (const d of dispatches) {
    dispatchIdSet.add(d.id);
    coveredReturnIds.add(`OR-RT-${d.id}`);
    for (const rid of getLinkedOutsourcedReturnIds(d)) {
      coveredReturnIds.add(rid);
    }

    const split = getDispatchSplitCargo(d);
    for (const item of split.outboundItems) {
      const qty = Number(item.containerQty) || 0;
      if (!item.containerType || qty <= 0) continue;
      outboundMap.set(
        item.containerType,
        (outboundMap.get(item.containerType) ?? 0) + qty
      );
    }
    for (const item of split.returnItems) {
      const qty = Number(item.containerQty) || 0;
      if (!item.containerType || qty <= 0) continue;
      returnMap.set(
        item.containerType,
        (returnMap.get(item.containerType) ?? 0) + qty
      );
    }
  }

  // 2. 彙整「託外物料回廠」紀錄：
  //    - 已派車／已回廠／已入庫但未涵蓋於上述派車單者（防重複計算），計入回廠數量（+）
  //    - 待派車者計入 pendingReturnQty 作為廠外待回廠提示
  for (const ret of outsourcedReturns) {
    const items = getOutsourcedReturnItems(ret);
    if (ret.status === 'pending') {
      for (const item of items) {
        const qty = Number(item.containerQty) || 0;
        if (!item.containerType || qty <= 0) continue;
        pendingReturnMap.set(
          item.containerType,
          (pendingReturnMap.get(item.containerType) ?? 0) + qty
        );
      }
      continue;
    }

    const alreadyCountedByDispatch =
      coveredReturnIds.has(ret.id) ||
      Boolean(ret.dispatchId && dispatchIdSet.has(ret.dispatchId));
    if (alreadyCountedByDispatch) continue;

    for (const item of items) {
      const qty = Number(item.containerQty) || 0;
      if (!item.containerType || qty <= 0) continue;
      returnMap.set(
        item.containerType,
        (returnMap.get(item.containerType) ?? 0) + qty
      );
    }
  }

  // 保留 containerTypes 順序，並納入歷史單據出現過的容器鍵值（防遺漏）
  const orderedTypes = [...containerTypes];
  for (const key of [
    ...outboundMap.keys(),
    ...returnMap.keys(),
    ...pendingReturnMap.keys(),
  ]) {
    if (!orderedTypes.includes(key)) {
      orderedTypes.push(key);
    }
  }

  return orderedTypes.map((containerType) => {
    const baseQty = Math.max(
      0,
      Math.floor(Number(containerQuantities[containerType]) || 0)
    );
    const outboundQty = outboundMap.get(containerType) ?? 0;
    const returnQty = returnMap.get(containerType) ?? 0;
    const pendingReturnQty = pendingReturnMap.get(containerType) ?? 0;
    const inPlantQty = baseQty - outboundQty + returnQty;
    const outsideQty = Math.max(0, outboundQty - returnQty);

    return {
      containerType,
      baseQty,
      outboundQty,
      returnQty,
      pendingReturnQty,
      inPlantQty,
      outsideQty,
      usedMaterialCount: usedMatMap.get(containerType) ?? 0,
    };
  });
}
