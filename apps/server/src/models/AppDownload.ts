/**
 * 应用下载模型：应用资料、图标与各平台安装包。
 */
import path from 'node:path';
import pool from '../config/database.js';
import type {
  AppDownloadPlatform,
  AppIconMimeType,
  AppInstaller,
  DownloadableApp,
} from '@xtool/shared';

export interface AppIconRecord {
  filename: string;
  mime: AppIconMimeType;
  size: number;
}

export interface AppIdentity {
  id: number;
  name: string;
  icon_filename: string | null;
}

export interface StoredPackage {
  id: number;
  app_id: number;
  platform: AppDownloadPlatform;
  version: string;
  arch: string;
  filename: string;
  storage_name: string;
  file_size: number;
  sha256: string;
  created_at: string;
}

interface AppRow {
  id: number;
  name: string;
  description: string;
  icon_filename: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface PackageRow {
  id: number;
  app_id: number;
  platform: AppDownloadPlatform;
  version: string;
  arch: string;
  filename: string;
  storage_name: string;
  file_size: number | string;
  sha256: string;
  created_at: Date | string;
}

function toIso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function toPublicPackage(row: PackageRow): AppInstaller {
  return {
    id: Number(row.id),
    platform: row.platform,
    version: row.version,
    arch: row.arch,
    filename: row.filename,
    format: path.extname(row.filename).slice(1).toUpperCase(),
    file_size: Number(row.file_size),
    sha256: row.sha256,
    created_at: toIso(row.created_at),
  };
}

function groupApps(appRows: AppRow[], packageRows: PackageRow[]): DownloadableApp[] {
  const packagesByApp = new Map<number, AppInstaller[]>();
  for (const row of packageRows) {
    const list = packagesByApp.get(Number(row.app_id)) ?? [];
    list.push(toPublicPackage(row));
    packagesByApp.set(Number(row.app_id), list);
  }
  return appRows.map((row) => ({
    id: Number(row.id),
    name: row.name,
    description: row.description,
    icon_version: row.icon_filename,
    packages: packagesByApp.get(Number(row.id)) ?? [],
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  }));
}

export class AppDownloadModel {
  /** 应用列表：最近更新的排前面；安装包按录入顺序返回，展示顺序由展示层决定 */
  static async listPublicApps(): Promise<DownloadableApp[]> {
    const [appRows] = (await pool.execute(
      `SELECT id, name, description, icon_filename, created_at, updated_at
       FROM download_apps
       ORDER BY updated_at DESC, id DESC`,
    )) as [AppRow[], unknown];
    const [packageRows] = (await pool.execute(
      `SELECT id, app_id, platform, version, arch, filename, storage_name, file_size, sha256, created_at
       FROM download_app_packages
       ORDER BY id ASC`,
    )) as [PackageRow[], unknown];
    return groupApps(appRows, packageRows);
  }

  static async getPublicApp(id: number): Promise<DownloadableApp | null> {
    const [appRows] = (await pool.execute(
      `SELECT id, name, description, icon_filename, created_at, updated_at
       FROM download_apps WHERE id = ?`,
      [id],
    )) as [AppRow[], unknown];
    const app = appRows[0];
    if (!app) return null;
    const [packageRows] = (await pool.execute(
      `SELECT id, app_id, platform, version, arch, filename, storage_name, file_size, sha256, created_at
       FROM download_app_packages WHERE app_id = ? ORDER BY id ASC`,
      [id],
    )) as [PackageRow[], unknown];
    return groupApps([app], packageRows)[0] ?? null;
  }

  static async findByName(name: string): Promise<AppIdentity | null> {
    const [rows] = (await pool.execute(
      'SELECT id, name, icon_filename FROM download_apps WHERE name = ?',
      [name],
    )) as [AppIdentity[], unknown];
    return rows[0] ?? null;
  }

  static async findById(id: number): Promise<AppIdentity | null> {
    const [rows] = (await pool.execute(
      'SELECT id, name, icon_filename FROM download_apps WHERE id = ?',
      [id],
    )) as [AppIdentity[], unknown];
    return rows[0] ?? null;
  }

  static async createApp(data: {
    name: string;
    description: string;
    icon?: AppIconRecord;
    created_by: string;
  }): Promise<number> {
    const [result] = (await pool.execute(
      `INSERT INTO download_apps
         (name, description, icon_filename, icon_mime, icon_size, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.description,
        data.icon?.filename ?? null,
        data.icon?.mime ?? null,
        data.icon?.size ?? null,
        data.created_by,
      ],
    )) as [{ insertId: number }, unknown];
    return Number(result.insertId);
  }

  /** 只更新明确传入的字段；名称是应用的业务标识，不在这里修改 */
  static async updateAppProfile(
    id: number,
    patch: { description?: string; icon?: AppIconRecord },
  ): Promise<void> {
    const sets: string[] = [];
    const params: Array<string | number> = [];
    if (patch.description !== undefined) {
      sets.push('description = ?');
      params.push(patch.description);
    }
    if (patch.icon) {
      sets.push('icon_filename = ?', 'icon_mime = ?', 'icon_size = ?');
      params.push(patch.icon.filename, patch.icon.mime, patch.icon.size);
    }
    if (sets.length === 0) return;
    await pool.execute(`UPDATE download_apps SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  }

  static async findPackageBySha256(appId: number, sha256: string): Promise<AppInstaller | null> {
    const [rows] = (await pool.execute(
      `SELECT id, app_id, platform, version, arch, filename, storage_name, file_size, sha256, created_at
       FROM download_app_packages WHERE app_id = ? AND sha256 = ?`,
      [appId, sha256],
    )) as [PackageRow[], unknown];
    return rows[0] ? toPublicPackage(rows[0]) : null;
  }

  static async addPackage(data: {
    app_id: number;
    platform: AppDownloadPlatform;
    version: string;
    arch: string;
    filename: string;
    storage_name: string;
    file_size: number;
    sha256: string;
    uploaded_by: string;
  }): Promise<number> {
    const [result] = (await pool.execute(
      `INSERT INTO download_app_packages
         (app_id, platform, version, arch, filename, storage_name, file_size, sha256, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.app_id,
        data.platform,
        data.version,
        data.arch,
        data.filename,
        data.storage_name,
        data.file_size,
        data.sha256,
        data.uploaded_by,
      ],
    )) as [{ insertId: number }, unknown];
    // 让应用列表按“最近有新安装包”重新排序
    await pool.execute('UPDATE download_apps SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
      data.app_id,
    ]);
    return Number(result.insertId);
  }

  static async getPackageForDownload(
    appId: number,
    packageId: number,
  ): Promise<StoredPackage | null> {
    const [rows] = (await pool.execute(
      `SELECT id, app_id, platform, version, arch, filename, storage_name, file_size, sha256, created_at
       FROM download_app_packages WHERE id = ? AND app_id = ?`,
      [packageId, appId],
    )) as [PackageRow[], unknown];
    const row = rows[0];
    if (!row) return null;
    return {
      id: Number(row.id),
      app_id: Number(row.app_id),
      platform: row.platform,
      version: row.version,
      arch: row.arch,
      filename: row.filename,
      storage_name: row.storage_name,
      file_size: Number(row.file_size),
      sha256: row.sha256,
      created_at: toIso(row.created_at),
    };
  }
}
