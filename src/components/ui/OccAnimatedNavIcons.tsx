import type { AppModuleKey } from '../../types/fleet';

interface OccAnimatedNavIconProps {
  moduleKey: AppModuleKey;
  className?: string;
}

/**
 * 11 款仿 2D GIF 內部機構自行運作的捷運行控功能圖示：
 * - dashboard: 雷達掃描指針 360° 旋轉 + 偵測目標光點閃爍
 * - daily: 印表機持續吐紙 + 紙張列印條紋捲出 + 電源燈閃動
 * - dispatch: 時鐘分針／時針持續運轉 + 排程日期格閃亮
 * - outsourcedReturns: 貨箱開蓋回廠箭頭入箱 + 驗收打勾筆畫自繪
 * - materials: 倉儲料箱雷射條碼掃描線上下掃描 + 上層料箱落位
 * - dispatches: 稽核看板三列核對項目依序逐行點亮打勾
 * - vehicles: 貨車雙輪 360° 旋轉 + 路面虛線向後捲動 + 車燈光束
 * - statistics: 三根長條圖各自高低起伏 + 上方趨勢折線動態繪製
 * - drivers: 方向盤左右轉動操作 + 無線電訊號波紋擴散
 * - vendors: 廠房大樓窗燈依序點亮 + 屋頂座標訊號燈脈動
 * - system: 安全護盾內系統齒輪 360° 旋轉 + 防護掃描線掃過
 */
export function OccAnimatedNavIcon({
  moduleKey,
  className = 'h-[19px] w-[19px]',
}: OccAnimatedNavIconProps) {
  switch (moduleKey) {
    /* OCC 行控儀表板：雷達掃描指針旋轉 + 目標偵測光點 */
    case 'dashboard':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="12"
            cy="12"
            r="9.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.85"
          />
          <circle
            cx="12"
            cy="12"
            r="5.4"
            stroke="currentColor"
            strokeWidth="1"
            strokeOpacity="0.35"
            strokeDasharray="2 2"
          />
          <line
            x1="12"
            y1="3.2"
            x2="12"
            y2="20.8"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeOpacity="0.25"
          />
          <line
            x1="3.2"
            y1="12"
            x2="20.8"
            y2="12"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeOpacity="0.25"
          />
          {/* 360° 旋轉雷達掃描扇形與指針 */}
          <g className="occ-gif-radar-arm">
            <path
              d="M 12 12 L 12 3.4 A 8.6 8.6 0 0 1 19.6 8 Z"
              fill="currentColor"
              fillOpacity="0.28"
            />
            <line
              x1="12"
              y1="12"
              x2="12"
              y2="3.4"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
          {/* 偵測目標點閃爍 */}
          <circle
            cx="16.2"
            cy="8.5"
            r="1.5"
            fill="currentColor"
            className="occ-gif-blip-1"
          />
          <circle
            cx="8.4"
            cy="15.2"
            r="1.3"
            fill="currentColor"
            className="occ-gif-blip-2"
          />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        </svg>
      );

    /* L1 單日派車單：印表機持續列印吐紙 */
    case 'daily':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 上方進紙槽 */}
          <path
            d="M 7 8 V 4.2 C 7 3.6 7.5 3.2 8.1 3.2 H 15.9 C 16.5 3.2 17 3.6 17 4.2 V 8"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          {/* 印表機機身 */}
          <rect
            x="3.5"
            y="8"
            width="17"
            height="8"
            rx="2.2"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          {/* 運作指示燈閃爍 */}
          <circle
            cx="17.2"
            cy="11.2"
            r="1.2"
            fill="currentColor"
            className="occ-gif-led-blink"
          />
          {/* 持續向下吐出的派車單紙張 */}
          <g className="occ-gif-paper-feed">
            <rect
              x="7.2"
              y="13.5"
              width="9.6"
              height="7.5"
              rx="1"
              fill="currentColor"
              fillOpacity="0.14"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <line
              x1="9.3"
              y1="16.2"
              x2="14.7"
              y2="16.2"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <line
              x1="9.3"
              y1="18.6"
              x2="13.2"
              y2="18.6"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    /* L2 派車排程：日曆格點亮 + 運轉時鐘指針 */
    case 'dispatch':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 日曆外框 */}
          <path
            d="M 19.5 10.5 V 6.8 C 19.5 5.6 18.6 4.8 17.4 4.8 H 5.6 C 4.4 4.8 3.5 5.6 3.5 6.8 V 17.4 C 3.5 18.6 4.4 19.5 5.6 19.5 H 10.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <line
            x1="3.5"
            y1="9"
            x2="19.5"
            y2="9"
            stroke="currentColor"
            strokeWidth="1.3"
          />
          <line
            x1="7.5"
            y1="3"
            x2="7.5"
            y2="6.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="15.5"
            y1="3"
            x2="15.5"
            y2="6.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* 排程格子輪流點亮 */}
          <rect
            x="6"
            y="11.2"
            width="2.4"
            height="2.4"
            rx="0.6"
            fill="currentColor"
            className="occ-gif-seq-1"
          />
          <rect
            x="9.8"
            y="11.2"
            width="2.4"
            height="2.4"
            rx="0.6"
            fill="currentColor"
            className="occ-gif-seq-2"
          />
          <rect
            x="6"
            y="14.8"
            width="2.4"
            height="2.4"
            rx="0.6"
            fill="currentColor"
            className="occ-gif-seq-3"
          />
          {/* 右下角運轉時鐘 */}
          <circle
            cx="16.5"
            cy="16.5"
            r="4.8"
            fill="currentColor"
            fillOpacity="0.12"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <line
            x1="16.5"
            y1="16.5"
            x2="16.5"
            y2="13.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            className="occ-gif-clock-min"
          />
          <line
            x1="16.5"
            y1="16.5"
            x2="18.7"
            y2="16.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            className="occ-gif-clock-hour"
          />
        </svg>
      );

    /* L3 託外物料回廠：回廠箭頭入箱 + 動態打勾筆畫 */
    case 'outsourcedReturns':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 貨箱本體 */}
          <path
            d="M 4 9.5 L 12 5.5 L 20 9.5 V 17.5 L 12 21.2 L 4 17.5 Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M 4 9.5 L 12 13.2 L 20 9.5"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <line
            x1="12"
            y1="13.2"
            x2="12"
            y2="21.2"
            stroke="currentColor"
            strokeWidth="1.3"
          />
          {/* 頂部回廠下降箭頭 */}
          <g className="occ-gif-drop-in">
            <line
              x1="12"
              y1="1.8"
              x2="12"
              y2="7.2"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M 9.6 5.2 L 12 7.6 L 14.4 5.2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
          {/* 右下角驗收勾勾自繪筆畫 */}
          <path
            d="M 14.2 16 L 16 17.8 L 19.6 13.8"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="12"
            className="occ-gif-check-draw"
          />
        </svg>
      );

    /* L4 物料管理：堆疊料箱 + 雷射條碼掃描線上下掃描 */
    case 'materials':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 上層料箱（微幅落位） */}
          <g className="occ-gif-crate-stack">
            <rect
              x="7.5"
              y="3.5"
              width="9"
              height="6.5"
              rx="1.2"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line
              x1="10.5"
              y1="3.5"
              x2="10.5"
              y2="6.3"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <line
              x1="13.5"
              y1="3.5"
              x2="13.5"
              y2="6.3"
              stroke="currentColor"
              strokeWidth="1.2"
            />
          </g>
          {/* 下層左右雙料箱 */}
          <rect
            x="3.5"
            y="12"
            width="7.8"
            height="7.5"
            rx="1.2"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <rect
            x="12.7"
            y="12"
            width="7.8"
            height="7.5"
            rx="1.2"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          {/* 雷射掃描光束橫掃料箱 */}
          <line
            x1="2.5"
            y1="12"
            x2="21.5"
            y2="12"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="occ-gif-laser-scan"
          />
        </svg>
      );

    /* L5 派車單管理：巡檢板三列核對項目依序逐行點亮繪製 */
    case 'dispatches':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 夾板本體 */}
          <rect
            x="4.5"
            y="4.5"
            width="15"
            height="17"
            rx="2.2"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <rect
            x="8.5"
            y="2.5"
            width="7"
            height="3.6"
            rx="1"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          {/* 三列核對勾點＋橫條依序亮起 */}
          <g className="occ-gif-seq-1">
            <circle cx="8" cy="10" r="1.2" fill="currentColor" />
            <line
              x1="10.8"
              y1="10"
              x2="16.5"
              y2="10"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
          <g className="occ-gif-seq-2">
            <circle cx="8" cy="13.8" r="1.2" fill="currentColor" />
            <line
              x1="10.8"
              y1="13.8"
              x2="16.5"
              y2="13.8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
          <g className="occ-gif-seq-3">
            <circle cx="8" cy="17.6" r="1.2" fill="currentColor" />
            <line
              x1="10.8"
              y1="17.6"
              x2="15"
              y2="17.6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    /* L6 車輛資料：車輪 360° 旋轉 + 路面虛線滾動 + 車身微震 */
    case 'vehicles':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 車身與車頭光束 */}
          <g className="occ-vehicle-body-bob">
            <path
              d="M 2.5 14.5 V 9 C 2.5 8.1 3.2 7.5 4 7.5 H 13.5 V 15.5 H 3.5 C 2.9 15.5 2.5 15.1 2.5 14.5 Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d="M 13.5 9.5 H 17.5 L 20.5 12.6 V 15.5 H 13.5 V 9.5 Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d="M 20.8 13.2 L 23.6 12 V 15.6 L 20.8 14.6 Z"
              fill="currentColor"
              className="occ-gif-led-blink"
            />
          </g>
          {/* 360° 旋轉雙輪 */}
          <g className="occ-wheel-spin">
            <circle cx="7" cy="16.6" r="2.3" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.4" />
            <line x1="5.5" y1="16.6" x2="8.5" y2="16.6" stroke="currentColor" strokeWidth="1" />
          </g>
          <g className="occ-wheel-spin">
            <circle cx="17" cy="16.6" r="2.3" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.4" />
            <line x1="15.5" y1="16.6" x2="18.5" y2="16.6" stroke="currentColor" strokeWidth="1" />
          </g>
          {/* 底部向後捲動的路面標線 */}
          <line
            x1="2"
            y1="20.6"
            x2="22"
            y2="20.6"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeDasharray="4 4"
            strokeLinecap="round"
            className="occ-gif-road-scroll"
          />
        </svg>
      );

    /* L7 統計作業：三柱各自錯位伸縮 + 趨勢折線動態繪製 */
    case 'statistics':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 底軸 */}
          <line
            x1="3"
            y1="20"
            x2="21"
            y2="20"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {/* 三根獨立起伏長條 */}
          <rect
            x="4.8"
            y="12.5"
            width="3.2"
            height="7.5"
            rx="0.9"
            fill="currentColor"
            fillOpacity="0.85"
            className="occ-gif-bar-1"
          />
          <rect
            x="10.4"
            y="9.2"
            width="3.2"
            height="10.8"
            rx="0.9"
            fill="currentColor"
            fillOpacity="0.85"
            className="occ-gif-bar-2"
          />
          <rect
            x="16"
            y="11"
            width="3.2"
            height="9"
            rx="0.9"
            fill="currentColor"
            fillOpacity="0.85"
            className="occ-gif-bar-3"
          />
          {/* 上方趨勢折線自繪 */}
          <path
            d="M 5 8.8 L 11.5 5.2 L 15.2 7.2 L 20 3.6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="24"
            className="occ-gif-trend-draw"
          />
        </svg>
      );

    /* L8 司機人事：方向盤左右轉動操作 */
    case 'drivers':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 左右轉動的方向盤 */}
          <g className="occ-gif-steer-turn">
            <circle
              cx="12"
              cy="12"
              r="8.5"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <circle
              cx="12"
              cy="12"
              r="2.2"
              fill="currentColor"
              fillOpacity="0.2"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line
              x1="4.2"
              y1="10.8"
              x2="10"
              y2="11.6"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <line
              x1="19.8"
              y1="10.8"
              x2="14"
              y2="11.6"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <line
              x1="12"
              y1="14.2"
              x2="12"
              y2="20"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    /* L9 廠商管理：廠房窗燈依序點亮 + 屋頂無線定位波 */
    case 'vendors':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 屋頂訊號波紋 */}
          <path
            d="M 9.2 4.5 A 4 4 0 0 1 14.8 4.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            className="occ-gif-wave-out"
          />
          {/* 廠房主體與副棟 */}
          <rect
            x="4.5"
            y="7"
            width="10.5"
            height="13.5"
            rx="1.2"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M 15 11.5 H 19.5 V 20.5 H 15"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line
            x1="2.5"
            y1="20.5"
            x2="21.5"
            y2="20.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {/* 窗戶燈火依序亮起 */}
          <rect x="7" y="9.5" width="2" height="2" rx="0.4" fill="currentColor" className="occ-gif-seq-1" />
          <rect x="10.6" y="9.5" width="2" height="2" rx="0.4" fill="currentColor" className="occ-gif-seq-2" />
          <rect x="7" y="13.2" width="2" height="2" rx="0.4" fill="currentColor" className="occ-gif-seq-3" />
          <rect x="10.6" y="13.2" width="2" height="2" rx="0.4" fill="currentColor" className="occ-gif-seq-1" />
          <rect x="16.4" y="14.2" width="1.8" height="2" rx="0.4" fill="currentColor" className="occ-gif-seq-2" />
        </svg>
      );

    /* SYS 系統管理：安全護盾內精密齒輪 360° 運轉 + 防護掃描 */
    case 'system':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} shrink-0 overflow-visible`}
          fill="none"
          aria-hidden="true"
        >
          {/* 安全護盾外框 */}
          <path
            d="M 12 2.8 L 19.2 5.6 V 11.8 C 19.2 16.4 16.2 19.7 12 21.2 C 7.8 19.7 4.8 16.4 4.8 11.8 V 5.6 L 12 2.8 Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          {/* 護盾核心旋轉齒輪 */}
          <g className="occ-gif-gear-spin">
            <circle
              cx="12"
              cy="11.8"
              r="2.4"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <line x1="12" y1="7.5" x2="12" y2="9.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="12" y1="14.5" x2="12" y2="16.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="7.7" y1="11.8" x2="9.3" y2="11.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="14.7" y1="11.8" x2="16.3" y2="11.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="9" y1="8.8" x2="10.1" y2="9.9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="13.9" y1="13.7" x2="15" y2="14.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="15" y1="8.8" x2="13.9" y2="9.9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="10.1" y1="13.7" x2="9" y2="14.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        </svg>
      );
  }
}
