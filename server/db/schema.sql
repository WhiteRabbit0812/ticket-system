-- 輕型工單系統 schema（SPEC 第 4 節）。MySQL 8, utf8mb4.
-- `npm run db:reset` drops all tables first, then runs this file, then seeds.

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
