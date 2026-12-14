# CLAUDE.md

這是「輕型工單系統」課程期末專案（回報者／處理者／管理者三種角色）。

## 先讀
- **`SPEC.md` 是唯一的需求來源**。開始寫程式前先完整讀過一次。
- UML 設計圖在 `docs/uml/`（D1 使用案例圖、D2 活動圖、D3 循序圖、D4 狀態圖），實作流程必須和圖一致。

## 工作規則
- 依 `SPEC.md` 第 10 節的階段順序做，一次只做一個階段；每個階段結束時跑測試、全部通過後 commit，並回報完成內容和下一步。
- Commit 訊息格式：`[階段N] 摘要 (T2.1, T2.3)`，括號內放作業一的任務編號。
- 測試名稱以驗收條件編號開頭，例如 `AC2.2 ...`、`X-D3-2 ...`。
- 規格沒寫到、會影響資料表／API／畫面行為的決定，先問再做。改了資料表或 API 要同步更新 `SPEC.md`。
- 技術選型固定：React + Vite、Node.js + Express、MySQL 8（`mysql2`，參數化查詢，不用 ORM）、JWT、bcrypt、zod、Vitest + supertest。不要換框架或加入 ORM。
- 介面文字用繁體中文；程式碼、資料表、API 用英文。
- **和使用者對話一律用繁體中文**（回報、表格、選項、提問都是），不要寫成英文。

## 一定要遵守的規則（容易漏掉）
- 權限在後端檢查，`/api/admin/*` 全部套 `requireRole('admin')`。
- 所有工單查詢都要排除 `deleted_at IS NOT NULL` 的資料（用共用函式產生條件）。
- auth middleware 每次請求都從資料庫讀使用者，停用帳號立刻失效。
- 改派要在同一個 transaction 裡更新工單並寫入 `reassign_logs`。
- API 回應永遠不包含 `password_hash`。

## 常用指令（階段 0 建立後）
- `docker compose up -d`：啟動 MySQL
- `cd server && npm run db:reset`：重建資料表與種子資料
- `cd server && npm run dev` / `cd client && npm run dev`：開發模式
- `cd server && npm test`：跑全部後端測試
