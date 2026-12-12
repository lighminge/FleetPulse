import { Pause, Play } from 'lucide-react';

interface OccMotionToggleProps {
  paused: boolean;
  onToggle: () => void;
  compact?: boolean;
}

/**
 * 全域 2D 行控動畫開關（遵循 WCAG 2.2.2 Pause, Stop, Hide 規範：
 * 按鈕文字直接切換「暫停動態／啟用動態」，不混用 aria-pressed）
 */
export function OccMotionToggleButton({
  paused,
  onToggle,
  compact = false,
}: OccMotionToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={paused ? '啟用行控 2D 動態效果' : '暫停行控 2D 動態效果'}
      aria-label={paused ? '啟用行控 2D 動態效果' : '暫停行控 2D 動態效果'}
      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
        paused
          ? 'border-slate-300 bg-white text-slate-600 hover:border-cyan-500 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-cyan-400 dark:hover:text-cyan-300'
          : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-800 hover:bg-cyan-500/20 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25'
      }`}
    >
      {paused ? (
        <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : (
        <Pause className="h-3 w-3 shrink-0" aria-hidden="true" />
      )}
      {!compact && <span>{paused ? '啟用動態' : '暫停動態'}</span>}
    </button>
  );
}

export type OccVehicleAccent =
  | 'active'
  | 'departed'
  | 'upcoming'
  | 'future'
  | 'arrived'
  | 'finished'
  | 'ended';

const VEHICLE_ACCENT_COLORS: Record<
  OccVehicleAccent,
  { body: string; roof: string; stroke: string; glow: string }
> = {
  departed: {
    body: '#2563eb',
    roof: '#60a5fa',
    stroke: '#bfdbfe',
    glow: '#93c5fd',
  },
  active: {
    body: '#10b981',
    roof: '#34d399',
    stroke: '#d1fae5',
    glow: '#6ee7b7',
  },
  upcoming: {
    body: '#d97706',
    roof: '#fbbf24',
    stroke: '#fef3c7',
    glow: '#fcd34d',
  },
  future: {
    body: '#4f46e5',
    roof: '#818cf8',
    stroke: '#e0e7ff',
    glow: '#a5b4fc',
  },
  arrived: {
    body: '#0891b2',
    roof: '#22d3ee',
    stroke: '#cffafe',
    glow: '#67e8f9',
  },
  finished: {
    body: '#65a30d',
    roof: '#a3e635',
    stroke: '#ecfccb',
    glow: '#bef264',
  },
  ended: {
    body: '#475569',
    roof: '#94a3b8',
    stroke: '#cbd5e1',
    glow: '#94a3b8',
  },
};

function isTruckVehicleType(vehicleType?: string): boolean {
  const t = (vehicleType || '').trim();
  if (!t) return true;
  if (t.includes('小客') || t.includes('轎') || t.includes('休旅') || t.includes('房車')) {
    return false;
  }
  return true;
}

interface OccVehicle2DSpriteProps {
  vehicleType?: string;
  accent?: OccVehicleAccent;
  direction?: 'right' | 'left';
  size?: 'sm' | 'md';
  showBeam?: boolean;
  className?: string;
}

/**
 * 依車輛資料之「車輛類型（貨車／小客車）」繪製的 2D 捷運行控風格車輛向量圖示
 * 內含車頭照明光束、尾跡流光與 2D 旋轉車輪
 */
export function OccVehicle2DSprite({
  vehicleType,
  accent = 'active',
  direction = 'right',
  size = 'md',
  showBeam = true,
  className = '',
}: OccVehicle2DSpriteProps) {
  const isTruck = isTruckVehicleType(vehicleType);
  const palette = VEHICLE_ACCENT_COLORS[accent];
  const dims = size === 'sm' ? 'h-4 w-10' : 'h-[22px] w-[54px]';
  const flipStyle =
    direction === 'left' ? { transform: 'scaleX(-1)' } : undefined;

  if (isTruck) {
    return (
      <svg
        viewBox="0 0 64 26"
        style={flipStyle}
        className={`${dims} shrink-0 overflow-visible ${className}`}
        fill="none"
        aria-hidden="true"
      >
        {/* 車尾速度流光尾跡 */}
        <line
          x1="1"
          y1="10"
          x2="8"
          y2="10"
          stroke={palette.glow}
          strokeOpacity="0.65"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <line
          x1="3"
          y1="14.5"
          x2="9"
          y2="14.5"
          stroke={palette.glow}
          strokeOpacity="0.4"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* 車頭照明光束（僅於運行時微微閃耀） */}
        {showBeam && (
          <path
            d="M 52 13 L 64 9 L 64 19 L 52 16 Z"
            fill="#fef08a"
            fillOpacity="0.28"
            className="occ-headlight-cone"
          />
        )}

        {/* 2D 貨車車身（含車身細微懸吊微動） */}
        <g className="occ-vehicle-body-bob">
          {/* 貨斗主箱體 */}
          <rect
            x="9"
            y="4"
            width="28"
            height="14.5"
            rx="2.2"
            fill={palette.body}
            stroke={palette.stroke}
            strokeWidth="1.1"
          />
          {/* 貨斗科技飾條與筋條 */}
          <line
            x1="11"
            y1="13.5"
            x2="35"
            y2="13.5"
            stroke={palette.roof}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="18"
            y1="6"
            x2="18"
            y2="11.5"
            stroke={palette.stroke}
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <line
            x1="27"
            y1="6"
            x2="27"
            y2="11.5"
            stroke={palette.stroke}
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          {/* 車斗尾燈 */}
          <rect x="8.5" y="14" width="1.6" height="3" rx="0.6" fill="#fb7185" />

          {/* 車頭駕駛艙 */}
          <path
            d="M 38 7.5 H 46.5 C 48 7.5 49.4 8.5 50.2 10 L 52.5 13.5 V 18.5 H 38 V 7.5 Z"
            fill={palette.roof}
            stroke={palette.stroke}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* 駕駛艙前擋風玻璃 */}
          <path
            d="M 40.5 9.2 H 46.2 L 49.2 13 H 40.5 V 9.2 Z"
            fill="#082f49"
            stroke="#bae6fd"
            strokeWidth="0.7"
          />
          {/* 車頭大燈 */}
          <circle cx="51.8" cy="15.2" r="1.4" fill="#fef08a" />
          {/* 底盤樑 */}
          <rect
            x="10"
            y="18.2"
            width="42"
            height="1.6"
            rx="0.8"
            fill="#0f172a"
          />
        </g>

        {/* 後輪與前輪（2D 旋轉輪輻） */}
        <g className="occ-wheel-spin">
          <circle
            cx="18"
            cy="20.5"
            r="3.8"
            fill="#0f172a"
            stroke="#cbd5e1"
            strokeWidth="1.1"
          />
          <line x1="15.8" y1="20.5" x2="20.2" y2="20.5" stroke="#38bdf8" strokeWidth="0.9" />
          <line x1="18" y1="18.3" x2="18" y2="22.7" stroke="#38bdf8" strokeWidth="0.9" />
        </g>
        <g className="occ-wheel-spin">
          <circle
            cx="45"
            cy="20.5"
            r="3.8"
            fill="#0f172a"
            stroke="#cbd5e1"
            strokeWidth="1.1"
          />
          <line x1="42.8" y1="20.5" x2="47.2" y2="20.5" stroke="#38bdf8" strokeWidth="0.9" />
          <line x1="45" y1="18.3" x2="45" y2="22.7" stroke="#38bdf8" strokeWidth="0.9" />
        </g>
      </svg>
    );
  }

  // 小客車 2D 流線車型
  return (
    <svg
      viewBox="0 0 64 26"
      style={flipStyle}
      className={`${dims} shrink-0 overflow-visible ${className}`}
      fill="none"
      aria-hidden="true"
    >
      {/* 車尾流光尾跡 */}
      <line
        x1="2"
        y1="13"
        x2="9"
        y2="13"
        stroke={palette.glow}
        strokeOpacity="0.65"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <line
        x1="4"
        y1="16.5"
        x2="10"
        y2="16.5"
        stroke={palette.glow}
        strokeOpacity="0.4"
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* 車頭照明光束 */}
      {showBeam && (
        <path
          d="M 52 13.5 L 64 10 L 64 19 L 52 16.5 Z"
          fill="#fef08a"
          fillOpacity="0.28"
          className="occ-headlight-cone"
        />
      )}

      {/* 2D 小客車流線車身 */}
      <g className="occ-vehicle-body-bob">
        {/* 下層車體與引擎蓋 */}
        <path
          d="M 10 14.5 C 10 12.8 11.4 12 13.5 11.8 L 18 11.4 L 23.5 6.8 C 25.2 5.6 27.2 5.2 30 5.2 H 36.5 C 39 5.2 41 6.2 42.8 8 L 46.5 11.6 L 51 12.4 C 52.5 12.8 53.2 14 53.2 15.6 V 18.8 H 10 V 14.5 Z"
          fill={palette.body}
          stroke={palette.stroke}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        {/* 流線側腰飾條 */}
        <line
          x1="13"
          y1="15.2"
          x2="49"
          y2="15.2"
          stroke={palette.roof}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* 雙格流線車窗 */}
        <path
          d="M 21.5 11.2 L 25.2 7.4 H 31.8 V 11.2 H 21.5 Z"
          fill="#082f49"
          stroke="#bae6fd"
          strokeWidth="0.7"
        />
        <path
          d="M 33.4 7.4 H 37.8 C 39.2 7.4 40.5 8 41.8 9.4 L 43.6 11.2 H 33.4 V 7.4 Z"
          fill="#082f49"
          stroke="#bae6fd"
          strokeWidth="0.7"
        />
        {/* 尾燈與頭燈 */}
        <rect x="9.6" y="13.5" width="1.8" height="2.6" rx="0.6" fill="#fb7185" />
        <circle cx="52" cy="15" r="1.4" fill="#fef08a" />
      </g>

      {/* 後輪與前輪（2D 旋轉輪輻） */}
      <g className="occ-wheel-spin">
        <circle
          cx="19.5"
          cy="20.2"
          r="3.7"
          fill="#0f172a"
          stroke="#cbd5e1"
          strokeWidth="1.1"
        />
        <line x1="17.4" y1="20.2" x2="21.6" y2="20.2" stroke="#38bdf8" strokeWidth="0.9" />
        <line x1="19.5" y1="18.1" x2="19.5" y2="22.3" stroke="#38bdf8" strokeWidth="0.9" />
      </g>
      <g className="occ-wheel-spin">
        <circle
          cx="44"
          cy="20.2"
          r="3.7"
          fill="#0f172a"
          stroke="#cbd5e1"
          strokeWidth="1.1"
        />
        <line x1="41.9" y1="20.2" x2="46.1" y2="20.2" stroke="#38bdf8" strokeWidth="0.9" />
        <line x1="44" y1="18.1" x2="44" y2="22.3" stroke="#38bdf8" strokeWidth="0.9" />
      </g>
    </svg>
  );
}

/**
 * 左側功能列底部 2D 極簡捷運行控軌道飾條（純視覺動態，不含已移除的文字統計區塊）
 */
export function OccSidebarMiniTrack2D({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    return (
      <div
        aria-hidden="true"
        className="flex items-center justify-center border-t border-slate-200/80 py-3 dark:border-slate-800/90"
      >
        <span className="relative flex h-3 w-3 items-center justify-center rounded-full bg-cyan-500/20">
          <span className="occ-radar-ring" />
          <span className="occ-beacon h-1.5 w-1.5 rounded-full bg-cyan-400" />
        </span>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="shrink-0 border-t border-slate-200/80 bg-slate-50/70 px-3.5 py-2 dark:border-slate-800/90 dark:bg-[#060c18]/80"
    >
      <svg viewBox="0 0 220 30" className="h-7 w-full" fill="none">
        {/* 2D 軌道基線 */}
        <line
          x1="10"
          y1="23"
          x2="210"
          y2="23"
          stroke="#06b6d4"
          strokeOpacity="0.32"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <line
          x1="10"
          y1="23"
          x2="210"
          y2="23"
          stroke="#22d3ee"
          strokeOpacity="0.85"
          strokeWidth="1.8"
          strokeDasharray="6 18"
          strokeLinecap="round"
          className="occ-svg-dash-forward"
        />

        {/* 三座行控站點節點 */}
        {[16, 110, 204].map((cx, i) => (
          <circle
            key={cx}
            cx={cx}
            cy="23"
            r={i === 1 ? 3.8 : 3}
            fill="currentColor"
            className="text-white dark:text-[#060c18]"
            stroke={i === 1 ? '#10b981' : '#06b6d4'}
            strokeWidth="2"
          />
        ))}

        {/* 2D 迷你貨車於底部軌道順暢行駛 */}
        <g className="occ-sidebar-mini-train">
          {/* 車頭照明光束 */}
          <path
            d="M 35 15 L 44 12.5 L 44 19.5 L 35 17.5 Z"
            fill="#fef08a"
            fillOpacity="0.32"
            className="occ-headlight-cone"
          />
          {/* 車身（貨斗＋駕駛艙） */}
          <g className="occ-vehicle-body-bob">
            {/* 貨斗箱體 */}
            <rect
              x="2"
              y="7"
              width="21"
              height="12"
              rx="2"
              fill="#0284c7"
              stroke="#bae6fd"
              strokeWidth="0.9"
            />
            <line
              x1="4"
              y1="15"
              x2="21"
              y2="15"
              stroke="#38bdf8"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <line
              x1="9"
              y1="8.8"
              x2="9"
              y2="13.2"
              stroke="#e0f2fe"
              strokeOpacity="0.5"
              strokeWidth="0.8"
            />
            <line
              x1="15.5"
              y1="8.8"
              x2="15.5"
              y2="13.2"
              stroke="#e0f2fe"
              strokeOpacity="0.5"
              strokeWidth="0.8"
            />
            <rect x="1.6" y="15" width="1.4" height="2.4" rx="0.5" fill="#fb7185" />
            {/* 貨車駕駛艙 */}
            <path
              d="M 24 10 H 30.5 C 31.6 10 32.6 10.7 33.2 11.8 L 35 14.8 V 19 H 24 V 10 Z"
              fill="#38bdf8"
              stroke="#e0f2fe"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            {/* 前擋風玻璃 */}
            <path
              d="M 25.8 11.3 H 30.2 L 32.4 14.3 H 25.8 V 11.3 Z"
              fill="#082f49"
              stroke="#bae6fd"
              strokeWidth="0.6"
            />
            {/* 車頭燈 */}
            <circle cx="34.4" cy="16.2" r="1.2" fill="#fef08a" />
          </g>
          {/* 2D 旋轉雙輪 */}
          <g className="occ-wheel-spin">
            <circle
              cx="8.5"
              cy="20.4"
              r="2.9"
              fill="#0f172a"
              stroke="#cbd5e1"
              strokeWidth="0.95"
            />
            <line x1="6.8" y1="20.4" x2="10.2" y2="20.4" stroke="#38bdf8" strokeWidth="0.75" />
            <line x1="8.5" y1="18.7" x2="8.5" y2="22.1" stroke="#38bdf8" strokeWidth="0.75" />
          </g>
          <g className="occ-wheel-spin">
            <circle
              cx="29.5"
              cy="20.4"
              r="2.9"
              fill="#0f172a"
              stroke="#cbd5e1"
              strokeWidth="0.95"
            />
            <line x1="27.8" y1="20.4" x2="31.2" y2="20.4" stroke="#38bdf8" strokeWidth="0.75" />
            <line x1="29.5" y1="18.7" x2="29.5" y2="22.1" stroke="#38bdf8" strokeWidth="0.75" />
          </g>
        </g>
      </svg>
    </div>
  );
}

interface OccTelemetryStrip2DProps {
  activeCount: number;
  upcomingCount: number;
  finishedCount: number;
  totalTrips: number;
}

/**
 * 雙向軌道貨車巡航動態（整合於「車隊即時運行軌道模擬盤」右上角）
 * 以純 SVG + GPU transform 呈現上行送出／下行回廠雙向 2D 貨車行駛動畫與即時燈號
 */
export function OccTelemetryStrip2D({
  activeCount,
  upcomingCount,
  finishedCount,
  totalTrips,
}: OccTelemetryStrip2DProps) {
  return (
    <div
      aria-label="雙向軌道貨車巡航動態"
      className="flex flex-wrap items-center gap-2.5 rounded-xl border border-cyan-500/30 bg-slate-950/80 px-3 py-1.5 shadow-inner shadow-cyan-950/50"
    >
      {/* 2D 雙向貨車行駛示意軌道 */}
      <div
        className="relative h-[50px] w-full min-w-[230px] flex-1 overflow-hidden rounded-lg border border-cyan-500/20 bg-[#050d1a] px-1 sm:w-[310px] sm:flex-none"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 340 54"
          className="h-full w-full"
          fill="none"
        >
          <defs>
            <linearGradient id="occRailCyan" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0891b2" stopOpacity="0.3" />
              <stop offset="50%" stopColor="#22d3ee" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#0891b2" stopOpacity="0.3" />
            </linearGradient>
            <linearGradient id="occRailEmerald" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#059669" stopOpacity="0.25" />
              <stop offset="50%" stopColor="#34d399" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0.25" />
            </linearGradient>
          </defs>

          {/* 背景微刻線 */}
          {[85, 170, 255].map((x) => (
            <line
              key={x}
              x1={x}
              y1="4"
              x2={x}
              y2="50"
              stroke="#1e3a5f"
              strokeOpacity="0.35"
              strokeWidth="1"
              strokeDasharray="2 3"
            />
          ))}

          {/* 上行送出線（青藍） */}
          <line
            x1="14"
            y1="22"
            x2="326"
            y2="22"
            stroke="url(#occRailCyan)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            x1="14"
            y1="22"
            x2="326"
            y2="22"
            stroke="#67e8f9"
            strokeOpacity="0.55"
            strokeWidth="1.4"
            strokeDasharray="5 15"
            className="occ-svg-dash-forward"
          />

          {/* 下行回廠線（翡翠綠） */}
          <line
            x1="14"
            y1="46"
            x2="326"
            y2="46"
            stroke="url(#occRailEmerald)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            x1="14"
            y1="46"
            x2="326"
            y2="46"
            stroke="#6ee7b7"
            strokeOpacity="0.55"
            strokeWidth="1.4"
            strokeDasharray="5 15"
            className="occ-svg-dash-reverse"
          />

          {/* 沿線站點 */}
          {[
            { x: 24, label: 'DEPOT' },
            { x: 170, label: 'HUB' },
            { x: 316, label: 'SITE' },
          ].map((st, idx) => (
            <g key={st.label}>
              <circle
                cx={st.x}
                cy="22"
                r={idx === 1 ? 3.5 : 3}
                fill="#050d1a"
                stroke="#22d3ee"
                strokeWidth="1.8"
              />
              <circle
                cx={st.x}
                cy="46"
                r={idx === 1 ? 3.5 : 3}
                fill="#050d1a"
                stroke="#34d399"
                strokeWidth="1.8"
              />
              <text
                x={st.x}
                y="8"
                textAnchor="middle"
                fill="#7dd3fc"
                fontSize="6.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                opacity="0.85"
              >
                {st.label}
              </text>
            </g>
          ))}

          {/* 2D 上行送出貨車（由左往右行駛） */}
          <g className="occ-svg-truck-outbound">
            <path
              d="M 35 14 L 44 11.5 L 44 18.5 L 35 16.5 Z"
              fill="#fef08a"
              fillOpacity="0.32"
              className="occ-headlight-cone"
            />
            <g className="occ-vehicle-body-bob">
              <rect
                x="2"
                y="6"
                width="21"
                height="12"
                rx="2"
                fill="#0891b2"
                stroke="#cffafe"
                strokeWidth="0.9"
              />
              <line
                x1="4"
                y1="14"
                x2="21"
                y2="14"
                stroke="#22d3ee"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <line
                x1="9"
                y1="7.8"
                x2="9"
                y2="12.2"
                stroke="#cffafe"
                strokeOpacity="0.45"
                strokeWidth="0.8"
              />
              <line
                x1="15.5"
                y1="7.8"
                x2="15.5"
                y2="12.2"
                stroke="#cffafe"
                strokeOpacity="0.45"
                strokeWidth="0.8"
              />
              <rect x="1.6" y="14" width="1.4" height="2.4" rx="0.5" fill="#fb7185" />
              <path
                d="M 24 9 H 30.5 C 31.6 9 32.6 9.7 33.2 10.8 L 35 13.8 V 18 H 24 V 9 Z"
                fill="#22d3ee"
                stroke="#ecfeff"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
              <path
                d="M 25.8 10.3 H 30.2 L 32.4 13.3 H 25.8 V 10.3 Z"
                fill="#082f49"
                stroke="#bae6fd"
                strokeWidth="0.6"
              />
              <circle cx="34.4" cy="15.2" r="1.2" fill="#fef08a" />
            </g>
            <g className="occ-wheel-spin">
              <circle cx="8.5" cy="19.5" r="2.8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.9" />
              <line x1="6.9" y1="19.5" x2="10.1" y2="19.5" stroke="#38bdf8" strokeWidth="0.7" />
              <line x1="8.5" y1="17.9" x2="8.5" y2="21.1" stroke="#38bdf8" strokeWidth="0.7" />
            </g>
            <g className="occ-wheel-spin">
              <circle cx="29.5" cy="19.5" r="2.8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.9" />
              <line x1="27.9" y1="19.5" x2="31.1" y2="19.5" stroke="#38bdf8" strokeWidth="0.7" />
              <line x1="29.5" y1="17.9" x2="29.5" y2="21.1" stroke="#38bdf8" strokeWidth="0.7" />
            </g>
          </g>

          {/* 2D 下行回廠貨車（由右往左行駛，車頭朝左） */}
          <g className="occ-svg-truck-return">
            <path
              d="M 9 38 L 0 35.5 L 0 42.5 L 9 40.5 Z"
              fill="#fef08a"
              fillOpacity="0.3"
              className="occ-headlight-cone"
            />
            <g className="occ-vehicle-body-bob">
              {/* 車頭駕駛艙（朝左） */}
              <path
                d="M 20 33 H 13.5 C 12.4 33 11.4 33.7 10.8 34.8 L 9 37.8 V 42 H 20 V 33 Z"
                fill="#34d399"
                stroke="#ecfdf5"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
              <path
                d="M 18.2 34.3 H 13.8 L 11.6 37.3 H 18.2 V 34.3 Z"
                fill="#064e3b"
                stroke="#a7f3d0"
                strokeWidth="0.6"
              />
              <circle cx="9.6" cy="39.2" r="1.2" fill="#fef08a" />
              {/* 貨斗箱體（右側） */}
              <rect
                x="21"
                y="30"
                width="21"
                height="12"
                rx="2"
                fill="#059669"
                stroke="#d1fae5"
                strokeWidth="0.9"
              />
              <line
                x1="23"
                y1="38"
                x2="40"
                y2="38"
                stroke="#34d399"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <line
                x1="28"
                y1="31.8"
                x2="28"
                y2="36.2"
                stroke="#d1fae5"
                strokeOpacity="0.45"
                strokeWidth="0.8"
              />
              <line
                x1="34.5"
                y1="31.8"
                x2="34.5"
                y2="36.2"
                stroke="#d1fae5"
                strokeOpacity="0.45"
                strokeWidth="0.8"
              />
              <rect x="41" y="38" width="1.4" height="2.4" rx="0.5" fill="#fb7185" />
            </g>
            <g className="occ-wheel-spin">
              <circle cx="14.5" cy="43.5" r="2.8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.9" />
              <line x1="12.9" y1="43.5" x2="16.1" y2="43.5" stroke="#34d399" strokeWidth="0.7" />
              <line x1="14.5" y1="41.9" x2="14.5" y2="45.1" stroke="#34d399" strokeWidth="0.7" />
            </g>
            <g className="occ-wheel-spin">
              <circle cx="35.5" cy="43.5" r="2.8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.9" />
              <line x1="33.9" y1="43.5" x2="37.1" y2="43.5" stroke="#34d399" strokeWidth="0.7" />
              <line x1="35.5" y1="41.9" x2="35.5" y2="45.1" stroke="#34d399" strokeWidth="0.7" />
            </g>
          </g>
        </svg>
      </div>

      {/* 精簡即時狀態燈號 */}
      <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
        <div className="flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2 py-1">
          <span className="occ-beacon h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span className="text-emerald-200/90">行駛</span>
          <strong className="font-mono-num text-xs font-black text-emerald-300">
            {activeCount}
          </strong>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          <span className="text-amber-200/90">待發</span>
          <strong className="font-mono-num text-xs font-black text-amber-300">
            {upcomingCount}
          </strong>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2 py-1">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
          <span className="text-cyan-200/90">完成</span>
          <strong className="font-mono-num text-xs font-black text-cyan-200">
            {finishedCount}/{totalTrips}
          </strong>
        </div>
      </div>
    </div>
  );
}

/**
 * 2D 軌道淨空示意圖（用於行控儀表板無派車時取代靜態線條）
 */
export function OccEmptyTrack2D() {
  return (
    <div className="mx-auto mb-4 max-w-xl" aria-hidden="true">
      <svg
        viewBox="0 0 560 72"
        className="h-16 w-full"
        fill="none"
      >
        {/* 主軌道線 */}
        <line
          x1="44"
          y1="30"
          x2="516"
          y2="30"
          stroke="#22d3ee"
          strokeOpacity="0.45"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* 2D 電流光點流動 */}
        <line
          x1="44"
          y1="30"
          x2="516"
          y2="30"
          stroke="#34d399"
          strokeWidth="2.5"
          strokeDasharray="10 26"
          strokeLinecap="round"
          className="occ-svg-dash-forward"
        />

        {/* 2D 巡軌信號光囊 */}
        <g className="occ-svg-empty-scout">
          <rect
            x="0"
            y="24"
            width="28"
            height="12"
            rx="6"
            fill="#0ea5e9"
            fillOpacity="0.9"
            stroke="#bae6fd"
            strokeWidth="1"
          />
          <circle cx="23" cy="30" r="2.2" fill="#fde047" />
        </g>

        {/* 左端：DEPOT */}
        <circle cx="44" cy="30" r="7" fill="#071121" stroke="#22d3ee" strokeWidth="2.5" />
        <text
          x="44"
          y="54"
          textAnchor="middle"
          fill="#67e8f9"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="700"
        >
          DEPOT 調度站
        </text>

        {/* 中央：LINE CLEAR 雷達波紋節點 */}
        <circle
          cx="280"
          cy="30"
          r="14"
          stroke="#34d399"
          strokeWidth="1.5"
          className="occ-svg-pulse-ring"
        />
        <circle cx="280" cy="30" r="6" fill="#34d399" />
        <text
          x="280"
          y="54"
          textAnchor="middle"
          fill="#6ee7b7"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="800"
        >
          LINE CLEAR
        </text>

        {/* 右端：VENDORS */}
        <circle cx="516" cy="30" r="7" fill="#071121" stroke="#22d3ee" strokeWidth="2.5" />
        <text
          x="516"
          y="54"
          textAnchor="middle"
          fill="#67e8f9"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="700"
        >
          VENDORS 各廠站
        </text>
      </svg>
    </div>
  );
}

/**
 * 登入畫面 2D 捷運行控路網動態背景（低干擾、純 SVG + GPU CSS 動畫）
 */
export function OccLoginBackdrop2D() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-45 dark:opacity-55"
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        fill="none"
      >
        {/* L0 青藍幹線（水平＋45° 捷運折線） */}
        <path
          d="M -40 170 H 320 L 420 270 H 1040 L 1160 150 H 1480"
          stroke="#06b6d4"
          strokeOpacity="0.28"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M -40 170 H 320 L 420 270 H 1040 L 1160 150 H 1480"
          stroke="#22d3ee"
          strokeOpacity="0.55"
          strokeWidth="2.5"
          strokeDasharray="14 48"
          strokeLinecap="round"
          className="occ-svg-dash-slow"
        />

        {/* L2 藍線（下層幹線） */}
        <path
          d="M -40 720 H 260 L 380 600 H 980 L 1120 740 H 1480"
          stroke="#2563eb"
          strokeOpacity="0.24"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M -40 720 H 260 L 380 600 H 980 L 1120 740 H 1480"
          stroke="#60a5fa"
          strokeOpacity="0.5"
          strokeWidth="2.5"
          strokeDasharray="14 52"
          strokeLinecap="round"
          className="occ-svg-dash-reverse-slow"
        />

        {/* L7 翡翠綠線（斜向貫穿線） */}
        <path
          d="M 150 -20 V 210 L 360 420 H 1080 L 1260 600 V 920"
          stroke="#10b981"
          strokeOpacity="0.22"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <path
          d="M 150 -20 V 210 L 360 420 H 1080 L 1260 600 V 920"
          stroke="#34d399"
          strokeOpacity="0.45"
          strokeWidth="2"
          strokeDasharray="10 42"
          strokeLinecap="round"
          className="occ-svg-dash-slow"
        />

        {/* L9 橘線（縱向連絡線） */}
        <path
          d="M 1290 -20 V 290 L 1180 400 V 920"
          stroke="#f97316"
          strokeOpacity="0.2"
          strokeWidth="3"
          strokeLinejoin="round"
        />

        {/* 轉乘樞紐圓環節點 */}
        {[
          { cx: 320, cy: 170, color: '#22d3ee' },
          { cx: 420, cy: 270, color: '#22d3ee' },
          { cx: 1040, cy: 270, color: '#38bdf8' },
          { cx: 1160, cy: 150, color: '#22d3ee' },
          { cx: 380, cy: 600, color: '#60a5fa' },
          { cx: 980, cy: 600, color: '#34d399' },
          { cx: 360, cy: 420, color: '#34d399' },
          { cx: 1180, cy: 400, color: '#fb923c' },
        ].map((node, i) => (
          <g key={i}>
            <circle
              cx={node.cx}
              cy={node.cy}
              r="9"
              fill="currentColor"
              className="text-slate-100 dark:text-[#050b16]"
              stroke={node.color}
              strokeWidth="2.5"
              strokeOpacity="0.65"
            />
            <circle
              cx={node.cx}
              cy={node.cy}
              r="3"
              fill={node.color}
              fillOpacity="0.85"
            />
          </g>
        ))}

        {/* 2D 巡航列車光囊（上行與下行各一列，純 transform 位移） */}
        <g className="occ-login-train-top">
          <rect
            x="0"
            y="264"
            width="44"
            height="12"
            rx="6"
            fill="#06b6d4"
            fillOpacity="0.85"
          />
          <circle cx="38" cy="270" r="2.5" fill="#fef08a" />
        </g>
        <g className="occ-login-train-bottom">
          <rect
            x="0"
            y="594"
            width="44"
            height="12"
            rx="6"
            fill="#10b981"
            fillOpacity="0.85"
          />
          <circle cx="6" cy="600" r="2.5" fill="#fbcfe8" />
        </g>
      </svg>
    </div>
  );
}
