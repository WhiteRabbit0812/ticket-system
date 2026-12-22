# 輕型工單系統

課程期末專案：讓同仁回報問題、處理者處理、管理者分派與管理的工單系統。

- 系統需求規格文件（SRS）：[docs/srs/輕型工單系統_SRS.docx](docs/srs/輕型工單系統_SRS.docx)（含需求追溯矩陣）
- 開發規格（資料表、API、商業規則）：[SPEC.md](SPEC.md)
- UML 設計圖：[docs/uml](docs/uml)（D1 使用案例圖、D2 活動圖、D3 循序圖、D4 狀態圖）
- 手動驗收步驟：[docs/manual-test.md](docs/manual-test.md)
- 課程章節對照（Ch1～Ch8、自動化測試）：[docs/course-mapping.md](docs/course-mapping.md)
- Demo 腳本：[docs/demo-script.md](docs/demo-script.md)
- 期末報告簡報：[docs/report/輕型工單系統_期末報告.pptx](docs/report/輕型工單系統_期末報告.pptx)（系統介紹、需求、設計、測試案例、可追溯性；含講者備忘稿；畫面截圖在 `docs/report/screenshots/`）

## 功能

| 角色 | 可以做的事 |
|---|---|
| 回報者 | 建立工單（可附檔、可直接選處理者）、查看與編輯自己的工單、留言 |
| 處理者 | 查看指派給自己的工單、更新狀態（開始處理 → 完成修復 → 關閉）、留言 |
| 管理者 | **儀表板**（各狀態件數、處理者負載、分類統計、最近改派）、查看全部工單（篩選、搜尋、未指派快速篩選）、指派與改派（改派要填原因並留下紀錄）、編輯與刪除工單、**已刪除工單還原**、帳號管理、分類管理（含停用／啟用） |

工單狀態：未指派 → 已指派 → 處理中 → 已解決 → 已關閉。刪除是軟刪除（資料保留，任何角色的清單都看不到，管理者可以在「已刪除工單」還原）。介面是深色主題。

## 技術

- 前端：React 19 + Vite + React Router
- 後端：Node.js + Express 5、MySQL 8（`mysql2`，參數化查詢，不用 ORM）、JWT、bcrypt、zod、multer
- 測試：Vitest + supertest（單元、整合）、Playwright（端對端）；GitHub Actions 持續整合

```
client/          前端（React + Vite）
server/          後端（Express）
  db/            schema.sql、種子資料、db:reset
  src/           routes、services、middleware
  tests/         單元測試與 API 整合測試
  uploads/       附件存放處（不進 git）
e2e/             端對端測試（Playwright）
docs/            SRS、簡報、UML 圖、手動驗收步驟、課程對照、Demo 腳本
.github/         CI（每次 push／PR 自動跑全部測試）
scripts/         不用 Docker 時啟動本機 MySQL 的腳本
```

## 需要的軟體

- **Node.js 22 以上**（開發時用 24 LTS）
- **MySQL 8**，以下二選一：
  - **Docker Desktop**：專案附有 `docker-compose.yml`
  - **本機安裝的 MySQL 8**：`scripts/mysql-local.ps1` 可以啟動放在使用者資料夾裡的 MySQL（設定說明在腳本開頭）

## 安裝與啟動

### 1. 啟動 MySQL

```powershell
docker compose up -d
```

Docker 第一次啟動時會自動建立 `ticket_system`（開發用）和 `ticket_system_test`（測試用）兩個資料庫，以及應用程式帳號 `ticket_app`。

不用 Docker、改用本機安裝的 MySQL 8 時，第一次要用 root 帳號執行下面的 SQL，建立同樣的資料庫和帳號（密碼要和 `server/.env` 一致）：

```sql
CREATE DATABASE ticket_system DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE ticket_system_test DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'ticket_app'@'localhost' IDENTIFIED BY 'ticket_app_pw';
GRANT ALL PRIVILEGES ON ticket_system.* TO 'ticket_app'@'localhost';
GRANT ALL PRIVILEGES ON ticket_system_test.* TO 'ticket_app'@'localhost';
```

MySQL 的時區建議設成 `+08:00`（`my.ini` 加上 `default-time-zone = '+08:00'`），畫面上的時間才會是台灣時間。開發者電腦上的 MySQL 是用 `scripts/mysql-local.ps1` 啟動的：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\mysql-local.ps1 start
```

### 2. 後端

```powershell
cd server
copy .env.example .env
npm install
npm run db:reset
npm run dev
```

- 第一次要編輯 `server/.env`，把 `JWT_SECRET` 改成至少 32 個字元的隨機字串（例如執行 `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` 產生）。沒改的話伺服器會拒絕啟動。
- `npm run db:reset` 會清掉資料表並重建種子資料，Demo 前可以隨時執行。
- 後端在 <http://localhost:3000>，API 都在 `/api` 底下。

### 3. 前端（另開一個終端機）

```powershell
cd client
npm install
npm run dev
```

用瀏覽器開 <http://localhost:5173>。開發模式下前端會把 `/api` 轉給後端。

### 環境變數（`server/.env`）

| 變數 | 說明 |
|---|---|
| `PORT` | 後端埠號，預設 3000 |
| `DB_HOST`、`DB_PORT`、`DB_USER`、`DB_PASSWORD` | MySQL 連線資訊 |
| `DB_NAME`、`DB_NAME_TEST` | 開發用與測試用資料庫名稱 |
| `DB_SSL` | 資料庫不在本機時必須設 `true`（用 TLS 連線） |
| `JWT_SECRET` | 簽發登入 token 的密鑰，至少 32 個隨機字元，**不可外流** |
| `CLIENT_ORIGIN` | 允許跨來源呼叫 API 的前端網址（CORS），預設 `http://localhost:5173` |

## 上線（本機＋Cloudflare Tunnel）

網站跑在這台電腦上，透過 Cloudflare Tunnel 取得一個公開的 `https://xxx.trycloudflare.com` 網址，任何人用瀏覽器就能連。不需要雲端主機，也不需要 Cloudflare 帳號。上線版和開發版完全分開：資料庫是 `ticket_system_live`、附件放 `server/uploads-live/`、埠號 3100。

**第一次設定**（只做一次）：

1. 安裝 cloudflared（Cloudflare 官方程式）：`winget install --id Cloudflare.cloudflared -e`
2. 建立上線資料庫（用 Docker 的話第一次啟動時已自動建立）：
   ```sql
   CREATE DATABASE ticket_system_live DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   GRANT ALL PRIVILEGES ON ticket_system_live.* TO 'ticket_app'@'localhost';
   ```
3. 在 `server` 資料夾：把 `.env.live.example` 複製成 `.env.live`，把 `JWT_SECRET` 換成新的隨機字串（不要和 `.env` 相同）。
4. 在 `server` 資料夾執行 `npm run live:init`：建立示範資料，五個帳號都會拿到新的隨機密碼，寫在 `server/live-credentials.txt`。**這個檔案不進 git，請只給需要的人。**

**上線／下線**：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\live.ps1
```

腳本會啟動 MySQL、建置前端、啟動伺服器、建立 tunnel，最後顯示網址（也存在 `.live\url.txt`）。

- 視窗開著網站就在線上；按 **Ctrl+C** 或關掉視窗就下線。
- **網址每次啟動都會不同**，重新啟動後要把新網址再給大家。
- 電腦睡眠或關機時網站連不到。Demo 期間請關閉自動睡眠。
- 出問題時看 `.live\` 裡的紀錄檔（`server.err.log`、`tunnel.log`）。
- 要把上線資料還原成示範資料：`npm run live:init -- --force`（會清空上線資料並產生新密碼）。

## 種子帳號（只供開發與 Demo）

| 帳號 | 顯示名稱 | 角色 | 密碼 |
|---|---|---|---|
| `admin` | 系統管理者 | 管理者 | `Admin1234` |
| `ming` | 小明 | 處理者 | `Pass1234` |
| `hua` | 小華 | 處理者 | `Pass1234` |
| `mei` | 小美 | 回報者 | `Pass1234` |
| `jie` | 小傑 | 回報者 | `Pass1234` |

種子資料另有 3 個分類（硬體問題、軟體問題、帳號問題）和 10 張工單，其中 3 張未指派、1 張有改派紀錄、1 張有留言。

> **正式環境必須更改所有種子帳號的密碼，並使用新的 `JWT_SECRET`。** 上線版（`npm run live:init`）已經自動使用隨機密碼。

## 測試

測試分三層（測試金字塔），共 192 個：

| 層級 | 數量 | 位置 | 指令 |
|---|---|---|---|
| 單元測試 | 19 | `server/tests/unit.test.js` | `cd server; npm test` |
| 整合測試（API） | 169 | `server/tests/*.test.js` | 同上 |
| 端對端測試 | 4 | `e2e/tests/*.spec.js` | `cd e2e; npm test` |

```powershell
cd server
npm test
```

```powershell
cd server
npm run test:report
```

`test:report` 另外產生 HTML 測試報告（`npx vite preview --outDir .vitest` 開啟）和覆蓋率報告（`server/reports/coverage/index.html`）。

```powershell
cd e2e
npm install
npm test
```

- 端對端測試會先建置前端，再用測試資料庫在 3200 埠啟動伺服器，用瀏覽器走完整流程；Windows 用系統內建的 Edge。想看瀏覽器自己操作，改跑 `npm run test:headed`；結果報告用 `npm run report` 開啟。
- 每次 push 或開 PR，GitHub Actions（`.github/workflows/ci.yml`）會自動跑以上全部測試。
- 測試使用 `ticket_system_test` 資料庫，每個測試檔開始前會重建資料，不會動到開發資料。
- 測試名稱以驗收條件編號開頭（例如 `AC2.2 …`、`X-D3-3 …`、`SEC-5 …`），對照 `SPEC.md` 第 11 節與第 9 節。
- 需要手動操作的驗收項目在 [docs/manual-test.md](docs/manual-test.md)。

## 常見問題

- **`npm run db:reset` 連不上資料庫**：先確認 MySQL 有啟動（`docker compose ps`，或 `scripts\mysql-local.ps1 status`），以及 `.env` 的帳號密碼和 `docker-compose.yml` 一致。
- **PowerShell 說不能執行腳本**：用上面寫的 `powershell -ExecutionPolicy Bypass -File …` 執行，不需要更改系統的執行原則。
- **登入後一直被登出**：token 有效 8 小時；帳號被停用也會立即登出。
- **伺服器啟動時說 JWT_SECRET 太弱**：照「後端」一節產生新的隨機字串。
