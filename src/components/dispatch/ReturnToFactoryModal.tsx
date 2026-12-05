import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Car,
  CheckCircle2,
  CheckSquare,
  Clock,
  Home,
  Package,
  Square,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../../store/useFleetStore';
import { formatClockString, getTodayString } from '../../lib/dateUtils';
import { getVendorRegionLabel } from '../../lib/taiwanPostal';
import {
  formatCargoSlashLine,
  getDispatchSplitCargo,
  getLinkedOutsourcedReturnIds,
  getOutsourcedReturnItems,
  summarizeCargoItems,
} from '../../lib/cargoUtils';
import type { Dispatch, OutsourcedReturn } from '../../types/fleet';

interface ReturnToFactoryModalProps {
  open: boolean;
  /** 可選預設聚焦日期（例如單日派車單目前選擇的日期） */
  defaultDate?: string;
  onClose: () => void;
}

export function ReturnToFactoryModal({
  open,
  defaultDate,
  onClose,
}: ReturnToFactoryModalProps) {
  if (!open) return null;
  return (
    <ReturnToFactoryDialogBody defaultDate={defaultDate} onClose={onClose} />
  );
}

function ReturnToFactoryDialogBody({
  defaultDate,
  onClose,
}: {
  defaultDate?: string;
  onClose: () => void;
}) {
  const drivers = useFleetStore((s) => s.drivers);
  const vehicles = useFleetStore((s) => s.vehicles);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);
  const outsourcedReturns = useFleetStore((s) => s.outsourcedReturns);
  const completeReturnToFactory = useFleetStore(
    (s) => s.completeReturnToFactory
  );

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const focusDate = defaultDate || getTodayString();

  // 所有尚未標記回廠的派車單
  const unreturnedDispatches = useMemo(() => {
    return dispatches
      .filter((d) => !d.returnedToFactoryAt)
      .sort((a, b) => {
        const dateCmp = (b.date || '').localeCompare(a.date || '');
        if (dateCmp !== 0) return dateCmp;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
  }, [dispatches]);

  // 初始開啟時計算最貼切的預設範圍與司機
  const [initialState] = useState(() => {
    const todayUnreturned = unreturnedDispatches.filter(
      (d) => d.date === focusDate
    );
    const nextScope: 'focusDate' | 'all' =
      todayUnreturned.length > 0 ? 'focusDate' : 'all';
    const pool =
      nextScope === 'focusDate' ? todayUnreturned : unreturnedDispatches;
    const firstDrvId = pool[0]?.driverId || drivers[0]?.id || '';
    const drvTrips = pool.filter((d) => d.driverId === firstDrvId);
    return {
      scope: nextScope,
      driverId: firstDrvId,
      dispatchIds: drvTrips.map((d) => d.id),
    };
  });

  const [scope, setScope] = useState<'focusDate' | 'all'>(initialState.scope);
  const [selectedDriverId, setSelectedDriverId] = useState<string>(
    initialState.driverId
  );
  const [selectedDispatchIds, setSelectedDispatchIds] = useState<string[]>(
    initialState.dispatchIds
  );
  const [submitting, setSubmitting] = useState(false);

  // 開啟原生 <dialog> 並鎖定誤觸外層或 Esc 關閉
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  const scopedDispatches = useMemo(() => {
    if (scope === 'all') return unreturnedDispatches;
    return unreturnedDispatches.filter((d) => d.date === focusDate);
  }, [unreturnedDispatches, scope, focusDate]);

  const driverPendingCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of scopedDispatches) {
      map.set(d.driverId, (map.get(d.driverId) || 0) + 1);
    }
    return map;
  }, [scopedDispatches]);

  const linkedMaterialsByDispatchId = useMemo(() => {
    const map = new Map<string, OutsourcedReturn[]>();
    for (const ret of outsourcedReturns) {
      if (!ret.dispatchId || ret.status === 'warehoused') continue;
      const list = map.get(ret.dispatchId) || [];
      list.push(ret);
      map.set(ret.dispatchId, list);
    }
    return map;
  }, [outsourcedReturns]);

  const driverDispatches = useMemo(() => {
    if (!selectedDriverId) return scopedDispatches;
    return scopedDispatches.filter((d) => d.driverId === selectedDriverId);
  }, [scopedDispatches, selectedDriverId]);

  const handleSelectDriver = (drvId: string) => {
    setSelectedDriverId(drvId);
    const trips = scopedDispatches.filter((d) =>
      drvId ? d.driverId === drvId : true
    );
    setSelectedDispatchIds(trips.map((d) => d.id));
  };

  const handleSwitchScope = (nextScope: 'focusDate' | 'all') => {
    setScope(nextScope);
    const pool =
      nextScope === 'focusDate'
        ? unreturnedDispatches.filter((d) => d.date === focusDate)
        : unreturnedDispatches;
    const trips = selectedDriverId
      ? pool.filter((d) => d.driverId === selectedDriverId)
      : pool;
    setSelectedDispatchIds(trips.map((d) => d.id));
  };

  const toggleDispatch = (id: string) => {
    setSelectedDispatchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const allChecked =
    driverDispatches.length > 0 &&
    driverDispatches.every((d) => selectedDispatchIds.includes(d.id));

  const handleToggleAll = () => {
    if (allChecked) {
      setSelectedDispatchIds([]);
    } else {
      setSelectedDispatchIds(driverDispatches.map((d) => d.id));
    }
  };

  const previewReturnedMaterials = useMemo(() => {
    const idSet = new Set(selectedDispatchIds);
    const result: Array<{ dispatch: Dispatch; ret: OutsourcedReturn }> = [];
    for (const d of driverDispatches) {
      if (!idSet.has(d.id)) continue;
      const mats = linkedMaterialsByDispatchId.get(d.id) || [];
      const seenRetIds = new Set<string>();
      for (const ret of mats) {
        seenRetIds.add(ret.id);
        result.push({ dispatch: d, ret });
      }
      for (const rid of getLinkedOutsourcedReturnIds(d)) {
        if (seenRetIds.has(rid)) continue;
        const direct = outsourcedReturns.find(
          (r) => r.id === rid && r.status !== 'warehoused'
        );
        if (direct) {
          seenRetIds.add(direct.id);
          result.push({ dispatch: d, ret: direct });
        }
      }
      // 若派車單有直接登錄的順道回廠物料且尚未建立託外紀錄，也納入預覽（確認回廠時會自動建單）
      if (seenRetIds.size === 0) {
        const split = getDispatchSplitCargo(d);
        if (split.returnItems.length > 0) {
          const sum = summarizeCargoItems(split.returnItems);
          const first = split.returnItems[0];
          result.push({
            dispatch: d,
            ret: {
              id: `OR-RT-${d.id}`,
              vendorId: d.vendorId,
              materialName: first.materialName,
              containerType: first.containerType,
              containerQty: sum.totalQty,
              items: split.returnItems,
              createdAt: d.date,
              status: 'dispatched',
              dispatchId: d.id,
            },
          });
        }
      }
    }
    return result;
  }, [
    selectedDispatchIds,
    driverDispatches,
    linkedMaterialsByDispatchId,
    outsourcedReturns,
  ]);

  const handleCloseClick = () => {
    dialogRef.current?.close('');
  };

  const handleConfirmReturn = async () => {
    if (selectedDispatchIds.length === 0) {
      toast.error('請至少勾選一筆本次回廠已完成的派車單');
      return;
    }

    setSubmitting(true);
    try {
      const nowStr = formatClockString(new Date());
      const res = await completeReturnToFactory(selectedDispatchIds, nowStr);
      if (res.returnedMaterials > 0) {
        toast.success(
          `已完成 ${res.completedDispatches} 筆派車單回廠登記，並自動記錄 ${res.returnedMaterials} 筆已回廠物料等待倉管人員入庫！`
        );
      } else {
        toast.success(
          `已完成 ${res.completedDispatches} 筆派車單「回到廠區」登記（${nowStr.slice(
            11
          )}）`
        );
      }
      dialogRef.current?.close('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'none' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="no-print m-auto w-[calc(100%-1.5rem)] max-w-2xl max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-emerald-500/40 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-emerald-500/45 dark:bg-slate-900 dark:text-slate-100"
    >
      <div
        className="h-1.5 w-full shrink-0 bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500"
        aria-hidden="true"
      />

      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Home className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id={titleId} className="text-base font-bold">
              司機回到廠區回報
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              勾選本次回廠已完成的派車單，系統將自動結案並將託外回廠物料送交倉管待入庫
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCloseClick}
          aria-label="關閉回到廠區視窗"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 custom-scrollbar">
        {/* Step 1: 篩選範圍 + 快速選擇司機 */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <Users className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              1. 選擇回廠司機
            </span>
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => handleSwitchScope('focusDate')}
                className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                  scope === 'focusDate'
                    ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {focusDate} 車次
              </button>
              <button
                type="button"
                onClick={() => handleSwitchScope('all')}
                className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                  scope === 'all'
                    ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                全部未回廠 ({unreturnedDispatches.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleSelectDriver('')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                selectedDriverId === ''
                  ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <span>全部司機</span>
              <span
                className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
                  selectedDriverId === ''
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                {scopedDispatches.length}
              </span>
            </button>
            {drivers.map((drv) => {
              const count = driverPendingCountMap.get(drv.id) || 0;
              const active = selectedDriverId === drv.id;
              return (
                <button
                  key={drv.id}
                  type="button"
                  onClick={() => handleSelectDriver(drv.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                      : count > 0
                        ? 'border-emerald-300/80 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-950/35 dark:text-emerald-200'
                        : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  <span>{drv.name}</span>
                  <span
                    className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
                      active
                        ? 'bg-white/20 text-white'
                        : count > 0
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: 勾選本次回廠已完成的派車單 */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              2. 勾選本次回廠已完成的派車單
            </span>
            {driverDispatches.length > 0 && (
              <button
                type="button"
                onClick={handleToggleAll}
                className="text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
              >
                {allChecked ? '取消全選' : `全選（${driverDispatches.length} 筆）`}
              </button>
            )}
          </div>

          {driverDispatches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-10 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500/70" />
              目前沒有尚未回廠的派車單
              {scope === 'focusDate' && unreturnedDispatches.length > 0 && (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => handleSwitchScope('all')}
                    className="font-bold text-emerald-700 underline dark:text-emerald-400 cursor-pointer"
                  >
                    檢視其他日期未回廠車次（共 {unreturnedDispatches.length} 筆）
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {driverDispatches.map((d) => {
                const checked = selectedDispatchIds.includes(d.id);
                const drv = drivers.find((x) => x.id === d.driverId);
                const veh = vehicles.find((x) => x.id === d.vehicleId);
                const ven = vendors.find((x) => x.id === d.vendorId);
                const region = getVendorRegionLabel(ven);
                const linkedMats = linkedMaterialsByDispatchId.get(d.id) || [];
                const splitCargo = getDispatchSplitCargo(d);

                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleDispatch(d.id)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                      checked
                        ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/25 dark:border-emerald-400 dark:bg-emerald-950/35 dark:ring-emerald-400/20'
                        : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-emerald-500/50'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400">
                      {checked ? (
                        <CheckSquare className="h-5 w-5" />
                      ) : (
                        <Square className="h-5 w-5 text-slate-400" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-cyan-300 dark:bg-slate-950 dark:ring-1 dark:ring-cyan-500/35">
                          {d.date} {d.startTime}-{d.endTime}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800 dark:text-slate-100">
                          <Users className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                          {drv?.name || '未知司機'}
                        </span>
                        <span className="occ-plate-tag inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300">
                          <Car className="h-3 w-3 text-sky-500" />
                          {veh?.plate || '未知車輛'}
                        </span>
                        {d.arrivedAt ? (
                          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                            已抵達
                          </span>
                        ) : d.departedAt ? (
                          <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                            已發車
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            <Clock className="h-2.5 w-2.5" />
                            排程中
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                        <Building2 className="h-3.5 w-3.5 text-orange-500" />
                        <span>{ven?.name || '未知廠商'}</span>
                        {region && (
                          <span className="font-semibold text-sky-600 dark:text-sky-400">
                            ({region})
                          </span>
                        )}
                      </div>

                      {(splitCargo.hasAny || linkedMats.length > 0) && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {splitCargo.hasOutbound && (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-orange-400/45 bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700 dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-300">
                              <Package className="h-3 w-3 shrink-0" />
                              [送出] {splitCargo.outboundText}
                            </span>
                          )}
                          {linkedMats.length > 0
                            ? linkedMats.map((m) => {
                                const mItems = getOutsourcedReturnItems(m);
                                const mText = formatCargoSlashLine(mItems);
                                return (
                                  <span
                                    key={m.id}
                                    className="inline-flex items-center gap-1 rounded-lg border border-pink-400/45 bg-pink-50 px-2 py-0.5 text-[11px] font-bold text-pink-700 dark:border-pink-500/40 dark:bg-pink-500/15 dark:text-pink-300"
                                  >
                                    <Package className="h-3 w-3 shrink-0" />
                                    [回廠] {mText}
                                  </span>
                                );
                              })
                            : splitCargo.hasReturn && (
                                <span className="inline-flex items-center gap-1 rounded-lg border border-pink-400/45 bg-pink-50 px-2 py-0.5 text-[11px] font-bold text-pink-700 dark:border-pink-500/40 dark:bg-pink-500/15 dark:text-pink-300">
                                  <Package className="h-3 w-3 shrink-0" />
                                  [回廠] {splitCargo.returnText}
                                </span>
                              )}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Step 3: 自動回廠物料預覽（交給倉管入庫） */}
        {previewReturnedMaterials.length > 0 && (
          <div className="rounded-xl border border-pink-300/80 bg-pink-50/70 p-3.5 dark:border-pink-500/35 dark:bg-pink-950/25">
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-pink-800 dark:text-pink-300">
              <span className="inline-flex items-center gap-1.5">
                <Package className="h-4 w-4" />
                本次回廠將自動記錄以下物料（送交倉管人員點選入庫）
              </span>
              <span className="font-mono-num">
                共 {previewReturnedMaterials.length} 筆
              </span>
            </div>
            <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
              {previewReturnedMaterials.map(({ ret }) => {
                const venName =
                  vendors.find((v) => v.id === ret.vendorId)?.name || '未知廠商';
                const retItems = getOutsourcedReturnItems(ret);
                const retSummary = summarizeCargoItems(retItems);
                return (
                  <li
                    key={ret.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5 dark:bg-slate-900/70"
                  >
                    <span>
                      <strong>{formatCargoSlashLine(retItems)}</strong>
                      <span className="ml-1.5 text-slate-500 dark:text-slate-400">
                        （{venName}）
                      </span>
                    </span>
                    <span className="font-mono-num font-bold text-pink-700 dark:text-pink-300">
                      共 {retSummary.itemCount} 項 · 總數量 {retSummary.totalQty}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/70">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          已勾選{' '}
          <strong className="font-mono-num text-sm text-emerald-700 dark:text-emerald-400">
            {selectedDispatchIds.length}
          </strong>{' '}
          筆派車單
          {previewReturnedMaterials.length > 0 && (
            <>
              {' · '}自動記錄{' '}
              <strong className="font-mono-num text-sm text-pink-600 dark:text-pink-400">
                {previewReturnedMaterials.length}
              </strong>{' '}
              筆回廠物料
            </>
          )}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCloseClick}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting || selectedDispatchIds.length === 0}
            onClick={handleConfirmReturn}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-500/30 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            確認回到廠區
          </button>
        </div>
      </div>
    </dialog>
  );
}
