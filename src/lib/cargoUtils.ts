import type {
  CargoItem,
  Dispatch,
  MaterialContainerType,
  OutsourcedReturn,
} from '../types/fleet';

export const CONTAINER_TYPE_LIST: MaterialContainerType[] = [
  '鐵桶',
  '塑膠箱',
  '紙箱',
  '折疊籠',
];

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
    const container = CONTAINER_TYPE_LIST.includes(
      slashParts[1].trim() as MaterialContainerType
    )
      ? (slashParts[1].trim() as MaterialContainerType)
      : '塑膠箱';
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
  const match = (restPart || '').match(
    /(鐵桶|塑膠箱|紙箱|折疊籠)\s*[×xX]\s*(\d+)/
  );
  return {
    id: `legacy-${idx}`,
    materialName: name,
    containerType: (match?.[1] as MaterialContainerType) || '塑膠箱',
    containerQty: Math.max(1, parseInt(match?.[2] || '1', 10) || 1),
  };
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
  byContainer: Record<MaterialContainerType, number>;
}

/** 統計物料清單的總筆數、總容器數量與各容器分項數量 */
export function summarizeCargoItems(items: CargoItem[]): CargoStatsSummary {
  const byContainer: Record<MaterialContainerType, number> = {
    鐵桶: 0,
    塑膠箱: 0,
    紙箱: 0,
    折疊籠: 0,
  };
  let totalQty = 0;

  for (const it of items) {
    const qty = Math.max(0, Number(it.containerQty) || 0);
    totalQty += qty;
    if (it.containerType in byContainer) {
      byContainer[it.containerType] += qty;
    }
  }

  return {
    itemCount: items.length,
    totalQty,
    byContainer,
  };
}
