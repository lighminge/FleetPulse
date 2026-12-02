import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Droplets,
  Filter,
  Search,
  Table2,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import { useFleetStore } from '../store/useFleetStore';
import { getCurrentMonthString } from '../lib/dateUtils';
import type { MaintenanceItem } from '../types/fleet';

type StatMode = 'fuel' | 'maintenance' | 'vendor';
type ViewMode = 'list' | 'chart';

const PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100] as const;

function openNativeDatePicker(e: React.MouseEvent<HTMLInputElement>): void {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    // 靜默略過不支援 showPicker 的環境
  }
}

function getMonthDateRange(): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const firstDay = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const lastDayNum = new Date(y, m + 1, 0).getDate();
  const lastDay = `${y}-${String(m + 1).padStart(2, '0')}-${String(
    lastDayNum
  ).padStart(2, '0')}`;
  return { start: firstDay, end: lastDay };
}

function getYearDateRange(): { start: string; end: string } {
  const y = new Date().getFullYear();
  return { start: `${y}-01-01`, end: `${y}-12-31` };
}

interface FuelStatRow {
  id: string;
  vehicleId: string;
  plate: string;
  brand: string;
  date: string;
  type: string;
  liters: number;
  cost: number;
  preMileage: number;
}

interface MaintenanceStatRow {
  id: string;
  vehicleId: string;
  plate: string;
  brand: string;
  date: string;
  purpose: string;
  garage: string;
  changedParts: string;
  items: MaintenanceItem[];
  totalCost: number;
  preMileage: string | number;
  suggestion: string;
}

interface VendorStatRow {
  vendorId: string;
  vendorName: string;
  taxId: string;
  nature: string;
  tripCount: number;
  totalHours: number;
  arrivedCount: number;
  sharePct: number;
  lastDate: string;
  topVehiclePlate: string;
}

export function StatisticsPage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const vendors = useFleetStore((s) => s.vendors);
  const dispatches = useFleetStore((s) => s.dispatches);

  // 核心模式切換：加油支出 / 保養支出 / 目的地(廠商)
  const [statMode, setStatMode] = useState<StatMode>('fuel');
  // 顯示模式切換：清單 / 圖表
  const [viewMode, setViewMode] = useState<ViewMode>('list');

  // 查詢條件
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterVehicleId, setFilterVehicleId] = useState('');
  const [itemKeyword, setItemKeyword] = useState('');

  // 分頁狀態（10 的倍數下拉）
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const isInvalidDateRange = Boolean(
    startDate && endDate && startDate > endDate
  );

  // ==================== 1. 加油支出統計資料 ====================
  const fuelRows = useMemo<FuelStatRow[]>(() => {
    if (isInvalidDateRange) return [];
    const list: FuelStatRow[] = [];
    for (const v of vehicles) {
      if (filterVehicleId && v.id !== filterVehicleId) continue;
      for (const l of v.fuelLogs || []) {
        if (startDate && l.date < startDate) continue;
        if (endDate && l.date > endDate) continue;
        list.push({
          id: `${v.id}-${l.id}`,
          vehicleId: v.id,
          plate: v.plate || '未知車輛',
          brand: v.brand || '',
          date: l.date || '',
          type: l.type || v.fuelType || '柴油',
          liters: Number(l.liters) || 0,
          cost: Number(l.cost) || 0,
          preMileage: Number(l.preMileage) || 0,
        });
      }
    }
    list.sort((a, b) => b.date.localeCompare(a.date));
    return list;
  }, [vehicles, filterVehicleId, startDate, endDate, isInvalidDateRange]);

  const fuelSummary = useMemo(() => {
    let totalCost = 0;
    let totalLiters = 0;
    const byVehicle = new Map<
      string,
      { plate: string; brand: string; cost: number; liters: number; count: number }
    >();
    const byMonth = new Map<string, { cost: number; liters: number; count: number }>();

    for (const row of fuelRows) {
      totalCost += row.cost;
      totalLiters += row.liters;

      const vEntry = byVehicle.get(row.vehicleId) ?? {
        plate: row.plate,
        brand: row.brand,
        cost: 0,
        liters: 0,
        count: 0,
      };
      vEntry.cost += row.cost;
      vEntry.liters += row.liters;
      vEntry.count += 1;
      byVehicle.set(row.vehicleId, vEntry);

      const mKey = (row.date || '').slice(0, 7) || '未填日期';
      const mEntry = byMonth.get(mKey) ?? { cost: 0, liters: 0, count: 0 };
      mEntry.cost += row.cost;
      mEntry.liters += row.liters;
      mEntry.count += 1;
      byMonth.set(mKey, mEntry);
    }

    const vehicleRanking = Array.from(byVehicle.values()).sort(
      (a, b) => b.cost - a.cost
    );
    const monthlyTrend = Array.from(byMonth.entries())
      .map(([month, data]) => ({ month, ...data }))
      .sort((a, b) => a.month.localeCompare(b.month));

    const avgPricePerLiter = totalLiters > 0 ? totalCost / totalLiters : 0;

    return {
      count: fuelRows.length,
      totalCost,
      totalLiters,
      avgPricePerLiter,
      vehicleRanking,
      monthlyTrend,
    };
  }, [fuelRows]);

  // ==================== 2. 保養支出統計資料 ====================
  const maintenanceRows = useMemo<MaintenanceStatRow[]>(() => {
    if (isInvalidDateRange) return [];
    const q = itemKeyword.trim().toLowerCase();
    const list: MaintenanceStatRow[] = [];

    for (const v of vehicles) {
      if (filterVehicleId && v.id !== filterVehicleId) continue;
      for (const l of v.maintenanceLogs || []) {
        if (startDate && l.date < startDate) continue;
        if (endDate && l.date > endDate) continue;

        const items = Array.isArray(l.items) ? l.items : [];
        if (q) {
          const hitPurpose = (l.purpose || '').toLowerCase().includes(q);
          const hitGarage = (l.garage || '').toLowerCase().includes(q);
          const hitItems = items.some((it) =>
            (it.name || '').toLowerCase().includes(q)
          );
          if (!hitPurpose && !hitGarage && !hitItems) continue;
        }

        list.push({
          id: `${v.id}-${l.id}`,
          vehicleId: v.id,
          plate: v.plate || '未知車輛',
          brand: v.brand || '',
          date: l.date || '',
          purpose: l.purpose || '',
          garage: l.garage || '',
          changedParts: l.changedParts || '否',
          items,
          totalCost: Number(l.totalCost) || 0,
          preMileage: l.preMileage ?? '',
          suggestion: l.suggestion || '',
        });
      }
    }
    list.sort((a, b) => b.date.localeCompare(a.date));
    return list;
  }, [
    vehicles,
    filterVehicleId,
    startDate,
    endDate,
    itemKeyword,
    isInvalidDateRange,
  ]);

  const maintenanceSummary = useMemo(() => {
    let totalCost = 0;
    let totalItemCount = 0;
    const byVehicle = new Map<
      string,
      { plate: string; brand: string; cost: number; count: number }
    >();
    const byItemName = new Map<string, { name: string; cost: number; count: number }>();
    const byMonth = new Map<string, { cost: number; count: number }>();

    for (const row of maintenanceRows) {
      totalCost += row.totalCost;

      const vEntry = byVehicle.get(row.vehicleId) ?? {
        plate: row.plate,
        brand: row.brand,
        cost: 0,
        count: 0,
      };
      vEntry.cost += row.totalCost;
      vEntry.count += 1;
      byVehicle.set(row.vehicleId, vEntry);

      for (const item of row.items) {
        const name = (item.name || '').trim();
        if (!name) continue;
        totalItemCount += 1;
        const iEntry = byItemName.get(name) ?? { name, cost: 0, count: 0 };
        iEntry.cost += Number(item.price) || 0;
        iEntry.count += 1;
        byItemName.set(name, iEntry);
      }

      const mKey = (row.date || '').slice(0, 7) || '未填日期';
      const mEntry = byMonth.get(mKey) ?? { cost: 0, count: 0 };
      mEntry.cost += row.totalCost;
      mEntry.count += 1;
      byMonth.set(mKey, mEntry);
    }

    const vehicleRanking = Array.from(byVehicle.values()).sort(
      (a, b) => b.cost - a.cost
    );
    const itemRanking = Array.from(byItemName.values()).sort(
      (a, b) => b.cost - a.cost || b.count - a.count
    );
    const monthlyTrend = Array.from(byMonth.entries())
      .map(([month, data]) => ({ month, ...data }))
      .sort((a, b) => a.month.localeCompare(b.month));

    const avgPerOrder =
      maintenanceRows.length > 0 ? totalCost / maintenanceRows.length : 0;

    return {
      count: maintenanceRows.length,
      totalCost,
      totalItemCount,
      avgPerOrder,
      vehicleRanking,
      itemRanking,
      monthlyTrend,
    };
  }, [maintenanceRows]);

  // ==================== 3. 目的地（廠商）統計資料 ====================
  const vendorStatData = useMemo(() => {
    if (isInvalidDateRange) {
      return {
        rows: [] as VendorStatRow[],
        totalTrips: 0,
        totalHours: 0,
        arrivedTrips: 0,
        monthlyTrend: [] as Array<{ month: string; trips: number; hours: number }>,
      };
    }

    const q = itemKeyword.trim().toLowerCase();
    const filteredDisps = dispatches.filter((d) => {
      if (startDate && d.date < startDate) return false;
      if (endDate && d.date > endDate) return false;
      if (filterVehicleId && d.vehicleId !== filterVehicleId) return false;
      if (q) {
        const ven = vendors.find((v) => v.id === d.vendorId);
        const nameMatch = (ven?.name || '').toLowerCase().includes(q);
        const natureMatch = (ven?.nature || '').toLowerCase().includes(q);
        if (!nameMatch && !natureMatch) return false;
      }
      return true;
    });

    let totalHours = 0;
    let arrivedTrips = 0;
    const byVendor = new Map<
      string,
      {
        vendorId: string;
        vendorName: string;
        taxId: string;
        nature: string;
        tripCount: number;
        totalHours: number;
        arrivedCount: number;
        lastDate: string;
        vehicleCounts: Map<string, number>;
      }
    >();
    const byMonth = new Map<string, { trips: number; hours: number }>();

    for (const d of filteredDisps) {
      const hrs = Number(d.hours) || 0;
      totalHours += hrs;
      if (d.arrivedAt) arrivedTrips += 1;

      const ven = vendors.find((v) => v.id === d.vendorId);
      const vid = d.vendorId || 'unknown';
      const entry = byVendor.get(vid) ?? {
        vendorId: vid,
        vendorName: ven?.name || '未知廠商',
        taxId: ven?.taxId || '',
        nature: ven?.nature || '',
        tripCount: 0,
        totalHours: 0,
        arrivedCount: 0,
        lastDate: '',
        vehicleCounts: new Map<string, number>(),
      };

      entry.tripCount += 1;
      entry.totalHours += hrs;
      if (d.arrivedAt) entry.arrivedCount += 1;
      if (!entry.lastDate || d.date > entry.lastDate) {
        entry.lastDate = d.date;
      }
      if (d.vehicleId) {
        entry.vehicleCounts.set(
          d.vehicleId,
          (entry.vehicleCounts.get(d.vehicleId) || 0) + 1
        );
      }
      byVendor.set(vid, entry);

      const mKey = (d.date || '').slice(0, 7) || '未填日期';
      const mEntry = byMonth.get(mKey) ?? { trips: 0, hours: 0 };
      mEntry.trips += 1;
      mEntry.hours += hrs;
      byMonth.set(mKey, mEntry);
    }

    const totalTrips = filteredDisps.length;
    const rows: VendorStatRow[] = Array.from(byVendor.values())
      .map((entry) => {
        let topVehId = '';
        let topCount = 0;
        for (const [vehId, cnt] of entry.vehicleCounts.entries()) {
          if (cnt > topCount) {
            topCount = cnt;
            topVehId = vehId;
          }
        }
        const topVeh = vehicles.find((v) => v.id === topVehId);
        return {
          vendorId: entry.vendorId,
          vendorName: entry.vendorName,
          taxId: entry.taxId,
          nature: entry.nature,
          tripCount: entry.tripCount,
          totalHours: entry.totalHours,
          arrivedCount: entry.arrivedCount,
          sharePct: totalTrips > 0 ? (entry.tripCount / totalTrips) * 100 : 0,
          lastDate: entry.lastDate,
          topVehiclePlate: topVeh?.plate || '-',
        };
      })
      .sort((a, b) => b.tripCount - a.tripCount || b.totalHours - a.totalHours);

    const monthlyTrend = Array.from(byMonth.entries())
      .map(([month, data]) => ({ month, ...data }))
      .sort((a, b) => a.month.localeCompare(b.month));

    return {
      rows,
      totalTrips,
      totalHours,
      arrivedTrips,
      monthlyTrend,
    };
  }, [
    dispatches,
    vendors,
    vehicles,
    startDate,
    endDate,
    filterVehicleId,
    itemKeyword,
    isInvalidDateRange,
  ]);

  // ==================== 分頁計算 ====================
  const activeTotalCount =
    statMode === 'fuel'
      ? fuelRows.length
      : statMode === 'maintenance'
        ? maintenanceRows.length
        : vendorStatData.rows.length;

  const totalPages = Math.max(1, Math.ceil(activeTotalCount / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * pageSize;

  const pagedFuelRows = fuelRows.slice(startIdx, startIdx + pageSize);
  const pagedMainRows = maintenanceRows.slice(startIdx, startIdx + pageSize);
  const pagedVendorRows = vendorStatData.rows.slice(
    startIdx,
    startIdx + pageSize
  );

  const handleModeChange = (next: StatMode) => {
    setStatMode(next);
    setItemKeyword('');
    setCurrentPage(1);
  };

  const applyMonthRange = () => {
    const r = getMonthDateRange();
    setStartDate(r.start);
    setEndDate(r.end);
    setCurrentPage(1);
  };

  const applyYearRange = () => {
    const r = getYearDateRange();
    setStartDate(r.start);
    setEndDate(r.end);
    setCurrentPage(1);
  };

  const clearFilters = () => {
    setStartDate('');
    setEndDate('');
    setFilterVehicleId('');
    setItemKeyword('');
    setCurrentPage(1);
  };

  const hasFilters = Boolean(
    startDate || endDate || filterVehicleId || itemKeyword
  );

  return (
    <div className="space-y-5">
      {/* 1. 頂部統計模式分頁 + 視圖（清單/圖表）切換 */}
      <section className="occ-panel relative flex flex-col justify-between gap-3 overflow-hidden rounded-2xl p-4 lg:flex-row lg:items-center">
        <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" aria-hidden="true" />
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="occ-line-badge hidden h-7 w-9 shrink-0 bg-emerald-600 text-[11px] text-white sm:inline-flex dark:bg-emerald-500 dark:text-slate-950">
            L5
          </span>
          <div
            role="tablist"
            aria-label="統計作業類別"
            className="grid flex-1 grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:flex-initial dark:border-slate-700 dark:bg-slate-950"
          >
          {[
            {
              key: 'fuel' as const,
              label: '加油支出',
              icon: Droplets,
              activeClass:
                'bg-white text-cyan-700 shadow-xs dark:bg-slate-800 dark:text-cyan-400',
            },
            {
              key: 'maintenance' as const,
              label: '保養支出',
              icon: Wrench,
              activeClass:
                'bg-white text-amber-700 shadow-xs dark:bg-slate-800 dark:text-amber-400',
            },
            {
              key: 'vendor' as const,
              label: '目的地(廠商)',
              icon: Building2,
              activeClass:
                'bg-white text-orange-700 shadow-xs dark:bg-slate-800 dark:text-orange-400',
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = statMode === tab.key;
            return (
              <button
                key={tab.key}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => handleModeChange(tab.key)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition sm:text-sm cursor-pointer ${
                  active
                    ? tab.activeClass
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
          </div>
        </div>

        {/* 清單 / 圖表 顯示切換 */}
        <div className="flex items-center justify-end gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            顯示方式：
          </span>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              清單顯示
            </button>
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              aria-pressed={viewMode === 'chart'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                viewMode === 'chart'
                  ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              圖表顯示
            </button>
          </div>
        </div>
      </section>

      {/* 2. 日期區間與篩選條件列 */}
      <section className="occ-panel rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
            <CalendarRange
              className="h-4 w-4 text-blue-600 dark:text-blue-400"
              aria-hidden="true"
            />
            日期區間與篩選條件
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={applyMonthRange}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              本月（{getCurrentMonthString()}）
            </button>
            <button
              type="button"
              onClick={applyYearRange}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              今年
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                清除條件
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="stat-start-date"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              開始日期（點擊即可選取）
            </label>
            <input
              id="stat-start-date"
              type="date"
              value={startDate}
              onClick={openNativeDatePicker}
              onChange={(e) => {
                setStartDate(e.target.value);
                setCurrentPage(1);
              }}
              className="font-mono-num w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="stat-end-date"
              className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              結束日期（點擊即可選取）
            </label>
            <input
              id="stat-end-date"
              type="date"
              value={endDate}
              onClick={openNativeDatePicker}
              onChange={(e) => {
                setEndDate(e.target.value);
                setCurrentPage(1);
              }}
              className="font-mono-num w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="stat-filter-vehicle"
              className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              <Filter className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              篩選車輛
            </label>
            <select
              id="stat-filter-vehicle"
              value={filterVehicleId}
              onChange={(e) => {
                setFilterVehicleId(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">全部車輛</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} ({v.brand})
                </option>
              ))}
            </select>
          </div>

          {statMode !== 'fuel' && (
            <div>
              <label
                htmlFor="stat-keyword"
                className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                <Search
                  className="h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                {statMode === 'maintenance'
                  ? '搜尋保養項目 / 目的 / 車廠'
                  : '搜尋目的地廠商 / 性質'}
              </label>
              <input
                id="stat-keyword"
                type="search"
                value={itemKeyword}
                onChange={(e) => {
                  setItemKeyword(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder={
                  statMode === 'maintenance'
                    ? '例如：機油、輪胎、定保...'
                    : '輸入廠商名稱或加工性質...'
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          )}
        </div>

        {isInvalidDateRange && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            開始日期不可大於結束日期，請重新選擇查詢區間。
          </div>
        )}
      </section>

      {/* 3. 核心統計 KPI 卡片列 */}
      {statMode === 'fuel' && (
        <section
          aria-label="加油支出統計摘要"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-cyan-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              加油總支出
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-xs font-semibold text-slate-400">NT$</span>
              <span className="font-mono-num text-2xl font-bold text-cyan-700 dark:text-cyan-400">
                {fuelSummary.totalCost.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-sky-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              加油總公升數
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-mono-num text-2xl font-bold text-blue-700 dark:text-sky-400">
                {fuelSummary.totalLiters.toLocaleString(undefined, {
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="text-xs font-semibold text-slate-400">L</span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-slate-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              加油總筆數
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {fuelSummary.count}
              </span>
              <span className="text-xs font-semibold text-slate-400">筆</span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              平均每公升油價
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-xs font-semibold text-slate-400">NT$</span>
              <span className="font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {fuelSummary.avgPricePerLiter.toFixed(1)}
              </span>
              <span className="text-xs font-semibold text-slate-400">/ L</span>
            </div>
          </div>
        </section>
      )}

      {statMode === 'maintenance' && (
        <section
          aria-label="保養支出統計摘要"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              保養總支出
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-xs font-semibold text-slate-400">NT$</span>
              <span className="font-mono-num text-2xl font-bold text-amber-600 dark:text-amber-400">
                {maintenanceSummary.totalCost.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-slate-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              保養工單總數
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {maintenanceSummary.count}
              </span>
              <span className="text-xs font-semibold text-slate-400">筆</span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-indigo-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              保養項目總計
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-mono-num text-2xl font-bold text-indigo-700 dark:text-indigo-400">
                {maintenanceSummary.totalItemCount}
              </span>
              <span className="text-xs font-semibold text-slate-400">項</span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-sky-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              平均單次保養花費
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-xs font-semibold text-slate-400">NT$</span>
              <span className="font-mono-num text-2xl font-bold text-sky-700 dark:text-sky-400">
                {Math.round(maintenanceSummary.avgPerOrder).toLocaleString()}
              </span>
            </div>
          </div>
        </section>
      )}

      {statMode === 'vendor' && (
        <section
          aria-label="目的地廠商統計摘要"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-orange-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              合作目的地廠商數
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-mono-num text-2xl font-bold text-orange-600 dark:text-orange-400">
                {vendorStatData.rows.length}
              </span>
              <span className="text-xs font-semibold text-slate-400">家</span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-slate-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              區間總派車趟次
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {vendorStatData.totalTrips}
              </span>
              <span className="text-xs font-semibold text-slate-400">趟</span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-indigo-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              累計預計總時長
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-mono-num text-2xl font-bold text-indigo-700 dark:text-indigo-400">
                {vendorStatData.totalHours.toFixed(1)}
              </span>
              <span className="text-xs font-semibold text-slate-400">h</span>
            </div>
          </div>

          <div className="occ-panel relative overflow-hidden rounded-2xl p-4">
            <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              已抵達目的地紀錄
            </span>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {vendorStatData.arrivedTrips}
              </span>
              <span className="font-mono-num text-xs font-semibold text-slate-400">
                / {vendorStatData.totalTrips} 趟
              </span>
            </div>
          </div>
        </section>
      )}

      {/* ==================== 視圖 1：清單顯示 ==================== */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          {/* 分頁工具列（10 的倍數下拉） */}
          <section className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
            <div className="font-mono-num text-xs font-semibold text-slate-600 dark:text-slate-300">
              共 {activeTotalCount} 筆資料
              {activeTotalCount > 0 &&
                `（顯示第 ${startIdx + 1} - ${Math.min(
                  startIdx + pageSize,
                  activeTotalCount
                )} 筆）`}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
              <div className="flex items-center gap-2 text-xs">
                <label
                  htmlFor="stat-page-size"
                  className="font-semibold text-slate-500 dark:text-slate-400"
                >
                  每頁筆數：
                </label>
                <select
                  id="stat-page-size"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} 筆 / 頁
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage(1)}
                  aria-label="第一頁"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="上一頁"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-mono-num min-w-[60px] text-center font-bold text-slate-700 dark:text-slate-200">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  aria-label="下一頁"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage(totalPages)}
                  aria-label="最後一頁"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>

          {/* 1A. 加油支出清單 */}
          {statMode === 'fuel' && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div
                tabIndex={0}
                role="region"
                aria-label="加油支出統計清單"
                className="fleet-table-wrapper"
              >
                <table className="fleet-table fleet-table-responsive text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                      <th className="w-14 px-3 py-3 text-center">序號</th>
                      <th className="px-4 py-3 whitespace-nowrap">加油日期</th>
                      <th className="px-4 py-3 whitespace-nowrap">車牌號碼</th>
                      <th className="px-4 py-3 whitespace-nowrap">油料種類</th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        公升數 (L)
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        加油費用 (元)
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        加油時里程
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedFuelRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          data-no-label="true"
                          className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                        >
                          該條件下尚無加油紀錄
                        </td>
                      </tr>
                    ) : (
                      pagedFuelRows.map((r, idx) => (
                        <tr
                          key={r.id}
                          className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td
                            data-label="序號"
                            className="font-mono-num px-3 py-3 text-center font-semibold text-slate-400"
                          >
                            {startIdx + idx + 1}
                          </td>
                          <td
                            data-label="加油日期"
                            className="font-mono-num px-4 py-3 whitespace-nowrap font-medium text-slate-900 dark:text-slate-100"
                          >
                            {r.date}
                          </td>
                          <td
                            data-label="車牌號碼"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            <span className="font-mono-num font-bold text-sky-700 dark:text-sky-400">
                              {r.plate}
                            </span>
                            {r.brand && (
                              <span className="ml-1.5 text-xs text-slate-400">
                                ({r.brand})
                              </span>
                            )}
                          </td>
                          <td
                            data-label="油料種類"
                            className="px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-300"
                          >
                            {r.type}
                          </td>
                          <td
                            data-label="公升數 (L)"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap font-bold text-blue-700 dark:text-sky-300"
                          >
                            {r.liters.toLocaleString(undefined, {
                              maximumFractionDigits: 2,
                            })}{' '}
                            L
                          </td>
                          <td
                            data-label="加油費用 (元)"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap font-bold text-cyan-700 dark:text-cyan-400"
                          >
                            $ {r.cost.toLocaleString()}
                          </td>
                          <td
                            data-label="加油時里程"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap text-slate-600 dark:text-slate-300"
                          >
                            {r.preMileage.toLocaleString()} km
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 1B. 保養支出清單（含保養項目明細） */}
          {statMode === 'maintenance' && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div
                tabIndex={0}
                role="region"
                aria-label="保養支出統計清單"
                className="fleet-table-wrapper"
              >
                <table className="fleet-table fleet-table-responsive text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                      <th className="w-14 px-3 py-3 text-center">序號</th>
                      <th className="px-4 py-3 whitespace-nowrap">保養日期</th>
                      <th className="px-4 py-3 whitespace-nowrap">車牌號碼</th>
                      <th className="px-4 py-3 whitespace-nowrap">保養目的</th>
                      <th className="px-4 py-3 whitespace-nowrap">保養車廠</th>
                      <th className="px-4 py-3 whitespace-nowrap">
                        保養項目明細
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        保養金額 (元)
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        保養里程
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedMainRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          data-no-label="true"
                          className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                        >
                          該條件下尚無保養紀錄
                        </td>
                      </tr>
                    ) : (
                      pagedMainRows.map((r, idx) => (
                        <tr
                          key={r.id}
                          className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td
                            data-label="序號"
                            className="font-mono-num px-3 py-3 text-center font-semibold text-slate-400"
                          >
                            {startIdx + idx + 1}
                          </td>
                          <td
                            data-label="保養日期"
                            className="font-mono-num px-4 py-3 whitespace-nowrap font-medium text-slate-900 dark:text-slate-100"
                          >
                            {r.date}
                          </td>
                          <td
                            data-label="車牌號碼"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            <span className="font-mono-num font-bold text-sky-700 dark:text-sky-400">
                              {r.plate}
                            </span>
                            {r.brand && (
                              <span className="ml-1.5 text-xs text-slate-400">
                                ({r.brand})
                              </span>
                            )}
                          </td>
                          <td
                            data-label="保養目的"
                            className="px-4 py-3 whitespace-nowrap font-semibold text-slate-800 dark:text-slate-200"
                          >
                            {r.purpose}
                          </td>
                          <td
                            data-label="保養車廠"
                            className="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300"
                          >
                            {r.garage || '-'}
                          </td>
                          <td data-label="保養項目明細" className="px-4 py-3">
                            {r.items.length > 0 ? (
                              <div className="flex flex-wrap justify-end gap-1 sm:justify-start">
                                {r.items.map((it, i) => (
                                  <span
                                    key={`${it.name}-${i}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-amber-200/80 bg-amber-50/70 px-2 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                                  >
                                    <span>{it.name}</span>
                                    <span className="font-mono-num text-[11px] font-bold text-amber-700 dark:text-amber-300">
                                      ${Number(it.price).toLocaleString()}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                無明細項目
                              </span>
                            )}
                          </td>
                          <td
                            data-label="保養金額 (元)"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap font-bold text-amber-600 dark:text-amber-400"
                          >
                            $ {r.totalCost.toLocaleString()}
                          </td>
                          <td
                            data-label="保養里程"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap text-slate-600 dark:text-slate-300"
                          >
                            {r.preMileage
                              ? `${Number(r.preMileage).toLocaleString()} km`
                              : '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 1C. 目的地（廠商）統計清單 */}
          {statMode === 'vendor' && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div
                tabIndex={0}
                role="region"
                aria-label="目的地廠商統計清單"
                className="fleet-table-wrapper"
              >
                <table className="fleet-table fleet-table-responsive text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                      <th className="w-14 px-3 py-3 text-center">排名</th>
                      <th className="px-4 py-3 whitespace-nowrap">
                        目的地（廠商名稱）
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap">統一編號</th>
                      <th className="px-4 py-3 whitespace-nowrap">加工性質</th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        派車趟次
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        趟次占比
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        累計時長
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">
                        已抵達次數
                      </th>
                      <th className="px-4 py-3 whitespace-nowrap">常用車輛</th>
                      <th className="px-4 py-3 whitespace-nowrap">最近派車日</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedVendorRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={10}
                          data-no-label="true"
                          className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                        >
                          該條件下尚無目的地派車紀錄
                        </td>
                      </tr>
                    ) : (
                      pagedVendorRows.map((r, idx) => (
                        <tr
                          key={r.vendorId}
                          className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td
                            data-label="排名"
                            className="font-mono-num px-3 py-3 text-center font-bold text-slate-500"
                          >
                            {startIdx + idx + 1}
                          </td>
                          <td
                            data-label="目的地（廠商名稱）"
                            className="px-4 py-3 whitespace-nowrap font-bold text-orange-700 dark:text-orange-400"
                          >
                            {r.vendorName}
                          </td>
                          <td
                            data-label="統一編號"
                            className="font-mono-num px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300"
                          >
                            {r.taxId || '-'}
                          </td>
                          <td
                            data-label="加工性質"
                            className="px-4 py-3 whitespace-nowrap"
                          >
                            {r.nature ? (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                {r.nature}
                              </span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td
                            data-label="派車趟次"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap font-bold text-slate-900 dark:text-white"
                          >
                            {r.tripCount} 趟
                          </td>
                          <td
                            data-label="趟次占比"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap text-xs font-semibold text-orange-600 dark:text-orange-300"
                          >
                            {r.sharePct.toFixed(1)}%
                          </td>
                          <td
                            data-label="累計時長"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap font-bold text-indigo-700 dark:text-indigo-400"
                          >
                            {r.totalHours.toFixed(1)} h
                          </td>
                          <td
                            data-label="已抵達次數"
                            className="font-mono-num px-4 py-3 text-right whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-400"
                          >
                            {r.arrivedCount} / {r.tripCount}
                          </td>
                          <td
                            data-label="常用車輛"
                            className="font-mono-num px-4 py-3 whitespace-nowrap font-semibold text-sky-700 dark:text-sky-400"
                          >
                            {r.topVehiclePlate}
                          </td>
                          <td
                            data-label="最近派車日"
                            className="font-mono-num px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300"
                          >
                            {r.lastDate || '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ==================== 視圖 2：圖表顯示 ==================== */}
      {viewMode === 'chart' && (
        <div className="space-y-5">
          {/* 2A. 加油支出圖表（車輛排行 + 月份趨勢，含金額與公升數） */}
          {statMode === 'fuel' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <BarChart3
                    className="h-4 w-4 text-cyan-600 dark:text-cyan-400"
                    aria-hidden="true"
                  />
                  各車輛加油支出與公升數排行
                </h3>
                {fuelSummary.vehicleRanking.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-400">
                    尚無加油統計資料可繪製圖表
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {fuelSummary.vehicleRanking.map((item) => {
                      const maxCost = Math.max(
                        1,
                        fuelSummary.vehicleRanking[0].cost
                      );
                      const pct = Math.max(4, (item.cost / maxCost) * 100);
                      const share =
                        fuelSummary.totalCost > 0
                          ? (item.cost / fuelSummary.totalCost) * 100
                          : 0;
                      return (
                        <div key={item.plate} className="space-y-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                            <span className="font-mono-num font-bold text-slate-800 dark:text-slate-100">
                              {item.plate}{' '}
                              {item.brand && (
                                <span className="font-sans font-normal text-slate-400">
                                  ({item.brand})
                                </span>
                              )}
                            </span>
                            <span className="font-mono-num text-slate-600 dark:text-slate-300">
                              <strong className="text-cyan-700 dark:text-cyan-400">
                                ${item.cost.toLocaleString()}
                              </strong>{' '}
                              ·{' '}
                              <strong className="text-blue-700 dark:text-sky-400">
                                {item.liters.toLocaleString(undefined, {
                                  maximumFractionDigits: 1,
                                })}{' '}
                                L
                              </strong>{' '}
                              <span className="text-slate-400">
                                ({item.count} 筆 / {share.toFixed(1)}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <TrendingUp
                    className="h-4 w-4 text-blue-600 dark:text-blue-400"
                    aria-hidden="true"
                  />
                  每月加油支出與公升數趨勢
                </h3>
                {fuelSummary.monthlyTrend.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-400">
                    尚無月份趨勢資料
                  </p>
                ) : (
                  <div className="overflow-x-auto pb-2 custom-scrollbar">
                    <div className="flex min-w-[320px] items-end gap-3 pt-6">
                      {fuelSummary.monthlyTrend.map((m) => {
                        const maxCost = Math.max(
                          1,
                          ...fuelSummary.monthlyTrend.map((x) => x.cost)
                        );
                        const heightPct = Math.max(8, (m.cost / maxCost) * 100);
                        return (
                          <div
                            key={m.month}
                            className="flex min-w-[64px] flex-1 flex-col items-center gap-1.5"
                          >
                            <div className="font-mono-num text-center text-[11px] leading-tight">
                              <div className="font-bold text-cyan-700 dark:text-cyan-400">
                                ${m.cost.toLocaleString()}
                              </div>
                              <div className="text-[10px] font-semibold text-blue-600 dark:text-sky-400">
                                {m.liters.toFixed(0)}L
                              </div>
                            </div>
                            <div className="flex h-40 w-full items-end justify-center rounded-xl bg-slate-50 px-2 pb-1 dark:bg-slate-950/60">
                              <div
                                className="w-full max-w-[38px] rounded-t-lg bg-gradient-to-t from-blue-600 to-cyan-400 transition-all duration-500"
                                style={{ height: `${heightPct}%` }}
                              />
                            </div>
                            <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {m.month}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 2B. 保養支出圖表（車輛排行 + 保養項目統計排行 + 月份趨勢） */}
          {statMode === 'maintenance' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* 保養項目花費與次數排行 */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Wrench
                    className="h-4 w-4 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  保養項目花費與次數統計（前 15 項）
                </h3>
                {maintenanceSummary.itemRanking.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-400">
                    尚無保養項目明細資料
                  </p>
                ) : (
                  <div className="space-y-3">
                    {maintenanceSummary.itemRanking.slice(0, 15).map((item) => {
                      const maxCost = Math.max(
                        1,
                        maintenanceSummary.itemRanking[0].cost
                      );
                      const pct = Math.max(4, (item.cost / maxCost) * 100);
                      return (
                        <div key={item.name} className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="truncate font-bold text-slate-800 dark:text-slate-100">
                              {item.name}
                            </span>
                            <span className="font-mono-num shrink-0 text-slate-600 dark:text-slate-300">
                              <strong className="text-amber-600 dark:text-amber-400">
                                ${item.cost.toLocaleString()}
                              </strong>{' '}
                              <span className="text-slate-400">
                                ({item.count} 次)
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 各車輛保養支出排行 + 月份趨勢 */}
              <div className="space-y-5">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <BarChart3
                      className="h-4 w-4 text-sky-600 dark:text-sky-400"
                      aria-hidden="true"
                    />
                    各車輛保養總花費排行
                  </h3>
                  {maintenanceSummary.vehicleRanking.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-400">
                      尚無保養統計資料
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {maintenanceSummary.vehicleRanking.map((item) => {
                        const maxCost = Math.max(
                          1,
                          maintenanceSummary.vehicleRanking[0].cost
                        );
                        const pct = Math.max(4, (item.cost / maxCost) * 100);
                        return (
                          <div key={item.plate} className="space-y-1">
                            <div className="flex items-baseline justify-between gap-2 text-xs">
                              <span className="font-mono-num font-bold text-slate-800 dark:text-slate-100">
                                {item.plate}{' '}
                                {item.brand && (
                                  <span className="font-sans font-normal text-slate-400">
                                    ({item.brand})
                                  </span>
                                )}
                              </span>
                              <span className="font-mono-num text-slate-600 dark:text-slate-300">
                                <strong className="text-amber-600 dark:text-amber-400">
                                  ${item.cost.toLocaleString()}
                                </strong>{' '}
                                <span className="text-slate-400">
                                  ({item.count} 次)
                                </span>
                              </span>
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-600 transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <TrendingUp
                      className="h-4 w-4 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    每月保養支出趨勢
                  </h3>
                  {maintenanceSummary.monthlyTrend.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-400">
                      尚無月份趨勢資料
                    </p>
                  ) : (
                    <div className="overflow-x-auto pb-2 custom-scrollbar">
                      <div className="flex min-w-[300px] items-end gap-3 pt-4">
                        {maintenanceSummary.monthlyTrend.map((m) => {
                          const maxCost = Math.max(
                            1,
                            ...maintenanceSummary.monthlyTrend.map((x) => x.cost)
                          );
                          const heightPct = Math.max(
                            8,
                            (m.cost / maxCost) * 100
                          );
                          return (
                            <div
                              key={m.month}
                              className="flex min-w-[60px] flex-1 flex-col items-center gap-1.5"
                            >
                              <span className="font-mono-num text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                ${m.cost.toLocaleString()}
                              </span>
                              <div className="flex h-32 w-full items-end justify-center rounded-xl bg-slate-50 px-2 pb-1 dark:bg-slate-950/60">
                                <div
                                  className="w-full max-w-[36px] rounded-t-lg bg-gradient-to-t from-amber-600 to-amber-400 transition-all duration-500"
                                  style={{ height: `${heightPct}%` }}
                                />
                              </div>
                              <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {m.month}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* 2C. 目的地（廠商）統計圖表 */}
          {statMode === 'vendor' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Building2
                    className="h-4 w-4 text-orange-600 dark:text-orange-400"
                    aria-hidden="true"
                  />
                  各目的地（廠商）派車趟次與時長排行
                </h3>
                {vendorStatData.rows.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-400">
                    尚無目的地統計資料可繪製圖表
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {vendorStatData.rows.map((item) => {
                      const maxTrips = Math.max(
                        1,
                        vendorStatData.rows[0].tripCount
                      );
                      const pct = Math.max(4, (item.tripCount / maxTrips) * 100);
                      return (
                        <div key={item.vendorId} className="space-y-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {item.vendorName}
                              {item.nature && (
                                <span className="ml-1.5 font-normal text-slate-400">
                                  ({item.nature})
                                </span>
                              )}
                            </span>
                            <span className="font-mono-num text-slate-600 dark:text-slate-300">
                              <strong className="text-orange-600 dark:text-orange-400">
                                {item.tripCount} 趟
                              </strong>{' '}
                              ·{' '}
                              <strong className="text-indigo-700 dark:text-indigo-400">
                                {item.totalHours.toFixed(1)}h
                              </strong>{' '}
                              <span className="text-slate-400">
                                ({item.sharePct.toFixed(1)}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <TrendingUp
                    className="h-4 w-4 text-indigo-600 dark:text-indigo-400"
                    aria-hidden="true"
                  />
                  每月派車趟次與時長趨勢
                </h3>
                {vendorStatData.monthlyTrend.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-400">
                    尚無月份趨勢資料
                  </p>
                ) : (
                  <div className="overflow-x-auto pb-2 custom-scrollbar">
                    <div className="flex min-w-[320px] items-end gap-3 pt-6">
                      {vendorStatData.monthlyTrend.map((m) => {
                        const maxTrips = Math.max(
                          1,
                          ...vendorStatData.monthlyTrend.map((x) => x.trips)
                        );
                        const heightPct = Math.max(
                          8,
                          (m.trips / maxTrips) * 100
                        );
                        return (
                          <div
                            key={m.month}
                            className="flex min-w-[64px] flex-1 flex-col items-center gap-1.5"
                          >
                            <div className="font-mono-num text-center text-[11px] leading-tight">
                              <div className="font-bold text-orange-600 dark:text-orange-400">
                                {m.trips} 趟
                              </div>
                              <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                                {m.hours.toFixed(1)}h
                              </div>
                            </div>
                            <div className="flex h-40 w-full items-end justify-center rounded-xl bg-slate-50 px-2 pb-1 dark:bg-slate-950/60">
                              <div
                                className="w-full max-w-[38px] rounded-t-lg bg-gradient-to-t from-indigo-600 to-violet-400 transition-all duration-500"
                                style={{ height: `${heightPct}%` }}
                              />
                            </div>
                            <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {m.month}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
