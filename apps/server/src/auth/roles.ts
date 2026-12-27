/**
 * xTool 身份判定：账号中心 Token 的 roles 里带命名空间。
 * 同一账号同时有 member 与 guest 角色时按正式用户处理，不让路人角色覆盖正常身份。
 */
export type XtoolUserType = 'normal' | 'guest';

export function xtoolUserTypeFromRoles(
  roles: readonly string[],
  clientId: string,
): XtoolUserType | null {
  if (roles.includes(`${clientId}.member`)) return 'normal';
  if (roles.includes(`${clientId}.guest`)) return 'guest';
  return null;
}
