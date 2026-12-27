import { describe, expect, it } from 'vitest';
import type { AppInstaller } from '@xtool/shared';

import {
  architectureLabel,
  compareVersions,
  formatFileSize,
  groupInstallersByPlatform,
  splitInstallersByLatest,
} from './appDownload';

function installer(overrides: Partial<AppInstaller> = {}): AppInstaller {
  return {
    id: 1,
    platform: 'windows',
    version: '1.0.0',
    arch: 'x64',
    filename: 'demo.exe',
    format: 'EXE',
    file_size: 1024,
    sha256: 'a'.repeat(64),
    created_at: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

describe('安装包按系统分组', () => {
  it('只返回有安装包的系统，并保持固定顺序', () => {
    const groups = groupInstallersByPlatform([
      installer({ id: 1, platform: 'ios' }),
      installer({ id: 2, platform: 'windows' }),
      installer({ id: 3, platform: 'android' }),
    ]);
    expect(groups.map((group) => group.platform)).toEqual(['windows', 'android', 'ios']);
  });

  it('没有安装包时返回空分组', () => {
    expect(groupInstallersByPlatform([])).toEqual([]);
  });

  it('同系统内最近上传的排在前面，同一时间的按格式排序', () => {
    const groups = groupInstallersByPlatform([
      installer({ id: 1, format: 'EXE', created_at: '2026-12-20T00:00:00.000Z' }),
      installer({ id: 2, format: 'MSI', created_at: '2026-12-21T00:00:00.000Z' }),
      installer({ id: 3, format: 'MSIX', created_at: '2026-12-21T00:00:00.000Z' }),
    ]);
    expect(groups[0]?.items.map((item) => item.format)).toEqual(['MSI', 'MSIX', 'EXE']);
  });

  it('不修改传入的安装包数组', () => {
    const packages = [
      installer({ id: 1, created_at: '2026-12-20T00:00:00.000Z' }),
      installer({ id: 2, created_at: '2026-12-21T00:00:00.000Z' }),
    ];
    groupInstallersByPlatform(packages);
    expect(packages.map((item) => item.id)).toEqual([1, 2]);
  });
});

describe('安装包最新版与历史版本', () => {
  const packages = [
    installer({
      id: 1,
      platform: 'windows',
      version: '1.0.0',
      format: 'EXE',
      created_at: '2026-12-22T13:50:00.000Z',
    }),
    installer({
      id: 2,
      platform: 'windows',
      version: '1.0.0',
      format: 'MSI',
      created_at: '2026-12-22T13:50:00.000Z',
    }),
    installer({
      id: 3,
      platform: 'windows',
      version: '1.1.1',
      format: 'MSI',
      created_at: '2026-12-22T14:39:01.000Z',
    }),
    installer({
      id: 4,
      platform: 'windows',
      version: '1.1.1',
      format: 'EXE',
      created_at: '2026-12-22T14:39:05.000Z',
    }),
    installer({
      id: 5,
      platform: 'macos',
      version: '1.1.1',
      arch: 'arm64',
      format: 'DMG',
      filename: 'demo.dmg',
    }),
    installer({
      id: 6,
      platform: 'macos',
      version: '1.0.0',
      arch: 'arm64',
      format: 'DMG',
      filename: 'demo-old.dmg',
      created_at: '2026-12-20T00:00:00.000Z',
    }),
    installer({
      id: 7,
      platform: 'android',
      version: '2.0.0',
      arch: 'arm64',
      format: 'APK',
      filename: 'demo.apk',
    }),
  ];

  it('每个系统只保留最新版本，同版本的多个格式都保留', () => {
    const { latest } = splitInstallersByLatest(packages);
    expect(latest.map((group) => group.platform)).toEqual(['windows', 'macos', 'android']);
    expect(latest[0]?.items.map((item) => `${item.version}-${item.format}`)).toEqual([
      '1.1.1-EXE',
      '1.1.1-MSI',
    ]);
    expect(latest[1]?.items.map((item) => item.id)).toEqual([5]);
    expect(latest[2]?.items.map((item) => item.id)).toEqual([7]);
  });

  it('旧版本安装包归入历史版本，没有旧版的系统不出现在历史列表', () => {
    const { history } = splitInstallersByLatest(packages);
    expect(history.map((group) => group.platform)).toEqual(['windows', 'macos']);
    expect(history[0]?.items.map((item) => `${item.version}-${item.format}`)).toEqual([
      '1.0.0-EXE',
      '1.0.0-MSI',
    ]);
    expect(history[1]?.items.map((item) => item.id)).toEqual([6]);
  });

  it('各系统独立判断最新版，低版本平台不会被隐藏', () => {
    const { latest, history } = splitInstallersByLatest([
      installer({ id: 1, platform: 'windows', version: '2.0.0', format: 'EXE' }),
      installer({ id: 2, platform: 'macos', version: '1.0.0', format: 'DMG' }),
      installer({ id: 3, platform: 'macos', version: '0.9.0', format: 'DMG' }),
    ]);
    expect(
      latest.find((group) => group.platform === 'macos')?.items.map((item) => item.version),
    ).toEqual(['1.0.0']);
    expect(
      history.find((group) => group.platform === 'macos')?.items.map((item) => item.version),
    ).toEqual(['0.9.0']);
  });

  it('按版本号优先级比较，预发布版低于正式版', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareVersions('1.1.1', '1.0.0')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('1.0.0+build2', '1.0.0+build10')).toBe(0);
  });
});

describe('安装包文案', () => {
  it('把架构别名转成易读文案', () => {
    expect(architectureLabel('aarch64', 'macos')).toBe('Apple 芯片');
    expect(architectureLabel('x86_64', 'macos')).toBe('Intel');
    expect(architectureLabel('amd64', 'windows')).toBe('x64');
    expect(architectureLabel('aarch64', 'android')).toBe('arm64');
    expect(architectureLabel('', 'ios')).toBe('');
    expect(architectureLabel('RISC-V', 'android')).toBe('RISC-V');
  });

  it('把字节数格式化为短文案', () => {
    expect(formatFileSize(0)).toBe('0 KB');
    expect(formatFileSize(512)).toBe('1 KB');
    expect(formatFileSize(8_641_024)).toBe('8.2 MB');
    expect(formatFileSize(5_950_219)).toBe('5.7 MB');
    expect(formatFileSize(104_857_600)).toBe('100 MB');
    expect(formatFileSize(2 * 1024 ** 3)).toBe('2 GB');
  });
});
