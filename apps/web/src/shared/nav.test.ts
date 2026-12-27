import { describe, expect, it } from 'vitest';

import type { UserSummary } from '@xtool/shared';

import { visibleMobileTabs, visibleNavItems } from './nav';

function user(overrides: Partial<UserSummary> = {}): UserSummary {
  return { id: 'user-1', username: 'someone', user_type: 'normal', ...overrides };
}

const paths = (groups: ReturnType<typeof visibleNavItems>) =>
  groups.flatMap((group) => group.items.map((item) => item.path));

describe('导航按功能权限过滤', () => {
  it('有记账权限时显示记账入口', () => {
    expect(paths(visibleNavItems(user({ permissions: { bookkeeping: true } })))).toContain(
      '/bookkeeping',
    );
  });

  it('没有记账权限时导航和底栏都隐藏记账', () => {
    const noBookkeeping = user({ permissions: { bookkeeping: false } });
    expect(paths(visibleNavItems(noBookkeeping))).not.toContain('/bookkeeping');
    expect(visibleMobileTabs(noBookkeeping).map((item) => item.path)).not.toContain('/bookkeeping');
  });

  it('老账号没带权限字段时按可用来处理，不会突然看不到', () => {
    expect(paths(visibleNavItems(user()))).toContain('/bookkeeping');
    expect(visibleMobileTabs(user()).map((item) => item.path)).toContain('/bookkeeping');
  });

  it('访客依旧只看到开放给路人的入口', () => {
    const guest = user({ user_type: 'guest', permissions: { bookkeeping: true } });
    const items = paths(visibleNavItems(guest));
    expect(items).toContain('/todo');
    expect(items).toContain('/games/xiangqi');
    expect(items).not.toContain('/bookkeeping');
    expect(items).toContain('/ai/code');
    expect(items).not.toContain('/tools/translate');
    expect(items).not.toContain('/tools/reader');
    expect(visibleMobileTabs(guest).map((item) => item.path)).not.toContain('/bookkeeping');
  });

  it('已移除的聊天室、知识库与智能体编排不再出现在导航中', () => {
    const items = paths(visibleNavItems(user()));
    expect(items).not.toContain('/ai/chat');
    expect(items).not.toContain('/ai/knowledge');
    expect(items).not.toContain('/ai/orchestrator');
    expect(items).toContain('/ai/code');
  });

  it('工具链分组下提供应用下载入口，访客也可查看', () => {
    const group = visibleNavItems(user()).find((item) => item.label === '工具链');
    expect(group?.items.map((item) => item.label)).toEqual(['应用下载']);
    expect(group?.items.map((item) => item.path)).toEqual(['/apps']);
    expect(paths(visibleNavItems(user({ user_type: 'guest' })))).toContain('/apps');
  });
});
