# 輕型工單系統

課程期末專案：回報者／處理者／管理者三種角色的問題回報系統。需求見 [SPEC.md](SPEC.md)，設計圖見 [docs/uml](docs/uml)。

> 完整的安裝、測試與 Demo 說明會在階段 3 補齊。

## 需要的軟體

- Node.js 22 以上（開發使用 24 LTS）
- MySQL 8：以下二選一
  - Docker Desktop：`docker compose up -d`
  - 本機 MySQL（不用 Docker）：`powershell -ExecutionPolicy Bypass -File scripts\mysql-local.ps1 start`

## 快速開始

```powershell
# 1. 啟動 MySQL（二選一）
docker compose up -d
# 或
powershell -ExecutionPolicy Bypass -File scripts\mysql-local.ps1 start

# 2. 後端
cd server
copy .env.example .env   # 第一次：把 JWT_SECRET 改成隨機字串
npm install
npm run db:reset         # 建立資料表與種子資料
npm run dev              # http://localhost:3000

# 3. 前端（另開一個終端機）
cd client
npm install
npm run dev              # http://localhost:5173
```

## 測試

```powershell
cd server
npm test   # 使用 ticket_system_test 資料庫，每個測試檔開始前重建資料
```

## 種子帳號（只供開發與 Demo）

| 帳號 | 角色 | 密碼 |
|---|---|---|
| `admin` | 管理者 | `Admin1234` |
| `ming`、`hua` | 處理者 | `Pass1234` |
| `mei`、`jie` | 回報者 | `Pass1234` |

**正式環境必須更改所有密碼與 `JWT_SECRET`。**
