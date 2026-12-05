import type { Vehicle } from '../types/fleet';

export interface ExportResult {
  ok: boolean;
  message: string;
}

export async function exportVehicleLogsExcel(
  vehicle: Vehicle | undefined,
  type: 'fuel' | 'main',
  startMonth: string,
  endMonth: string
): Promise<ExportResult> {
  if (!vehicle) {
    return { ok: false, message: '無車輛資料' };
  }
  if (!startMonth || !endMonth) {
    return { ok: false, message: '請選擇完整的開始與結束年月' };
  }
  if (startMonth > endMonth) {
    return { ok: false, message: '開始年月不能大於結束年月' };
  }

  const rawLogs =
    type === 'fuel' ? vehicle.fuelLogs || [] : vehicle.maintenanceLogs || [];

  const filtered = rawLogs
    .filter((l) => {
      const logMonth = (l.date || '').substring(0, 7);
      return logMonth >= startMonth && logMonth <= endMonth;
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  if (filtered.length === 0) {
    return { ok: false, message: '該區間內無資料可匯出' };
  }

  try {
    const XLSX = await import('xlsx');
    const wsData: Array<Array<string | number>> = [];

    if (type === 'fuel') {
      wsData.push(['加油日期', '加油時里程', '油料種類', '公升數', '費用(元)']);
      for (const log of filtered) {
        const l = log as Vehicle['fuelLogs'][number];
        wsData.push([l.date, l.preMileage, l.type, l.liters, l.cost]);
      }
    } else {
      wsData.push([
        '保養日期',
        '保養目的',
        '保養車廠',
        '留廠檢修',
        '完修日期',
        '留廠日數(天)',
        '更換明細與報價',
        '總額(元)',
        '保養時里程',
        '車廠建議事項',
      ]);
      for (const log of filtered) {
        const l = log as Vehicle['maintenanceLogs'][number];
        const itemsStr = (l.items || [])
          .map((i) => `${i.name} ($${Number(i.price).toLocaleString()})`)
          .join('、');
        wsData.push([
          l.date,
          l.purpose,
          l.garage,
          l.stayInGarage ? '維修中' : l.repairCompletedDate ? '已完修' : '否',
          l.repairCompletedDate || '',
          l.garageStayDays ?? '',
          itemsStr,
          l.totalCost,
          l.preMileage,
          l.suggestion,
        ]);
      }
    }

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws['!cols'] =
      type === 'fuel'
        ? [{ wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }]
        : [
            { wch: 15 },
            { wch: 20 },
            { wch: 20 },
            { wch: 12 },
            { wch: 50 },
            { wch: 15 },
            { wch: 15 },
            { wch: 30 },
          ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '匯出資料');

    const fileName = `${vehicle.plate}_${type === 'fuel' ? '加油紀錄' : '保養紀錄'}_${startMonth}_至_${endMonth}.xlsx`;
    XLSX.writeFile(wb, fileName);

    return { ok: true, message: 'Excel 檔案已成功匯出！' };
  } catch (err) {
    console.error('Excel Export Error:', err);
    return { ok: false, message: '匯出失敗，請稍後再試' };
  }
}
