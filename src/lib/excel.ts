import type { Cell, Row, SheetData } from 'write-excel-file/browser';
import type { Vehicle } from '../types/fleet';

export interface ExportResult {
  ok: boolean;
  message: string;
}

/**
 * Neutralize spreadsheet formula injection (CSV/Excel DDE injection) by prefixing
 * leading formula triggers (=, +, -, @, tab, CR) with a single quote.
 */
function sanitizeExcelString(raw: unknown): string {
  const str = String(raw ?? '');
  if (!str) return '';
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

function toSafeNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function headerCell(text: string): Cell {
  return {
    type: String,
    value: text,
    fontWeight: 'bold',
  };
}

function textCell(raw: unknown): Cell {
  return {
    type: String,
    value: sanitizeExcelString(raw),
  };
}

function numberOrEmptyCell(raw: unknown): Cell {
  const num = toSafeNumber(raw);
  if (num === null) {
    return { type: String, value: '' };
  }
  return { type: Number, value: num };
}

function sanitizeFileNameSegment(raw: string): string {
  const cleaned = Array.from(raw)
    .map((ch) => (ch.charCodeAt(0) < 32 || /[<>:"/\\|?*]/.test(ch) ? '_' : ch))
    .join('')
    .trim();
  return cleaned || 'vehicle';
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
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const sheetData: SheetData = [];

    if (type === 'fuel') {
      sheetData.push([
        headerCell('加油日期'),
        headerCell('加油時里程'),
        headerCell('油料種類'),
        headerCell('公升數'),
        headerCell('費用(元)'),
      ]);

      for (const log of filtered) {
        const l = log as Vehicle['fuelLogs'][number];
        const row: Row = [
          textCell(l.date),
          numberOrEmptyCell(l.preMileage),
          textCell(l.type),
          numberOrEmptyCell(l.liters),
          numberOrEmptyCell(l.cost),
        ];
        sheetData.push(row);
      }
    } else {
      sheetData.push([
        headerCell('保養日期'),
        headerCell('保養目的'),
        headerCell('保養車廠'),
        headerCell('留廠檢修'),
        headerCell('完修日期'),
        headerCell('留廠日數(天)'),
        headerCell('更換明細與報價'),
        headerCell('總額(元)'),
        headerCell('保養時里程'),
        headerCell('車廠建議事項'),
      ]);

      for (const log of filtered) {
        const l = log as Vehicle['maintenanceLogs'][number];
        const itemsStr = (l.items || [])
          .map((i) => `${i.name} ($${Number(i.price).toLocaleString()})`)
          .join('、');
        const row: Row = [
          textCell(l.date),
          textCell(l.purpose),
          textCell(l.garage),
          textCell(
            l.stayInGarage ? '維修中' : l.repairCompletedDate ? '已完修' : '否'
          ),
          textCell(l.repairCompletedDate || ''),
          numberOrEmptyCell(l.garageStayDays),
          textCell(itemsStr),
          numberOrEmptyCell(l.totalCost),
          numberOrEmptyCell(l.preMileage),
          textCell(l.suggestion),
        ];
        sheetData.push(row);
      }
    }

    const columns =
      type === 'fuel'
        ? [
            { width: 15 },
            { width: 15 },
            { width: 15 },
            { width: 15 },
            { width: 15 },
          ]
        : [
            { width: 15 },
            { width: 22 },
            { width: 20 },
            { width: 12 },
            { width: 15 },
            { width: 14 },
            { width: 45 },
            { width: 15 },
            { width: 15 },
            { width: 32 },
          ];

    const safePlate = sanitizeFileNameSegment(vehicle.plate);
    const fileName = `${safePlate}_${type === 'fuel' ? '加油紀錄' : '保養紀錄'}_${startMonth}_至_${endMonth}.xlsx`;

    await writeXlsxFile(sheetData, {
      sheet: '匯出資料',
      columns,
    }).toFile(fileName);

    return { ok: true, message: 'Excel 檔案已成功匯出！' };
  } catch (err) {
    console.error('Excel Export Error:', err);
    return { ok: false, message: '匯出失敗，請稍後再試' };
  }
}
