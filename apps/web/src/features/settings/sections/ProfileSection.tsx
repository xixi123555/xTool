import { ExternalLink, LogOut } from 'lucide-react';

import { ACCOUNT_CENTER_URL } from '../../../shared/api/auth';
import { isGuest, signOut, useAuthStore } from '../../../shared/store/auth';
import { Avatar, Badge } from '../../../shared/ui/Controls';
import { SectionCard } from '../../../shared/ui/Page';

/** 个人资料由账号中心统一维护，这里只读展示并给出管理入口 */
export function ProfileSection() {
  const user = useAuthStore((state) => state.user);

  if (!user) return null;

  return (
    <div className="space-y-3">
      <SectionCard title="个人信息" description="资料由账号中心统一管理，重新登录后同步到这里。">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar src={user.avatar || undefined} name={user.username} size="lg" />
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium text-fg">{user.username}</p>
              <Badge tone={isGuest(user) ? 'default' : 'success'}>
                {isGuest(user) ? '路人身份' : '已登录'}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-subtle">{user.email || '账号中心未公开邮箱'}</p>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <a
            className="btn-secondary"
            href={`${ACCOUNT_CENTER_URL}/account`}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink className="h-4 w-4" />
            在账号中心管理
          </a>
        </div>
      </SectionCard>

      <SectionCard title="账号">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-subtle">退出后需要重新登录账号中心。</p>
          <button type="button" className="btn-secondary" onClick={() => signOut()}>
            <LogOut className="h-4 w-4" />
            退出登录
          </button>
        </div>
      </SectionCard>
    </div>
  );
}
