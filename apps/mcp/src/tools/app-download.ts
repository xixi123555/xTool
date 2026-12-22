/**
 * 应用下载 MCP 工具：查应用、建应用、改介绍/图标、给应用上传各平台安装包。
 * 调用的是 xTool Server 的 /api/apps 接口，由 Server 校验文件类型、落库并保存文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { Blob } from 'node:buffer';
import { apiGet, apiSendForm } from '../client/xtool-api.js';

type Platform = 'windows' | 'macos' | 'android' | 'ios';

// 与 packages/shared/src/appDownload.ts 中的限制保持一致（MCP 不依赖 shared 的运行时代码）
const MAX_ICON_BYTES = 2 * 1024 * 1024;
const MAX_PACKAGE_BYTES = 300 * 1024 * 1024;

interface AppInstaller {
  id: number;
  platform: Platform;
  version: string;
  arch: string;
  filename: string;
  format: string;
  file_size: number;
  sha256: string;
  created_at: string;
}

interface DownloadableApp {
  id: number;
  name: string;
  description: string;
  icon_version: string | null;
  packages: AppInstaller[];
  created_at: string;
  updated_at: string;
}

interface AppResult {
  success: boolean;
  app: DownloadableApp;
}

interface PackageResult {
  success: boolean;
  duplicate?: boolean;
  package: AppInstaller | null;
}

function humanSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;
}

async function readLocalFile(filePath: string, label: string, maxBytes: number): Promise<Buffer> {
  const resolved = path.resolve(filePath);
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(resolved);
  } catch {
    throw new Error(`无法读取${label}：${resolved} 不存在或没有访问权限`);
  }
  if (!stat.isFile()) throw new Error(`${label}不是普通文件：${resolved}`);
  if (stat.size <= 0) throw new Error(`${label}不能是空文件：${resolved}`);
  if (stat.size > maxBytes) {
    throw new Error(`${label}大小为 ${humanSize(stat.size)}，超过上限 ${humanSize(maxBytes)}`);
  }
  return fs.promises.readFile(resolved);
}

function decodeBase64(input: string, label: string, maxBytes: number): Buffer {
  let value = input.trim();
  if (value.startsWith('data:')) {
    const comma = value.indexOf(',');
    if (comma === -1) throw new Error(`${label}的 data URL 缺少逗号分隔的数据部分`);
    value = value.slice(comma + 1);
  }
  value = value.replace(/\s+/g, '');
  if (!value) throw new Error(`${label}不能为空`);
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const estimated = Math.floor((value.length * 3) / 4) - padding;
  if (estimated > maxBytes) {
    throw new Error(`${label}解码后约 ${humanSize(estimated)}，超过上限 ${humanSize(maxBytes)}`);
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 === 1) {
    throw new Error(`${label}不是有效的 base64 字符串`);
  }
  const normalized = value.padEnd(Math.ceil(value.length / 4) * 4, '=');
  const buffer = Buffer.from(normalized, 'base64');
  if (buffer.length === 0) throw new Error(`${label}不能为空`);
  if (buffer.length > maxBytes) {
    throw new Error(`${label}大小为 ${humanSize(buffer.length)}，超过上限 ${humanSize(maxBytes)}`);
  }
  return buffer;
}

function blobFromBuffer(buffer: Buffer): Blob {
  return new Blob([new Uint8Array(buffer)]);
}

/** 图标只允许用一种方式提供：本地路径或 base64 */
async function appendIcon(
  form: FormData,
  args: { icon_path?: string; icon_base64?: string },
): Promise<void> {
  if (args.icon_path && args.icon_base64) {
    throw new Error('icon_path 与 icon_base64 只能提供一个');
  }
  if (args.icon_path) {
    const buffer = await readLocalFile(args.icon_path, '应用图标', MAX_ICON_BYTES);
    form.append('icon', blobFromBuffer(buffer), path.basename(args.icon_path) || 'icon');
  } else if (args.icon_base64) {
    const buffer = decodeBase64(args.icon_base64, '应用图标', MAX_ICON_BYTES);
    form.append('icon', blobFromBuffer(buffer), 'icon');
  }
}

export async function listApps(): Promise<string> {
  const data = await apiGet<{ success: boolean; apps: DownloadableApp[] }>('/apps');
  return JSON.stringify({ success: data.success, apps: data.apps }, null, 2);
}

export async function createApp(args: {
  name: string;
  description: string;
  icon_path?: string;
  icon_base64?: string;
}): Promise<string> {
  const form = new FormData();
  form.append('name', args.name);
  form.append('description', args.description);
  await appendIcon(form, args);
  const data = await apiSendForm<AppResult>('POST', '/apps', form);
  return JSON.stringify(data, null, 2);
}

export async function updateApp(args: {
  app_id: number;
  description?: string;
  icon_path?: string;
  icon_base64?: string;
}): Promise<string> {
  if (args.icon_path && args.icon_base64) {
    throw new Error('icon_path 与 icon_base64 只能提供一个');
  }
  if (args.description === undefined && !args.icon_path && !args.icon_base64) {
    throw new Error('请至少提供 description、icon_path、icon_base64 之一');
  }
  const form = new FormData();
  if (args.description !== undefined) form.append('description', args.description);
  await appendIcon(form, args);
  const data = await apiSendForm<AppResult>('PUT', `/apps/${args.app_id}`, form);
  return JSON.stringify(data, null, 2);
}

export async function addPackage(args: {
  app_id: number;
  platform: Platform;
  version: string;
  arch?: string;
  file_path?: string;
  file_base64?: string;
  filename?: string;
}): Promise<string> {
  if (args.file_path && args.file_base64) {
    throw new Error('file_path 与 file_base64 只能提供一个');
  }
  if (!args.file_path && !args.file_base64) {
    throw new Error('请提供 file_path 或 file_base64 之一');
  }
  if (!args.file_path && !args.filename) {
    throw new Error('使用 file_base64 时必须同时提供 filename（需带对应平台的后缀）');
  }
  let filename: string;
  let buffer: Buffer;
  if (args.file_path) {
    filename = args.filename || path.basename(args.file_path);
    buffer = await readLocalFile(args.file_path, '安装包', MAX_PACKAGE_BYTES);
  } else {
    filename = args.filename as string;
    buffer = decodeBase64(args.file_base64 as string, '安装包', MAX_PACKAGE_BYTES);
  }
  if ([...filename].some((char) => char.charCodeAt(0) < 32)) {
    throw new Error('filename 不能包含控制字符');
  }
  const form = new FormData();
  form.append('platform', args.platform);
  form.append('version', args.version);
  if (args.arch) form.append('arch', args.arch);
  form.append('file', blobFromBuffer(buffer), filename);
  const data = await apiSendForm<PackageResult>('POST', `/apps/${args.app_id}/packages`, form);
  return JSON.stringify(data, null, 2);
}
