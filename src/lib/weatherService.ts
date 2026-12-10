import { formatClockString } from './dateUtils';
import { getVendorRegionLabel } from './taiwanPostal';
import type {
  DailyWeatherRecord,
  Dispatch,
  HourlyWeatherEntry,
  Vendor,
  WeatherIconType,
} from '../types/fleet';

interface LatLon {
  lat: number;
  lon: number;
}

/** 台灣 22 縣市中心座標表（供 Open-Meteo 依縣市／區域查詢精準每小時天氣） */
const TAIWAN_CITY_COORDS: Record<string, LatLon> = {
  臺北市: { lat: 25.033, lon: 121.5654 },
  新北市: { lat: 25.012, lon: 121.4657 },
  基隆市: { lat: 25.1276, lon: 121.7392 },
  桃園市: { lat: 24.9936, lon: 121.301 },
  新竹市: { lat: 24.8138, lon: 120.9675 },
  新竹縣: { lat: 24.8387, lon: 121.0177 },
  苗栗縣: { lat: 24.5602, lon: 120.8214 },
  臺中市: { lat: 24.1477, lon: 120.6736 },
  彰化縣: { lat: 24.0518, lon: 120.5161 },
  南投縣: { lat: 23.9609, lon: 120.9718 },
  雲林縣: { lat: 23.7092, lon: 120.4313 },
  嘉義市: { lat: 23.4801, lon: 120.4491 },
  嘉義縣: { lat: 23.4518, lon: 120.2555 },
  臺南市: { lat: 22.9999, lon: 120.2269 },
  高雄市: { lat: 22.6273, lon: 120.3014 },
  屏東縣: { lat: 22.6762, lon: 120.4929 },
  宜蘭縣: { lat: 24.757, lon: 121.753 },
  花蓮縣: { lat: 23.9872, lon: 121.6015 },
  臺東縣: { lat: 22.7583, lon: 121.1444 },
  澎湖縣: { lat: 23.5712, lon: 119.5793 },
  金門縣: { lat: 24.4321, lon: 118.3171 },
  連江縣: { lat: 26.1505, lon: 119.9499 },
};

const DEFAULT_CITY = '臺北市';

function normalizeCityName(city?: string): string {
  if (!city) return DEFAULT_CITY;
  const normalized = city.trim().replace(/^台/, '臺');
  return TAIWAN_CITY_COORDS[normalized] ? normalized : DEFAULT_CITY;
}

/** 依縣市與鄉鎮市區微調座標（同縣市不同區域保留細微差異並快取） */
function getRegionCoords(city?: string, district?: string): LatLon {
  const c = normalizeCityName(city);
  const base = TAIWAN_CITY_COORDS[c] ?? TAIWAN_CITY_COORDS[DEFAULT_CITY];
  if (!district?.trim()) return base;
  let hash = 0;
  for (let i = 0; i < district.length; i++) {
    hash = (hash * 31 + district.charCodeAt(i)) % 1000;
  }
  const latOffset = ((hash % 21) - 10) * 0.004;
  const lonOffset = ((Math.floor(hash / 21) % 21) - 10) * 0.004;
  return {
    lat: Number((base.lat + latOffset).toFixed(4)),
    lon: Number((base.lon + lonOffset).toFixed(4)),
  };
}

/** WMO 天氣代碼轉換為繁體中文簡稱與圖示類型 */
export function mapWmoCodeToWeather(code: number): {
  condition: string;
  icon: WeatherIconType;
} {
  if (code === 0) return { condition: '晴', icon: 'sunny' };
  if (code === 1 || code === 2) {
    return { condition: '晴時多雲', icon: 'partly_cloudy' };
  }
  if (code === 3) return { condition: '陰', icon: 'cloudy' };
  if (code === 45 || code === 48) return { condition: '霧', icon: 'fog' };
  if (
    code === 51 ||
    code === 53 ||
    code === 55 ||
    code === 56 ||
    code === 57
  ) {
    return { condition: '細雨', icon: 'drizzle' };
  }
  if (
    code === 61 ||
    code === 63 ||
    code === 65 ||
    code === 66 ||
    code === 67 ||
    code === 80 ||
    code === 81 ||
    code === 82
  ) {
    return { condition: '雨', icon: 'rain' };
  }
  if (code === 95 || code === 96 || code === 99) {
    return { condition: '雷雨', icon: 'thunderstorm' };
  }
  return { condition: '陰', icon: 'cloudy' };
}

export function getWeatherToneClass(type: WeatherIconType): string {
  switch (type) {
    case 'sunny':
      return 'border-amber-400/50 bg-amber-500/15 text-amber-700 dark:text-amber-300';
    case 'partly_cloudy':
      return 'border-amber-300/50 bg-amber-500/10 text-amber-800 dark:text-amber-200';
    case 'cloudy':
    case 'fog':
      return 'border-slate-400/40 bg-slate-500/15 text-slate-700 dark:text-slate-300';
    case 'drizzle':
      return 'border-sky-400/50 bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 'rain':
      return 'border-blue-400/50 bg-blue-500/15 text-blue-700 dark:text-blue-300';
    case 'thunderstorm':
      return 'border-indigo-400/50 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';
    default:
      return 'border-slate-400/40 bg-slate-500/15 text-slate-700 dark:text-slate-300';
  }
}

export function formatHourKey(hour: number): string {
  return String(Math.max(0, Math.min(23, Math.floor(hour)))).padStart(2, '0');
}

/** 解析派車單涵蓋之小時整點列表（例如 09:00 ~ 12:00 → [9, 10, 11]） */
export function getDispatchCoveredHours(dispatch: Dispatch): number[] {
  const sh = parseInt((dispatch.startTime || '08:00').split(':')[0], 10);
  const ehRaw = parseInt((dispatch.endTime || '09:00').split(':')[0], 10);
  const start = Number.isNaN(sh) ? 8 : Math.max(0, Math.min(23, sh));
  const durationFallback = Math.max(1, Math.ceil(Number(dispatch.hours) || 1));
  const end =
    !Number.isNaN(ehRaw) && ehRaw > start
      ? Math.min(24, ehRaw)
      : Math.min(24, start + durationFallback);

  const list: number[] = [];
  for (let h = start; h < end; h++) {
    list.push(h);
  }
  return list.length > 0 ? list : [start];
}

/** 離線或超長預報備援：依日期與縣市區產生穩定可重複的每小時天氣資料 */
function buildEstimatedHourlyWeather(
  dateStr: string,
  city: string,
  district: string,
  recordedAt: string
): Record<string, HourlyWeatherEntry> {
  const regionLabel = district ? `${city}/${district}` : city;
  const seedStr = `${dateStr}|${regionLabel}`;
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 33 + seedStr.charCodeAt(i)) >>> 0;
  }

  const month = Number(dateStr.split('-')[1] || 6);
  const baseTemp =
    month >= 6 && month <= 9
      ? 29
      : month === 12 || month <= 2
        ? 17
        : 23;
  const patternPool: Array<{
    condition: string;
    icon: WeatherIconType;
    rainProb: number;
  }> = [
    { condition: '晴', icon: 'sunny', rainProb: 10 },
    { condition: '晴時多雲', icon: 'partly_cloudy', rainProb: 20 },
    { condition: '陰', icon: 'cloudy', rainProb: 35 },
    { condition: '細雨', icon: 'drizzle', rainProb: 60 },
    { condition: '雨', icon: 'rain', rainProb: 80 },
  ];

  const dayTrend = seed % patternPool.length;
  const hours: Record<string, HourlyWeatherEntry> = {};

  for (let h = 0; h < 24; h++) {
    // 午後（13~17 時）略增雲雨機率，早晚偏涼、中午偏暖
    const diurnal = Math.round(Math.sin(((h - 7) / 24) * Math.PI * 2) * 3.5);
    const shift = h >= 13 && h <= 17 && (seed + h) % 5 === 0 ? 1 : 0;
    const picked =
      patternPool[Math.min(patternPool.length - 1, (dayTrend + shift) % patternPool.length)];
    const key = formatHourKey(h);
    hours[key] = {
      hour: h,
      condition: picked.condition,
      icon: picked.icon,
      tempC: baseTemp + diurnal,
      rainProb: picked.rainProb,
      regionLabel,
      city,
      district,
      source: 'estimated',
      recordedAt,
    };
  }
  return hours;
}

const REGION_WEATHER_CACHE = new Map<
  string,
  Record<string, HourlyWeatherEntry>
>();

/** 透過 Open-Meteo 查詢指定日期與台灣縣市／區域之 24 小時天氣（離線自動降級備援） */
export async function fetchRegionDayHourlyWeather(
  dateStr: string,
  city?: string,
  district?: string,
  forceRefresh = false
): Promise<Record<string, HourlyWeatherEntry>> {
  const normCity = normalizeCityName(city);
  const normDistrict = (district || '').trim();
  const regionLabel = normDistrict ? `${normCity}/${normDistrict}` : normCity;
  const cacheKey = `${dateStr}|${regionLabel}`;

  if (!forceRefresh && REGION_WEATHER_CACHE.has(cacheKey)) {
    return REGION_WEATHER_CACHE.get(cacheKey)!;
  }

  const recordedAt = formatClockString(new Date());
  const { lat, lon } = getRegionCoords(normCity, normDistrict);

  // 判斷呼叫 forecast API 或 archive API（歷史超過 5 天走 archive）
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetDt = new Date(y, (m || 1) - 1, d || 1);
  const diffDays = Math.round(
    (targetDt.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  let endpoint: string | null = null;
  if (diffDays >= -5 && diffDays <= 14) {
    endpoint = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=weather_code,temperature_2m,precipitation_probability&timezone=Asia%2FTaipei&start_date=${dateStr}&end_date=${dateStr}`;
  } else if (diffDays < -5 && diffDays >= -365 * 2) {
    endpoint = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&hourly=weather_code,temperature_2m&timezone=Asia%2FTaipei&start_date=${dateStr}&end_date=${dateStr}`;
  }

  if (endpoint && typeof fetch !== 'undefined') {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6500);
      const res = await fetch(endpoint, { signal: controller.signal });
      clearTimeout(timeout);

      if (res.ok) {
        const json = (await res.json()) as {
          hourly?: {
            time?: string[];
            weather_code?: number[];
            temperature_2m?: number[];
            precipitation_probability?: number[];
          };
        };
        const times = json.hourly?.time || [];
        const codes = json.hourly?.weather_code || [];
        const temps = json.hourly?.temperature_2m || [];
        const probs = json.hourly?.precipitation_probability || [];

        if (times.length > 0) {
          const map: Record<string, HourlyWeatherEntry> = {};
          for (let i = 0; i < times.length; i++) {
            const hourMatch = times[i].match(/T(\d{2}):/);
            const h = hourMatch ? Number(hourMatch[1]) : i;
            if (h < 0 || h > 23) continue;
            const mapped = mapWmoCodeToWeather(Number(codes[i] ?? 0));
            const tempVal = temps[i];
            const probVal = probs[i];
            const key = formatHourKey(h);
            map[key] = {
              hour: h,
              condition: mapped.condition,
              icon: mapped.icon,
              ...(Number.isFinite(tempVal)
                ? { tempC: Math.round(tempVal) }
                : {}),
              ...(Number.isFinite(probVal)
                ? { rainProb: Math.round(probVal) }
                : {}),
              regionLabel,
              city: normCity,
              district: normDistrict,
              source: 'open-meteo',
              recordedAt,
            };
          }
          if (Object.keys(map).length >= 12) {
            REGION_WEATHER_CACHE.set(cacheKey, map);
            return map;
          }
        }
      }
    } catch {
      // 網路離線或逾時，優雅改用區域推算備援
    }
  }

  const estimated = buildEstimatedHourlyWeather(
    dateStr,
    normCity,
    normDistrict,
    recordedAt
  );
  REGION_WEATHER_CACHE.set(cacheKey, estimated);
  return estimated;
}

/** 組合派車單之簡潔天氣摘要（供清單與快速查詢） */
export function buildDispatchWeatherSummary(
  logs: HourlyWeatherEntry[]
): string {
  if (!logs || logs.length === 0) return '';
  const sorted = [...logs].sort((a, b) => a.hour - b.hour);
  return sorted
    .map(
      (item) =>
        `${formatHourKey(item.hour)}:00 ${item.condition}${
          item.tempC !== undefined ? ` ${item.tempC}°C` : ''
        }`
    )
    .join(' · ');
}

/**
 * 依據指定日期所有派車單：
 * 1. 取得各派車單「目的地廠商縣市及鄉鎮市區」的當日每小時天氣
 * 2. 產生當日 24 小時（00~23 時）完整天氣紀錄（派車時段內以目的地廠商縣市區域為主）
 * 3. 為每筆派車單產生對應時段之 `weatherLogs` 與 `weatherSummary`
 */
export async function syncDateAndDispatchesWeather(
  dateStr: string,
  dayDispatches: Dispatch[],
  vendors: Vendor[],
  forceRefresh = false
): Promise<{
  dailyRecord: DailyWeatherRecord;
  dispatchUpdates: Array<{
    dispatchId: string;
    weatherLogs: HourlyWeatherEntry[];
    weatherSummary: string;
  }>;
}> {
  const vendorMap = new Map<string, Vendor>();
  for (const v of vendors) {
    vendorMap.set(v.id, v);
  }

  // 收集當日派車涉及的所有目的地縣市／區域
  const regionTasks = new Map<string, { city: string; district: string }>();
  const resolveDispatchRegion = (d: Dispatch) => {
    const ven = vendorMap.get(d.vendorId);
    const city = normalizeCityName(ven?.city);
    const district = (ven?.district || '').trim();
    const label = getVendorRegionLabel(ven) || (district ? `${city}/${district}` : city);
    const key = `${city}|${district}`;
    if (!regionTasks.has(key)) {
      regionTasks.set(key, { city, district });
    }
    return { city, district, label, key };
  };

  // 預設廠區（無派車時段之基準區域）：取當日第一筆派車廠商縣市或預設臺北市
  const firstDispatchRegion =
    dayDispatches.length > 0
      ? resolveDispatchRegion(dayDispatches[0])
      : {
          city: DEFAULT_CITY,
          district: '',
          label: DEFAULT_CITY,
          key: `${DEFAULT_CITY}|`,
        };
  if (!regionTasks.has(firstDispatchRegion.key)) {
    regionTasks.set(firstDispatchRegion.key, {
      city: firstDispatchRegion.city,
      district: firstDispatchRegion.district,
    });
  }

  for (const d of dayDispatches) {
    resolveDispatchRegion(d);
  }

  // 並行取得各目的地縣市區域之 24 小時天氣
  const regionWeatherMap = new Map<
    string,
    Record<string, HourlyWeatherEntry>
  >();
  await Promise.all(
    Array.from(regionTasks.entries()).map(async ([key, reg]) => {
      const hourly = await fetchRegionDayHourlyWeather(
        dateStr,
        reg.city,
        reg.district,
        forceRefresh
      );
      regionWeatherMap.set(key, hourly);
    })
  );

  const recordedAt = formatClockString(new Date());
  const baseHours = regionWeatherMap.get(firstDispatchRegion.key) || {};
  const dailyHours: Record<string, HourlyWeatherEntry> = {};

  // 先填入當日 00~23 時基準天氣，確保每個小時都有紀錄
  for (let h = 0; h < 24; h++) {
    const hKey = formatHourKey(h);
    const baseEntry = baseHours[hKey];
    dailyHours[hKey] = baseEntry
      ? { ...baseEntry, dispatchIds: [] }
      : {
          hour: h,
          condition: '晴',
          icon: 'sunny',
          regionLabel: firstDispatchRegion.label,
          city: firstDispatchRegion.city,
          district: firstDispatchRegion.district,
          dispatchIds: [],
          source: 'estimated',
          recordedAt,
        };
  }

  // 針對每筆派車單：以目的地廠商縣市及區域寫入其時段內每小時天氣，並同步覆寫當日該小時天氣紀錄
  const dispatchUpdates: Array<{
    dispatchId: string;
    weatherLogs: HourlyWeatherEntry[];
    weatherSummary: string;
  }> = [];

  for (const d of dayDispatches) {
    const reg = resolveDispatchRegion(d);
    const regHourly = regionWeatherMap.get(reg.key) || baseHours;
    const coveredHours = getDispatchCoveredHours(d);
    const logs: HourlyWeatherEntry[] = [];

    for (const h of coveredHours) {
      const hKey = formatHourKey(h);
      const sourceEntry = regHourly[hKey] || dailyHours[hKey];
      const entry: HourlyWeatherEntry = {
        ...sourceEntry,
        hour: h,
        regionLabel: reg.label,
        city: reg.city,
        district: reg.district,
      };
      logs.push(entry);

      // 當日每小時紀錄在派車時段內以「派車目的地縣市及區域」為主
      const existingIds = dailyHours[hKey]?.dispatchIds || [];
      dailyHours[hKey] = {
        ...entry,
        dispatchIds: existingIds.includes(d.id)
          ? existingIds
          : [...existingIds, d.id],
      };
    }

    dispatchUpdates.push({
      dispatchId: d.id,
      weatherLogs: logs,
      weatherSummary: buildDispatchWeatherSummary(logs),
    });
  }

  return {
    dailyRecord: {
      id: dateStr,
      date: dateStr,
      hours: dailyHours,
      updatedAt: recordedAt,
    },
    dispatchUpdates,
  };
}

export interface LocalStartupWeather {
  locationLabel: string;
  condition: string;
  icon: WeatherIconType;
  tempC?: number;
  recordedAt: string;
  source: 'gps' | 'ip' | 'default';
}

const STARTUP_WEATHER_CACHE_KEY = 'fleetpulse_startup_local_weather_v1';

function findNearestTaiwanCity(lat: number, lon: number): string | null {
  let nearestCity: string | null = null;
  let bestDistSq = Infinity;
  for (const [city, coords] of Object.entries(TAIWAN_CITY_COORDS)) {
    const dLat = coords.lat - lat;
    const dLon = coords.lon - lon;
    const distSq = dLat * dLat + dLon * dLon;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      nearestCity = city;
    }
  }
  // 若距離台灣縣市中心在約 1.5 度以內（台灣本島與離島範圍）即採用中文縣市名稱
  return bestDistSq <= 2.25 ? nearestCity : null;
}

function getBrowserCoords(timeoutMs = 4500): Promise<LatLon | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: LatLon | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          finish({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        },
        () => {
          clearTimeout(timer);
          finish(null);
        },
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 600000 }
      );
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

/** 讀取系統開啟時快取之所在地天氣 */
export function loadCachedStartupLocalWeather(): LocalStartupWeather | null {
  try {
    const raw = sessionStorage.getItem(STARTUP_WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalStartupWeather;
    if (parsed && parsed.condition && parsed.locationLabel) return parsed;
    return null;
  } catch {
    return null;
  }
}

/** 偵測系統開啟時所在地的即時天氣（GPS 優先 → IP 定位備援 → 預設臺北市） */
export async function fetchStartupLocalWeather(
  forceRefresh = false
): Promise<LocalStartupWeather> {
  if (!forceRefresh) {
    const cached = loadCachedStartupLocalWeather();
    if (cached) return cached;
  }

  let lat = TAIWAN_CITY_COORDS[DEFAULT_CITY].lat;
  let lon = TAIWAN_CITY_COORDS[DEFAULT_CITY].lon;
  let locationLabel = DEFAULT_CITY;
  let source: LocalStartupWeather['source'] = 'default';

  // 1. 優先透過瀏覽器定位取得使用者所在地座標
  const gpsCoords = await getBrowserCoords(4500);
  if (gpsCoords) {
    lat = gpsCoords.lat;
    lon = gpsCoords.lon;
    source = 'gps';
    locationLabel = findNearestTaiwanCity(lat, lon) || '所在地';
  } else if (typeof fetch !== 'undefined') {
    // 2. GPS 未授權或不可用時，改以 IP 地理位置備援
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 4000);
      const ipRes = await fetch('https://get.geojs.io/v1/ip/geo.json', {
        signal: controller.signal,
      });
      clearTimeout(t);
      if (ipRes.ok) {
        const ipJson = (await ipRes.json()) as {
          latitude?: string;
          longitude?: string;
          city?: string;
          region?: string;
        };
        const pLat = Number(ipJson.latitude);
        const pLon = Number(ipJson.longitude);
        if (Number.isFinite(pLat) && Number.isFinite(pLon)) {
          lat = pLat;
          lon = pLon;
          source = 'ip';
          locationLabel =
            findNearestTaiwanCity(lat, lon) ||
            ipJson.city ||
            ipJson.region ||
            DEFAULT_CITY;
        }
      }
    } catch {
      // 靜默改用預設臺北市
    }
  }

  const recordedAt = formatClockString(new Date());

  // 3. 查詢 Open-Meteo 當前即時天氣
  if (typeof fetch !== 'undefined') {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=weather_code,temperature_2m&timezone=Asia%2FTaipei`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(t);
      if (res.ok) {
        const json = (await res.json()) as {
          current?: { weather_code?: number; temperature_2m?: number };
        };
        if (json.current && json.current.weather_code !== undefined) {
          const mapped = mapWmoCodeToWeather(Number(json.current.weather_code));
          const result: LocalStartupWeather = {
            locationLabel,
            condition: mapped.condition,
            icon: mapped.icon,
            ...(Number.isFinite(json.current.temperature_2m)
              ? { tempC: Math.round(Number(json.current.temperature_2m)) }
              : {}),
            recordedAt,
            source,
          };
          try {
            sessionStorage.setItem(
              STARTUP_WEATHER_CACHE_KEY,
              JSON.stringify(result)
            );
          } catch {
            // ignore
          }
          return result;
        }
      }
    } catch {
      // 離線備援
    }
  }

  // 4. 離線時使用當小時推算天氣備援
  const nowDt = new Date();
  const todayStr = `${nowDt.getFullYear()}-${String(nowDt.getMonth() + 1).padStart(2, '0')}-${String(nowDt.getDate()).padStart(2, '0')}`;
  const est = buildEstimatedHourlyWeather(
    todayStr,
    locationLabel,
    '',
    recordedAt
  );
  const hourEntry = est[formatHourKey(nowDt.getHours())];
  const fallback: LocalStartupWeather = {
    locationLabel,
    condition: hourEntry?.condition || '晴',
    icon: hourEntry?.icon || 'sunny',
    tempC: hourEntry?.tempC,
    recordedAt,
    source,
  };
  try {
    sessionStorage.setItem(STARTUP_WEATHER_CACHE_KEY, JSON.stringify(fallback));
  } catch {
    // ignore
  }
  return fallback;
}
