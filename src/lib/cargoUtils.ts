import {
  DEFAULT_CONTAINER_TYPES,
  type CargoItem,
  type Dispatch,
  type MaterialContainerType,
  type OutsourcedReturn,
} from '../types/fleet';

export const CONTAINER_TYPE_LIST: MaterialContainerType[] = [
  ...DEFAULT_CONTAINER_TYPES,
];

const CUSTOM_CONTAINER_BADGE_STYLES = [
  'border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
  'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  'border-teal-500/35 bg-teal-500/10 text-teal-700 dark:text-teal-300',
  'border-fuchsia-500/35 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300',
  'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  'border-lime-500/35 bg-lime-500/10 text-lime-800 dark:text-lime-300',
];

/** 依容器名稱回傳辨識色系徽章樣式（支援使用者自訂新增之容器名稱） */
export function getContainerBadgeClass(type: string): string {
  if (type === '鐵桶') {
    return 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300';
  }
  if (type === '塑膠箱') {
    return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  if (type === '折疊籠') {
    return 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300';
  }
  if (type === '紙箱') {
    return 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300';
  }
  let hash = 0;
  for (let i = 0; i < type.length; i++) {
    hash = (hash * 31 + type.charCodeAt(i)) >>> 0;
  }
  return CUSTOM_CONTAINER_BADGE_STYLES[
    hash % CUSTOM_CONTAINER_BADGE_STYLES.length
  ];
}

let cargoSeq = 0;

export function createCargoItemId(prefix = 'cargo'): string {
  cargoSeq += 1;
  return `${prefix}-${Date.now()}-${cargoSeq}`;
}

function parseSingleSummarySegment(
  segment: string,
  idx: number
): CargoItem | null {
  const trimmed = segment.trim();
  if (!trimmed) return null;

  // 新格式：物料名稱/物料容器/數量
  const slashParts = trimmed.split('/');
  if (slashParts.length >= 3) {
    const qty = Math.max(1, parseInt(slashParts[2], 10) || 1);
    const container = slashParts[1].trim() || '塑膠箱';
    return {
      id: `legacy-${idx}`,
      materialName: slashParts[0].trim(),
      containerType: container,
      containerQty: qty,
    };
  }

  // 舊格式：物料名稱｜容器 × 數量
  const [namePart, restPart] = trimmed.split('｜');
  const name = (namePart || '').trim();
  if (!name) return null;
  const match = (restPart || '').match(/([^\s×xX]+)\s*[×xX]\s*(\d+)/);
  return {
    id: `legacy-${idx}`,
    materialName: name,
    containerType: (match?.[1] || '塑膠箱').trim(),
    containerQty: Math.max(1, parseInt(match?.[2] || '1', 10) || 1),
  };
}

/** 取得派車單關聯的所有「託外物料回廠」單號（去重，向下相容單筆 outsourcedReturnId） */
export function getLinkedOutsourcedReturnIds(d: Dispatch): string[] {
  const ids = new Set<string>();
  if (Array.isArray(d.outsourcedReturnIds)) {
    for (const id of d.outsourcedReturnIds) {
      if (id) ids.add(id);
    }
  }
  if (d.outsourcedReturnId) {
    ids.add(d.outsourcedReturnId);
  }
  return Array.from(ids);
}

/** 取得派車單中的所有裝載／回廠物料清單（完整向下相容舊資料） */
export function getDispatchCargoItems(d: Dispatch): CargoItem[] {
  if (Array.isArray(d.cargoItems) && d.cargoItems.length > 0) {
    return d.cargoItems;
  }
  if (d.cargoMaterialName) {
    return [
      {
        id: 'single-0',
        ...(d.cargoMaterialId ? { materialId: d.cargoMaterialId } : {}),
        materialName: d.cargoMaterialName,
        containerType: d.cargoContainerType || '塑膠箱',
        containerQty: Math.max(1, Number(d.cargoContainerQty) || 1),
      },
    ];
  }
  if (d.materialSummary) {
    return d.materialSummary
      .split('、')
      .map((seg, idx) => parseSingleSummarySegment(seg, idx))
      .filter((x): x is CargoItem => x !== null);
  }
  return [];
}

export interface SplitDispatchCargo {
  outboundItems: CargoItem[];
  returnItems: CargoItem[];
  hasOutbound: boolean;
  hasReturn: boolean;
  hasAny: boolean;
  outboundText: string;
  returnText: string;
  mode: 'none' | 'outbound' | 'return' | 'both';
}

/**
 * 拆分派車單的「去程送出物料」與「回程順道回廠物料」
 * 完整相容舊版單向派車單與新版去回雙載派車單
 */
export function getDispatchSplitCargo(d: Dispatch): SplitDispatchCargo {
  const hasExplicitReturnField =
    Array.isArray(d.returnCargoItems) || Boolean(d.returnMaterialSummary);

  let outboundItems: CargoItem[] = [];
  let returnItems: CargoItem[] = [];

  if (hasExplicitReturnField) {
    // 新版結構：cargoItems 為去程送出，returnCargoItems 為回程回廠
    if (Array.isArray(d.cargoItems) && d.cargoItems.length > 0) {
      outboundItems = d.cargoItems;
    } else if (
      d.cargoMaterialName &&
      !d.outsourcedReturnId &&
      (!d.outsourcedReturnIds || d.outsourcedReturnIds.length === 0)
    ) {
      outboundItems = getDispatchCargoItems(d);
    }

    if (Array.isArray(d.returnCargoItems) && d.returnCargoItems.length > 0) {
      returnItems = d.returnCargoItems;
    } else if (d.returnMaterialSummary) {
      returnItems = d.returnMaterialSummary
        .split('、')
        .map((seg, idx) => parseSingleSummarySegment(seg, idx))
        .filter((x): x is CargoItem => x !== null);
    }
  } else {
    // 舊版相容：有 outsourcedReturnId 者視為純回廠，其餘視為純送出
    const legacyItems = getDispatchCargoItems(d);
    if (d.outsourcedReturnId || (d.outsourcedReturnIds && d.outsourcedReturnIds.length > 0)) {
      returnItems = legacyItems;
    } else {
      outboundItems = legacyItems;
    }
  }

  const hasOutbound = outboundItems.length > 0;
  const hasReturn = returnItems.length > 0;
  const outboundText = hasOutbound ? formatCargoSlashLine(outboundItems) : '';
  const returnText = hasReturn ? formatCargoSlashLine(returnItems) : '';
  const mode: SplitDispatchCargo['mode'] =
    hasOutbound && hasReturn
      ? 'both'
      : hasOutbound
        ? 'outbound'
        : hasReturn
          ? 'return'
          : 'none';

  return {
    outboundItems,
    returnItems,
    hasOutbound,
    hasReturn,
    hasAny: hasOutbound || hasReturn,
    outboundText,
    returnText,
    mode,
  };
}

/** 取得託外回廠紀錄中的所有物料清單（完整向下相容舊單筆資料） */
export function getOutsourcedReturnItems(r: OutsourcedReturn): CargoItem[] {
  if (Array.isArray(r.items) && r.items.length > 0) {
    return r.items;
  }
  if (r.materialName) {
    return [
      {
        id: `${r.id}-0`,
        ...(r.materialId ? { materialId: r.materialId } : {}),
        materialName: r.materialName,
        containerType: r.containerType || '鐵桶',
        containerQty: Math.max(1, Number(r.containerQty) || 1),
        ...(r.unitType ? { unitType: r.unitType } : {}),
      },
    ];
  }
  return [];
}

/** 依需求格式輸出「物料名稱/物料容器/物料數量」（多筆以、串接） */
export function formatCargoSlashLine(items: CargoItem[]): string {
  return items
    .map(
      (it) =>
        `${it.materialName}/${it.containerType}/${Math.max(
          1,
          Number(it.containerQty) || 1
        )}`
    )
    .join('、');
}

export interface CargoStatsSummary {
  itemCount: number;
  totalQty: number;
  byContainer: Record<string, number>;
}

/** 統計物料清單的總筆數、總容器數量與各容器分項數量（動態支援所有自訂容器） */
export function summarizeCargoItems(items: CargoItem[]): CargoStatsSummary {
  const byContainer: Record<string, number> = {};
  let totalQty = 0;

  for (const it of items) {
    const qty = Math.max(0, Number(it.containerQty) || 0);
    totalQty += qty;
    const key = (it.containerType || '其他').trim() || '其他';
    byContainer[key] = (byContainer[key] || 0) + qty;
  }

  return {
    itemCount: items.length,
    totalQty,
    byContainer,
  };
}
