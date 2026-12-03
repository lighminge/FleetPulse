# FleetPulse 專案自動化協作規則

## 完成修改後自動提交並推送至 GitHub

- 在本專案完成任何程式碼修改後，務必先執行 `npm run build` 與 `npm run lint` 驗證確認無編譯錯誤與新增錯誤。
- 驗證通過後，直接執行 `git add`、`git commit`（使用清楚的英文 conventional commit 訊息）並 `git push origin main` 推送至遠端 GitHub 儲存庫（`origin main`），**無需再次詢問使用者確認**。
- 回覆時附上提交雜湊值（commit hash）與變更檔案摘要。
