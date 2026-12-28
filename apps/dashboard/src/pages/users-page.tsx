import { CircleSlashIcon, PersonIcon } from '@primer/octicons-react';
import { ActionList, ActionMenu, Avatar, Banner, Button, Flash } from '@primer/react';
import { SenvApiError, unwrap } from '@senv/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../api-context';
import { ME_QUERY_KEY, type User, useMe } from '../auth/use-me';
import table from '../ui/data-table.module.css';
import { Loading, PageTitle, WithSidebar } from '../ui/page';
import { RowMenu } from '../ui/row-menu';
import { USERS_QUERY_KEY, useUsers } from '../users/queries';
import { RoleAssignments } from '../users/role-assignments';
import styles from './users-page.module.css';

const ROLE = { admin: '관리자', member: '멤버' } as const;

type UserAction =
  | { kind: 'activate'; user: User }
  | { kind: 'disable'; user: User }
  | { kind: 'role'; user: User; role: User['role'] };

/** 관리자의 사용자 관리: 승인, 비활성화, 역할 변경 (PRD 7.1) */
export function UsersPage() {
  const api = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  const users = useUsers();
  const act = useMutation({
    mutationFn: (action: UserAction) => {
      const params = { path: { id: action.user.id } };
      switch (action.kind) {
        case 'activate':
          return unwrap(api.POST('/api/v1/users/{id}/activate', { params }));
        case 'disable':
          return unwrap(api.POST('/api/v1/users/{id}/disable', { params }));
        case 'role':
          return unwrap(
            api.PUT('/api/v1/users/{id}/role', { params, body: { role: action.role } }),
          );
      }
    },
    onSuccess: async (_, action) => {
      await queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      // 자기 역할을 바꿨으면 화면 권한도 다시 받는다
      if (action.user.id === me.data?.id) {
        await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      }
    },
  });

  if (users.isPending) return <Loading />;
  if (users.isError) {
    return (
      <Flash variant="danger">
        {users.error instanceof SenvApiError
          ? users.error.message
          : '사용자 목록을 불러오지 못했습니다.'}
      </Flash>
    );
  }

  const pending = users.data.users.filter((user) => user.status === 'pending');
  const members = users.data.users.filter((user) => user.status === 'active');
  const disabled = users.data.users.filter((user) => user.status === 'disabled');

  return (
    <WithSidebar sidebar={<RoleAssignments />}>
      <PageTitle title="사용자 관리" description="승인한 사람만 값을 보고 내려받을 수 있습니다." />
      {act.isError && (
        <Banner
          variant="critical"
          title={act.error instanceof SenvApiError ? act.error.message : '처리하지 못했습니다.'}
        />
      )}
      {pending.length > 0 && (
        <section aria-labelledby="pending-title" className={styles.group}>
          <h3 id="pending-title" className={styles.groupTitle}>
            승인을 기다리는 사람 {pending.length}명
          </h3>
          <ul className={styles.pending}>
            {pending.map((user) => (
              <li key={user.id} className={styles.pendingRow}>
                <Person user={user} size={32} />
                <Button
                  variant="primary"
                  aria-label={`${user.login} 승인`}
                  disabled={act.isPending}
                  onClick={() => act.mutate({ kind: 'activate', user })}
                >
                  승인
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="members-title" className={styles.group}>
        <h3 id="members-title" className={styles.groupTitle}>
          쓰고 있는 사람 {members.length}명
        </h3>
        <div className={table.container}>
          <table className={table.table}>
            <thead>
              <tr>
                <th scope="col">사용자</th>
                <th scope="col">역할</th>
                <th scope="col" className={table.actions}>
                  관리
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((user) => (
                <tr key={user.id}>
                  <th scope="row">
                    <Person user={user} size={24} isMe={user.id === me.data?.id} />
                  </th>
                  <td>
                    <RolePicker
                      user={user}
                      disabled={act.isPending}
                      onChange={(role) => act.mutate({ kind: 'role', user, role })}
                    />
                  </td>
                  <td className={table.actions}>
                    {/* 자기 자신은 서버가 막으므로 메뉴를 두지 않는다 */}
                    {user.id !== me.data?.id && (
                      <RowMenu
                        label={user.login}
                        items={[
                          {
                            label: '비활성화',
                            icon: CircleSlashIcon,
                            disabled: act.isPending,
                            onSelect: () => act.mutate({ kind: 'disable', user }),
                            danger: {
                              title: `${user.login}을(를) 비활성화할까요?`,
                              body: '바로 로그아웃되고 값을 볼 수 없습니다. 나중에 다시 활성화할 수 있습니다.',
                              confirm: '비활성화',
                            },
                          },
                        ]}
                      />
                    )}
                  </td>
                </tr>
              ))}
              {disabled.map((user) => (
                <tr key={user.id} className={styles.disabled}>
                  <th scope="row">
                    <Person user={user} size={24} />
                  </th>
                  <td>
                    <span className={styles.off}>비활성</span>
                  </td>
                  <td className={table.actions}>
                    <Button
                      size="small"
                      aria-label={`${user.login} 다시 활성화`}
                      disabled={act.isPending}
                      onClick={() => act.mutate({ kind: 'activate', user })}
                    >
                      다시 활성화
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </WithSidebar>
  );
}

function Person({ user, size, isMe }: { user: User; size: 24 | 32; isMe?: boolean }) {
  return (
    <span className={styles.person}>
      {user.avatarUrl ? (
        <Avatar src={user.avatarUrl} alt="" size={size} />
      ) : (
        <PersonIcon size={size === 32 ? 24 : 16} />
      )}
      <span className={table.name}>{user.login}</span>
      <span className={table.muted}>{[user.name, isMe && '나'].filter(Boolean).join(' · ')}</span>
    </span>
  );
}

/** 역할은 지금 값이 곧 버튼이다. 눌러서 다른 역할을 고른다 */
function RolePicker({
  user,
  disabled,
  onChange,
}: {
  user: User;
  disabled: boolean;
  onChange: (role: User['role']) => void;
}) {
  return (
    <ActionMenu>
      <ActionMenu.Button
        size="small"
        variant="invisible"
        className={styles.role}
        disabled={disabled}
        aria-label={`${user.login} 역할: ${ROLE[user.role]}`}
      >
        {ROLE[user.role]}
      </ActionMenu.Button>
      <ActionMenu.Overlay width="medium">
        <ActionList selectionVariant="single">
          {(['member', 'admin'] as const).map((role) => (
            <ActionList.Item
              key={role}
              selected={user.role === role}
              onSelect={() => user.role !== role && onChange(role)}
            >
              {ROLE[role]}
              <ActionList.Description variant="block">
                {role === 'admin'
                  ? '사용자, 배포 대상, 프로젝트까지 관리합니다'
                  : '값을 보고, 고치고, 게시합니다'}
              </ActionList.Description>
            </ActionList.Item>
          ))}
        </ActionList>
      </ActionMenu.Overlay>
    </ActionMenu>
  );
}
