-- Runs once, on the first start of an empty MySQL volume.
-- The dev database (ticket_system) and user (ticket_app) come from docker-compose.yml;
-- this adds the test database used by `npm test`.
CREATE DATABASE IF NOT EXISTS ticket_system_test
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
GRANT ALL PRIVILEGES ON ticket_system_test.* TO 'ticket_app'@'%';
FLUSH PRIVILEGES;

-- Live site database (SPEC 15), kept apart from development data.
CREATE DATABASE IF NOT EXISTS ticket_system_live
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
GRANT ALL PRIVILEGES ON ticket_system_live.* TO 'ticket_app'@'%';
FLUSH PRIVILEGES;
