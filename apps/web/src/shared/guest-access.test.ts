import { afterEach, describe, expect, it } from 'vitest';

import { canUseBookkeeping } from '../../../server/src/config/permissions';
import { xtoolUserTypeFromRoles } from '../../../server/src/auth/roles';

const originalAllowedUsers = process.env.BOOKKEEPING_ALLOWED_USERS;

afterEach(() => {
  if (originalAllowedUsers === undefined) delete process.env.BOOKKEEPING_ALLOWED_USERS;
  else process.env.BOOKKEEPING_ALLOWED_USERS = originalAllowedUsers;
});

describe('路人身份判定', () => {
  it('只有 xTool 的 guest 角色才按路人处理', () => {
    expect(xtoolUserTypeFromRoles(['xtool-web.guest'], 'xtool-web')).toBe('guest');
    expect(xtoolUserTypeFromRoles(['crm-web.member', 'notes-web.member'], 'xtool-web')).toBeNull();
  });

  it('正式成员角色优先于路人角色', () => {
    expect(xtoolUserTypeFromRoles(['xtool-web.guest', 'xtool-web.member'], 'xtool-web')).toBe(
      'normal',
    );
  });
});

describe('记账权限', () => {
  it('白名单为空时普通账号可用，但路人始终不可用', () => {
    delete process.env.BOOKKEEPING_ALLOWED_USERS;
    expect(canUseBookkeeping({ id: 'sub-normal', username: 'xixi', user_type: 'normal' })).toBe(
      true,
    );
    expect(canUseBookkeeping({ id: 'sub-guest', username: '路人ABCD', user_type: 'guest' })).toBe(
      false,
    );
  });

  it('白名单按 sub 或用户名命中，忽略大小写', () => {
    process.env.BOOKKEEPING_ALLOWED_USERS = 'SUB-ONE,Guest_Worker';
    expect(canUseBookkeeping({ id: 'sub-one', username: 'xixi', user_type: 'normal' })).toBe(true);
    expect(
      canUseBookkeeping({ id: 'sub-two', username: 'guest_worker', user_type: 'normal' }),
    ).toBe(true);
    expect(canUseBookkeeping({ id: 'sub-three', username: 'other', user_type: 'normal' })).toBe(
      false,
    );
  });
});
