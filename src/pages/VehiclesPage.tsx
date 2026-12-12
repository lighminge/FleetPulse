import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BookmarkPlus,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Droplets,
  Edit2,
  Edit3,
  FileSpreadsheet,
  FileText,
  Filter,
  Gauge,
  List,
  PenTool,
  Plus,
  Save,
  Search,
  Trash2,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { MaintenancePresetModal } from '../components/vehicles/MaintenancePresetModal';
import { PRESET_CATEGORY_META } from '../components/vehicles/maintenancePresetMeta';
import {
  FuelLogsChart,
  MaintenanceLogsChart,
} from '../components/vehicles/VehicleLogCharts';
import { getCurrentMonthString, getTodayString } from '../lib/dateUtils';
import { exportVehicleLogsExcel } from '../lib/excel';
import { isVehicleInMaintenance } from '../lib/vehicleUtils';
import type {
  FuelLog,
  MaintenanceItem,
  MaintenanceLog,
  MaintenancePreset,
  MaintenancePresetCategory,
  Vehicle,
} from '../types/fleet';

type VehicleTab = 'reg' | 'fuel' | 'main';
type StatusFilter = 'all' | 'active' | 'maintenance' | 'scrapped';
type LogViewMode = 'table' | 'chart';

const EMPTY_VEHICLE: Omit<Vehicle, 'id' | 'fuelLogs' | 'maintenanceLogs'> = {
  plate: '',
  type: '貨車',
  brand: '',
  model: '',
  purchaseDate: '',
  purchaseCost: '',
  fuelType: '柴油',
  totalMileage: '',
  isScrapped: '否',
  scrapDate: '',
  notes: '',
};

const PAGE_SIZE_OPTIONS = [10, 20, 30, 40, 50, 100];
const REG_MAIN_PAGE_SIZE_OPTIONS = [5, 10, 15, 20, 25, 50];

/** 依保養進廠日期與完修出廠日期計算留廠檢修總日數（當日完修計 1 天；若完修早於進廠回傳 -1） */
function calculateGarageStayDays(
  startDate?: string,
  completedDate?: string
): number | null {
  if (!startDate || !completedDate) return null;
  const sParts = startDate.split('-').map(Number);
  const eParts = completedDate.split('-').map(Number);
  if (
    sParts.length !== 3 ||
    eParts.length !== 3 ||
    sParts.some(Number.isNaN) ||
    eParts.some(Number.isNaN)
  ) {
    return null;
  }
  const sTime = new Date(sParts[0], sParts[1] - 1, sParts[2]).getTime();
  const eTime = new Date(eParts[0], eParts[1] - 1, eParts[2]).getTime();
  const diffDays = Math.round((eTime - sTime) / 86400000);
  if (diffDays < 0) return -1;
  return Math.max(1, diffDays);
}

export function VehiclesPage() {
  const vehicles = useFleetStore((s) => s.vehicles);
  const maintenancePresets = useFleetStore((s) => s.maintenancePresets);
  const saveVehicle = useFleetStore((s) => s.saveVehicle);
  const saveFuelLog = useFleetStore((s) => s.saveFuelLog);
  const deleteFuelLog = useFleetStore((s) => s.deleteFuelLog);
  const saveMaintenanceLog = useFleetStore((s) => s.saveMaintenanceLog);
  const deleteMaintenanceLog = useFleetStore((s) => s.deleteMaintenanceLog);
  const saveMaintenancePreset = useFleetStore((s) => s.saveMaintenancePreset);
  const deleteMaintenancePreset = useFleetStore(
    (s) => s.deleteMaintenancePreset
  );

  const topRef = useRef<HTMLDivElement>(null);

  const openNativeDatePicker = (e: React.MouseEvent<HTMLInputElement>) => {
    try {
      e.currentTarget.showPicker?.();
    } catch {
      // 靜默略過不支援 showPicker 的環境
    }
  };

  // 卡片總覽篩選狀態
  const [searchKeyword, setSearchKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // 選取單一車輛詳情狀態（null 表示顯示所有車輛卡片總覽）
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<VehicleTab>('reg');
  const [isEditingReg, setIsEditingReg] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [regForm, setRegForm] = useState({ ...EMPTY_VEHICLE });

  // Fuel tab states（年月篩選預設「全部」）
  const [editingFuelId, setEditingFuelId] = useState<string | null>(null);
  const [fuelDate, setFuelDate] = useState('');
  const [fuelMileage, setFuelMileage] = useState('');
  const [fuelLiters, setFuelLiters] = useState('');
  const [fuelCost, setFuelCost] = useState('');
  const [fuelFilterMonth, setFuelFilterMonth] = useState('');
  const [fuelExportStart, setFuelExportStart] = useState(() =>
    getCurrentMonthString()
  );
  const [fuelExportEnd, setFuelExportEnd] = useState(() =>
    getCurrentMonthString()
  );
  const [fuelPage, setFuelPage] = useState(1);
  const [fuelPageSize, setFuelPageSize] = useState(10);
  const [fuelViewMode, setFuelViewMode] = useState<LogViewMode>('table');

  // Maintenance tab states（年月篩選預設「全部」）
  const [editingMainId, setEditingMainId] = useState<string | null>(null);
  const [mainDate, setMainDate] = useState('');
  const [mainPurpose, setMainPurpose] = useState('');
  const [mainGarage, setMainGarage] = useState('');
  const [mainStayInGarage, setMainStayInGarage] = useState(false);
  const [mainHadStayInGarage, setMainHadStayInGarage] = useState(false);
  const [mainRepairCompletedDate, setMainRepairCompletedDate] = useState('');
  const [mainMileage, setMainMileage] = useState('');
  const [mainSuggestion, setMainSuggestion] = useState('');
  const [mainItems, setMainItems] = useState<MaintenanceItem[]>([]);
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [isEditingSubItem, setIsEditingSubItem] = useState(false);
  const newItemInputRef = useRef<HTMLInputElement>(null);

  const [mainFilterMonth, setMainFilterMonth] = useState('');
  const [mainExportStart, setMainExportStart] = useState(() =>
    getCurrentMonthString()
  );
  const [mainExportEnd, setMainExportEnd] = useState(() =>
    getCurrentMonthString()
  );
  const [mainPage, setMainPage] = useState(1);
  const [mainPageSize, setMainPageSize] = useState(10);
  const [mainViewMode, setMainViewMode] = useState<LogViewMode>('table');

  // 車籍資料「本車保養紀錄清單」專屬分頁狀態（5 的倍數）
  const [regMainPage, setRegMainPage] = useState(1);
  const [regMainPageSize, setRegMainPageSize] = useState(5);

  // 保養常用內容獨立管理視窗（null 表示關閉）
  const [presetModalCategory, setPresetModalCategory] =
    useState<MaintenancePresetCategory | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'fuelLogs' | 'maintenanceLogs';
    id: string;
  } | null>(null);

  const selectedVehicle = useMemo(
    () => (selectedId ? vehicles.find((v) => v.id === selectedId) : undefined),
    [vehicles, selectedId]
  );

  const filteredVehicles = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return vehicles.filter((v) => {
      const inMain = isVehicleInMaintenance(v);
      const isScrapped = v.isScrapped === '是';
      if (statusFilter === 'active' && (isScrapped || inMain)) return false;
      if (statusFilter === 'maintenance' && !inMain) return false;
      if (statusFilter === 'scrapped' && !isScrapped) return false;
      if (!q) return true;
      return (
        (v.plate || '').toLowerCase().includes(q) ||
        (v.brand || '').toLowerCase().includes(q) ||
        (v.model || '').toLowerCase().includes(q) ||
        (v.type || '').toLowerCase().includes(q)
      );
    });
  }, [vehicles, searchKeyword, statusFilter]);

  const toVehicleForm = (v: Vehicle) => ({
    plate: v.plate || '',
    type: v.type || '貨車',
    brand: v.brand || '',
    model: v.model || '',
    purchaseDate: v.purchaseDate || '',
    purchaseCost: v.purchaseCost ?? '',
    fuelType: v.fuelType || '柴油',
    totalMileage: v.totalMileage ?? '',
    isScrapped: v.isScrapped || '否',
    scrapDate: v.scrapDate || '',
    notes: v.notes || '',
  });

  const syncFormWithVehicle = (v: Vehicle) => {
    setRegForm(toVehicleForm(v));
  };

  // 非編輯狀態下直接由最新車輛資料推導顯示值（避免 effect 內同步 setState）
  const displayedRegForm = useMemo(
    () =>
      !isCreating && !isEditingReg && selectedVehicle
        ? toVehicleForm(selectedVehicle)
        : regForm,
    [isCreating, isEditingReg, selectedVehicle, regForm]
  );

  const openVehicleDetail = (v: Vehicle, tab: VehicleTab) => {
    setIsCreating(false);
    setSelectedId(v.id);
    setActiveTab(tab);
    setIsEditingReg(false);
    syncFormWithVehicle(v);

    const defaultMonth = getCurrentMonthString();
    setEditingFuelId(null);
    setFuelDate('');
    setFuelLiters('');
    setFuelCost('');
    setFuelMileage(String(v.totalMileage ?? ''));
    setFuelFilterMonth('');
    setFuelExportStart(defaultMonth);
    setFuelExportEnd(defaultMonth);
    setFuelPage(1);
    setFuelViewMode('table');

    setEditingMainId(null);
    setMainDate('');
    setMainPurpose('');
    setMainGarage('');
    setMainStayInGarage(false);
    setMainHadStayInGarage(false);
    setMainRepairCompletedDate('');
    setMainMileage(String(v.totalMileage ?? ''));
    setMainSuggestion('');
    setMainItems([]);
    setNewItemName('');
    setNewItemPrice('');
    setIsEditingSubItem(false);
    setMainFilterMonth('');
    setMainExportStart(defaultMonth);
    setMainExportEnd(defaultMonth);
    setMainPage(1);
    setMainViewMode('table');
    setRegMainPage(1);

    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleBackToCards = () => {
    setIsCreating(false);
    setIsEditingReg(false);
    setSelectedId(null);
  };

  const handleSwitchTab = (tab: VehicleTab) => {
    if (isCreating && tab !== 'reg') {
      toast.error('請先完成新車籍資料儲存！');
      return;
    }
    setActiveTab(tab);
  };

  const handleStartCreate = () => {
    setSelectedId(null);
    setIsCreating(true);
    setIsEditingReg(true);
    setActiveTab('reg');
    setRegForm({ ...EMPTY_VEHICLE });
  };

  const handleCancelCreate = () => {
    setIsCreating(false);
    setIsEditingReg(false);
    setSelectedId(null);
  };

  const handleCancelEditReg = () => {
    if (!selectedVehicle) return;
    setIsEditingReg(false);
    syncFormWithVehicle(selectedVehicle);
  };

  const handleSaveReg = async () => {
    if (!regForm.plate.trim()) {
      toast.error('請填寫車牌號碼');
      return;
    }

    const newId = isCreating ? `C${Date.now()}` : selectedId || `C${Date.now()}`;
    const existing = vehicles.find((v) => v.id === newId);

    const payload: Vehicle = {
      id: newId,
      plate: regForm.plate.trim(),
      type: regForm.type,
      brand: regForm.brand,
      model: regForm.model,
      purchaseDate: regForm.purchaseDate,
      purchaseCost: regForm.purchaseCost,
      fuelType: regForm.fuelType,
      totalMileage: regForm.totalMileage,
      isScrapped: regForm.isScrapped,
      scrapDate: regForm.scrapDate,
      notes: regForm.notes,
      inMaintenance: existing?.inMaintenance ?? false,
      fuelLogs: existing?.fuelLogs || [],
      maintenanceLogs: existing?.maintenanceLogs || [],
    };

    setIsCreating(false);
    setIsEditingReg(false);
    setSelectedId(newId);
    await saveVehicle(payload);
    toast.success('車籍資料已成功儲存！');
  };

  // --- Fuel Logs Logic ---
  const filteredFuelLogs = useMemo(() => {
    const logs = [...(selectedVehicle?.fuelLogs || [])];
    logs.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    if (!fuelFilterMonth) return logs;
    return logs.filter((l) => (l.date || '').startsWith(fuelFilterMonth));
  }, [selectedVehicle, fuelFilterMonth]);

  const fuelTotalCost = useMemo(
    () => filteredFuelLogs.reduce((sum, l) => sum + (Number(l.cost) || 0), 0),
    [filteredFuelLogs]
  );

  const fuelTotalPages = Math.max(
    1,
    Math.ceil(filteredFuelLogs.length / fuelPageSize)
  );
  const safeFuelPage = Math.min(Math.max(1, fuelPage), fuelTotalPages);
  const pagedFuelLogs = filteredFuelLogs.slice(
    (safeFuelPage - 1) * fuelPageSize,
    safeFuelPage * fuelPageSize
  );

  const resetFuelForm = () => {
    setEditingFuelId(null);
    setFuelDate('');
    setFuelLiters('');
    setFuelCost('');
    setFuelMileage(String(selectedVehicle?.totalMileage ?? ''));
  };

  const handleEditFuel = (log: FuelLog) => {
    setEditingFuelId(log.id);
    setFuelDate(log.date);
    setFuelMileage(String(log.preMileage ?? ''));
    setFuelLiters(String(log.liters ?? ''));
    setFuelCost(String(log.cost ?? ''));
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSaveFuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) {
      toast.error('請先選擇或儲存車輛');
      return;
    }
    const costNum = Number(fuelCost);
    const milNum = Number(fuelMileage);
    if (!fuelDate) {
      toast.error('請填寫日期');
      return;
    }
    if (costNum <= 0) {
      toast.error('金額必須大於0！已取消新增。');
      return;
    }

    const isNew = !editingFuelId;
    await saveFuelLog(
      selectedVehicle.id,
      {
        id: isNew ? Date.now().toString() : editingFuelId,
        date: fuelDate,
        cost: costNum,
        preMileage: milNum,
        type: selectedVehicle.fuelType || '柴油',
        liters: fuelLiters,
      },
      isNew
    );

    toast.success(isNew ? '加油紀錄新增成功' : '加油紀錄修改成功');
    setEditingFuelId(null);
    setFuelDate('');
    setFuelLiters('');
    setFuelCost('');
    setFuelMileage(
      String(
        Math.max(milNum, Number(selectedVehicle.totalMileage || 0)) || ''
      )
    );
  };

  // --- Maintenance Logs Logic ---
  const filteredMainLogs = useMemo(() => {
    const logs = [...(selectedVehicle?.maintenanceLogs || [])];
    logs.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    if (!mainFilterMonth) return logs;
    return logs.filter((l) => (l.date || '').startsWith(mainFilterMonth));
  }, [selectedVehicle, mainFilterMonth]);

  const mainTotalCostSummary = useMemo(
    () =>
      filteredMainLogs.reduce((sum, l) => sum + (Number(l.totalCost) || 0), 0),
    [filteredMainLogs]
  );

  const mainTotalPages = Math.max(
    1,
    Math.ceil(filteredMainLogs.length / mainPageSize)
  );
  const safeMainPage = Math.min(Math.max(1, mainPage), mainTotalPages);
  const pagedMainLogs = filteredMainLogs.slice(
    (safeMainPage - 1) * mainPageSize,
    safeMainPage * mainPageSize
  );

  // 車籍資料「備註」區塊專用：依日期新到舊列出該車輛所有保養紀錄（含 5 的倍數分頁）
  const vehicleMaintenanceHistory = useMemo(() => {
    const logs = [...(selectedVehicle?.maintenanceLogs || [])];
    logs.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    return logs;
  }, [selectedVehicle]);

  const regMainTotalPages = Math.max(
    1,
    Math.ceil(vehicleMaintenanceHistory.length / regMainPageSize)
  );
  const safeRegMainPage = Math.min(Math.max(1, regMainPage), regMainTotalPages);
  const pagedVehicleMaintenanceHistory = vehicleMaintenanceHistory.slice(
    (safeRegMainPage - 1) * regMainPageSize,
    safeRegMainPage * regMainPageSize
  );

  // 依類別分開存取四組常用內容，互不影響
  const presetsByCategory = useMemo(() => {
    const grouped: Record<MaintenancePresetCategory, MaintenancePreset[]> = {
      purpose: [],
      garage: [],
      suggestion: [],
      partItem: [],
    };
    for (const p of maintenancePresets) {
      if (p.category in grouped) {
        grouped[p.category].push(p);
      }
    }
    return grouped;
  }, [maintenancePresets]);

  const handleApplyMaintenancePreset = (preset: MaintenancePreset) => {
    if (preset.category === 'purpose') {
      setMainPurpose(preset.label);
      toast.success(`已匯入保養目的「${preset.label}」`);
    } else if (preset.category === 'garage') {
      setMainGarage(preset.label);
      toast.success(`已匯入保養車廠「${preset.label}」`);
    } else if (preset.category === 'suggestion') {
      setMainSuggestion((prev) => {
        const trimmed = prev.trim();
        if (!trimmed) return preset.label;
        if (trimmed.includes(preset.label)) return prev;
        return `${trimmed}、${preset.label}`;
      });
      toast.success(`已匯入建議事項「${preset.label}」`);
    } else if (preset.category === 'partItem') {
      setMainItems((prev) => [
        ...prev,
        { name: preset.label, price: Number(preset.defaultPrice) || 0 },
      ]);
      toast.success(`已匯入更換明細「${preset.label}」`);
    }
  };

  // 從「車籍資料」備註的保養紀錄清單點選後，自動跳轉至「保養紀錄」分頁查看該筆內容
  const handleJumpToMaintenanceLog = (log: MaintenanceLog) => {
    setActiveTab('main');
    setMainFilterMonth('');
    setMainViewMode('table');
    setMainPage(1);
    handleEditMain(log);
    toast.success(`已跳轉至 ${log.date}「${log.purpose}」保養紀錄內容`);
  };

  const currentMainItemsTotal = useMemo(
    () => mainItems.reduce((sum, item) => sum + (Number(item.price) || 0), 0),
    [mainItems]
  );

  const resetMainForm = (overrideMileage?: string) => {
    setEditingMainId(null);
    setMainDate('');
    setMainPurpose('');
    setMainGarage('');
    setMainStayInGarage(false);
    setMainHadStayInGarage(false);
    setMainRepairCompletedDate('');
    setMainSuggestion('');
    setMainMileage(
      overrideMileage !== undefined
        ? overrideMileage
        : String(selectedVehicle?.totalMileage ?? '')
    );
    setMainItems([]);
    setNewItemName('');
    setNewItemPrice('');
    setIsEditingSubItem(false);
  };

  const handleAddSubItem = () => {
    if (!newItemName.trim()) {
      toast.error('請先填寫項目名稱');
      return;
    }
    setMainItems((prev) => [
      ...prev,
      { name: newItemName.trim(), price: Number(newItemPrice) || 0 },
    ]);
    setNewItemName('');
    setNewItemPrice('');
    setIsEditingSubItem(false);
  };

  const handleEditSubItem = (idx: number) => {
    const item = mainItems[idx];
    if (!item) return;
    setNewItemName(item.name);
    setNewItemPrice(String(item.price));
    setMainItems((prev) => prev.filter((_, i) => i !== idx));
    setIsEditingSubItem(true);
    newItemInputRef.current?.focus();
  };

  const handleRemoveSubItem = (idx: number) => {
    setMainItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleEditMain = (log: MaintenanceLog) => {
    setEditingMainId(log.id);
    setMainDate(log.date);
    setMainPurpose(log.purpose);
    setMainGarage(log.garage || '');
    setMainStayInGarage(Boolean(log.stayInGarage));
    setMainHadStayInGarage(
      Boolean(
        log.stayInGarage || log.hadStayInGarage || log.repairCompletedDate
      )
    );
    setMainRepairCompletedDate(log.repairCompletedDate || '');
    setMainMileage(String(log.preMileage ?? ''));
    setMainSuggestion(log.suggestion || '');
    setMainItems(Array.isArray(log.items) ? [...log.items] : []);
    setNewItemName('');
    setNewItemPrice('');
    setIsEditingSubItem(false);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleToggleStayInGarage = (checked: boolean) => {
    setMainStayInGarage(checked);
    if (checked) {
      setMainHadStayInGarage(true);
      setMainRepairCompletedDate('');
    } else if (mainHadStayInGarage) {
      setMainRepairCompletedDate((prev) => prev || getTodayString());
    }
  };

  const liveGarageStayDays = useMemo(
    () =>
      !mainStayInGarage && mainHadStayInGarage
        ? calculateGarageStayDays(mainDate, mainRepairCompletedDate)
        : null,
    [mainStayInGarage, mainHadStayInGarage, mainDate, mainRepairCompletedDate]
  );

  const handleSaveMain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) {
      toast.error('請先選擇或儲存車輛');
      return;
    }
    if (!mainDate || !mainPurpose.trim()) {
      toast.error('請填寫日期與目的');
      return;
    }

    const isCompletingStay = !mainStayInGarage && mainHadStayInGarage;
    let computedStayDays: number | undefined;
    if (isCompletingStay) {
      if (!mainRepairCompletedDate) {
        toast.error('取消留廠檢修（完修出廠）時，請填寫完修出廠日期');
        return;
      }
      const days = calculateGarageStayDays(mainDate, mainRepairCompletedDate);
      if (days === null || days < 0) {
        toast.error('完修出廠日期不可早於保養進廠日期，請重新確認');
        return;
      }
      computedStayDays = days;
    }

    const nextItems = [...mainItems];
    if (newItemName.trim()) {
      nextItems.push({
        name: newItemName.trim(),
        price: Number(newItemPrice) || 0,
      });
    }

    const validItems = nextItems.filter((i) => i.name.trim() !== '');
    const totalCost = validItems.reduce(
      (sum, item) => sum + (Number(item.price) || 0),
      0
    );

    const inputMil = Number(mainMileage || 0);
    const prevTotalMil = Number(selectedVehicle.totalMileage || 0);
    const updatedTotalMileage =
      Number.isFinite(inputMil) && inputMil > prevTotalMil;

    const isNew = !editingMainId;
    const logPayload: MaintenanceLog = {
      id: isNew ? Date.now().toString() : editingMainId,
      date: mainDate,
      purpose: mainPurpose.trim(),
      garage: mainGarage,
      stayInGarage: mainStayInGarage,
      hadStayInGarage: mainStayInGarage || mainHadStayInGarage,
      changedParts: validItems.length > 0 ? '是' : '否',
      items: validItems,
      totalCost,
      preMileage: mainMileage,
      suggestion: mainSuggestion,
      ...(isCompletingStay && mainRepairCompletedDate
        ? {
            repairCompletedDate: mainRepairCompletedDate,
            garageStayDays: computedStayDays,
          }
        : {}),
    };

    await saveMaintenanceLog(selectedVehicle.id, logPayload, isNew);

    const milSuffix = updatedTotalMileage
      ? `（總里程已自動更新為 ${inputMil.toLocaleString()} km）`
      : '';

    if (mainStayInGarage) {
      toast.success(
        `${isNew ? '保養單已新增' : '保養單已修改'}，車輛狀態已變更為「維修中」（暫停派車）${milSuffix}`
      );
    } else if (isCompletingStay && computedStayDays !== undefined) {
      toast.success(
        `已紀錄完修出廠（${mainRepairCompletedDate}，共留廠 ${computedStayDays} 天），車輛已恢復正常派車${milSuffix}`
      );
    } else {
      toast.success(
        `${isNew ? '保養單紀錄已新增' : '保養單修改成功'}${milSuffix}`
      );
    }

    resetMainForm(
      String(
        Math.max(inputMil, prevTotalMil) || selectedVehicle.totalMileage || ''
      )
    );
  };

  const handleExport = async (type: 'fuel' | 'main') => {
    const start = type === 'fuel' ? fuelExportStart : mainExportStart;
    const end = type === 'fuel' ? fuelExportEnd : mainExportEnd;
    const res = await exportVehicleLogsExcel(selectedVehicle, type, start, end);
    if (res.ok) toast.success(res.message);
    else toast.error(res.message);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !selectedVehicle) return;
    const target = deleteTarget;
    setDeleteTarget(null);

    if (target.type === 'fuelLogs') {
      await deleteFuelLog(selectedVehicle.id, target.id);
      if (editingFuelId === target.id) resetFuelForm();
    } else {
      await deleteMaintenanceLog(selectedVehicle.id, target.id);
      if (editingMainId === target.id) resetMainForm();
    }
    toast.success('已成功刪除紀錄');
  };

  const inputClass = (disabled: boolean) =>
    disabled
      ? 'w-full cursor-default rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200'
      : 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  // ==================== 視圖 A：車輛卡片總覽 ====================
  if (!selectedId && !isCreating) {
    return (
      <div ref={topRef} className="space-y-5">
        {/* 頂部搜尋、狀態篩選與新增按鈕 */}
        <section className="occ-panel relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl p-4 lg:flex-row lg:items-center lg:px-6">
          <div className="absolute inset-x-0 top-0 h-1 bg-sky-500" aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="occ-line-badge h-6 w-8 bg-amber-800 text-[10px] text-white dark:bg-amber-700 dark:text-white">
                L6
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <Car className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                車隊車輛總覽
              </h2>
              <span className="occ-readout font-mono-num rounded-lg px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:text-sky-300">
                共 {filteredVehicles.length} 輛
              </span>
            </div>

            <div className="flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'active', label: '服役中' },
                  { id: 'maintenance', label: '維修中' },
                  { id: 'scrapped', label: '已報廢' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={`rounded-lg px-3 py-1 transition cursor-pointer ${
                    statusFilter === item.id
                      ? 'bg-white text-sky-700 shadow-xs dark:bg-slate-800 dark:text-sky-400'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-56 sm:flex-initial">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="搜尋車牌、廠牌或型號..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={handleStartCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.99] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              新增車輛
            </button>
          </div>
        </section>

        {/* 車輛卡片網格 */}
        {filteredVehicles.length === 0 ? (
          <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center dark:border-slate-700 dark:bg-slate-900">
            <Car className="h-12 w-12 text-slate-300 dark:text-slate-700" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-slate-600 dark:text-slate-300">
              {vehicles.length === 0
                ? '目前尚無車輛資料，請點擊右上方「新增車輛」建檔'
                : '找不到符合搜尋條件的車輛'}
            </p>
          </section>
        ) : (
          <section
            aria-label="車輛卡片清單"
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
          >
            {filteredVehicles.map((v) => {
              const isScrapped = v.isScrapped === '是';
              const inMaintenance = isVehicleInMaintenance(v);
              const fuelCount = (v.fuelLogs || []).length;
              const mainCount = (v.maintenanceLogs || []).length;
              const TypeIcon = v.type === '貨車' ? Truck : Car;

              return (
                <article
                  key={v.id}
                  className={`occ-panel relative flex flex-col justify-between overflow-hidden rounded-2xl p-5 transition hover:shadow-lg ${
                    isScrapped
                      ? 'opacity-80'
                      : inMaintenance
                        ? 'border-amber-400/80 dark:border-amber-500/60'
                        : 'hover:border-sky-400/80 dark:hover:border-sky-400/60'
                  }`}
                >
                  <div
                    className={`absolute inset-x-0 top-0 h-1 ${
                      isScrapped
                        ? 'bg-rose-500'
                        : inMaintenance
                          ? 'bg-amber-500'
                          : 'bg-sky-500'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    {/* 卡片標頭：車牌 + 類型 + 狀態 */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                            isScrapped
                              ? 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                              : inMaintenance
                                ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                                : 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400'
                          }`}
                        >
                          <TypeIcon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-mono-num truncate text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                            {v.plate}
                          </h3>
                          <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                            {v.brand || '未填廠牌'}
                            {v.model ? ` · ${v.model}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isScrapped
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                              : inMaintenance
                                ? 'border border-amber-400/70 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                          }`}
                        >
                          {inMaintenance && (
                            <span className="occ-beacon h-1.5 w-1.5 rounded-full bg-amber-500" />
                          )}
                          {isScrapped
                            ? '已報廢'
                            : inMaintenance
                              ? '維修中（禁止派車）'
                              : '服役中'}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {v.type || '車輛'}
                        </span>
                      </div>
                    </div>

                    {/* 核心數據條 */}
                    <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                      <div className="flex items-center gap-2">
                        <Gauge
                          className="h-4 w-4 shrink-0 text-sky-500"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <span className="block text-[10px] font-semibold text-slate-400">
                            總里程數
                          </span>
                          <span className="font-mono-num block truncate text-xs font-bold text-slate-800 dark:text-slate-200">
                            {Number(v.totalMileage || 0).toLocaleString()} km
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Droplets
                          className="h-4 w-4 shrink-0 text-cyan-500"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <span className="block text-[10px] font-semibold text-slate-400">
                            使用油料
                          </span>
                          <span className="block truncate text-xs font-bold text-slate-800 dark:text-slate-200">
                            {v.fuelType || '柴油'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 三個功能按鈕：車籍資料 / 加油紀錄 / 保養紀錄 */}
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => openVehicleDetail(v, 'reg')}
                      className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2.5 text-xs font-bold text-slate-700 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-blue-500/60 dark:hover:bg-blue-500/15 dark:hover:text-blue-300 cursor-pointer"
                    >
                      <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                      <span>車籍資料</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openVehicleDetail(v, 'fuel')}
                      className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2.5 text-xs font-bold text-slate-700 transition hover:border-cyan-400 hover:bg-cyan-50 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-cyan-500/60 dark:hover:bg-cyan-500/15 dark:hover:text-cyan-300 cursor-pointer"
                    >
                      <div className="flex items-center gap-1">
                        <Droplets className="h-4 w-4 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                        {fuelCount > 0 && (
                          <span className="font-mono-num rounded-full bg-cyan-100 px-1.5 text-[10px] font-bold text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300">
                            {fuelCount}
                          </span>
                        )}
                      </div>
                      <span>加油紀錄</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openVehicleDetail(v, 'main')}
                      className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2.5 text-xs font-bold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-amber-500/60 dark:hover:bg-amber-500/15 dark:hover:text-amber-300 cursor-pointer"
                    >
                      <div className="flex items-center gap-1">
                        <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        {mainCount > 0 && (
                          <span className="font-mono-num rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                            {mainCount}
                          </span>
                        )}
                      </div>
                      <span>保養紀錄</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>
    );
  }

  // ==================== 視圖 B：單一車輛詳情（車籍 / 加油 / 保養） ====================
  return (
    <div ref={topRef} className="mx-auto max-w-6xl space-y-5">
      {/* 頂部返回與車輛操作列 */}
      <section className="occ-panel relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl p-4 lg:flex-row lg:items-center lg:px-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-sky-500" aria-hidden="true" />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleBackToCards}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            返回車輛卡片
          </button>

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700" />

          {isCreating ? (
            <span className="text-base font-bold text-blue-600 dark:text-sky-400">
              新增車輛建檔
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                {selectedVehicle?.plate}
              </span>
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                {selectedVehicle?.brand}
                {selectedVehicle?.model ? ` ${selectedVehicle.model}` : ''}
              </span>
              <span className="rounded-md bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                {selectedVehicle?.fuelType || '柴油'}
              </span>
              {selectedVehicle && isVehicleInMaintenance(selectedVehicle) && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/70 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                  <span className="occ-beacon h-1.5 w-1.5 rounded-full bg-amber-500" />
                  維修中（留廠檢修・不可派車）
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {!isEditingReg && !isCreating && activeTab === 'reg' && (
            <button
              type="button"
              onClick={() => {
                if (selectedVehicle) syncFormWithVehicle(selectedVehicle);
                setIsEditingReg(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-700 transition hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25 cursor-pointer"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              修改車籍
            </button>
          )}

          {isEditingReg && !isCreating && (
            <button
              type="button"
              onClick={handleCancelEditReg}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              取消修改
            </button>
          )}

          {(isEditingReg || isCreating) && (
            <button
              type="button"
              onClick={handleSaveReg}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-blue-700 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              儲存
            </button>
          )}

          {isCreating && (
            <button
              type="button"
              onClick={handleCancelCreate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              取消新增
            </button>
          )}
        </div>
      </section>

      {/* 分頁快速切換（同車輛內無縫切換三個功能） */}
      <div
        role="tablist"
        aria-label="車輛管理分頁"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 dark:border-slate-800 dark:bg-slate-900"
      >
        {[
          { key: 'reg' as const, label: '車籍資料', icon: FileText },
          { key: 'fuel' as const, label: '加油紀錄', icon: Droplets },
          { key: 'main' as const, label: '保養紀錄', icon: Wrench },
        ].map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.key;
          const isLocked = isCreating && t.key !== 'reg';
          return (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => handleSwitchTab(t.key)}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
                isActive
                  ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-sky-400'
                  : isLocked
                    ? 'cursor-not-allowed text-slate-400 opacity-50'
                    : 'cursor-pointer text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 主內容面板 */}
      <section className="occ-panel rounded-2xl p-5 sm:p-7">
        {/* ==================== 分頁 1：車籍資料 ==================== */}
        {activeTab === 'reg' && (
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                車牌號碼 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                disabled={!isEditingReg}
                value={displayedRegForm.plate}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, plate: e.target.value }))
                }
                className={`font-mono-num text-base font-bold text-sky-700 dark:text-sky-400 ${inputClass(!isEditingReg)}`}
                placeholder="例如：ABC-1234"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                車輛類型
              </label>
              <select
                disabled={!isEditingReg}
                value={displayedRegForm.type}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, type: e.target.value }))
                }
                className={inputClass(!isEditingReg)}
              >
                <option value="貨車">貨車</option>
                <option value="小客車">小客車</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                車輛廠牌
              </label>
              <input
                type="text"
                disabled={!isEditingReg}
                value={displayedRegForm.brand}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, brand: e.target.value }))
                }
                className={inputClass(!isEditingReg)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                車輛型號
              </label>
              <input
                type="text"
                disabled={!isEditingReg}
                value={displayedRegForm.model}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, model: e.target.value }))
                }
                className={inputClass(!isEditingReg)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                購買年月
              </label>
              <input
                type="date"
                disabled={!isEditingReg}
                value={displayedRegForm.purchaseDate}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, purchaseDate: e.target.value }))
                }
                className={`font-mono-num ${inputClass(!isEditingReg)}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                購買金額
              </label>
              <input
                type="number"
                disabled={!isEditingReg}
                value={displayedRegForm.purchaseCost}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, purchaseCost: e.target.value }))
                }
                placeholder="例如：1200000"
                className={`font-mono-num ${inputClass(!isEditingReg)}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                使用油料
              </label>
              <select
                disabled={!isEditingReg}
                value={displayedRegForm.fuelType}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, fuelType: e.target.value }))
                }
                className={inputClass(!isEditingReg)}
              >
                <option value="柴油">柴油</option>
                <option value="92無鉛">92無鉛</option>
                <option value="95無鉛">95無鉛</option>
                <option value="98無鉛">98無鉛</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                總里程數 (km)
              </label>
              <input
                type="number"
                disabled={!isEditingReg}
                value={displayedRegForm.totalMileage}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, totalMileage: e.target.value }))
                }
                className={`font-mono-num ${inputClass(!isEditingReg)}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                是否報廢
              </label>
              <select
                disabled={!isEditingReg}
                value={displayedRegForm.isScrapped}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, isScrapped: e.target.value }))
                }
                className={inputClass(!isEditingReg)}
              >
                <option value="否">否</option>
                <option value="是">是</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                報廢日期
              </label>
              <input
                type="date"
                disabled={!isEditingReg}
                value={displayedRegForm.scrapDate}
                onChange={(e) =>
                  setRegForm((f) => ({ ...f, scrapDate: e.target.value }))
                }
                className={`font-mono-num ${inputClass(!isEditingReg)}`}
              />
            </div>

            <div className="space-y-3 md:col-span-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  備註
                </label>
                <textarea
                  rows={3}
                  disabled={!isEditingReg}
                  value={displayedRegForm.notes}
                  onChange={(e) =>
                    setRegForm((f) => ({ ...f, notes: e.target.value }))
                  }
                  className={inputClass(!isEditingReg)}
                />
              </div>

              {/* 車輛保養紀錄清單（自動呈現於備註欄位內，含序號與 5 的倍數分頁，點選即可跳轉至保養紀錄查看內容） */}
              {!isCreating && vehicleMaintenanceHistory.length > 0 && (
                <div className="rounded-xl border border-amber-200/90 bg-amber-50/50 p-3.5 dark:border-amber-500/30 dark:bg-amber-950/20">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>本車保養紀錄清單（點選跳轉查看詳細內容）</span>
                      <span className="font-mono-num rounded-md border border-amber-300/80 bg-white px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:border-amber-500/35 dark:bg-slate-900 dark:text-amber-300">
                        共 {vehicleMaintenanceHistory.length} 筆
                      </span>
                    </div>

                    {/* 5 的倍數分頁控制列 */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                        <span>每頁</span>
                        <select
                          aria-label="本車保養紀錄每頁筆數"
                          value={regMainPageSize}
                          onChange={(e) => {
                            setRegMainPageSize(Number(e.target.value));
                            setRegMainPage(1);
                          }}
                          className="font-mono-num rounded-lg border border-amber-300/80 bg-white px-2 py-1 text-xs font-bold text-slate-800 outline-none focus:border-amber-500 dark:border-amber-500/40 dark:bg-slate-900 dark:text-white cursor-pointer"
                        >
                          {REG_MAIN_PAGE_SIZE_OPTIONS.map((size) => (
                            <option key={size} value={size}>
                              {size} 筆
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        disabled={safeRegMainPage <= 1}
                        onClick={() =>
                          setRegMainPage((p) => Math.max(1, p - 1))
                        }
                        aria-label="本車保養紀錄上一頁"
                        className="rounded-lg border border-amber-300/80 bg-white p-1 text-slate-600 hover:bg-amber-100 disabled:opacity-40 dark:border-amber-500/35 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="font-mono-num min-w-[44px] text-center font-bold text-slate-700 dark:text-slate-200">
                        {safeRegMainPage} / {regMainTotalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeRegMainPage >= regMainTotalPages}
                        onClick={() =>
                          setRegMainPage((p) =>
                            Math.min(regMainTotalPages, p + 1)
                          )
                        }
                        aria-label="本車保養紀錄下一頁"
                        className="rounded-lg border border-amber-300/80 bg-white p-1 text-slate-600 hover:bg-amber-100 disabled:opacity-40 dark:border-amber-500/35 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {pagedVehicleMaintenanceHistory.map((log, idx) => {
                      const serialNo =
                        (safeRegMainPage - 1) * regMainPageSize + idx + 1;
                      const itemNames = (log.items || [])
                        .map((it) => it.name)
                        .filter(Boolean);
                      const itemsPreview =
                        itemNames.length > 0
                          ? itemNames.slice(0, 3).join('、') +
                            (itemNames.length > 3
                              ? ` 等 ${itemNames.length} 項`
                              : '')
                          : '';
                      return (
                        <button
                          key={log.id}
                          type="button"
                          onClick={() => handleJumpToMaintenanceLog(log)}
                          className="group flex w-full flex-col gap-1.5 rounded-xl border border-amber-200/80 bg-white px-3.5 py-2.5 text-left transition hover:border-amber-400 hover:bg-amber-50/70 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-amber-400/60 dark:hover:bg-amber-950/35 cursor-pointer"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <span className="font-mono-num mt-0.5 flex h-6 w-7 shrink-0 items-center justify-center rounded-md border border-amber-300/70 bg-amber-50 text-[11px] font-bold text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300">
                              {String(serialNo).padStart(2, '0')}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono-num rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-amber-300 dark:bg-slate-950 dark:ring-1 dark:ring-amber-500/35">
                                  {log.date}
                                </span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {log.purpose}
                                </span>
                                {log.garage && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    {log.garage}
                                  </span>
                                )}
                                {log.preMileage && (
                                  <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                    {Number(log.preMileage).toLocaleString()} km
                                  </span>
                                )}
                                {log.stayInGarage ? (
                                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                    維修中（留廠）
                                  </span>
                                ) : log.repairCompletedDate ? (
                                  <span className="font-mono-num rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                    完修 {log.repairCompletedDate}（留廠{' '}
                                    {log.garageStayDays ?? 1} 天）
                                  </span>
                                ) : null}
                              </div>
                              {(itemsPreview || log.suggestion) && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {itemsPreview && (
                                    <span>明細：{itemsPreview}</span>
                                  )}
                                  {log.suggestion && (
                                    <span className="text-amber-700 dark:text-amber-400">
                                      建議：{log.suggestion}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center justify-between gap-2.5 sm:justify-end">
                            <span className="font-mono-num text-xs font-bold text-amber-600 dark:text-amber-400">
                              {log.totalCost
                                ? `NT$ ${Number(log.totalCost).toLocaleString()}`
                                : 'NT$ 0'}
                            </span>
                            <span className="inline-flex items-center gap-0.5 rounded-lg border border-amber-300/80 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800 transition group-hover:bg-amber-600 group-hover:text-white dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300 dark:group-hover:bg-amber-500 dark:group-hover:text-slate-950">
                              查看
                              <ArrowUpRight className="h-3 w-3" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== 分頁 2：加油紀錄 ==================== */}
        {activeTab === 'fuel' && (
          <div className="space-y-5">
            <form
              onSubmit={handleSaveFuel}
              className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
                editingFuelId
                  ? 'border-amber-400 bg-amber-50/50 dark:border-amber-500/60 dark:bg-amber-950/25'
                  : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50'
              }`}
            >
              <h3
                className={`mb-4 flex items-center gap-2 text-sm font-bold ${
                  editingFuelId
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-sky-700 dark:text-sky-400'
                }`}
              >
                {editingFuelId ? (
                  <>
                    <Edit2 className="h-4 w-4" aria-hidden="true" />
                    正在修改加油紀錄
                  </>
                ) : (
                  <>
                    <PenTool className="h-4 w-4" aria-hidden="true" />
                    登記新加油紀錄
                  </>
                )}
              </h3>

              <div className="mb-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    日期（點擊選取）
                  </label>
                  <input
                    type="date"
                    value={fuelDate}
                    onClick={openNativeDatePicker}
                    onChange={(e) => setFuelDate(e.target.value)}
                    className={`font-mono-num cursor-pointer ${inputClass(false)}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    里程數 (km)
                  </label>
                  <input
                    type="number"
                    value={fuelMileage}
                    onChange={(e) => setFuelMileage(e.target.value)}
                    placeholder="輸入數字"
                    className={`font-mono-num font-semibold ${inputClass(false)}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    油料種類
                  </label>
                  <input
                    type="text"
                    disabled
                    value={selectedVehicle?.fuelType || '柴油'}
                    className={inputClass(true)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    公升數
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={fuelLiters}
                    onChange={(e) => setFuelLiters(e.target.value)}
                    placeholder="公升"
                    className={`font-mono-num ${inputClass(false)}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    費用 (元)
                  </label>
                  <input
                    type="number"
                    value={fuelCost}
                    onChange={(e) => setFuelCost(e.target.value)}
                    placeholder="金額"
                    className={`font-mono-num ${inputClass(false)}`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5">
                {editingFuelId && (
                  <button
                    type="button"
                    onClick={resetFuelForm}
                    className="rounded-xl border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    取消
                  </button>
                )}
                <button
                  type="submit"
                  className={`inline-flex items-center gap-1.5 rounded-xl px-6 py-2 text-sm font-bold text-white shadow-xs transition cursor-pointer ${
                    editingFuelId
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {editingFuelId ? (
                    <>
                      <Save className="h-4 w-4" aria-hidden="true" />
                      確認修改
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      確認新增
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Excel 匯出區塊 */}
            <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 sm:flex-row dark:border-emerald-500/20 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                匯出加油紀錄
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  區間：
                </span>
                <input
                  type="month"
                  aria-label="加油匯出開始年月"
                  value={fuelExportStart}
                  onChange={(e) => setFuelExportStart(e.target.value)}
                  className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <span className="text-slate-400">-</span>
                <input
                  type="month"
                  aria-label="加油匯出結束年月"
                  value={fuelExportEnd}
                  onChange={(e) => setFuelExportEnd(e.target.value)}
                  className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => handleExport('fuel')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  匯出 Excel
                </button>
              </div>
            </div>

            {/* 篩選、統計、圖表切換與分頁 */}
            <div className="flex flex-col items-stretch justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 xl:flex-row xl:items-center dark:border-slate-800 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center gap-2">
                <Filter className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <label
                  htmlFor="v-f-filter-month"
                  className="shrink-0 text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  年月篩選：
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setFuelFilterMonth('');
                    setFuelPage(1);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                    fuelFilterMonth === ''
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  全部
                </button>
                <input
                  id="v-f-filter-month"
                  type="month"
                  value={fuelFilterMonth}
                  onClick={openNativeDatePicker}
                  onChange={(e) => {
                    setFuelFilterMonth(e.target.value);
                    setFuelPage(1);
                  }}
                  className="font-mono-num cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                {fuelFilterMonth && (
                  <button
                    type="button"
                    onClick={() => {
                      setFuelFilterMonth('');
                      setFuelPage(1);
                    }}
                    aria-label="重設為全部月份"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <span>
                    {fuelFilterMonth || '全部月份'}共{' '}
                    <strong className="font-mono-num text-sm text-blue-600 dark:text-sky-400">
                      {filteredFuelLogs.length}
                    </strong>{' '}
                    筆
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <span>
                    總花費{' '}
                    <strong className="font-mono-num text-sm text-amber-600 dark:text-amber-400">
                      NT$ {fuelTotalCost.toLocaleString()}
                    </strong>
                  </span>
                </div>

                {/* 清單 / 圖表 切換 */}
                <div
                  role="group"
                  aria-label="加油紀錄顯示模式切換"
                  className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => setFuelViewMode('table')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition cursor-pointer ${
                      fuelViewMode === 'table'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    清單
                  </button>
                  <button
                    type="button"
                    onClick={() => setFuelViewMode('chart')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition cursor-pointer ${
                      fuelViewMode === 'chart'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                    圖表
                  </button>
                </div>
              </div>

              {fuelViewMode === 'table' && (
                <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                  <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <span>每頁</span>
                    <select
                      aria-label="加油紀錄每頁筆數"
                      value={fuelPageSize}
                      onChange={(e) => {
                        setFuelPageSize(Number(e.target.value));
                        setFuelPage(1);
                      }}
                      className="font-mono-num rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
                    >
                      {PAGE_SIZE_OPTIONS.map((size) => (
                        <option key={size} value={size}>
                          {size} 筆
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={safeFuelPage <= 1}
                    onClick={() => setFuelPage((p) => Math.max(1, p - 1))}
                    aria-label="上一頁"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono-num min-w-[48px] text-center font-bold text-slate-700 dark:text-slate-200">
                    {safeFuelPage} / {fuelTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeFuelPage >= fuelTotalPages}
                    onClick={() =>
                      setFuelPage((p) => Math.min(fuelTotalPages, p + 1))
                    }
                    aria-label="下一頁"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {/* 加油紀錄：圖表模式 / 響應式表格模式 */}
            {fuelViewMode === 'chart' ? (
              <FuelLogsChart logs={filteredFuelLogs} />
            ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="車輛加油紀錄明細表"
              className="fleet-table-wrapper rounded-2xl border border-slate-200 dark:border-slate-800"
            >
              <table className="fleet-table fleet-table-responsive text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                    <th className="w-16 px-4 py-3 text-center">序號</th>
                    <th className="px-4 py-3">加油日期</th>
                    <th className="px-4 py-3">加油時里程</th>
                    <th className="px-4 py-3">油料種類</th>
                    <th className="px-4 py-3">公升數</th>
                    <th className="px-4 py-3">費用</th>
                    <th className="w-14 px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedFuelLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        data-no-label="true"
                        className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        尚無加油紀錄
                      </td>
                    </tr>
                  ) : (
                    pagedFuelLogs.map((l, idx) => (
                      <tr
                        key={l.id}
                        onClick={() => handleEditFuel(l)}
                        className="group cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td
                          data-label="序號"
                          className="font-mono-num px-4 py-3 text-center font-semibold text-slate-400"
                        >
                          {(safeFuelPage - 1) * fuelPageSize + idx + 1}
                        </td>
                        <td
                          data-label="加油日期"
                          className="font-mono-num whitespace-nowrap px-4 py-3 font-medium text-slate-900 dark:text-slate-100"
                        >
                          {l.date}
                        </td>
                        <td
                          data-label="加油時里程"
                          className="font-mono-num px-4 py-3 text-slate-700 dark:text-slate-300"
                        >
                          {Number(l.preMileage || 0).toLocaleString()} km
                        </td>
                        <td
                          data-label="油料種類"
                          className="px-4 py-3 text-slate-700 dark:text-slate-300"
                        >
                          {l.type}
                        </td>
                        <td
                          data-label="公升數"
                          className="font-mono-num whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300"
                        >
                          {l.liters} L
                        </td>
                        <td
                          data-label="費用"
                          className="font-mono-num whitespace-nowrap px-4 py-3 font-bold text-sky-700 dark:text-sky-400"
                        >
                          $ {Number(l.cost).toLocaleString()}
                        </td>
                        <td data-label="操作" className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget({ type: 'fuelLogs', id: l.id });
                            }}
                            aria-label="刪除加油紀錄"
                            className="rounded-lg p-1.5 text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            )}
          </div>
        )}

        {/* ==================== 分頁 3：保養紀錄 ==================== */}
        {activeTab === 'main' && (
          <div className="space-y-5">
            <form
              onSubmit={handleSaveMain}
              className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
                editingMainId
                  ? 'border-amber-400 bg-amber-50/50 dark:border-amber-500/60 dark:bg-amber-950/25'
                  : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50'
              }`}
            >
              <h3
                className={`mb-4 flex items-center gap-2 text-sm font-bold ${
                  editingMainId
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-sky-700 dark:text-sky-400'
                }`}
              >
                {editingMainId ? (
                  <>
                    <Edit2 className="h-4 w-4" aria-hidden="true" />
                    正在修改保養紀錄
                  </>
                ) : (
                  <>
                    <PenTool className="h-4 w-4" aria-hidden="true" />
                    填寫新保養單
                  </>
                )}
              </h3>

              <div className="mb-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    保養日期（點擊選取）
                  </label>
                  <input
                    type="date"
                    value={mainDate}
                    onClick={openNativeDatePicker}
                    onChange={(e) => setMainDate(e.target.value)}
                    className={`font-mono-num cursor-pointer ${inputClass(false)}`}
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      保養目的
                    </label>
                    <button
                      type="button"
                      onClick={() => setPresetModalCategory('purpose')}
                      className="inline-flex items-center gap-0.5 rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 transition hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 cursor-pointer"
                    >
                      <BookmarkPlus className="h-3 w-3" />
                      常用管理
                    </button>
                  </div>
                  <input
                    type="text"
                    value={mainPurpose}
                    onChange={(e) => setMainPurpose(e.target.value)}
                    placeholder="例：五千定保"
                    className={inputClass(false)}
                  />
                  {presetsByCategory.purpose.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {presetsByCategory.purpose.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleApplyMaintenancePreset(p)}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition hover:brightness-95 cursor-pointer ${PRESET_CATEGORY_META.purpose.badgeClass}`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      保養車廠
                    </label>
                    <button
                      type="button"
                      onClick={() => setPresetModalCategory('garage')}
                      className="inline-flex items-center gap-0.5 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 cursor-pointer"
                    >
                      <BookmarkPlus className="h-3 w-3" />
                      常用管理
                    </button>
                  </div>
                  <input
                    type="text"
                    value={mainGarage}
                    onChange={(e) => setMainGarage(e.target.value)}
                    placeholder="車廠名稱"
                    className={inputClass(false)}
                  />
                  {presetsByCategory.garage.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {presetsByCategory.garage.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleApplyMaintenancePreset(p)}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition hover:brightness-95 cursor-pointer ${PRESET_CATEGORY_META.garage.badgeClass}`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    留廠檢修狀態
                  </span>
                  <label
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-bold transition ${
                      mainStayInGarage
                        ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20 dark:border-amber-400 dark:bg-amber-950/45 dark:text-amber-200'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={mainStayInGarage}
                      onChange={(e) =>
                        handleToggleStayInGarage(e.target.checked)
                      }
                      className="h-4 w-4 rounded border-slate-300 accent-amber-600 cursor-pointer"
                    />
                    <span>留廠檢修</span>
                  </label>
                  <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    {mainStayInGarage
                      ? '勾選後車輛將改為「維修中」並鎖定不可派車'
                      : mainHadStayInGarage
                        ? '已取消留廠，請確認下方完修出廠日期'
                        : '完修出廠後取消勾選將自動記錄完修日期與留廠天數'}
                  </p>
                </div>

                {/* 取消留廠檢修（完修出廠）時顯示完修日期與自動計算留廠總日數 */}
                {!mainStayInGarage && mainHadStayInGarage && (
                  <div className="sm:col-span-2 lg:col-span-4 rounded-xl border border-emerald-400/70 bg-emerald-50/70 p-3.5 dark:border-emerald-500/40 dark:bg-emerald-950/25">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                      <div className="flex-1 sm:max-w-xs">
                        <label
                          htmlFor="main-repair-completed-date"
                          className="mb-1 block text-xs font-bold text-emerald-900 dark:text-emerald-200"
                        >
                          完修出廠日期（點擊選取）{' '}
                          <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="main-repair-completed-date"
                          type="date"
                          required
                          value={mainRepairCompletedDate}
                          onClick={openNativeDatePicker}
                          onChange={(e) =>
                            setMainRepairCompletedDate(e.target.value)
                          }
                          className={`font-mono-num cursor-pointer ${inputClass(false)}`}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {liveGarageStayDays === -1 ? (
                          <span className="rounded-lg border border-rose-400 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300">
                            完修日期不可早於保養進廠日期（{mainDate}）
                          </span>
                        ) : liveGarageStayDays !== null ? (
                          <span className="font-mono-num inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/70 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 shadow-2xs dark:border-emerald-500/40 dark:bg-slate-900 dark:text-emerald-300">
                            <span>
                              本次留廠檢修總日數（{mainDate} ～{' '}
                              {mainRepairCompletedDate}）：
                            </span>
                            <strong className="text-base text-emerald-600 dark:text-emerald-400">
                              共 {liveGarageStayDays} 天
                            </strong>
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            請填寫保養日期與完修出廠日期以自動計算留廠總日數
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    保養時里程（大於總里程將自動更新）
                  </label>
                  <input
                    type="number"
                    value={mainMileage}
                    onChange={(e) => setMainMileage(e.target.value)}
                    placeholder="里程"
                    className={`font-mono-num ${inputClass(false)}`}
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      車廠建議事項
                    </label>
                    <button
                      type="button"
                      onClick={() => setPresetModalCategory('suggestion')}
                      className="inline-flex items-center gap-0.5 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 cursor-pointer"
                    >
                      <BookmarkPlus className="h-3 w-3" />
                      常用管理
                    </button>
                  </div>
                  <input
                    type="text"
                    value={mainSuggestion}
                    onChange={(e) => setMainSuggestion(e.target.value)}
                    placeholder="下次注意事項"
                    className={inputClass(false)}
                  />
                  {presetsByCategory.suggestion.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {presetsByCategory.suggestion.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleApplyMaintenancePreset(p)}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition hover:brightness-95 cursor-pointer ${PRESET_CATEGORY_META.suggestion.badgeClass}`}
                        >
                          + {p.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 更換明細與報價動態子清單 */}
              <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-400">
                    <ClipboardList className="h-4 w-4" aria-hidden="true" />
                    更換明細與報價
                  </div>
                  <button
                    type="button"
                    onClick={() => setPresetModalCategory('partItem')}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 cursor-pointer"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    管理「更換明細」常用內容
                  </button>
                </div>

                {presetsByCategory.partItem.length > 0 && (
                  <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-200/70 bg-emerald-50/40 px-2.5 py-2 dark:border-emerald-500/20 dark:bg-emerald-950/20">
                    <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                      常用明細快點匯入：
                    </span>
                    {presetsByCategory.partItem.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleApplyMaintenancePreset(p)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition hover:brightness-95 cursor-pointer ${PRESET_CATEGORY_META.partItem.badgeClass}`}
                      >
                        <Plus className="h-3 w-3" />
                        <span>{p.label}</span>
                        {p.defaultPrice !== undefined && (
                          <span className="font-mono-num opacity-80">
                            (${Number(p.defaultPrice).toLocaleString()})
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                <div
                  className={`mb-3 flex flex-col gap-2.5 rounded-xl border p-2.5 sm:flex-row sm:items-center transition-colors ${
                    isEditingSubItem
                      ? 'border-amber-400 bg-amber-50/70 dark:border-amber-500/60 dark:bg-amber-950/30'
                      : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950/60'
                  }`}
                >
                  <input
                    ref={newItemInputRef}
                    type="text"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSubItem();
                      }
                    }}
                    placeholder="輸入項目名稱..."
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSubItem();
                        }
                      }}
                      placeholder="單項金額"
                      className="font-mono-num w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-right text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddSubItem}
                      className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-lg px-4 py-2 text-xs font-bold text-white transition cursor-pointer ${
                        isEditingSubItem
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-sky-600 hover:bg-sky-700'
                      }`}
                    >
                      {isEditingSubItem ? (
                        <>
                          <Check className="h-4 w-4" aria-hidden="true" />
                          更新
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          新增
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {mainItems.length > 0 && (
                  <div className="mb-3 space-y-2 border-t border-dashed border-slate-200 pt-3 dark:border-slate-800">
                    {mainItems.map((item, idx) => (
                      <div
                        key={`${item.name}-${idx}`}
                        className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60"
                      >
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditSubItem(idx)}
                            aria-label="修改明細項目"
                            className="rounded-md bg-amber-50 p-1.5 text-amber-600 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-400 cursor-pointer"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSubItem(idx)}
                            aria-label="刪除明細項目"
                            className="rounded-md bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="font-mono-num w-6 text-center text-xs font-bold text-sky-600 dark:text-sky-400">
                          {idx + 1}.
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium text-slate-800 dark:text-slate-100">
                          {item.name}
                        </span>
                        <span className="font-mono-num shrink-0 font-semibold text-slate-900 dark:text-white">
                          $ {Number(item.price).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-end justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    共{' '}
                    <strong className="font-mono-num text-sm text-sky-600 dark:text-sky-400">
                      {mainItems.length}
                    </strong>{' '}
                    項
                  </span>
                  <div className="text-right">
                    <span className="block text-[11px] font-medium text-slate-400">
                      總計金額
                    </span>
                    <span className="font-mono-num text-2xl font-bold text-amber-600 dark:text-amber-400">
                      $ {currentMainItemsTotal.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5">
                {editingMainId && (
                  <button
                    type="button"
                    onClick={() => resetMainForm()}
                    className="rounded-xl border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    取消
                  </button>
                )}
                <button
                  type="submit"
                  className={`inline-flex items-center gap-1.5 rounded-xl px-6 py-2 text-sm font-bold text-white shadow-xs transition cursor-pointer ${
                    editingMainId
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {editingMainId ? (
                    <>
                      <Save className="h-4 w-4" aria-hidden="true" />
                      確認修改
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      確認儲存保養單
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Excel 匯出區塊 */}
            <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 sm:flex-row dark:border-emerald-500/20 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                匯出保養紀錄
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  區間：
                </span>
                <input
                  type="month"
                  aria-label="保養匯出開始年月"
                  value={mainExportStart}
                  onChange={(e) => setMainExportStart(e.target.value)}
                  className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <span className="text-slate-400">-</span>
                <input
                  type="month"
                  aria-label="保養匯出結束年月"
                  value={mainExportEnd}
                  onChange={(e) => setMainExportEnd(e.target.value)}
                  className="font-mono-num rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => handleExport('main')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  匯出 Excel
                </button>
              </div>
            </div>

            {/* 篩選、統計、圖表切換與分頁 */}
            <div className="flex flex-col items-stretch justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 xl:flex-row xl:items-center dark:border-slate-800 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center gap-2">
                <Filter className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <label
                  htmlFor="v-m-filter-month"
                  className="shrink-0 text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  年月篩選：
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMainFilterMonth('');
                    setMainPage(1);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                    mainFilterMonth === ''
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  全部
                </button>
                <input
                  id="v-m-filter-month"
                  type="month"
                  value={mainFilterMonth}
                  onClick={openNativeDatePicker}
                  onChange={(e) => {
                    setMainFilterMonth(e.target.value);
                    setMainPage(1);
                  }}
                  className="font-mono-num cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                {mainFilterMonth && (
                  <button
                    type="button"
                    onClick={() => {
                      setMainFilterMonth('');
                      setMainPage(1);
                    }}
                    aria-label="重設為全部月份"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <span>
                    {mainFilterMonth || '全部月份'}共{' '}
                    <strong className="font-mono-num text-sm text-blue-600 dark:text-sky-400">
                      {filteredMainLogs.length}
                    </strong>{' '}
                    筆
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <span>
                    總花費{' '}
                    <strong className="font-mono-num text-sm text-amber-600 dark:text-amber-400">
                      NT$ {mainTotalCostSummary.toLocaleString()}
                    </strong>
                  </span>
                </div>

                {/* 清單 / 圖表 切換 */}
                <div
                  role="group"
                  aria-label="保養紀錄顯示模式切換"
                  className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => setMainViewMode('table')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition cursor-pointer ${
                      mainViewMode === 'table'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    清單
                  </button>
                  <button
                    type="button"
                    onClick={() => setMainViewMode('chart')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition cursor-pointer ${
                      mainViewMode === 'chart'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                    圖表
                  </button>
                </div>
              </div>

              {mainViewMode === 'table' && (
                <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                  <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <span>每頁</span>
                    <select
                      aria-label="保養紀錄每頁筆數"
                      value={mainPageSize}
                      onChange={(e) => {
                        setMainPageSize(Number(e.target.value));
                        setMainPage(1);
                      }}
                      className="font-mono-num rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white cursor-pointer"
                    >
                      {PAGE_SIZE_OPTIONS.map((size) => (
                        <option key={size} value={size}>
                          {size} 筆
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={safeMainPage <= 1}
                    onClick={() => setMainPage((p) => Math.max(1, p - 1))}
                    aria-label="上一頁"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono-num min-w-[48px] text-center font-bold text-slate-700 dark:text-slate-200">
                    {safeMainPage} / {mainTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeMainPage >= mainTotalPages}
                    onClick={() =>
                      setMainPage((p) => Math.min(mainTotalPages, p + 1))
                    }
                    aria-label="下一頁"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {/* 保養紀錄：圖表模式 / 響應式表格模式 */}
            {mainViewMode === 'chart' ? (
              <MaintenanceLogsChart logs={filteredMainLogs} />
            ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="車輛保養紀錄明細表"
              className="fleet-table-wrapper rounded-2xl border border-slate-200 dark:border-slate-800"
            >
              <table className="fleet-table fleet-table-responsive text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                    <th className="w-14 px-3 py-3 text-center">序號</th>
                    <th className="px-3 py-3">日期</th>
                    <th className="px-3 py-3">目的</th>
                    <th className="px-3 py-3">車廠</th>
                    <th className="px-3 py-3 text-center">留廠檢修</th>
                    <th className="px-3 py-3">內容明細</th>
                    <th className="px-3 py-3">總額</th>
                    <th className="px-3 py-3">里程</th>
                    <th className="px-3 py-3">建議事項</th>
                    <th className="w-12 px-3 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedMainLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={10}
                        data-no-label="true"
                        className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        尚無保養紀錄
                      </td>
                    </tr>
                  ) : (
                    pagedMainLogs.map((l, idx) => (
                      <tr
                        key={l.id}
                        onClick={() => handleEditMain(l)}
                        className={`group cursor-pointer transition ${
                          editingMainId === l.id
                            ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-400/70 dark:bg-amber-950/35'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td
                          data-label="序號"
                          className="font-mono-num px-3 py-3 text-center font-semibold text-slate-400"
                        >
                          {(safeMainPage - 1) * mainPageSize + idx + 1}
                        </td>
                        <td
                          data-label="日期"
                          className="font-mono-num whitespace-nowrap px-3 py-3 font-medium text-slate-900 dark:text-slate-100"
                        >
                          {l.date}
                        </td>
                        <td
                          data-label="目的"
                          className="whitespace-nowrap px-3 py-3 font-medium text-slate-800 dark:text-slate-200"
                        >
                          {l.purpose}
                        </td>
                        <td
                          data-label="車廠"
                          className="whitespace-nowrap px-3 py-3 text-slate-600 dark:text-slate-300"
                        >
                          {l.garage || '-'}
                        </td>
                        <td data-label="留廠檢修" className="px-3 py-3 text-center">
                          {l.stayInGarage ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/70 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                              維修中
                            </span>
                          ) : l.repairCompletedDate ? (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className="font-mono-num rounded-md border border-emerald-400/60 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
                                完修 {l.repairCompletedDate}
                              </span>
                              <span className="font-mono-num text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                留廠 {l.garageStayDays ?? 1} 天
                              </span>
                            </div>
                          ) : (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              否
                            </span>
                          )}
                        </td>
                        <td
                          data-label="內容明細"
                          className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300"
                        >
                          {l.items && l.items.length > 0 ? (
                            <div className="space-y-0.5">
                              {l.items.map((it, i) => (
                                <div key={i} className="whitespace-nowrap">
                                  {it.name} (
                                  <span className="font-mono-num">
                                    ${Number(it.price).toLocaleString()}
                                  </span>
                                  )
                                </div>
                              ))}
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td
                          data-label="總額"
                          className="font-mono-num whitespace-nowrap px-3 py-3 font-bold text-amber-600 dark:text-amber-400"
                        >
                          {l.totalCost
                            ? `$ ${Number(l.totalCost).toLocaleString()}`
                            : '-'}
                        </td>
                        <td
                          data-label="里程"
                          className="font-mono-num whitespace-nowrap px-3 py-3 text-slate-600 dark:text-slate-300"
                        >
                          {l.preMileage || '-'}
                        </td>
                        <td
                          data-label="建議事項"
                          className="px-3 py-3 text-xs font-medium text-amber-700 dark:text-amber-400"
                        >
                          {l.suggestion || '-'}
                        </td>
                        <td data-label="操作" className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget({
                                type: 'maintenanceLogs',
                                id: l.id,
                              });
                            }}
                            aria-label="刪除保養紀錄"
                            className="rounded-lg p-1.5 text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            )}
          </div>
        )}
      </section>

      <MaintenancePresetModal
        category={presetModalCategory}
        presets={maintenancePresets}
        onClose={() => setPresetModalCategory(null)}
        onApply={handleApplyMaintenancePreset}
        onSavePreset={saveMaintenancePreset}
        onDeletePreset={deleteMaintenancePreset}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.type === 'fuelLogs'
            ? '確認刪除加油紀錄'
            : '確認刪除保養紀錄'
        }
        description="您確定要移除這筆資料嗎？刪除後將無法復原。"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
