import { useMemo, useState } from 'react';
import { BarChart3, Droplets, Gauge, Wrench } from 'lucide-react';
import type { FuelLog, MaintenanceLog } from '../../types/fleet';

export function FuelLogsChart({ logs }: { logs: FuelLog[] }) {
  const [metric, setMetric] = useState<'cost' | 'liters'>('cost');

  const summary = useMemo(() => {
    const monthlyMap = new Map<
      string,
      { month: string; cost: number; liters: number; count: number }
    >();
    let totalCost = 0;
    let totalLiters = 0;

    for (const l of logs) {
      const m = (l.date || '').slice(0, 7) || '未知月份';
      const cost = Number(l.cost) || 0;
      const liters = Number(l.liters) || 0;
      totalCost += cost;
      totalLiters += liters;

      const cur = monthlyMap.get(m) ?? { month: m, cost: 0, liters: 0, count: 0 };
      cur.cost += cost;
      cur.liters += liters;
      cur.count += 1;
      monthlyMap.set(m, cur);
    }

    const series = Array.from(monthlyMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    );
    const maxVal = Math.max(
      1,
      ...series.map((s) => (metric === 'cost' ? s.cost : s.liters))
    );
    const avgUnitPrice = totalLiters > 0 ? totalCost / totalLiters : 0;

    return {
      series,
      maxVal,
      totalCost,
      totalLiters,
      avgUnitPrice,
      count: logs.length,
    };
  }, [logs, metric]);

  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 py-14 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
        <BarChart3 className="mb-2 h-10 w-10 text-slate-300 dark:text-slate-700" />
        目前篩選區間尚無加油紀錄可供繪製圖表
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/60">
      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            篩選加油次數
          </span>
          <div className="font-mono-num mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {summary.count} <span className="text-xs font-medium text-slate-400">次</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            累計加油費用
          </span>
          <div className="font-mono-num mt-1 text-xl font-bold text-amber-600 dark:text-amber-400">
            NT$ {summary.totalCost.toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            累計加油公升數
          </span>
          <div className="font-mono-num mt-1 text-xl font-bold text-cyan-700 dark:text-cyan-400">
            {summary.totalLiters.toFixed(1)}{' '}
            <span className="text-xs font-medium text-slate-400">L</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            平均每公升單價
          </span>
          <div className="font-mono-num mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {summary.avgUnitPrice > 0
              ? `$${summary.avgUnitPrice.toFixed(1)}`
              : '-'}
            <span className="ml-0.5 text-xs font-medium text-slate-400">/L</span>
          </div>
        </div>
      </div>

      {/* Bar Chart Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Droplets className="h-4 w-4 text-cyan-500" aria-hidden="true" />
            每月加油{metric === 'cost' ? '費用' : '公升數'}趨勢圖
          </div>
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setMetric('cost')}
              className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                metric === 'cost'
                  ? 'bg-white text-amber-700 shadow-xs dark:bg-slate-900 dark:text-amber-300'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              費用 (NT$)
            </button>
            <button
              type="button"
              onClick={() => setMetric('liters')}
              className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                metric === 'liters'
                  ? 'bg-white text-cyan-700 shadow-xs dark:bg-slate-900 dark:text-cyan-300'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              公升數 (L)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto pb-2 custom-scrollbar">
          <div
            className="flex min-w-[420px] items-end gap-3 pt-6"
            style={{ height: '240px' }}
          >
            {summary.series.map((item) => {
              const rawVal = metric === 'cost' ? item.cost : item.liters;
              const pct = Math.max(6, Math.round((rawVal / summary.maxVal) * 100));
              return (
                <div
                  key={item.month}
                  title={`${item.month}：加油 ${item.count} 次｜${item.liters.toFixed(
                    1
                  )} L｜NT$ ${item.cost.toLocaleString()}`}
                  className="group flex h-full min-w-[60px] flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span className="font-mono-num text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    {metric === 'cost'
                      ? `$${item.cost.toLocaleString()}`
                      : `${item.liters.toFixed(1)}L`}
                  </span>
                  <div className="flex w-full max-w-[48px] flex-1 items-end rounded-t-lg bg-slate-100/80 p-1 dark:bg-slate-800/60">
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full rounded-t-md transition-all duration-300 group-hover:brightness-110 ${
                        metric === 'cost'
                          ? 'bg-gradient-to-t from-amber-600 to-amber-400'
                          : 'bg-gradient-to-t from-cyan-600 to-sky-400'
                      }`}
                    />
                  </div>
                  <div className="text-center">
                    <div className="font-mono-num text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {item.month}
                    </div>
                    <div className="font-mono-num text-[10px] text-slate-400">
                      {item.count} 次
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Mileage Strip */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
          <Gauge className="h-4 w-4 text-sky-500" aria-hidden="true" />
          近期加油里程與金額節點（最新 8 筆）
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {logs.slice(0, 8).map((l) => (
            <div
              key={l.id}
              className="rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between font-mono-num">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {l.date}
                </span>
                <span className="font-bold text-sky-700 dark:text-sky-400">
                  ${Number(l.cost || 0).toLocaleString()}
                </span>
              </div>
              <div className="font-mono-num mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{Number(l.preMileage || 0).toLocaleString()} km</span>
                <span>{l.liters || 0} L</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MaintenanceLogsChart({ logs }: { logs: MaintenanceLog[] }) {
  const summary = useMemo(() => {
    const monthlyMap = new Map<
      string,
      { month: string; cost: number; count: number }
    >();
    const garageMap = new Map<string, { name: string; cost: number; count: number }>();
    const purposeMap = new Map<string, { name: string; cost: number; count: number }>();

    let totalCost = 0;
    let changedPartsCount = 0;

    for (const l of logs) {
      const m = (l.date || '').slice(0, 7) || '未知月份';
      const cost = Number(l.totalCost) || 0;
      totalCost += cost;
      if (l.changedParts === '是') changedPartsCount++;

      const curM = monthlyMap.get(m) ?? { month: m, cost: 0, count: 0 };
      curM.cost += cost;
      curM.count += 1;
      monthlyMap.set(m, curM);

      const garageName = (l.garage || '').trim() || '未填寫車廠';
      const curG = garageMap.get(garageName) ?? {
        name: garageName,
        cost: 0,
        count: 0,
      };
      curG.cost += cost;
      curG.count += 1;
      garageMap.set(garageName, curG);

      const purposeName = (l.purpose || '').trim() || '未填寫目的';
      const curP = purposeMap.get(purposeName) ?? {
        name: purposeName,
        cost: 0,
        count: 0,
      };
      curP.cost += cost;
      curP.count += 1;
      purposeMap.set(purposeName, curP);
    }

    const series = Array.from(monthlyMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    );
    const maxCost = Math.max(1, ...series.map((s) => s.cost));
    const garageRanking = Array.from(garageMap.values()).sort(
      (a, b) => b.cost - a.cost || b.count - a.count
    );
    const purposeRanking = Array.from(purposeMap.values()).sort(
      (a, b) => b.cost - a.cost || b.count - a.count
    );

    return {
      series,
      maxCost,
      totalCost,
      avgCost: logs.length > 0 ? Math.round(totalCost / logs.length) : 0,
      changedPartsCount,
      garageRanking,
      purposeRanking,
      count: logs.length,
    };
  }, [logs]);

  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 py-14 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
        <BarChart3 className="mb-2 h-10 w-10 text-slate-300 dark:text-slate-700" />
        目前篩選區間尚無保養紀錄可供繪製圖表
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/60">
      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            篩選保養次數
          </span>
          <div className="font-mono-num mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {summary.count} <span className="text-xs font-medium text-slate-400">次</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            累計保養費用
          </span>
          <div className="font-mono-num mt-1 text-xl font-bold text-amber-600 dark:text-amber-400">
            NT$ {summary.totalCost.toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            平均單次保養費
          </span>
          <div className="font-mono-num mt-1 text-xl font-bold text-sky-700 dark:text-sky-400">
            NT$ {summary.avgCost.toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            更換零件次數
          </span>
          <div className="font-mono-num mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {summary.changedPartsCount}
            <span className="ml-1 text-xs font-medium text-slate-400">
              / {summary.count} 次
            </span>
          </div>
        </div>
      </div>

      {/* Monthly Cost Trend Bar Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
          <Wrench className="h-4 w-4 text-amber-500" aria-hidden="true" />
          每月保養費用趨勢圖
        </div>
        <div className="overflow-x-auto pb-2 custom-scrollbar">
          <div
            className="flex min-w-[420px] items-end gap-3 pt-6"
            style={{ height: '240px' }}
          >
            {summary.series.map((item) => {
              const pct = Math.max(
                6,
                Math.round((item.cost / summary.maxCost) * 100)
              );
              return (
                <div
                  key={item.month}
                  title={`${item.month}：保養 ${item.count} 次｜NT$ ${item.cost.toLocaleString()}`}
                  className="group flex h-full min-w-[60px] flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span className="font-mono-num text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    ${item.cost.toLocaleString()}
                  </span>
                  <div className="flex w-full max-w-[48px] flex-1 items-end rounded-t-lg bg-slate-100/80 p-1 dark:bg-slate-800/60">
                    <div
                      style={{ height: `${pct}%` }}
                      className="w-full rounded-t-md bg-gradient-to-t from-amber-600 to-orange-400 transition-all duration-300 group-hover:brightness-110"
                    />
                  </div>
                  <div className="text-center">
                    <div className="font-mono-num text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {item.month}
                    </div>
                    <div className="font-mono-num text-[10px] text-slate-400">
                      {item.count} 次
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Breakdown by Purpose & Garage */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="mb-3 text-xs font-bold text-slate-700 dark:text-slate-200">
            依「保養目的」費用分布
          </h4>
          <div className="space-y-2.5">
            {summary.purposeRanking.slice(0, 6).map((row) => {
              const pct =
                summary.totalCost > 0
                  ? Math.round((row.cost / summary.totalCost) * 100)
                  : 0;
              return (
                <div key={row.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                      {row.name}
                      <span className="ml-1 text-[11px] font-normal text-slate-400">
                        ({row.count}次)
                      </span>
                    </span>
                    <span className="font-mono-num shrink-0 font-bold text-amber-600 dark:text-amber-400">
                      ${row.cost.toLocaleString()} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-amber-500"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="mb-3 text-xs font-bold text-slate-700 dark:text-slate-200">
            依「保養車廠」費用分布
          </h4>
          <div className="space-y-2.5">
            {summary.garageRanking.slice(0, 6).map((row) => {
              const pct =
                summary.totalCost > 0
                  ? Math.round((row.cost / summary.totalCost) * 100)
                  : 0;
              return (
                <div key={row.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                      {row.name}
                      <span className="ml-1 text-[11px] font-normal text-slate-400">
                        ({row.count}次)
                      </span>
                    </span>
                    <span className="font-mono-num shrink-0 font-bold text-sky-700 dark:text-sky-400">
                      ${row.cost.toLocaleString()} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-sky-500"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
