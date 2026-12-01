# FleetPulse — 企業派車管理系統

現代化重構版的企業車隊派車調度平台，100% 承接原 [`Car-Plan`](https://github.com/lighminge/Car-Plan) 所有功能與 Firebase (`github-car`) 資料庫、App Check 與匿名驗證機制，並採用「精工車隊指揮中心（Precision Fleet Command）」介面設計。

## 技術架構
- **前端框架**：React 19 + TypeScript + Vite
- **樣式系統**：Tailwind CSS v4（支援日間商務 / 暗黑戰情雙模式切換與 A4 黑白列印排版）
- **狀態管理**：Zustand + `localStorage` 即時快取與單機離線容錯
- **雲端資料庫與安全**：Firebase Modular SDK (`firebase/app`, `firebase/auth`, `firebase/firestore`, `firebase/app-check` reCAPTCHA v3)
- **報表匯出**：SheetJS (`xlsx`，採動態載入)

## 核心功能
1. **戰情總覽 KPI 首頁**：今日派車任務統計（進行中 / 即將出車 / 已結束）、服役車輛規模、本月加油與保養支出總覽、今日即時派車動態。
2. **單日派車單**：司機快速登記加油（含當日派車防呆與里程自動同步）、智慧即時狀態標示、A4 專屬黑白列印樣式。
3. **派車排程**：月曆排班檢視（含車輛/司機快速篩選）、跨日時長自動計算與同車時段衝突偵測。
4. **車輛資料**：車籍管理、加油紀錄、保養紀錄（含動態更換明細與報價子清單）、年月篩選與區間 Excel 匯出。
5. **司機人事**：部門與人員兩層聯動、代理人依同單位動態過濾。
6. **廠商管理**：廠商聯絡資訊、統編、加工性質管理與關鍵字快速搜尋。

## 本機開發
```bash
npm install
npm run dev
```

## 建置
```bash
npm run build
```
