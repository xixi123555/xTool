import { describe, expect, it } from 'vitest';
import type { AppInstaller } from '@xtool/shared';

import { architectureLabel, formatFileSize, groupInstallersByPlatform } from './appDownload';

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
