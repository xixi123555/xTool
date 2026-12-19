-- 2026-12-19 xTool 用户系统切换到账号中心（Keycloak）的数据迁移。
--
-- 映射（Keycloak 用户已在账号中心创建）：
--   旧 users.id = 1  爸爸会摸鱼  -> ef49c2c3-5637-427b-870f-dc31ae8fe6d3（Keycloak 用户名 xixi）
--   旧 users.id = 7  放生了句句  -> dcb193f4-fbc1-4e6f-883d-bfc35f7c0864（Keycloak 用户名 honghong）
--
-- 结果：
--   1. users.id 存 Keycloak sub；删除 password 列与 username 唯一索引（本地只保留资料镜像）。
--   2. 所有业务表的用户外键一起改为 VARCHAR(64)，1/7 的记录改挂到对应 sub。
--   3. 除这两个账号之外的旧用户及其业务数据全部删除；只保留与这两个账号有关的记录。
--      xiangqi_matches 里与这两个账号对弈的旧访客对手只保留历史快照（名字/当时 id），
--      其 users 行与其他访客数据一样删除（该表本来就没有外键）。
--
-- 执行前：停 xTool-server 与 xTool-chat-server，并使用 mysqldump 做完整备份。
-- MariaDB 的 DDL 会隐式提交，所以这个脚本不能整体回滚，必须先在备份/副本上验证。
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1) 先拆掉指向 users(id) 的外键，否则引用列和被引用列不能改成字符串
ALTER TABLE app_keys DROP FOREIGN KEY app_keys_ibfk_1;
ALTER TABLE appsetting DROP FOREIGN KEY appsetting_ibfk_1;
ALTER TABLE bookkeeping_records DROP FOREIGN KEY bookkeeping_records_ibfk_1;
ALTER TABLE chat_messages DROP FOREIGN KEY chat_messages_ibfk_1;
ALTER TABLE mcp_keys DROP FOREIGN KEY mcp_keys_ibfk_1;
ALTER TABLE shortcuts DROP FOREIGN KEY shortcuts_ibfk_1;
ALTER TABLE todo_cards DROP FOREIGN KEY todo_cards_ibfk_1;

-- 2) users.id 变成 sub 字符串；本地凭据与旧唯一约束删掉
ALTER TABLE users MODIFY COLUMN id VARCHAR(64) NOT NULL COMMENT 'Keycloak sub';
ALTER TABLE users DROP INDEX username;
ALTER TABLE users DROP COLUMN password;

UPDATE users SET id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE id = '1';
UPDATE users SET id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE id = '7';
DELETE FROM users
WHERE id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');

-- 3) 业务表用户外键改成 VARCHAR(64)
ALTER TABLE app_keys MODIFY COLUMN user_id VARCHAR(64) NOT NULL;
ALTER TABLE appsetting MODIFY COLUMN user_id VARCHAR(64) NOT NULL;
ALTER TABLE bookkeeping_records MODIFY COLUMN user_id VARCHAR(64) NOT NULL COMMENT '创建者，支持多人共同维护';
ALTER TABLE chat_messages MODIFY COLUMN user_id VARCHAR(64) NOT NULL COMMENT '发送者';
ALTER TABLE mcp_keys MODIFY COLUMN user_id VARCHAR(64) NOT NULL;
ALTER TABLE shortcuts MODIFY COLUMN user_id VARCHAR(64) NOT NULL;
ALTER TABLE todo_cards MODIFY COLUMN user_id VARCHAR(64) NOT NULL;
ALTER TABLE chat_orchestrations MODIFY COLUMN created_by VARCHAR(64) NOT NULL;
ALTER TABLE xiangqi_matches
  MODIFY COLUMN red_user_id VARCHAR(64) NOT NULL,
  MODIFY COLUMN black_user_id VARCHAR(64) NULL;

-- 4) 把两个老用户各自的数据改挂到 Keycloak sub
UPDATE app_keys SET user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE user_id = '1';
UPDATE app_keys SET user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE user_id = '7';
UPDATE appsetting SET user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE user_id = '1';
UPDATE appsetting SET user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE user_id = '7';
UPDATE bookkeeping_records SET user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE user_id = '1';
UPDATE bookkeeping_records SET user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE user_id = '7';
UPDATE chat_messages SET user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3' WHERE user_id = '1';
UPDATE chat_messages SET user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864' WHERE user_id = '7';
UPDATE mcp_keys SET user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE user_id = '1';
UPDATE mcp_keys SET user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE user_id = '7';
UPDATE shortcuts SET user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE user_id = '1';
UPDATE shortcuts SET user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE user_id = '7';
UPDATE todo_cards SET user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE user_id = '1';
UPDATE todo_cards SET user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE user_id = '7';
UPDATE chat_orchestrations SET created_by = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE created_by = '1';
UPDATE chat_orchestrations SET created_by = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE created_by = '7';
UPDATE xiangqi_matches SET red_user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE red_user_id = '1';
UPDATE xiangqi_matches SET red_user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE red_user_id = '7';
UPDATE xiangqi_matches SET black_user_id = 'ef49c2c3-5637-427b-870f-dc31ae8fe6d3', updated_at = updated_at WHERE black_user_id = '1';
UPDATE xiangqi_matches SET black_user_id = 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864', updated_at = updated_at WHERE black_user_id = '7';

-- 5) 丢弃其他账号的数据（只保留与两个目标账号有关的业务记录）
DELETE FROM app_keys
WHERE user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');
DELETE FROM appsetting
WHERE user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');
DELETE FROM bookkeeping_records
WHERE user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');
DELETE FROM chat_messages
WHERE user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');
DELETE FROM mcp_keys
WHERE user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');
DELETE FROM shortcuts
WHERE user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');
DELETE FROM todo_cards
WHERE user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');
DELETE FROM chat_orchestrations
WHERE created_by NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864');
DELETE FROM xiangqi_matches
WHERE red_user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864')
  AND (black_user_id IS NULL
    OR black_user_id NOT IN ('ef49c2c3-5637-427b-870f-dc31ae8fe6d3', 'dcb193f4-fbc1-4e6f-883d-bfc35f7c0864'));

-- 6) 恢复外键约束（此时两边都是 VARCHAR(64)）
ALTER TABLE app_keys ADD CONSTRAINT app_keys_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE appsetting ADD CONSTRAINT appsetting_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE bookkeeping_records ADD CONSTRAINT bookkeeping_records_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE mcp_keys ADD CONSTRAINT mcp_keys_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE shortcuts ADD CONSTRAINT shortcuts_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
ALTER TABLE todo_cards ADD CONSTRAINT todo_cards_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;

SET FOREIGN_KEY_CHECKS = 1;
