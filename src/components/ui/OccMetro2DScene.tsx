import { Activity, Pause, Play } from 'lucide-react';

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

interface OccTelemetryStrip2DProps {
  activeCount: number;
  upcomingCount: number;
  finishedCount: number;
  totalTrips: number;
  dateLabel: string;
}

/**
 * 2D 捷運行控軌道巡航動態橫幅（置於行控儀表板軌道盤上方）
 * 以純 SVG + GPU transform 呈現 2D 捷運路線站點、雙向行控列車與信號光點
 */
export function OccTelemetryStrip2D({
  activeCount,
  upcomingCount,
  finishedCount,
  totalTrips,
  dateLabel,
}: OccTelemetryStrip2DProps) {
  return (
    <div
      aria-label="捷運行控 2D 路線動態示意"
      className="occ-panel occ-hud-corners relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-r from-[#071224] via-[#0a1a33] to-[#071326] px-4 py-3 text-slate-100 shadow-lg shadow-slate-950/20"
    >
      {/* 極淡 2D 雷達掃描光束 */}
      <div className="occ-scan-line" aria-hidden="true" />

      <div className="relative z-10 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* 左側行控辨識標題 */}
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="relative flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-400/45 bg-cyan-500/15 text-cyan-300">
            <Activity className="h-4 w-4" aria-hidden="true" />
            <span className="occ-radar-ring" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-[11px] font-extrabold tracking-widest text-cyan-300 uppercase">
                MRT-OCC 2D TELEMETRY
              </span>
              <span className="font-mono-num rounded bg-emerald-500/20 px-1.5 py-px text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-400/35">
                {dateLabel}
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-400">
              全線車隊即時閉塞監控 · 雙向軌道巡航動態
            </p>
          </div>
        </div>

        {/* 中央 2D 捷運路線雙軌巡航 SVG 動畫 */}
        <div
          className="relative h-14 flex-1 overflow-hidden rounded-xl border border-cyan-500/20 bg-slate-950/70 px-2"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 680 64"
            preserveAspectRatio="none"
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

            {/* 背景等距刻線 */}
            {[85, 170, 255, 340, 425, 510, 595].map((x) => (
              <line
                key={x}
                x1={x}
                y1="6"
                x2={x}
                y2="58"
                stroke="#1e3a5f"
                strokeOpacity="0.35"
                strokeWidth="1"
                strokeDasharray="2 4"
              />
            ))}

            {/* 路線聯絡道斜接線（仿捷運轉乘折線） */}
            <path
              d="M 190 22 L 222 44 M 458 44 L 490 22"
              stroke="#38bdf8"
              strokeOpacity="0.35"
              strokeWidth="1.5"
            />

            {/* 上行主線（送出線・青藍線） */}
            <line
              x1="28"
              y1="22"
              x2="652"
              y2="22"
              stroke="url(#occRailCyan)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              x1="28"
              y1="22"
              x2="652"
              y2="22"
              stroke="#67e8f9"
              strokeOpacity="0.5"
              strokeWidth="1.5"
              strokeDasharray="6 18"
              className="occ-svg-dash-forward"
            />

            {/* 下行主線（回廠線・翡翠線） */}
            <line
              x1="28"
              y1="44"
              x2="652"
              y2="44"
              stroke="url(#occRailEmerald)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              x1="28"
              y1="44"
              x2="652"
              y2="44"
              stroke="#6ee7b7"
              strokeOpacity="0.5"
              strokeWidth="1.5"
              strokeDasharray="6 18"
              className="occ-svg-dash-reverse"
            />

            {/* 沿線車站節點（台北捷運圓點風格） */}
            {[
              { x: 42, label: 'DEPOT' },
              { x: 190, label: 'ZONE-A' },
              { x: 340, label: 'HUB' },
              { x: 490, label: 'ZONE-B' },
              { x: 638, label: 'SITE' },
            ].map((st, idx) => (
              <g key={st.label}>
                <circle
                  cx={st.x}
                  cy="22"
                  r={idx === 0 || idx === 2 ? 4.5 : 3.5}
                  fill="#071224"
                  stroke="#22d3ee"
                  strokeWidth="2"
                />
                <circle
                  cx={st.x}
                  cy="44"
                  r={idx === 0 || idx === 2 ? 4.5 : 3.5}
                  fill="#071224"
                  stroke="#34d399"
                  strokeWidth="2"
                />
                <text
                  x={st.x}
                  y="11"
                  textAnchor="middle"
                  fill="#7dd3fc"
                  fontSize="7"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                  opacity="0.85"
                >
                  {st.label}
                </text>
              </g>
            ))}

            {/* 2D 上行行控列車（由左往右巡航） */}
            <g className="occ-svg-train-outbound">
              <rect
                x="0"
                y="15"
                width="34"
                height="13"
                rx="4"
                fill="#06b6d4"
                stroke="#cffafe"
                strokeWidth="1"
              />
              <rect x="4" y="18" width="7" height="4" rx="1" fill="#083344" />
              <rect x="13" y="18" width="7" height="4" rx="1" fill="#083344" />
              <rect x="22" y="18" width="8" height="4" rx="1" fill="#ecfeff" />
              <circle cx="33" cy="21.5" r="2" fill="#fde047" />
            </g>

            {/* 2D 下行回廠專車（由右往左巡航） */}
            <g className="occ-svg-train-return">
              <rect
                x="0"
                y="37"
                width="34"
                height="13"
                rx="4"
                fill="#10b981"
                stroke="#d1fae5"
                strokeWidth="1"
              />
              <rect x="4" y="40" width="8" height="4" rx="1" fill="#ecfdf5" />
              <rect x="14" y="40" width="7" height="4" rx="1" fill="#064e3b" />
              <rect x="23" y="40" width="7" height="4" rx="1" fill="#064e3b" />
              <circle cx="1" cy="43.5" r="2" fill="#f9a8d4" />
            </g>
          </svg>
        </div>

        {/* 右側精簡數據燈號 */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5">
            <span className="occ-beacon h-2 w-2 rounded-full bg-emerald-400" />
            <span className="text-[11px] text-emerald-200/90">行駛中</span>
            <strong className="font-mono-num text-sm font-black text-emerald-300">
              {activeCount}
            </strong>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span className="text-[11px] text-amber-200/90">待發</span>
            <strong className="font-mono-num text-sm font-black text-amber-300">
              {upcomingCount}
            </strong>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1.5">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            <span className="text-[11px] text-cyan-200/90">完成</span>
            <strong className="font-mono-num text-sm font-black text-cyan-200">
              {finishedCount}/{totalTrips}
            </strong>
          </div>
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
