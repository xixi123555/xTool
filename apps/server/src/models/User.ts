/**
 * 用户资料镜像。
 *
 * 账号、密码、注册、找回密码都归独立用户系统（Keycloak）管；
 * 这里只按 sub 存一份展示用资料，每次登录后从 Token 声明同步昵称、邮箱与头像。
 */
import pool from '../config/database.js';
import type { AuthUser } from '../auth/sdk.js';
import { User as UserType } from '../types/index.js';

const USER_COLUMNS = 'id, username, email, avatar, user_type, created_at, updated_at';

/** 展示名优先用账号中心昵称，没有昵称时回退到 Keycloak 用户名 */
function displayNameOf(authUser: AuthUser): string {
  const raw = (authUser.nickname || authUser.username || authUser.sub).trim();
  return (raw || authUser.sub).slice(0, 50);
}

export class User {
  /** 根据 Keycloak sub 查找用户（users.id 即 sub） */
  static async findById(id: string): Promise<UserType | null> {
    const [rows] = (await pool.execute(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [id])) as [
      UserType[],
      any,
    ];
    return rows[0] || null;
  }

  /**
   * 用 Token 里的声明补齐/更新本地资料镜像。
   * 首次登录自动建档；已迁移的用户保留原 sub，只刷新昵称、邮箱、头像。
   */
  static async ensureFromAuth(
    authUser: AuthUser,
    userType: UserType['user_type'] = 'normal',
  ): Promise<UserType> {
    const id = authUser.sub;
    if (!id) throw new Error('认证会话缺少 sub');
    const username = displayNameOf(authUser);
    const email = authUser.email ?? null;
    const avatar = authUser.avatar || null;

    const existing = await this.findById(id);
    if (existing) {
      const changed =
        existing.username !== username ||
        (existing.email ?? null) !== email ||
        (existing.avatar ?? null) !== avatar ||
        existing.user_type !== userType;
      if (changed) {
        await pool.execute(
          'UPDATE users SET username = ?, email = ?, avatar = ?, user_type = ? WHERE id = ?',
          [username, email, avatar, userType, id],
        );
        return { ...existing, username, email, avatar, user_type: userType };
      }
      return existing;
    }

    await pool.execute(
      `INSERT INTO users (id, username, email, avatar, user_type) VALUES (?, ?, ?, ?, ?)`,
      [id, username, email, avatar, userType],
    );
    const created = await this.findById(id);
    if (!created) throw new Error('用户资料创建失败');
    return created;
  }
}
