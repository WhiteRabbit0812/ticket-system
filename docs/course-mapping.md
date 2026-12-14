# 課程章節對照：這個專案怎麼用到每一章

本文件把「軟體工程」課程（Ch1～Ch8 與自動化測試講義）的觀念，對應到輕型工單系統實際做的東西，Demo 或報告時可以照著講。每一列都指向專案裡看得到的檔案或指令。

| 章節 | 課程重點 | 在本專案的對應 |
|---|---|---|
| Ch1 導論 | 好軟體的特性：可維護、可靠與安全、效率、可接受性 | 見下方第 1 節 |
| Ch2 軟體流程 | 規格 → 設計 → 實作 → 驗證 → 演進；漸增式開發 | 階段 0～5，每階段一個 PR（第 2 節） |
| Ch3 敏捷開發 | 使用者故事、測試先行、持續整合、重構、小版本 | US1～US8、驗收條件、GitHub Actions（第 3 節） |
| Ch4 需求工程 | 功能／非功能需求、利害關係人、需求驗證、需求變更 | `SPEC.md` 第 3、5、9、11、13 節（第 4 節） |
| Ch5 系統建模 | 情境、互動、結構、行為模型；UML | D1～D4 與本文件的情境圖、資料模型圖（第 5 節） |
| Ch6 架構設計 | 架構觀點、分層架構、主從式架構 | 前後端分離＋後端分層（第 6 節） |
| Ch7 設計與實作 | 設計模式、重用、組態管理、主機／目標開發 | Middleware 鏈、Facade、Git 分支與 PR（第 7 節） |
| Ch8 軟體測試 | 開發測試（單元／元件／系統）、發佈測試、使用者測試 | 測試金字塔共 192 個自動化測試＋手動驗收（第 8 節） |
| 自動化測試講義 | pytest：assert、參數化、例外測試、fixture、HTML 報告；CI/CD；回歸測試 | Vitest＋Playwright 一一對應（第 9 節） |

---

## 1. Ch1 導論：好軟體的四個特性

| 特性 | 本專案的做法 | 證據 |
|---|---|---|
| 可維護性（Maintainability） | 後端分層（routes → services → db）；「排除已刪除」條件只在 `db.js` 的 `notDeleted()`／`isDeleted()` 產生 | `server/src/db.js`、95% 程式碼覆蓋率 |
| 可靠與安全（Dependability & security） | 權限每次請求都在後端檢查、停用帳號立即失效、bcrypt 雜湊密碼、參數化查詢、改派用交易 | `server/tests/security.test.js`（SEC-1～7）、`reassign-rollback.test.js` |
| 效率（Efficiency） | 實測上線時三個程式共約 140 MB 記憶體、待機 CPU 約 0% | 第 15 節上線說明 |
| 可接受性（Acceptability） | 介面全繁體中文、依角色顯示選單、深色主題、自製確認視窗 | `client/src/index.css`、`docs/manual-test.md` |

**倫理（Software engineering ethics）**：保密 —— 密碼只存雜湊、API 永遠不回傳 `password_hash`；上線用的 `.env.live` 與帳密檔不進 Git。

## 2. Ch2 軟體流程：漸增式開發

本專案用**漸增式開發（Incremental development）**，每個增量都可以展示、可以測：

```mermaid
flowchart LR
  S0[階段 0<br/>共用基礎<br/>登入、權限] --> S1[階段 1<br/>回報者／處理者<br/>建單、狀態流轉]
  S1 --> S2[階段 2<br/>管理者<br/>指派、改派、刪除]
  S2 --> S3[階段 3<br/>整合、安全測試<br/>手動驗收]
  S3 --> L[上線<br/>本機＋Tunnel]
  L --> S5[階段 5<br/>儀表板、還原<br/>E2E、CI、深色介面]
```

每個階段都走完四個流程活動：

| 流程活動 | 做法 |
|---|---|
| 規格（Specification） | `SPEC.md`：需求、API、畫面、驗收條件 |
| 設計（Design） | D1～D4 UML 圖、資料表設計（`server/db/schema.sql`） |
| 實作（Implementation） | 一階段一個分支、一個 PR |
| 驗證（Validation） | 每階段測試全過才 commit；階段 3 手動驗收 |
| 演進（Evolution） | 階段 5 依回饋新增功能；改了 API 就同步改 `SPEC.md` |

**因應變更（Coping with change）**：管理者首頁從「工單管理」改成「儀表板」時，同時更新 `SPEC.md` 第 7 節並註明原本的行為。

## 3. Ch3 敏捷開發

| 敏捷／XP 實務 | 本專案 |
|---|---|
| 使用者故事（User stories） | US1～US8（例如「管理者想看到每個處理者手上有幾張工單，才知道要派給誰」→ US7 儀表板） |
| 漸增式規劃（Incremental planning） | `SPEC.md` 第 10 節的階段順序，一次只做一個階段 |
| 小版本發佈（Small releases） | 每個階段一個 PR，合併後就能展示 |
| 測試先行（Test-first） | 驗收條件先寫在 `SPEC.md`，測試名稱以 AC 編號開頭（`AC7.1 ...`） |
| 持續整合（Continuous integration） | `.github/workflows/ci.yml`：每次 push／PR 自動跑單元、整合、E2E 測試 |
| 重構（Refactoring） | 共用 `Modal`、`TicketForm`、`notDeleted()`；有完整測試保護所以敢重構 |
| 簡單設計（Simple design） | 不用 ORM、不加沒要求的功能；`SPEC.md` 第 13 節記錄不做的理由 |

## 4. Ch4 需求工程

- **利害關係人（Stakeholders）**：回報者（員工）、處理者（IT 人員）、管理者（主管）；另外是評分的老師。
- **功能需求**：`SPEC.md` 第 5 節商業規則（狀態機、指派與改派、刪除、帳號、分類）。
- **非功能需求**：`SPEC.md` 第 9 節安全要求（bcrypt、JWT、CORS、檔案類型限制、錯誤不洩漏 SQL）、第 2 節技術限制（指定框架）。
- **需求驗證（Validation）**：每條驗收條件都寫成「輸入 → 預期結果」，可以直接變成測試（第 11 節）。
- **需求變更（Requirements change）**：第 13 節「選做」清單逐項標記做了／不做與理由，變更有紀錄可追。

## 5. Ch5 系統建模

| 觀點 | 模型 | 位置 |
|---|---|---|
| 外部（情境） | 情境圖 | 下方 5.1 |
| 互動 | D1 使用案例圖、D3 循序圖（改派的 403／400／200 三條分支） | `docs/uml/D1_usecase.png`、`D3_sequence.png` |
| 結構 | 資料模型（類別圖） | 下方 5.2 |
| 行為 | D2 活動圖（指派流程）、D4 狀態圖（工單狀態） | `docs/uml/D2_activity.png`、`D4_state.png` |

D4 狀態圖直接變成測試：`server/tests/state-machine.test.js` 把「每個狀態 × 每個目標狀態」都試一次，只有圖上畫的箭頭可以成功（X-D4-1～3，共 45 個案例）。

### 5.1 情境模型

```mermaid
flowchart LR
  R((回報者)) & A((處理者)) & M((管理者)) -->|瀏覽器 HTTPS| CF[Cloudflare Tunnel]
  CF -->|127.0.0.1:3100| SYS[輕型工單系統<br/>Express＋React]
  SYS --> DB[(MySQL 8)]
  SYS --> FS[[附件資料夾]]
```

### 5.2 結構模型（資料表）

```mermaid
classDiagram
  class users { id; username; display_name; role; is_active; password_hash }
  class categories { id; name; is_active }
  class tickets { id; title; description; priority; status; deleted_at; deleted_by }
  class ticket_comments { id; content; created_at }
  class ticket_attachments { id; original_name; stored_name; size_bytes }
  class reassign_logs { id; reason; created_at }
  users "1" --> "*" tickets : 回報
  users "1" --> "*" tickets : 處理
  categories "1" --> "*" tickets
  tickets "1" --> "*" ticket_comments
  tickets "1" --> "*" ticket_attachments
  tickets "1" --> "*" reassign_logs
```

### 5.3 D4 的擴充（階段 5）

原本的 D4 只畫到「已刪除」。階段 5 加入還原，刪除和還原都不改變工單原本的狀態：

```mermaid
stateDiagram-v2
  有效工單 --> 已刪除 : 管理者刪除［確認］
  已刪除 --> 有效工單 : 管理者還原［確認］（狀態、處理者不變）
```

## 6. Ch6 架構設計

**架構樣式**：主從式（Client-server）＋後端**分層架構（Layered architecture）**。

```mermaid
flowchart TB
  subgraph Client[前端 React（client/）]
    P[頁面 pages/] --> C[共用元件 components/]
    P --> API[api/client.js<br/>統一處理 401／403]
  end
  subgraph Server[後端 Express（server/src/）]
    MW[middleware：authenticate → requireRole] --> RT[routes：驗證輸入 zod]
    RT --> SV[services：商業規則、交易]
    SV --> DBL[db.js：參數化查詢、notDeleted()]
  end
  API -->|JSON over HTTP| MW
  DBL --> MY[(MySQL)]
```

| 架構決策 | 理由（對應課程的系統特性） |
|---|---|
| 權限只在後端檢查，前端守衛只是方便 | 安全性：前端可以被繞過 |
| 每次請求都從資料庫讀使用者 | 安全性：停用帳號立即失效 |
| 改派在同一個交易裡更新工單並寫紀錄 | 可靠性：不會只改一半（X-D3-3 用 mock 驗證 rollback） |
| 「排除已刪除」條件集中在一個函式 | 可維護性：不會有查詢漏掉 |
| 上線只聽 127.0.0.1，外部只能經過 Tunnel | 安全性：區網連不到 |

**4+1 觀點**：邏輯觀點＝上圖分層；處理程序觀點＝D3 循序圖；開發觀點＝`client/`、`server/`、`e2e/` 資料夾；實體觀點＝5.1 情境圖（本機＋Tunnel）。

## 7. Ch7 設計與實作

| 主題 | 本專案 |
|---|---|
| 設計模式 | **Chain of Responsibility**：Express middleware `authenticate → requireRole('admin') → route`；**Facade**：`client/src/api/client.js` 包住 fetch、token、錯誤處理；**Observer**：React Context（登入狀態、提示訊息） |
| 重用（Reuse） | 開源套件：Express、React、mysql2、zod、bcrypt、Vitest、Playwright（大多為 MIT 授權）；不重造輪子 |
| 組態管理（Configuration management） | Git：一階段一個分支和 PR、commit 訊息 `[階段N] 摘要 (任務編號)`；機密設定（`.env`）不進版控，只提供 `.env.example` |
| 主機／目標開發（Host-target） | 開發：Vite 5173＋Express 3000；目標：單一 3100 埠＋Cloudflare Tunnel；E2E：3200 埠＋測試資料庫 |

## 8. Ch8 軟體測試

### 8.1 測試金字塔

```mermaid
flowchart TB
  E2E["系統測試 E2E（Playwright）<br/>4 個情境，真的開瀏覽器"]
  INT["元件／整合測試（Vitest＋supertest）<br/>169 個：API、權限、交易、D4 狀態機"]
  UNIT["單元測試（Vitest）<br/>19 個：純函式"]
  E2E --- INT --- UNIT
```

| 課程的測試階段 | 本專案 | 指令 |
|---|---|---|
| 開發測試：單元測試 | `server/tests/unit.test.js`（UNIT-1～5） | `cd server && npm test` |
| 開發測試：元件測試（介面測試） | 各 API 的請求／回應、錯誤碼（`admin.test.js`、`tickets.test.js`…） | 同上 |
| 開發測試：系統測試 | `e2e/tests/*.spec.js`：三種角色一起走完整流程 | `cd e2e && npm test` |
| 發佈測試：以需求為基礎 | 每條 AC 都有同名測試（`AC1.1`～`AC8.4`） | 同上 |
| 發佈測試：情境測試 | E2E-1：建單 → 指派 → 處理 → 關閉 | 同上 |
| 發佈測試：效能 | 上線後實測資源用量（約 140 MB） | — |
| 使用者測試：驗收測試 | `docs/manual-test.md`（M1～M11，逐條勾選） | 手動 |
| 檢查（Inspection） | 每個 PR 合併前檢視差異 | GitHub PR |

**等價分割與邊界值**：標題 100 字（101 字回 400）、`page_size` 100（101 回 400）、附件 5 MB 與 5 個上限、只有空白字元的標題。

**覆蓋率**：`npm run test:report` → 敘述 95%、分支 84%、函式 97%、行 97.5%。

## 9. 自動化測試講義（pytest）對照

講義用 Python 的 pytest；本專案是 JavaScript，用 Vitest，觀念一一對應：

| pytest（講義） | Vitest（本專案） | 例子 |
|---|---|---|
| `assert add(2, 3) == 5` | `expect(x).toBe(5)` | 所有測試 |
| `@pytest.mark.parametrize` | `it.each([...])` | `unit.test.js`、`state-machine.test.js` |
| `pytest.raises(ValueError)` | `expect(() => f()).toThrow(...)` | UNIT-5：不合法編號丟出 404 |
| Fixtures | `beforeAll`、`tests/setup.js`（每個檔案前重建測試資料庫） | `tests/setup.js` |
| `pytest --html=report.html` | `npm run test:report`（HTML 報告＋覆蓋率） | `server/.vitest/`、`server/reports/coverage/` |
| 單元／整合／端對端測試 | `unit.test.js`／API 測試／`e2e/` | 第 8.1 節 |
| 回歸測試（Regression testing） | 每次修改都重跑全部 192 個測試；CI 自動跑 | GitHub Actions |
| CI/CD | `.github/workflows/ci.yml` | PR 頁面上的綠色勾勾 |
| 重構（Refactoring） | 有測試保護才重構，重構後測試仍全過 | 階段 2 的 `Modal`、階段 5 的 `isDeleted()` |
