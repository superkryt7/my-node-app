-- 002_create_groups.sql
-- Справочник групп и базовый набор учебных групп.
CREATE TABLE IF NOT EXISTS groups (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(20) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_groups_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO groups (name) VALUES ('478'), ('479'), ('480'), ('481'), ('482');

-- DOWN
DROP TABLE IF EXISTS groups;
