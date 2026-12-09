import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  Package,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../../store/useFleetStore';
import {
  createCargoItemId,
  formatCargoSlashLine,
  getOutsourcedReturnItems,
  summarizeCargoItems,
} from '../../lib/cargoUtils';
import {
  createEmptyDraft,
  getAvailableVendorReturnsForDispatch,
  type DualCargoEditorValue,
} from '../../lib/dispatchCargoSync';
import type {
  CargoItem,
  Material,
  MaterialContainerType,
  OutsourcedReturn,
} from '../../types/fleet';

interface DualCargoEditorProps {
  vendorId: string;
  dispatchId: string | null;
  materials: Material[];
  outsourcedReturns: OutsourcedReturn[];
  value: DualCargoEditorValue;
  onChange: (next: DualCargoEditorValue) => void;
  defaultTab?: 'outbound' | 'return';
}

export function DualCargoEditor({
  vendorId,
  dispatchId,
  materials,
  outsourcedReturns,
  value,
  onChange,
  defaultTab = 'outbound',
}: DualCargoEditorProps) {
  const containerTypes = useFleetStore((s) => s.containerTypes);
  const [activeDir, setActiveDir] = useState<'outbound' | 'return'>(defaultTab);
  const [outboundKeyword, setOutboundKeyword] = useState('');
  const [returnKeyword, setReturnKeyword] = useState('');

  const vendorAvailableReturns = useMemo(
    () =>
      getAvailableVendorReturnsForDispatch(
        vendorId,
        dispatchId,
        value.selectedExternalReturnIds,
        outsourcedReturns
      ),
    [vendorId, dispatchId, value.selectedExternalReturnIds, outsourcedReturns]
  );

  const outboundSummary = useMemo(
    () => summarizeCargoItems(value.outboundItems),
    [value.outboundItems]
  );

  const checkedExternalItems = useMemo(() => {
    const idSet = new Set(value.selectedExternalReturnIds);
    return vendorAvailableReturns
      .filter((r) => idSet.has(r.id))
      .flatMap((r) => getOutsourcedReturnItems(r));
  }, [vendorAvailableReturns, value.selectedExternalReturnIds]);

  const combinedReturnSummary = useMemo(
    () =>
      summarizeCargoItems([...checkedExternalItems, ...value.manualReturnItems]),
    [checkedExternalItems, value.manualReturnItems]
  );

  const matchedOutboundMaterials = useMemo(() => {
    const q = outboundKeyword.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) =>
      [
        m.code || '',
        m.name,
        m.spec || '',
        m.defaultContainerType,
        m.unitType,
        m.notes || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [materials, outboundKeyword]);

  const matchedReturnMaterials = useMemo(() => {
    const q = returnKeyword.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) =>
      [
        m.code || '',
        m.name,
        m.spec || '',
        m.defaultContainerType,
        m.unitType,
        m.notes || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [materials, returnKeyword]);

  // --- 去程送出物料操作 ---
  const handleSelectOutboundMat = (mat: Material) => {
    const isSame =
      value.draftOutbound.materialId === mat.id ||
      (!value.draftOutbound.materialId &&
        value.draftOutbound.materialName === mat.name);
    onChange({
      ...value,
      draftOutbound: isSame
        ? createEmptyDraft('塑膠箱')
        : {
            materialId: mat.id,
            materialName: mat.name,
            unitType: mat.unitType,
            containerType: mat.defaultContainerType,
            containerQty: value.draftOutbound.containerQty || '1',
          },
    });
  };

  const handleAddOutbound = () => {
    const name = value.draftOutbound.materialName.trim();
    if (!name) {
      toast.error('請先於上方查詢並點選送出物料');
      return;
    }
    const qty = Math.floor(Number(value.draftOutbound.containerQty));
    if (!Number.isFinite(qty) || qty < 1) {
      toast.error('容器數量需為大於等於 1 的整數');
      return;
    }
    const nextItem: CargoItem = {
      id: createCargoItemId('cargo'),
      ...(value.draftOutbound.materialId
        ? { materialId: value.draftOutbound.materialId }
        : {}),
      materialName: name,
      containerType: value.draftOutbound.containerType,
      containerQty: qty,
      ...(value.draftOutbound.unitType
        ? { unitType: value.draftOutbound.unitType }
        : {}),
    };
    onChange({
      ...value,
      outboundItems: [...value.outboundItems, nextItem],
      draftOutbound: createEmptyDraft('塑膠箱'),
    });
  };

  // --- 回程順道回廠物料操作 ---
  const handleToggleExternalReturn = (retId: string) => {
    const exists = value.selectedExternalReturnIds.includes(retId);
    onChange({
      ...value,
      selectedExternalReturnIds: exists
        ? value.selectedExternalReturnIds.filter((x) => x !== retId)
        : [...value.selectedExternalReturnIds, retId],
    });
  };

  const handleSelectReturnMat = (mat: Material) => {
    const isSame =
      value.draftReturn.materialId === mat.id ||
      (!value.draftReturn.materialId &&
        value.draftReturn.materialName === mat.name);
    onChange({
      ...value,
      draftReturn: isSame
        ? createEmptyDraft('鐵桶')
        : {
            materialId: mat.id,
            materialName: mat.name,
            unitType: mat.unitType,
            containerType: mat.defaultContainerType,
            containerQty: value.draftReturn.containerQty || '1',
          },
    });
  };

  const handleAddReturn = () => {
    const name = value.draftReturn.materialName.trim();
    if (!name) {
      toast.error('請先於上方查詢並點選回廠物料');
      return;
    }
    const qty = Math.floor(Number(value.draftReturn.containerQty));
    if (!Number.isFinite(qty) || qty < 1) {
      toast.error('容器數量需為大於等於 1 的整數');
      return;
    }
    const nextItem: CargoItem = {
      id: createCargoItemId('ret-cargo'),
      ...(value.draftReturn.materialId
        ? { materialId: value.draftReturn.materialId }
        : {}),
      materialName: name,
      containerType: value.draftReturn.containerType,
      containerQty: qty,
      ...(value.draftReturn.unitType
        ? { unitType: value.draftReturn.unitType }
        : {}),
    };
    onChange({
      ...value,
      manualReturnItems: [...value.manualReturnItems, nextItem],
      draftReturn: createEmptyDraft('鐵桶'),
    });
  };

  return (
    <div
      className={`space-y-3 rounded-2xl border p-3.5 ${
        activeDir === 'return'
          ? 'border-pink-300/80 bg-pink-50/40 dark:border-pink-500/35 dark:bg-pink-950/15'
          : 'border-orange-300/80 bg-orange-50/35 dark:border-orange-500/30 dark:bg-orange-950/15'
      }`}
    >
      {/* 雙向切換頁籤 */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-white/85 p-1 dark:border-slate-800 dark:bg-slate-950/70">
        <button
          type="button"
          onClick={() => setActiveDir('outbound')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
            activeDir === 'outbound'
              ? 'bg-orange-500 text-white shadow-xs'
              : 'text-slate-600 hover:bg-orange-50 dark:text-slate-300 dark:hover:bg-orange-950/40'
          }`}
        >
          <span>去程・送出物料</span>
          <span
            className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
              activeDir === 'outbound'
                ? 'bg-white/25 text-white'
                : 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300'
            }`}
          >
            {outboundSummary.itemCount} 項
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveDir('return')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
            activeDir === 'return'
              ? 'bg-pink-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-pink-50 dark:text-slate-300 dark:hover:bg-pink-950/40'
          }`}
        >
          <span>回程・順道回廠</span>
          <span
            className={`font-mono-num rounded-md px-1.5 py-px text-[10px] ${
              activeDir === 'return'
                ? 'bg-white/25 text-white'
                : 'bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-300'
            }`}
          >
            {combinedReturnSummary.itemCount} 項
            {vendorAvailableReturns.length > 0 &&
            value.selectedExternalReturnIds.length === 0
              ? ` · ${vendorAvailableReturns.length} 待載`
              : ''}
          </span>
        </button>
      </div>

      {activeDir === 'outbound' ? (
        <div className="space-y-3">
          {/* 關鍵字查詢送出物料 */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={outboundKeyword}
              onChange={(e) => setOutboundKeyword(e.target.value)}
              placeholder="輸入關鍵字查詢去程送出物料名稱、料號或規格..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-8 pl-9 text-xs text-slate-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            {outboundKeyword && (
              <button
                type="button"
                onClick={() => setOutboundKeyword('')}
                aria-label="清除送出物料關鍵字"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {materials.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              「物料管理」尚無品項，請先至左側「物料管理」新增物料。
            </p>
          ) : matchedOutboundMaterials.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              找不到符合「{outboundKeyword}」的物料。
            </p>
          ) : (
            <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 custom-scrollbar">
              {matchedOutboundMaterials.map((mat) => {
                const picked =
                  value.draftOutbound.materialId === mat.id ||
                  (!value.draftOutbound.materialId &&
                    value.draftOutbound.materialName === mat.name);
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => handleSelectOutboundMat(mat)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                      picked
                        ? 'border-orange-500 bg-orange-100/80 ring-2 ring-orange-500/25 dark:border-orange-400 dark:bg-orange-950/55'
                        : 'border-slate-200 bg-white hover:border-orange-400 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-900 dark:text-white">
                        {mat.name}
                      </div>
                      <div className="font-mono-num text-[10px] text-slate-500 dark:text-slate-400">
                        {mat.defaultContainerType} ·{' '}
                        {mat.unitType === 'KG' ? '重量(KG)' : '個數(PCS)'}
                      </div>
                    </div>
                    {picked && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {value.draftOutbound.materialName && (
            <div className="space-y-2.5 rounded-xl border border-orange-400/70 bg-white/95 p-3 shadow-2xs dark:border-orange-500/40 dark:bg-slate-900/95">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-900 dark:text-orange-200">
                  <CheckCircle2 className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                  準備加入送出：{value.draftOutbound.materialName}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...value,
                      draftOutbound: createEmptyDraft('塑膠箱'),
                    })
                  }
                  className="inline-flex items-center gap-0.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  取消選取
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-end">
                <div>
                  <span className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    物料容器
                  </span>
                  <select
                    aria-label="送出物料容器"
                    value={value.draftOutbound.containerType}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        draftOutbound: {
                          ...value.draftOutbound,
                          containerType: e.target.value as MaterialContainerType,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {Array.from(
                      new Set([
                        ...containerTypes,
                        value.draftOutbound.containerType,
                      ])
                    ).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    物料數量
                  </span>
                  <input
                    type="number"
                    aria-label="送出物料數量"
                    min={1}
                    step={1}
                    value={value.draftOutbound.containerQty}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        draftOutbound: {
                          ...value.draftOutbound,
                          containerQty: e.target.value,
                        },
                      })
                    }
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddOutbound}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-orange-600 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  加入送出清單
                </button>
              </div>
            </div>
          )}

          {/* 送出物料清單與統計 */}
          <div className="space-y-2 rounded-xl border border-slate-200/90 bg-white/95 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                去程送出物料清單
              </span>
              <span className="font-mono-num rounded-md bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                共 {outboundSummary.itemCount} 項 · 總數量{' '}
                {outboundSummary.totalQty}
              </span>
            </div>

            {value.outboundItems.length === 0 ? (
              <p className="py-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
                尚未加入去程送出物料；點選上方物料卡片後按「加入送出清單」可新增多筆
              </p>
            ) : (
              <>
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                  {value.outboundItems.map((it, idx) => (
                    <div
                      key={it.id}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <span className="font-mono-num inline-flex h-5 w-6 shrink-0 items-center justify-center rounded bg-orange-100 text-[10px] font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-bold text-slate-900 dark:text-white">
                        {it.materialName}
                      </span>
                      <select
                        aria-label={`${it.materialName} 容器`}
                        value={it.containerType}
                        onChange={(e) =>
                          onChange({
                            ...value,
                            outboundItems: value.outboundItems.map((x) =>
                              x.id === it.id
                                ? {
                                    ...x,
                                    containerType: e.target
                                      .value as MaterialContainerType,
                                  }
                                : x
                            ),
                          })
                        }
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {Array.from(
                          new Set([...containerTypes, it.containerType])
                        ).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        aria-label={`${it.materialName} 數量`}
                        min={1}
                        step={1}
                        value={it.containerQty}
                        onChange={(e) => {
                          const qty = Math.max(
                            1,
                            Math.floor(Number(e.target.value) || 1)
                          );
                          onChange({
                            ...value,
                            outboundItems: value.outboundItems.map((x) =>
                              x.id === it.id ? { ...x, containerQty: qty } : x
                            ),
                          });
                        }}
                        className="font-mono-num w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-center text-[11px] font-bold text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...value,
                            outboundItems: value.outboundItems.filter(
                              (x) => x.id !== it.id
                            ),
                          })
                        }
                        aria-label={`移除 ${it.materialName}`}
                        className="rounded-md p-1 text-rose-500 transition hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 text-[11px] dark:border-slate-800">
                  <span className="font-bold text-slate-600 dark:text-slate-300">
                    送出統計：
                  </span>
                  <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 font-bold text-amber-300 dark:bg-slate-800">
                    總數量 {outboundSummary.totalQty}
                  </span>
                  {Object.entries(outboundSummary.byContainer)
                    .filter(([, qty]) => qty > 0)
                    .map(([opt, qty]) => (
                      <span
                        key={opt}
                        className="font-mono-num rounded-md border border-orange-400/50 bg-orange-50 px-2 py-0.5 font-bold text-orange-800 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300"
                      >
                        {opt} × {qty}
                      </span>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* 該廠商既有待回廠託外單勾選併入 */}
          <div className="space-y-2 rounded-xl border border-pink-300/70 bg-white/95 p-3 dark:border-pink-500/35 dark:bg-slate-950/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-pink-800 dark:text-pink-300">
                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                該廠商既有「待回廠託外單」（勾選即順道併車載回）
              </span>
              <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                已選{' '}
                {
                  value.selectedExternalReturnIds.filter((id) =>
                    vendorAvailableReturns.some((r) => r.id === id)
                  ).length
                }{' '}
                / {vendorAvailableReturns.length} 單
              </span>
            </div>

            {vendorAvailableReturns.length === 0 ? (
              <p className="py-1 text-[11px] text-slate-400 dark:text-slate-500">
                此廠商目前在「託外物料回廠」無待派車紀錄，可直接於下方補登順道回廠物料。
              </p>
            ) : (
              <div className="max-h-32 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                {vendorAvailableReturns.map((ret) => {
                  const checked = value.selectedExternalReturnIds.includes(
                    ret.id
                  );
                  const items = getOutsourcedReturnItems(ret);
                  const sum = summarizeCargoItems(items);
                  return (
                    <button
                      key={ret.id}
                      type="button"
                      onClick={() => handleToggleExternalReturn(ret.id)}
                      className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                        checked
                          ? 'border-pink-500 bg-pink-50/90 ring-1 ring-pink-500/30 dark:border-pink-400 dark:bg-pink-950/45'
                          : 'border-slate-200 bg-slate-50/70 hover:border-pink-300 dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <span className="mt-0.5 shrink-0 text-pink-600 dark:text-pink-400">
                        {checked ? (
                          <CheckSquare className="h-4 w-4" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-400" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="truncate font-bold text-slate-900 dark:text-white">
                            {formatCargoSlashLine(items)}
                          </span>
                          <span className="font-mono-num shrink-0 rounded bg-pink-100 px-1.5 py-px text-[10px] font-bold text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                            共 {sum.totalQty}
                          </span>
                        </div>
                        <div className="font-mono-num mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          登錄：{ret.createdAt}
                          {ret.notes ? ` · ${ret.notes}` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 關鍵字查詢補登順道回廠物料 */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={returnKeyword}
              onChange={(e) => setReturnKeyword(e.target.value)}
              placeholder="或輸入關鍵字查詢補登「順道回廠物料」（自動連動倉管入庫）..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-8 pl-9 text-xs text-slate-900 outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            {returnKeyword && (
              <button
                type="button"
                onClick={() => setReturnKeyword('')}
                aria-label="清除回廠物料關鍵字"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {matchedReturnMaterials.length > 0 && (
            <div className="grid max-h-32 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 custom-scrollbar">
              {matchedReturnMaterials.map((mat) => {
                const picked =
                  value.draftReturn.materialId === mat.id ||
                  (!value.draftReturn.materialId &&
                    value.draftReturn.materialName === mat.name);
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => handleSelectReturnMat(mat)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                      picked
                        ? 'border-pink-500 bg-pink-100/80 ring-2 ring-pink-500/25 dark:border-pink-400 dark:bg-pink-950/55'
                        : 'border-slate-200 bg-white hover:border-pink-400 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-900 dark:text-white">
                        {mat.name}
                      </div>
                      <div className="font-mono-num text-[10px] text-slate-500 dark:text-slate-400">
                        {mat.defaultContainerType} ·{' '}
                        {mat.unitType === 'KG' ? '重量(KG)' : '個數(PCS)'}
                      </div>
                    </div>
                    {picked && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-pink-600 dark:text-pink-400" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {value.draftReturn.materialName && (
            <div className="space-y-2.5 rounded-xl border border-pink-400/70 bg-white/95 p-3 shadow-2xs dark:border-pink-500/40 dark:bg-slate-900/95">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-pink-900 dark:text-pink-200">
                  <CheckCircle2 className="h-3.5 w-3.5 text-pink-600 dark:text-pink-400" />
                  準備加入回廠：{value.draftReturn.materialName}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...value,
                      draftReturn: createEmptyDraft('鐵桶'),
                    })
                  }
                  className="inline-flex items-center gap-0.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  取消選取
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-end">
                <div>
                  <span className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    物料容器
                  </span>
                  <select
                    aria-label="回廠物料容器"
                    value={value.draftReturn.containerType}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        draftReturn: {
                          ...value.draftReturn,
                          containerType: e.target.value as MaterialContainerType,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {Array.from(
                      new Set([
                        ...containerTypes,
                        value.draftReturn.containerType,
                      ])
                    ).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    物料數量
                  </span>
                  <input
                    type="number"
                    aria-label="回廠物料數量"
                    min={1}
                    step={1}
                    value={value.draftReturn.containerQty}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        draftReturn: {
                          ...value.draftReturn,
                          containerQty: e.target.value,
                        },
                      })
                    }
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddReturn}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-pink-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-pink-700 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  加入回廠清單
                </button>
              </div>
            </div>
          )}

          {/* 順道回廠清單與總統計 */}
          <div className="space-y-2 rounded-xl border border-slate-200/90 bg-white/95 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                本車順道回廠物料清單
              </span>
              <span className="font-mono-num rounded-md bg-pink-100 px-2 py-0.5 text-[11px] font-bold text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                合計 {combinedReturnSummary.itemCount} 項 · 總數量{' '}
                {combinedReturnSummary.totalQty}
              </span>
            </div>

            {value.manualReturnItems.length === 0 &&
            checkedExternalItems.length === 0 ? (
              <p className="py-1.5 text-center text-[11px] text-slate-400 dark:text-slate-500">
                尚未設定回廠物料；可勾選上方待回廠單，或由物料主檔補登
              </p>
            ) : (
              <>
                {value.manualReturnItems.length > 0 && (
                  <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar">
                    {value.manualReturnItems.map((it, idx) => (
                      <div
                        key={it.id}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-pink-200/80 bg-pink-50/50 px-2.5 py-1.5 text-xs dark:border-pink-500/30 dark:bg-pink-950/25"
                      >
                        <span className="font-mono-num inline-flex h-5 w-6 shrink-0 items-center justify-center rounded bg-pink-100 text-[10px] font-bold text-pink-800 dark:bg-pink-500/20 dark:text-pink-300">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-bold text-slate-900 dark:text-white">
                          {it.materialName}
                        </span>
                        <select
                          aria-label={`${it.materialName} 回廠容器`}
                          value={it.containerType}
                          onChange={(e) =>
                            onChange({
                              ...value,
                              manualReturnItems: value.manualReturnItems.map(
                                (x) =>
                                  x.id === it.id
                                    ? {
                                        ...x,
                                        containerType: e.target
                                          .value as MaterialContainerType,
                                      }
                                    : x
                              ),
                            })
                          }
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          {Array.from(
                            new Set([...containerTypes, it.containerType])
                          ).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          aria-label={`${it.materialName} 回廠數量`}
                          min={1}
                          step={1}
                          value={it.containerQty}
                          onChange={(e) => {
                            const qty = Math.max(
                              1,
                              Math.floor(Number(e.target.value) || 1)
                            );
                            onChange({
                              ...value,
                              manualReturnItems: value.manualReturnItems.map(
                                (x) =>
                                  x.id === it.id
                                    ? { ...x, containerQty: qty }
                                    : x
                              ),
                            });
                          }}
                          className="font-mono-num w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-center text-[11px] font-bold text-slate-900 outline-none focus:border-pink-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...value,
                              manualReturnItems: value.manualReturnItems.filter(
                                (x) => x.id !== it.id
                              ),
                            })
                          }
                          aria-label={`移除回廠 ${it.materialName}`}
                          className="rounded-md p-1 text-rose-500 transition hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 text-[11px] dark:border-slate-800">
                  <span className="font-bold text-slate-600 dark:text-slate-300">
                    回廠總統計：
                  </span>
                  <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 font-bold text-pink-300 dark:bg-slate-800">
                    總數量 {combinedReturnSummary.totalQty}
                  </span>
                  {Object.entries(combinedReturnSummary.byContainer)
                    .filter(([, qty]) => qty > 0)
                    .map(([opt, qty]) => (
                      <span
                        key={opt}
                        className="font-mono-num rounded-md border border-pink-400/50 bg-pink-50 px-2 py-0.5 font-bold text-pink-800 dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300"
                      >
                        {opt} × {qty}
                      </span>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
