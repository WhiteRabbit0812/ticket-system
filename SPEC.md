# 輕型工單系統 — 實作規格（SPEC）

> 本文件是給 Claude Code 實作用的唯一需求來源。內容整理自三份資料：
> 1. 期末專案的角色分工表（回報者 / 處理者 / 管理者）
> 2. 作業一：利害關係人、使用者故事 US1–US6、任務 T1.1–T6.3、驗收條件 AC1.1–AC6.2
> 3. 作業二：需求追溯與 UML 設計圖 D1–D4（原始檔在 `docs/uml/`）
>
> 規格中的編號（US / T / AC / D）沿用作業原編號，程式碼註解、commit 訊息、測試名稱都要標上對應編號，方便追溯。
> 標示「（補充規則）」的條目是作業沒有寫到、但實作時必須決定的細節，已先替你決定好。

---

## 0. 給 Claude Code 的工作方式

- 依照 **第 10 節的階段順序** 實作，一次只做一個階段。每個階段結束時：跑完該階段的測試 → 全部通過 → commit → 回報做了什麼、還有什麼沒做，再進下一階段。
- 規格沒寫到、而且會影響資料表、API 或畫面行為的地方，**先問，不要自己猜**。純實作細節（變數命名、元件拆法）可以自己決定。
- 改了資料表或 API，要同步更新本文件對應章節。
- 介面文字一律使用 **繁體中文**；程式碼、資料表、API 路徑使用英文。

---

## 1. 系統概述

一個給小型單位用的問題回報系統。使用者分三種角色：

| 角色 | 代碼 | 核心職責 |
|---|---|---|
| 回報者 | `reporter` | 發現問題、建立工單、追蹤自己工單的進度 |
| 處理者 | `assignee` | 處理被指派給自己的工單、更新狀態、寫處理紀錄 |
| 管理者 | `admin` | 檢視全部工單、指派／改派、全域編輯與刪除、管理帳號與分類 |

**工單流轉（來自分工表）**
1. 發起：回報者建立工單，可直接選處理者，或留空等管理者指派。
2. 調度：管理者隨時可檢視未指派工單，指定或更換處理者。
3. 執行：處理者更新進度直到完成，回報者能同步看到狀態變化。

**範圍說明**：作業一、二只涵蓋「管理者功能」（組內由徐家德負責）。管理者功能要能跑起來，必須先有登入、工單資料表、回報者建單等共用功能，所以本規格涵蓋整個系統，但分成階段（第 10 節）。如果組員已經做好回報者／處理者的部分，可以只做階段 0 與階段 2，再和組員的程式對接。

---

## 2. 技術選型（固定，不要更換）

| 層 | 技術 | 備註 |
|---|---|---|
| 前端 | React + Vite + React Router | SPA；樣式保持簡潔，不必引入大型 UI 套件 |
| 後端 | Node.js（目前的 LTS 版本）+ Express | REST API，JSON 格式 |
| 資料庫 | MySQL 8 | 用 `docker-compose.yml` 啟動；沒有 Docker 時可本機安裝 |
| DB 存取 | `mysql2`（promise API） | **一律使用參數化查詢**，不用 ORM |
| 登入 | JWT（`jsonwebtoken`），放在 `Authorization: Bearer <token>` | 有效期 8 小時 |
| 密碼 | `bcrypt`，cost 12 | OWASP 建議 bcrypt work factor 至少 10 |
| 輸入驗證 | `zod` | 前後端共用相同規則的話可放 `shared/` |
| 檔案上傳 | `multer`，存到 `server/uploads/` | 見 5.7 |
| 測試 | 後端 Vitest + supertest；前端 UI 驗收以手動清單為主 | 見第 11 節 |

> 作業二的循序圖 D3 已經畫成 React / Node.js / MySQL 三層，技術選型必須與它一致。

### 專案結構

```
ticket-system/
├── CLAUDE.md
├── SPEC.md                 # 本文件
├── docs/
│   ├── uml/                # D1–D4 的 .puml 與 .png
│   └── manual-test.md      # 手動驗收清單（實作時產生）
├── docker-compose.yml      # MySQL 8（開發用 + 測試用兩個 database）
├── server/
│   ├── src/
│   │   ├── app.js          # 建立 Express app（測試時 import 這個，不 listen）
│   │   ├── index.js        # 啟動伺服器
│   │   ├── db.js
│   │   ├── middleware/     # auth.js、requireRole.js、errorHandler.js
│   │   ├── routes/         # auth、tickets、admin/*、categories、assignees
│   │   └── services/       # 商業邏輯（狀態轉換、改派等），路由只負責收發
│   ├── db/
│   │   ├── schema.sql
│   │   └── seed.js
│   ├── uploads/            # 加進 .gitignore
│   ├── tests/
│   └── .env.example
└── client/
    └── src/
        ├── api/            # fetch 包裝，自動帶 token、統一處理 401/403
        ├── pages/
        ├── components/
        └── auth/           # 登入狀態、路由守衛
```

### 指令（package scripts）

| 指令 | 作用 |
|---|---|
| `docker compose up -d` | 啟動 MySQL |
| `npm run db:reset`（server） | 刪表、執行 `schema.sql`、跑 seed |
| `npm run dev`（server / client） | 開發模式 |
| `npm test`（server） | 用測試資料庫跑全部測試；每個測試檔開始前重建資料 |
| `npm run test:report`（server） | 同上，另外產生 HTML 測試報告（`server/.vitest/`）和覆蓋率報告（`server/reports/coverage/`）（階段 5） |
| `npm test`（e2e） | Playwright 端對端測試：建置前端、在 3200 埠啟動伺服器（測試資料庫），用瀏覽器走完整流程（階段 5） |

`.env.example` 至少包含：`PORT`、`DB_HOST`、`DB_PORT`、`DB_USER`、`DB_PASSWORD`、`DB_NAME`、`DB_NAME_TEST`、`JWT_SECRET`、`CLIENT_ORIGIN`、`DB_SSL`。

（實作補充）`DB_SSL`：`DB_HOST` 是本機（`127.0.0.1`／`localhost`）時可設 `false`；連到其他主機的資料庫時必須設 `true`，以 TLS 連線，否則伺服器拒絕啟動。原因是 MySQL 8 的 `caching_sha2_password` 在非 TLS 連線上需要取得伺服器公鑰，只有在流量不離開本機時才安全。
`JWT_SECRET` 在非測試環境必須是至少 32 字元的隨機字串，否則伺服器拒絕啟動。
（實作補充，上線）上線用的選用變數：`ENV_FILE`（改讀 `server/` 底下的其他設定檔，預設 `.env`）、`HOST`（只聽這個位址，上線設 `127.0.0.1`）、`SERVE_CLIENT`（`true` 時由 Express 一併提供 `client/dist` 的網頁）、`UPLOAD_DIR`（附件資料夾，相對於 `server/`，預設 `uploads`）。詳見第 15 節。

---

## 3. 角色與權限

**原則（OWASP A01 Broken Access Control）**：權限一律在後端檢查，預設拒絕；前端隱藏按鈕只是方便使用，不算防護。

| 功能 | reporter | assignee | admin |
|---|:-:|:-:|:-:|
| 登入／登出、看自己的帳號資訊 | ✓ | ✓ | ✓ |
| 建立工單（含附件、緊急程度、可選處理者） | ✓ | | |
| 檢視自己建立的工單清單 | ✓ | | |
| 編輯自己建立的工單（5.3） | ✓ | | |
| 檢視被指派給自己的工單清單 | | ✓ | |
| 更新自己負責工單的狀態（5.2） | | ✓ | |
| 檢視工單詳情 | 自己建立的 | 指派給自己的 | 全部 |
| 留言／處理紀錄 | 自己建立的 | 指派給自己的 | 全部 |
| 檢視全部工單、篩選（US1） | | | ✓ |
| 指派／改派處理者（US2） | | | ✓ |
| 編輯任何工單（US3） | | | ✓ |
| 刪除工單（US4） | | | ✓ |
| 管理帳號（US5） | | | ✓ |
| 管理分類（US6） | | | ✓ |

一個帳號只有一個角色。

---

## 4. 資料模型

`server/db/schema.sql`（MySQL 8，`utf8mb4`）：

```sql
CREATE TABLE users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username       VARCHAR(50)  NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  display_name   VARCHAR(50)  NOT NULL,
  role           ENUM('reporter','assignee','admin') NOT NULL,
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE categories (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(50) NOT NULL,
  is_active   TINYINT(1)  NOT NULL DEFAULT 1,
  created_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE tickets (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title        VARCHAR(100) NOT NULL,
  description  TEXT         NOT NULL,
  priority     ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
  category_id  INT UNSIGNED NOT NULL,
  status       ENUM('unassigned','assigned','in_progress','resolved','closed') NOT NULL DEFAULT 'unassigned',
  reporter_id  INT UNSIGNED NOT NULL,
  assignee_id  INT UNSIGNED NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at   DATETIME     NULL,
  deleted_by   INT UNSIGNED NULL,
  CONSTRAINT fk_tickets_category FOREIGN KEY (category_id) REFERENCES categories(id),
  CONSTRAINT fk_tickets_reporter FOREIGN KEY (reporter_id) REFERENCES users(id),
  CONSTRAINT fk_tickets_assignee FOREIGN KEY (assignee_id) REFERENCES users(id),
  CONSTRAINT fk_tickets_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(id),
  CONSTRAINT chk_tickets_status_assignee CHECK (
    (status = 'unassigned' AND assignee_id IS NULL) OR
    (status <> 'unassigned' AND assignee_id IS NOT NULL)
  ),
  KEY idx_tickets_status (status),
  KEY idx_tickets_assignee (assignee_id),
  KEY idx_tickets_reporter (reporter_id),
  KEY idx_tickets_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 改派紀錄（T2.3、D2、D3）：只有「改派」才寫入，第一次指派不寫
CREATE TABLE reassign_logs (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id         INT UNSIGNED NOT NULL,
  from_assignee_id  INT UNSIGNED NOT NULL,
  to_assignee_id    INT UNSIGNED NOT NULL,
  reason            VARCHAR(255) NOT NULL,
  operated_by       INT UNSIGNED NOT NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rl_ticket FOREIGN KEY (ticket_id)        REFERENCES tickets(id),
  CONSTRAINT fk_rl_from   FOREIGN KEY (from_assignee_id) REFERENCES users(id),
  CONSTRAINT fk_rl_to     FOREIGN KEY (to_assignee_id)   REFERENCES users(id),
  CONSTRAINT fk_rl_op     FOREIGN KEY (operated_by)      REFERENCES users(id),
  KEY idx_rl_ticket (ticket_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 處理紀錄／留言（分工表：處理者「編輯回覆」）
CREATE TABLE ticket_comments (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id   INT UNSIGNED NOT NULL,
  author_id   INT UNSIGNED NOT NULL,
  content     TEXT         NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tc_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id),
  CONSTRAINT fk_tc_author FOREIGN KEY (author_id) REFERENCES users(id),
  KEY idx_tc_ticket (ticket_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 附件（分工表：回報者「上傳附件」）
CREATE TABLE ticket_attachments (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id      INT UNSIGNED NOT NULL,
  original_name  VARCHAR(255) NOT NULL,
  stored_name    VARCHAR(255) NOT NULL,
  mime_type      VARCHAR(100) NOT NULL,
  size_bytes     INT UNSIGNED NOT NULL,
  uploaded_by    INT UNSIGNED NOT NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ta_ticket FOREIGN KEY (ticket_id)   REFERENCES tickets(id),
  CONSTRAINT fk_ta_user   FOREIGN KEY (uploaded_by) REFERENCES users(id),
  UNIQUE KEY uq_ta_stored (stored_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

**設計重點**
- `chk_tickets_status_assignee`：「未指派 ⇔ 沒有處理者」由資料庫保證。依 MySQL 手冊，用在 CHECK 的欄位不能設定外鍵的 `ON DELETE` / `ON UPDATE` 動作，所以 `fk_tickets_assignee` **不要加** `ON DELETE SET NULL` 之類的設定。帳號只會停用、不會真的刪除，所以不需要。
- 刪除工單是軟刪除：只寫 `deleted_at`、`deleted_by`，資料留在資料庫（T4.1、D4）。
- 狀態代碼與中文顯示對照：

| 代碼 | 顯示 | 緊急程度代碼 | 顯示 |
|---|---|---|---|
| `unassigned` | 未指派 | `low` | 低 |
| `assigned` | 已指派 | `medium` | 中 |
| `in_progress` | 處理中 | `high` | 高 |
| `resolved` | 已解決 | | |
| `closed` | 已關閉 | | |

---

## 5. 商業規則

### 5.1 工單狀態機（依 D4 狀態圖）

| 起始狀態 | 事件 | 誰可以做 | 結果狀態 | 條件 |
|---|---|---|---|---|
| （新建） | 建立工單，沒選處理者 | reporter | `unassigned` | |
| （新建） | 建立工單，有選處理者 | reporter | `assigned` | 處理者必須是啟用中的 assignee |
| `unassigned` | 指派處理者 | admin；或回報者編輯自己的工單時選擇處理者 | `assigned` | 同上 |
| `assigned` | 改派 | admin | `assigned`（不變） | 必須填改派原因 |
| `in_progress` | 改派 | admin | `in_progress`（不變） | 必須填改派原因 |
| `assigned` | 開始處理 | 該工單的 assignee | `in_progress` | |
| `in_progress` | 完成修復 | 該工單的 assignee | `resolved` | |
| `resolved` | 確認已解決，關閉 | 該工單的 assignee 或 admin | `closed` | |
| 任何狀態 | 刪除 | admin | 已刪除（`deleted_at` 有值） | 前端必須先跳確認視窗 |

- 不在表格內的轉換一律拒絕（400，`INVALID_STATUS_TRANSITION`）。
- （補充規則）`resolved`、`closed` 的工單不能改派。
- 管理者「全域編輯」（US3）可以直接改狀態，但必須遵守 `unassigned ⇔ 沒有處理者`。例如：已有處理者的工單不能改成 `unassigned`；指派要走指派 API，不能在編輯表單改處理者。

### 5.2 指派與改派（US2、D2、D3）

指派和改派共用 `PATCH /api/admin/tickets/:id/assignee`，body：`{ "assignee_id": number, "reason"?: string }`。

後端依序檢查（順序要跟 D3 循序圖一致）：
1. 登入者是不是 admin → 否：**403 權限不足**
2. 工單存在且未刪除 → 否：404
3. 目標使用者是啟用中的 `assignee` → 否：400 `INVALID_ASSIGNEE`「指定的人不是可用的處理者」
4. 工單目前已有處理者，就是 **改派**：
   - `reason` 去掉前後空白後是空字串 → **400 `REASSIGN_REASON_REQUIRED`「請填寫改派原因」**
   - `reason` 超過 255 字 → 400
   - 新處理者和原處理者相同 → 400 `SAME_ASSIGNEE`
   - 工單是 `resolved` / `closed` → 400 `INVALID_STATUS_TRANSITION`
5. 寫入：
   - 指派：更新 `assignee_id`，`status` 改為 `assigned`。不寫 `reassign_logs`。
   - 改派：在 **同一個交易（transaction）** 中更新 `assignee_id`（狀態不變），並新增一筆 `reassign_logs`。任何一步失敗就整個 rollback。
6. 回傳 200 和更新後的工單（含改派紀錄）。

### 5.3 編輯工單

- 回報者（只能編輯自己建立的工單，且工單不是 `closed`）：可改 `title`、`description`、`priority`、`category_id`；工單是 `unassigned` 時可以選處理者，選了之後狀態變成 `assigned`。已有處理者時不能再改處理者（要請管理者改派）。
- 管理者（US3，T3.1）：可改任何未刪除工單的 `title`、`description`、`priority`、`category_id`、`status`（受 5.1 限制）。
- 驗證（前後端都要做）：`title` 去掉空白後不可空白（**「標題不能空白」**），最多 100 字；`description` 必填；`priority`、`status` 必須是合法代碼；`category_id` 必須存在。驗證失敗時資料庫完全不變。

### 5.4 刪除工單（US4，T4.1–T4.3）

- 只有 admin 能刪除。`DELETE /api/admin/tickets/:id` 只寫 `deleted_at = NOW()`、`deleted_by`。
- 前端按刪除時先跳確認視窗「確定要刪除工單 #{id}「{title}」嗎？」，按取消就什麼都不做。
- **所有** 清單與詳情查詢都要加 `deleted_at IS NULL`，包含回報者、處理者的清單（T4.3）。已刪除的工單對任何角色都回 404。
- 實作方式：在 data access 層寫一個共用函式或常數產生這個條件，不要每個查詢自己寫，以免漏掉。

### 5.5 帳號管理（US5，T5.1–T5.3）

- 欄位：`username`（必填，3–50 字，英數字、底線，不可重複 → 409「帳號已存在」）、`display_name`（必填）、`password`（新增時必填，8–72 字元；bcrypt 只處理前 72 bytes，所以上限設 72）、`role`。
- 可以修改 `display_name`、`role`、`is_active`，也可以重設密碼。
- 停用的帳號：
  - 登入時回 **401 `ACCOUNT_DISABLED`「帳號已停用」**（T5.3、AC5.2）。
  - 已登入的人在下一次呼叫 API 時也要被擋。做法：auth middleware **每次請求都從資料庫讀使用者**，`is_active = 0` 就回 401，前端收到後清掉 token、導回登入頁並顯示訊息。JWT 本身沒辦法撤銷，所以必須這樣做。
- （補充規則）不能停用自己，也不能把自己的角色改掉；系統至少要保留一位啟用中的 admin。違反時回 400「至少需保留一位管理者」。
- 回傳的使用者資料 **絕對不能** 包含 `password_hash`。

### 5.6 分類管理（US6，T6.1–T6.3）

- 管理者可以新增分類、改名（名稱不可重複 → 409「名稱已存在」）。
- 工單存的是 `category_id`，所以改名後舊工單會自動顯示新名稱（AC6.2）。
- 建單頁的分類下拉選單要從 `GET /api/categories` 讀取，不能寫死在前端（T6.3）。
- `is_active` 欄位先保留，停用分類的畫面列為選做（第 13 節）。

### 5.7 附件

- 建立工單時可以上傳 0–5 個檔案，每個最多 5 MB。允許 `image/png`、`image/jpeg`、`application/pdf`、`text/plain`；用副檔名和 MIME type 一起檢查。
- 檔案用隨機名稱（例如 UUID）存在 `server/uploads/`，原始檔名存在資料庫。
- 下載走 `GET /api/tickets/:id/attachments/:attachmentId`，要做和工單詳情一樣的權限檢查，**不要** 把 uploads 資料夾直接設成公開靜態檔案。

### 5.8 留言／處理紀錄

- 能看到這張工單的人（第 3 節）都能留言；內容必填，最多 2000 字。
- 留言不能編輯或刪除（保留紀錄）。

---

## 6. API 規格

所有 API 前綴 `/api`，除了登入以外都需要 `Authorization: Bearer <token>`。

### 6.1 共用

| 方法 | 路徑 | 角色 | 說明 |
|---|---|---|---|
| POST | `/auth/login` | 公開 | body `{username, password}` → `{token, user}`；帳密錯誤 401「帳號或密碼錯誤」；停用 401「帳號已停用」 |
| GET | `/auth/me` | 全部 | 目前登入者資訊 |
| GET | `/categories` | 全部 | 啟用中的分類 `[{id, name}]` |
| GET | `/assignees` | 全部 | 啟用中的處理者 `[{id, display_name, open_ticket_count}]`；`open_ticket_count` 只算 `assigned`、`in_progress` 且未刪除的工單 |

### 6.2 回報者／處理者

| 方法 | 路徑 | 角色 | 說明 |
|---|---|---|---|
| POST | `/tickets` | reporter | `multipart/form-data`：`title`、`description`、`priority`、`category_id`、`assignee_id`（可省略）、`files[]` |
| GET | `/tickets/reported` | reporter | 自己建立的工單（分頁） |
| GET | `/tickets/assigned` | assignee | 指派給自己的工單（分頁，可用 `status` 篩選） |
| GET | `/tickets/:id` | 依第 3 節 | 詳情，含分類名稱、回報者、處理者、附件清單、留言、改派紀錄 |
| PATCH | `/tickets/:id` | reporter（自己的） | 依 5.3 |
| PATCH | `/tickets/:id/status` | assignee（自己的）；admin 只能做 `resolved → closed` | body `{status}`，依 5.1 |
| POST | `/tickets/:id/comments` | 依第 3 節 | body `{content}` |
| GET | `/tickets/:id/attachments/:attachmentId` | 依第 3 節 | 下載附件 |

（實作補充，階段 1）
- 清單回應格式：`{items, total, page, page_size}`；每個 item 含 `id`、`title`、`status`、`priority`、`category{id,name}`、`reporter{id,display_name}`、`assignee{id,display_name}|null`、`created_at`、`updated_at`，依 `updated_at` 新到舊排序。
- 詳情另含 `description`、`attachments[]`、`comments[]`（含 `author{id,display_name,role}`）、`reassign_logs[]`（含 `from_assignee`、`to_assignee`、`operated_by`）。
- 建單只能選啟用中的分類；編輯時保留原本（可能已停用）的分類也可以。
- 錯誤代碼：已關閉的工單被回報者編輯 → 400 `TICKET_CLOSED`；已有處理者時回報者改處理者 → 400 `ASSIGNEE_LOCKED`；分類不存在或停用 → 400 `INVALID_CATEGORY`；附件類型錯誤（副檔名、MIME、檔案內容任一不符）→ 400 `INVALID_FILE_TYPE`；附件數量或大小超過限制 → 400 `INVALID_UPLOAD`。
- 管理者呼叫 `PATCH /tickets/:id/status` 做 `resolved → closed` 以外的轉換 → 400 `INVALID_STATUS_TRANSITION`。
- 附件下載一律以 `Content-Disposition: attachment` 回傳，並加 `X-Content-Type-Options: nosniff`。

### 6.3 管理者（全部要 `requireRole('admin')`，T1.3）

| 方法 | 路徑 | 對應 | 說明 |
|---|---|---|---|
| GET | `/admin/tickets` | T1.1 | 查詢參數：`status`、`unassigned=true`、`priority`、`category_id`、`assignee_id`、`q`（標題或描述關鍵字）、`page`（預設 1）、`page_size`（預設 20，最多 100）。回傳 `{items, total, page, page_size, unassigned_count}` |
| PATCH | `/admin/tickets/:id/assignee` | T2.1、T2.3 | 指派／改派，依 5.2 |
| PUT | `/admin/tickets/:id` | T3.1 | 全域編輯，依 5.3 |
| DELETE | `/admin/tickets/:id` | T4.1 | 軟刪除，依 5.4 |
| GET | `/admin/users` | T5.1 | 帳號列表（可用 `role`、`is_active` 篩選） |
| POST | `/admin/users` | T5.1 | 新增帳號 |
| PATCH | `/admin/users/:id` | T5.1、T5.3 | 改 `display_name`、`role`、`is_active`、`password` |
| GET | `/admin/categories` | T6.1 | 全部分類（含停用的） |
| POST | `/admin/categories` | T6.1 | 新增 |
| PATCH | `/admin/categories/:id` | T6.1 | 改名（`is_active` 也可改） |
| GET | `/admin/dashboard` | US7（階段 5） | 儀表板統計，見下方實作補充 |
| GET | `/admin/tickets/deleted` | US8（階段 5） | 已刪除工單列表（`page`、`page_size`） |
| POST | `/admin/tickets/:id/restore` | US8（階段 5） | 還原軟刪除的工單 |

**關鍵字搜尋**：用 `LIKE ?`，參數值要先把 `%`、`_`、`\` 跳脫，再前後加 `%`。不可以把使用者輸入直接拼進 SQL。

（實作補充，階段 2）
- `GET /admin/tickets`：`unassigned=true` 優先於 `status`；`unassigned_count` 是全部未刪除的未指派工單數，不受其他篩選影響。`items` 的欄位和 6.2 的清單相同。查詢參數不合法（例如 `status=done`、`page_size=101`）回 400。
- `PATCH /admin/tickets/:id/assignee` 回傳 `{ "result": "assigned" | "reassigned", "ticket": <工單詳情> }`。第一次指派時忽略 `reason`。
- `PUT /admin/tickets/:id`：body 必須包含 `title`、`description`、`priority`、`category_id`、`status` 五個欄位（PUT 是整筆取代）。body 帶 `assignee_id` 回 400 `USE_ASSIGN_API`（處理者只能用指派／改派 API 改，才會留下改派紀錄）。`status` 必須符合「`unassigned` ⇔ 沒有處理者」，否則回 400 `INVALID_STATUS_TRANSITION`。分類可選停用的分類（管理者修正用）。回傳更新後的工單詳情。
- `DELETE /admin/tickets/:id` 成功回 **204**（沒有 body）；已刪除或不存在回 404。
- `POST /admin/users` 回 201 和新帳號（不含 `password_hash`）。`username` 重複的判斷不分大小寫（資料表 collation `utf8mb4_0900_ai_ci`）。`PATCH /admin/users/:id` 只接受 `display_name`、`role`、`is_active`、`password`，其他欄位回 400。
- 5.5 的補充規則（停用自己、改自己的角色、停用或降級最後一位啟用中的 admin）一律回 400 `LAST_ADMIN_REQUIRED`「至少需保留一位管理者」。
- （新增規則）處理者還有未結工單（`assigned`、`in_progress`）時不能改成其他角色，回 400 `ASSIGNEE_HAS_OPEN_TICKETS`「這位處理者還有未結的工單，請先改派後再變更角色」。原因：否則工單的處理者會變成非處理者，違反 5.2 第 3 點。停用帳號不受此限制，停用後管理者可以把工單改派出去。
- `POST /admin/categories` 回 201；`PATCH /admin/categories/:id` 只接受 `name`、`is_active`。分類名稱 1–50 字。

（實作補充，階段 5：選做項目）
- `GET /admin/dashboard` 回傳 `{ total, open, by_status, open_by_priority, by_category, workload, recent_reassigns, deleted_count }`。只算未刪除的工單（`notDeleted()`）。`open` = 未指派＋已指派＋處理中。`by_status` 五種狀態都會出現（沒有就是 0）；`open_by_priority` 只算未結工單；`by_category` 每個分類（含停用）的 `total`、`open`；`workload` 每位處理者（含停用）的 `assigned`、`in_progress`、`resolved`、`open`；`recent_reassigns` 最近 5 筆改派紀錄（工單已刪除的不列）；`deleted_count` 已刪除工單數。
- `GET /admin/tickets/deleted` 回傳 `{items, total, page, page_size}`，依刪除時間新到舊；每筆有 `deleted_at` 和 `deleted_by`（刪除者顯示名稱）。這是唯一讀取已刪除資料的清單，條件由 `db.js` 的 `isDeleted()` 產生（和 `notDeleted()` 放在同一處）。
- `POST /admin/tickets/:id/restore` 把 `deleted_at`、`deleted_by` 設回 NULL，狀態、處理者、留言、附件都不變；回 200 和工單詳情。工單不存在或沒有被刪除回 404。
- 分類停用／啟用沿用 `PATCH /admin/categories/:id` 的 `is_active`，不新增 API；停用的分類不會出現在建單下拉選單，用它建單回 400，舊工單照常顯示分類名稱。

### 6.4 錯誤格式與狀態碼

```json
{ "error": { "code": "REASSIGN_REASON_REQUIRED", "message": "請填寫改派原因", "fields": { "reason": "請填寫改派原因" } } }
```

| 狀態碼 | 時機 | 訊息範例 |
|---|---|---|
| 400 | 輸入驗證失敗、狀態轉換不合法 | 標題不能空白、請填寫改派原因 |
| 401 | 沒登入、token 無效或過期、帳號停用 | 請先登入、帳號已停用 |
| 403 | 已登入但角色不符，或不是自己的工單 | 權限不足 |
| 404 | 資源不存在或已刪除 | 找不到這張工單 |
| 409 | 帳號名稱或分類名稱重複 | 帳號已存在、名稱已存在 |
| 500 | 未預期錯誤 | 系統發生錯誤（不可回傳 stack trace） |

（補充規則）後端遇到 403 時要寫一行 log，內容包含時間、使用者 id、HTTP 方法與路徑（OWASP A01 建議記錄存取控制失敗）。

---

## 7. 前端頁面

| 路徑 | 角色 | 內容 |
|---|---|---|
| `/login` | 公開 | 帳號、密碼；顯示後端錯誤訊息 |
| `/` | 全部 | 依角色導向：reporter → `/tickets/reported`，assignee → `/tickets/assigned`，admin → `/admin/dashboard`（階段 5 起；原本是 `/admin/tickets`） |
| `/tickets/new` | reporter | 建單表單：標題、描述、緊急程度、分類（從 API 讀）、處理者（可不選）、附件 |
| `/tickets/reported` | reporter | 我建立的工單：編號、標題、狀態、處理者、更新時間 |
| `/tickets/assigned` | assignee | 指派給我的工單；可依狀態篩選 |
| `/tickets/:id` | 依權限 | 詳情、附件下載、留言區、**改派紀錄區塊**（時間、原處理者 → 新處理者、原因、操作者，T2.3）；處理者看到狀態按鈕（開始處理／完成修復／關閉） |
| `/tickets/:id/edit` | reporter（自己的） | 編輯表單，和建單共用元件 |
| `/admin/tickets` | admin | 工單列表（T1.2）：篩選列、「未指派」快速篩選按鈕和數量、分頁；每列有「指派／改派」「編輯」「刪除」 |
| （對話框） | admin | 指派／改派（T2.2）：處理者下拉選單（顯示「小明（3）」這種未結工單數）；已有處理者時多出必填的「改派原因」欄位 |
| `/admin/tickets/:id/edit` | admin | 全域編輯（T3.2），沿用建單表單元件並帶入原值，多一個狀態欄位 |
| `/admin/users` | admin | 帳號列表、新增帳號表單、角色下拉選單、停用／啟用按鈕（T5.2） |
| `/admin/categories` | admin | 分類列表、新增、改名（T6.2）；停用／啟用按鈕（階段 5） |
| `/admin/dashboard` | admin | 儀表板（階段 5，US7）：各狀態件數卡片（點了進到篩選好的工單管理）、處理者負載、未結工單優先度、分類統計、最近改派 |
| `/admin/tickets/deleted` | admin | 已刪除工單（階段 5，US8）：列表、刪除者、刪除時間、「還原」按鈕（跳確認視窗） |

- 導覽列依角色顯示選單，非 admin 看不到「管理」選單。
- 路由守衛：非 admin 進 `/admin/*` 時顯示「權限不足」並導回首頁（AC1.2）。
- API 包裝層：收到 401 就清 token、導回 `/login` 並顯示原因；收到 403 就顯示「權限不足」。
- 刪除按鈕要跳確認視窗（T4.2）。可以用自製 modal，不要用瀏覽器原生 `confirm()`，方便測試。
- （階段 5）介面改為深色主題，顏色集中在 `client/src/index.css` 的 CSS 變數；狀態顏色在徽章、儀表板卡片、長條圖之間一致。

---

## 8. 種子資料（`npm run db:reset`）

只供開發與 Demo 用，README 要註明正式環境必須改密碼。

| username | display_name | role | 密碼 |
|---|---|---|---|
| `admin` | 系統管理者 | admin | `Admin1234` |
| `ming` | 小明 | assignee | `Pass1234` |
| `hua` | 小華 | assignee | `Pass1234` |
| `mei` | 小美 | reporter | `Pass1234` |
| `jie` | 小傑 | reporter | `Pass1234` |

- 分類：硬體問題、軟體問題、帳號問題（**不要**預先建立「網路問題」，AC6.1 要用它來測新增）
- 工單：**10 張**，其中 **3 張未指派**（對應 AC1.1），其餘分散在各狀態、各緊急程度、各分類；至少一張有改派紀錄、兩則留言。

---

## 9. 安全要求（檢查清單）

- [x] 所有 `/api/admin/*` 都經過 `requireRole('admin')`；工單相關 API 都檢查「是不是自己的工單」。（測試：SEC-1、AC1.2、X-3）
- [x] 所有 SQL 都是參數化查詢。（動態 SQL 片段只來自程式內的白名單欄位；測試：X-5）
- [x] 密碼用 bcrypt（cost 12）儲存，API 回應不含 `password_hash`。（測試：SEC-2、SEC-3、AC5.1）
- [x] `JWT_SECRET` 從環境變數讀取，`.env` 不進 git。（測試：SEC-4；`.gitignore` 排除 `.env`）
- [x] CORS 只允許 `CLIENT_ORIGIN`。（測試：SEC-5）
- [x] 上傳檔案檢查大小、數量、類型；用隨機檔名存放；下載要做權限檢查。（測試：SEC-6 與 tickets.test.js 的附件測試）
- [x] 錯誤回應不洩漏 stack trace 或 SQL。（測試：SEC-7、X-D3-3）

---

## 10. 實作階段（含作業一任務編號）

每個階段完成後 commit，訊息格式：`[階段N] 摘要 (T1.1, T1.3)`。

### 階段 0：共用基礎
- 專案骨架、`docker-compose.yml`、`.env.example`、`schema.sql`、seed、`db:reset`
- 登入 API、JWT、auth middleware（每次請求檢查 `is_active`，對應 T5.3）、`requireRole`（T1.3）、錯誤處理 middleware
- 前端：登入頁、API 包裝層、依角色的導覽列與路由守衛（T1.3）
- 測試環境：測試資料庫、每個測試檔前重建資料的 helper
- **完成條件**：五個種子帳號都能登入並導到對應首頁；AC1.2 的 API 測試通過

### 階段 1：回報者與處理者（組員範圍；已有組員程式就改成對接）
- 建單（含附件、可選處理者）、我建立的工單、工單詳情、編輯自己的工單
- 指派給我的工單、狀態更新、留言
- 建單頁的分類從 API 讀取（T6.3 的回報者端）
- **完成條件**：可以走完「建單 → 指派 → 處理中 → 已解決 → 已關閉」一輪

### 階段 2：管理者功能（徐家德負責範圍）

| 故事 | 任務 | 內容 |
|---|---|---|
| US1 | T1.1 | `GET /admin/tickets`（篩選、分頁、`unassigned_count`） |
| | T1.2 | `/admin/tickets` 列表頁與篩選按鈕 |
| | T1.3 | 管理頁權限檢查（階段 0 已完成 middleware，這裡要確認所有 admin 路由都有套用） |
| US2 | T2.1 | 指派／改派 API（5.2） |
| | T2.2 | 處理者下拉選單對話框 |
| | T2.3 | 改派原因必填、`reassign_logs`、詳情頁顯示改派紀錄 |
| | T2.4 | 測試：指派後處理者清單出現該工單 |
| US3 | T3.1 | 全域編輯 API 與驗證 |
| | T3.2 | 管理者編輯頁 |
| US4 | T4.1 | 軟刪除 API |
| | T4.2 | 刪除按鈕與確認視窗 |
| | T4.3 | 確認三種角色的清單都排除已刪除工單 |
| US5 | T5.1 | 帳號 API（bcrypt） |
| | T5.2 | 帳號管理頁 |
| | T5.3 | 停用帳號無法登入、已登入者下次請求被擋 |
| US6 | T6.1 | 分類 API |
| | T6.2 | 分類管理頁 |
| | T6.3 | 建單頁讀取分類清單（與階段 1 對接確認） |

建議順序：US1 → US2 → US5 → US6 → US3 → US4。

### 階段 3：整合與 Demo 準備
- 第 11 節全部自動化測試通過
- 產生 `docs/manual-test.md`，逐條列出需要手動操作的驗收步驟
- `README.md`：安裝、啟動、種子帳號、跑測試的方法
- 用種子資料實際走一遍第 11 節的每條驗收條件

### 階段 5：選做項目、自動化測試補強、深色介面
依課程講義（Ch3 敏捷、Ch8 測試、自動化測試講義）補強，範圍維持「講得清楚」：
- 選做功能：管理者儀表板（US7）、已刪除工單檢視與還原（US8）、分類停用／啟用畫面（AC6.4）
- 測試金字塔：單元測試（`unit.test.js`，參數化）、整合測試（既有 API 測試＋ D4 狀態機參數化表格）、端對端測試（`e2e/`，Playwright）
- 測試報告與覆蓋率：`npm run test:report`
- 持續整合：`.github/workflows/ci.yml`，每次 push／PR 自動跑全部測試
- 介面：深色主題
- 文件：`docs/course-mapping.md`（課程章節對照）、`docs/demo-script.md`（Demo 腳本）

---

## 11. 驗收條件與測試對應

AC 編號沿用作業一。「API」表示用 Vitest + supertest 寫自動化測試；「手動」表示寫進 `docs/manual-test.md`。測試名稱要以 AC 編號開頭，例如 `it('AC2.2 改派後處理者變更並記錄原因', ...)`。

| AC | 對應任務 | 輸入 | 預期結果 | 測試方式 |
|---|---|---|---|---|
| AC1.1 | T1.1、T1.2 | 種子資料 10 張工單，其中 3 張未指派；以 admin 查詢 `unassigned=true` | 只回傳那 3 張，`unassigned_count` = 3；頁面「未指派」按鈕顯示 3 | API ＋ 手動 |
| AC1.2 | T1.3 | 以 reporter 身分呼叫 `GET /api/admin/tickets`；在網址列輸入 `/admin/tickets` | API 回 403「權限不足」；頁面顯示「權限不足」且無法進入 | API ＋ 手動 |
| AC2.1 | T2.1、T2.2、T2.4 | admin 把一張未指派工單指派給小明 | 工單狀態變 `assigned`；以小明呼叫 `GET /tickets/assigned` 會出現這張工單；不寫 `reassign_logs` | API |
| AC2.2 | T2.3 | 把這張工單從小明改派給小華，原因「請假」 | 處理者變小華、狀態不變；`reassign_logs` 多一筆（小明 → 小華、請假、admin）；詳情頁顯示原因「請假」 | API ＋ 手動 |
| AC3.1 | T3.1、T3.2 | admin 把工單緊急程度從「低」改成「高」 | 回 200；重新查詢顯示 `high`／「高」 | API ＋ 手動 |
| AC3.2 | T3.1 | admin 把標題改成空白（含只有空白字元）並送出 | 回 400「標題不能空白」；資料庫中工單內容完全沒變 | API |
| AC4.1 | T4.2 | 按刪除，在確認視窗按「取消」 | 沒有呼叫 DELETE API；工單仍在清單上 | 手動 |
| AC4.2 | T4.1、T4.3 | admin 刪除一張已指派的工單 | admin、回報者、處理者的清單都看不到；三者查詳情都回 404；資料庫中該筆仍存在且 `deleted_at` 有值 | API |
| AC5.1 | T5.1、T5.2 | admin 新增帳號 `test01`，角色處理者 | 可以登入，`/auth/me` 的角色是 assignee；呼叫 admin API 回 403；資料庫 `password_hash` 以 `$2b$` 開頭，不是明碼 | API |
| AC5.2 | T5.3 | 把 `test01` 停用 | 登入回 401「帳號已停用」；停用前取得的 token 在下一次請求回 401 | API |
| AC6.1 | T6.1、T6.3 | admin 新增分類「網路問題」（種子資料沒有這個分類） | `GET /api/categories` 有這筆；以回報者開建單頁，下拉選單出現「網路問題」 | API ＋ 手動 |
| AC6.2 | T6.2 | 接續 AC6.1：回報者建一張分類為「網路問題」的工單，admin 再把分類改名為「網路連線」 | 這張舊工單的詳情顯示「網路連線」 | API ＋ 手動 |
| AC6.4 | 階段 5 | admin 停用「帳號問題」 | 建單下拉看不到、用它建單回 400；舊工單照常顯示；重新啟用後恢復 | API ＋ E2E |
| AC7.1 | 階段 5 | 種子資料，admin 開儀表板 | 未結 7、全部 10；各狀態 3／2／2／1／2；未結優先度 高 3、中 2、低 2 | API ＋ E2E |
| AC7.2 | 階段 5 | 同上 | 小明、小華各 2 張未結；軟體問題 4 張中 3 張未結 | API |
| AC7.3 | 階段 5 | 同上 | 最近改派顯示「小明 → 小華：小明本週請假」 | API |
| AC7.4 | 階段 5 | 刪除一張工單 | 統計不含它；`deleted_count` +1 | API |
| AC7.5 | 階段 5 | reporter／assignee 呼叫儀表板 API；未登入 | 403；401 | API |
| AC8.1 | 階段 5 | admin 刪除「印表機一直卡紙」 | 出現在已刪除清單，刪除者「系統管理者」；一般清單看不到 | API ＋ E2E |
| AC8.2 | 階段 5 | 還原它 | 狀態、處理者不變；處理者又看得到 | API ＋ E2E |
| AC8.3 | 階段 5 | 還原沒被刪除或不存在的工單 | 404 | API |
| AC8.4 | 階段 5 | reporter／assignee 呼叫已刪除清單或還原 | 403 | API |

**依設計圖補充的測試**（D3 循序圖的三條分支，和 5.x 的補充規則）：

| 編號 | 輸入 | 預期結果 |
|---|---|---|
| X-D3-1 | 以 assignee 身分呼叫改派 API | 403，工單不變 |
| X-D3-2 | 改派時 `reason` 空白或只有空白字元 | 400「請填寫改派原因」，工單與 `reassign_logs` 都不變 |
| X-D3-3 | 改派時讓 `reassign_logs` 寫入失敗（測試中用 mock 讓第二個 SQL 拋錯） | 回 500，`assignee_id` 沒有被改（交易已 rollback） |
| X-1 | 指派給 reporter 或已停用的帳號 | 400 `INVALID_ASSIGNEE` |
| X-2 | assignee 嘗試把 `assigned` 直接改成 `closed` | 400 `INVALID_STATUS_TRANSITION` |
| X-3 | 回報者查看別人的工單詳情 | 403 |
| X-4 | 唯一的 admin 停用自己 | 400「至少需保留一位管理者」 |
| X-5 | `q` 參數傳入 `' OR 1=1 --` 和 `%` | 不會回傳全部資料，也不會出現 SQL 錯誤 |
| X-6 | 新增重複的 username、重複的分類名稱 | 409 |
| X-D4-1～3 | （階段 5）D4 狀態圖的參數化表格：處理者、管理者對每一組（原狀態, 新狀態）各試一次；回報者對每個狀態試一次 | 只有 D4 畫出的箭頭回 200，其餘 400（回報者 403），資料庫狀態不變 |
| UNIT-1～5 | （階段 5）純函式單元測試（參數化）：`escapeLike`、`notDeleted`／`isDeleted`、`countsByKey`、`parseRouteId`（含例外） | 輸出符合表格 |
| E2E-1～4 | （階段 5）Playwright：三種角色走完一張工單的生命週期；儀表板連結；刪除與還原；停用分類與權限 | 畫面顯示正確 |

---

## 12. 需求與設計追溯（作業二）

UML 原始檔與圖片在 `docs/uml/`，實作必須和圖一致；如果實作時發現圖有問題，先回報，不要自行改流程。

| 設計 | 圖種 | 內容 | 對應任務 | 對應本文件 |
|---|---|---|---|---|
| D1 | 使用案例圖 | 管理者功能；改派 include 填寫原因、刪除 include 確認、四個功能 include 檢查管理者權限 | T1.1、T1.3、T2.1、T2.3、T4.1、T4.2 | 3、5.2、5.4 |
| D2 | 活動圖 | 指派／改派流程（管理者／系統／處理者三條泳道） | T2.1、T2.2、T2.3 | 5.2、7 |
| D3 | 循序圖 | 改派時前端 → 後端 → 資料庫的訊息，含 403／400／200 三條分支 | T1.3、T2.1、T2.3 | 5.2、6.3、11 |
| D4 | 狀態圖 | 工單狀態與刪除 | T2.1、T4.1、T4.2 | 5.1、5.4 |

---

## 13. 不做的事／選做

**不做**：Email 或推播通知、SLA 計時、一人多角色、多語系、雲端部署、檔案掃毒。（上線方式改為「本機＋Cloudflare Tunnel」，見第 15 節；仍不使用雲端主機。）

**選做（必做項目全部完成後才考慮，做之前先問）**：
- ~~管理者「已刪除工單」檢視與還原~~（階段 5 完成，US8）
- 停用處理者時，把他手上的未結工單改回未指派（不做：停用後由管理者改派，比自動改回未指派更能留下紀錄）
- ~~分類停用／啟用的畫面（資料表已預留 `is_active`）~~（階段 5 完成，AC6.4）
- 工單修改紀錄（誰在什麼時候改了哪個欄位）（不做：要新增資料表，Demo 時間內講不清楚）
- ~~前端 E2E 自動化測試（Playwright），取代部分手動驗收~~（階段 5 完成，E2E-1～4）
- （新增）~~管理者儀表板~~（階段 5 完成，US7）

---

## 14. 完成定義

- `docker compose up -d && npm run db:reset` 之後，前後端都能用 `npm run dev` 啟動
- 第 11 節所有標「API」的測試都通過
- `docs/manual-test.md` 每一條都實際操作過並打勾
- 第 9 節安全檢查清單全部打勾
- `README.md` 寫好安裝與啟動步驟

---

## 15. 上線（本機＋Cloudflare Tunnel）

（實作補充，2026-12-14 決定）網站在開發者這台電腦上執行，透過 Cloudflare 的 quick tunnel 取得公開的 `https://xxx.trycloudflare.com` 網址。不需要雲端主機或 Cloudflare 帳號；代價是這台電腦要開著、網址每次啟動都會不同。

- **和開發環境分開**：上線版讀 `server/.env.live`（不進 git，範本是 `server/.env.live.example`），使用 `ticket_system_live` 資料庫、`server/uploads-live/` 附件資料夾、埠號 3100、另一組 `JWT_SECRET`。開發用的 `npm run db:reset` 不會動到上線資料。
- **資料**：`npm run live:init`（server）建立第 8 節的示範資料，但五個帳號都改成隨機產生的 20 字元密碼，寫在 `server/live-credentials.txt`（不進 git），不顯示在畫面上。資料庫名稱不是 `_live` 結尾、或上線資料庫已經有使用者時拒絕執行（要重來須加 `--force`，會清空上線資料）。
- **單一埠號**：`SERVE_CLIENT=true` 時，Express 在 `/api` 之外提供建置好的前端（`client/dist`）；`/api` 底下不存在的路徑仍回 404 JSON，其他 GET 路徑回 `index.html`（前端路由）。
- **只接受本機連線**：`HOST=127.0.0.1`，網路上的其他電腦無法直接連到 3100，只能經過 tunnel（HTTPS）。
- **安全標頭**（上線模式的所有回應）：`Content-Security-Policy`（只允許同源的 script／style／連線，`frame-ancestors 'none'`）、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`。
- **啟動／停止**：`powershell -ExecutionPolicy Bypass -File scripts\live.ps1` 依序啟動 MySQL、建置前端、啟動伺服器、建立 tunnel，並顯示網址（也寫在 `.live/url.txt`）。視窗開著網站就在線上，按 Ctrl+C 或關閉視窗就下線。紀錄檔在 `.live/`。
- **測試**：`tests/live.test.js`（LIVE-1～LIVE-5）。
