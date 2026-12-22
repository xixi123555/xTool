/**
 * 应用下载路由
 * - 列表、图标、下载对访客开放，浏览器直接打开下载链接即可使用
 * - 新建应用、改资料与上传安装包需要登录且不能是路人账号
 */
import { Router, Request, Response, NextFunction } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  APP_DOWNLOAD_PLATFORMS,
  APP_ICON_MAX_BYTES,
  APP_PACKAGE_EXTENSIONS,
  APP_PACKAGE_MAX_BYTES,
  APP_DOWNLOAD_PLATFORM_LABELS,
  isAppDownloadPlatform,
  type AppDownloadPlatform,
  type AppIconMimeType,
} from '@xtool/shared';
import { authenticate } from '../middleware/auth.js';
import { AuthenticatedRequest } from '../types/index.js';
import { AppDownloadModel, type AppIconRecord } from '../models/AppDownload.js';

const router = Router();
const UPLOADS_ROOT = path.join(process.cwd(), 'uploads', 'app-downloads');
const ICONS_DIR = path.join(UPLOADS_ROOT, 'icons');
const PACKAGES_DIR = path.join(UPLOADS_ROOT, 'packages');

class AppDownloadError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  authenticate(req as unknown as AuthenticatedRequest, res, next);
}

function requireMember(req: Request, res: Response, next: NextFunction): void {
  const typedReq = req as unknown as AuthenticatedRequest;
  if (typedReq.user.user_type === 'guest') {
    res.status(403).json({ error: '路人用户不允许上传或修改应用' });
    return;
  }
  next();
}

/** 文件写入成功后如果后续步骤失败，静默清理，避免留下无记录的孤儿文件 */
async function removeFileQuietly(filePath: string): Promise<void> {
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('清理应用下载临时文件失败:', error);
    }
  }
}

function parseName(value: unknown): string {
  if (typeof value !== 'string') throw new AppDownloadError(400, '应用名称不能为空');
  const name = value.replace(/\s+/g, ' ').trim();
  if (!name) throw new AppDownloadError(400, '应用名称不能为空');
  if (name.length > 100) throw new AppDownloadError(400, '应用名称不能超过 100 个字符');
  return name;
}

function parseDescription(value: unknown, required: boolean): string | undefined {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string') throw new AppDownloadError(400, '应用介绍不能为空');
  const description = value.trim();
  if (!description) throw new AppDownloadError(400, '应用介绍不能为空');
  if (description.length > 2000) throw new AppDownloadError(400, '应用介绍不能超过 2000 个字符');
  return description;
}

function parseVersion(value: unknown): string {
  if (typeof value !== 'string') throw new AppDownloadError(400, '安装包版本不能为空');
  const version = value.trim();
  if (!version) throw new AppDownloadError(400, '安装包版本不能为空');
  if (!/^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/.test(version)) {
    throw new AppDownloadError(400, '版本号只能包含字母、数字、点、下划线、加号和短横线');
  }
  return version;
}

function parseArch(value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') throw new AppDownloadError(400, 'arch 必须是字符串');
  const arch = value.trim();
  if (!/^[A-Za-z0-9_.-]{1,32}$/.test(arch)) {
    throw new AppDownloadError(400, 'arch 只能包含字母、数字、点、下划线和短横线');
  }
  return arch;
}

/** 剔除路径分隔符与控制字符，只保留一个用于下载展示的安全文件名 */
function sanitizeFilename(raw: string): string {
  let decoded = raw;
  if ([...raw].some((char) => char.charCodeAt(0) > 127)) {
    // multipart 文件名按 latin1 传入时，中文需转回 UTF-8 才能正确回显与下载
    const candidate = Buffer.from(raw, 'latin1').toString('utf8');
    if (!candidate.includes('\uFFFD')) decoded = candidate;
  }
  const base = decoded.replace(/\\/g, '/').split('/').pop() ?? '';
  const cleaned = [...base]
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim();
  if (!cleaned) throw new AppDownloadError(400, '安装包文件名不能为空');
  if (cleaned.length > 180) throw new AppDownloadError(400, '安装包文件名不能超过 180 个字符');
  return cleaned;
}

function parsePlatform(value: unknown): AppDownloadPlatform {
  if (!isAppDownloadPlatform(value)) {
    throw new AppDownloadError(400, `platform 必须是 ${APP_DOWNLOAD_PLATFORMS.join('、')} 之一`);
  }
  return value;
}

function assertPackageExtension(filename: string, platform: AppDownloadPlatform): void {
  const ext = path.extname(filename).toLowerCase();
  const allowed = APP_PACKAGE_EXTENSIONS[platform];
  if (!allowed.includes(ext)) {
    throw new AppDownloadError(
      400,
      `${APP_DOWNLOAD_PLATFORM_LABELS[platform]} 安装包只支持 ${allowed.join('、')} 格式`,
    );
  }
}

/** 不信任客户端声明的 MIME，按文件头识别三种可直接展示的位图 */
function sniffIconMime(buffer: Buffer): AppIconMimeType | null {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function iconExtension(mime: AppIconMimeType): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

/** 保存内存中的图标，返回落库记录 */
async function storeIcon(
  file: Express.Multer.File | undefined,
): Promise<{ record: AppIconRecord; fullPath: string } | null> {
  if (!file) return null;
  if (file.size === 0) throw new AppDownloadError(400, '应用图标不能是空文件');
  const mime = sniffIconMime(file.buffer);
  if (!mime) throw new AppDownloadError(400, '图标必须是 PNG、JPEG 或 WebP 图片');
  ensureDir(ICONS_DIR);
  const filename = `${randomUUID()}.${iconExtension(mime)}`;
  const fullPath = path.join(ICONS_DIR, filename);
  await fs.promises.writeFile(fullPath, file.buffer);
  return { record: { filename, mime, size: file.size }, fullPath };
}

function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const packageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      ensureDir(PACKAGES_DIR);
      cb(null, PACKAGES_DIR);
    } catch (error) {
      cb(error as Error, PACKAGES_DIR);
    }
  },
  // 磁盘文件一律用随机名，原始文件名只用于展示和安全过滤后的下载名
  filename: (_req, _file, cb) => cb(null, randomUUID()),
});

const uploadPackage = multer({
  storage: packageStorage,
  limits: { fileSize: APP_PACKAGE_MAX_BYTES, files: 1, fields: 12 },
});

const uploadIcon = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: APP_ICON_MAX_BYTES, files: 1, fields: 12 },
});

// ---------- 公开读取 ----------

router.get('/', async (_req: Request, res: Response) => {
  try {
    const apps = await AppDownloadModel.listPublicApps();
    res.json({ success: true, apps });
  } catch (error) {
    console.error('获取应用下载列表失败:', error);
    res.status(500).json({ error: '获取应用下载列表失败' });
  }
});

router.get('/:appId/icon', async (req: Request, res: Response) => {
  try {
    const appId = Number(req.params.appId);
    if (!Number.isInteger(appId) || appId <= 0) {
      res.status(404).json({ error: '应用图标不存在' });
      return;
    }
    const app = await AppDownloadModel.findById(appId);
    if (!app?.icon_filename) {
      res.status(404).json({ error: '应用图标不存在' });
      return;
    }
    const filename = path.basename(app.icon_filename);
    const filePath = path.join(ICONS_DIR, filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: '应用图标不存在' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(filePath);
  } catch (error) {
    console.error('读取应用图标失败:', error);
    if (!res.headersSent) res.status(500).json({ error: '读取应用图标失败' });
  }
});

router.get('/:appId/packages/:packageId/download', async (req: Request, res: Response) => {
  try {
    const appId = Number(req.params.appId);
    const packageId = Number(req.params.packageId);
    if (!Number.isInteger(appId) || appId <= 0 || !Number.isInteger(packageId) || packageId <= 0) {
      res.status(404).json({ error: '安装包不存在' });
      return;
    }
    const pkg = await AppDownloadModel.getPackageForDownload(appId, packageId);
    if (!pkg) {
      res.status(404).json({ error: '安装包不存在' });
      return;
    }
    if (path.basename(pkg.storage_name) !== pkg.storage_name) {
      console.error(`安装包存储名非法: ${pkg.storage_name}`);
      res.status(404).json({ error: '安装包文件不存在，请重新上传' });
      return;
    }
    const filePath = path.join(PACKAGES_DIR, pkg.storage_name);
    try {
      await fs.promises.access(filePath, fs.constants.R_OK);
    } catch {
      res.status(404).json({ error: '安装包文件不存在，请重新上传' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.download(filePath, pkg.filename, (error) => {
      if (error && !res.headersSent) {
        console.error('发送安装包失败:', error);
        res.status(500).json({ error: '下载失败，请稍后重试' });
      }
    });
  } catch (error) {
    console.error('下载安装包失败:', error);
    if (!res.headersSent) res.status(500).json({ error: '下载失败，请稍后重试' });
  }
});

// ---------- 需要登录的写入接口（供 MCP 上传工具调用） ----------

router.post(
  '/',
  requireAuth,
  requireMember,
  uploadIcon.single('icon'),
  async (req: Request, res: Response) => {
    let stored: { record: AppIconRecord; fullPath: string } | null = null;
    try {
      const typedReq = req as unknown as AuthenticatedRequest;
      const body = (req.body ?? {}) as { name?: unknown; description?: unknown };
      const name = parseName(body.name);
      const description = parseDescription(body.description, true) as string;
      const existing = await AppDownloadModel.findByName(name);
      if (existing) throw new AppDownloadError(409, `应用“${name}”已存在（ID: ${existing.id}）`);
      const icon = await storeIcon(req.file);
      stored = icon;
      const id = await AppDownloadModel.createApp({
        name,
        description,
        ...(icon ? { icon: icon.record } : {}),
        created_by: typedReq.user.id,
      });
      stored = null; // 已落库，后续不能再按失败清理
      const app = await AppDownloadModel.getPublicApp(id);
      res.status(201).json({ success: true, app });
    } catch (error) {
      if (stored) await removeFileQuietly(stored.fullPath);
      if (error instanceof AppDownloadError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error('创建应用失败:', error);
      res.status(500).json({ error: '创建应用失败' });
    }
  },
);

router.put(
  '/:appId',
  requireAuth,
  requireMember,
  uploadIcon.single('icon'),
  async (req: Request, res: Response) => {
    let stored: { record: AppIconRecord; fullPath: string } | null = null;
    try {
      const appId = Number(req.params.appId);
      if (!Number.isInteger(appId) || appId <= 0) {
        throw new AppDownloadError(404, '应用不存在');
      }
      const app = await AppDownloadModel.findById(appId);
      if (!app) throw new AppDownloadError(404, '应用不存在');
      const body = (req.body ?? {}) as { description?: unknown };
      const description = parseDescription(body.description, false);
      if (description === undefined && !req.file) {
        throw new AppDownloadError(400, '请提供要更新的应用介绍或图标');
      }
      stored = await storeIcon(req.file);
      await AppDownloadModel.updateAppProfile(appId, {
        ...(description !== undefined ? { description } : {}),
        ...(stored ? { icon: stored.record } : {}),
      });
      // 只有本次真的换了图标才清理旧文件，单纯修改介绍不能动原图标
      const oldIcon = stored ? app.icon_filename : null;
      stored = null;
      if (oldIcon) await removeFileQuietly(path.join(ICONS_DIR, path.basename(oldIcon)));
      const updated = await AppDownloadModel.getPublicApp(appId);
      res.json({ success: true, app: updated });
    } catch (error) {
      if (stored) await removeFileQuietly(stored.fullPath);
      if (error instanceof AppDownloadError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error('更新应用资料失败:', error);
      res.status(500).json({ error: '更新应用资料失败' });
    }
  },
);

router.post(
  '/:appId/packages',
  requireAuth,
  requireMember,
  uploadPackage.single('file'),
  async (req: Request, res: Response) => {
    const uploaded = req.file;
    const uploadedPath = uploaded?.path;
    try {
      if (!uploaded || !uploadedPath) {
        throw new AppDownloadError(400, '请通过 file 字段上传一个安装包文件');
      }
      const typedReq = req as unknown as AuthenticatedRequest;
      const appId = Number(req.params.appId);
      if (!Number.isInteger(appId) || appId <= 0) {
        throw new AppDownloadError(404, '应用不存在');
      }
      const app = await AppDownloadModel.findById(appId);
      if (!app) throw new AppDownloadError(404, '应用不存在');
      const body = (req.body ?? {}) as {
        platform?: unknown;
        version?: unknown;
        arch?: unknown;
      };
      const platform = parsePlatform(body.platform);
      const version = parseVersion(body.version);
      const arch = parseArch(body.arch);
      const filename = sanitizeFilename(uploaded.originalname);
      assertPackageExtension(filename, platform);
      if (uploaded.size <= 0) throw new AppDownloadError(400, '安装包不能是空文件');
      const sha256 = await computeFileSha256(uploadedPath);

      const duplicate = await AppDownloadModel.findPackageBySha256(appId, sha256);
      if (duplicate) {
        await removeFileQuietly(uploadedPath);
        res.json({ success: true, duplicate: true, package: duplicate });
        return;
      }
      const packageId = await AppDownloadModel.addPackage({
        app_id: appId,
        platform,
        version,
        arch,
        filename,
        storage_name: path.basename(uploadedPath),
        file_size: uploaded.size,
        sha256,
        uploaded_by: typedReq.user.id,
      });
      const updated = await AppDownloadModel.getPublicApp(appId);
      const savedPackage = updated?.packages.find((item) => item.id === packageId) ?? null;
      res.status(201).json({ success: true, package: savedPackage });
    } catch (error) {
      if (uploadedPath) await removeFileQuietly(uploadedPath);
      if (error instanceof AppDownloadError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error('上传应用安装包失败:', error);
      res.status(500).json({ error: `上传应用安装包失败：${errorMessage(error)}` });
    }
  },
);

// Multer 的错误（超出体积、字段名不对等）统一转换为带可读信息的 JSON
router.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: `文件超出大小限制：应用图标最大 ${APP_ICON_MAX_BYTES / 1024 / 1024} MB，安装包最大 ${APP_PACKAGE_MAX_BYTES / 1024 / 1024} MB`,
      });
      return;
    }
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      res.status(400).json({ error: `不支持的文件字段或文件数量过多：${error.field ?? ''}` });
      return;
    }
    res.status(400).json({ error: `上传失败：${error.message}` });
    return;
  }
  console.error('应用下载接口异常:', error);
  if (!res.headersSent) res.status(500).json({ error: '服务器处理上传请求失败' });
});

export default router;
