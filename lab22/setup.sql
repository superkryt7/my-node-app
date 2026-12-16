-- Создание базы данных и пользователя student для ЛР22.
-- Выполнить от имени администратора MySQL/MariaDB:
--   mysql -u root -p < lab22/setup.sql
-- Пароль должен совпадать со значением DB_PASSWORD в файле .env.

CREATE DATABASE IF NOT EXISTS lab22_478
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'student'@'localhost' IDENTIFIED BY 'student_password';
CREATE USER IF NOT EXISTS 'student'@'127.0.0.1' IDENTIFIED BY 'student_password';

GRANT ALL PRIVILEGES ON lab22_478.* TO 'student'@'localhost';
GRANT ALL PRIVILEGES ON lab22_478.* TO 'student'@'127.0.0.1';
FLUSH PRIVILEGES;
