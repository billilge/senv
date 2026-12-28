import {
  ChecklistIcon,
  HistoryIcon,
  KeyIcon,
  RepoIcon,
  RocketIcon,
  StackIcon,
  TableIcon,
} from '@primer/octicons-react';
import { ActionList, ActionMenu, Avatar, CounterLabel, Text, UnderlineNav } from '@primer/react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { useApi } from '../api-context';
import { type User, useMe } from '../auth/use-me';
import { PendingPage } from '../pages/pending-page';
import { useProject, useProjects } from '../project/queries';
import { Loading } from '../ui/page';
import { useUsers } from '../users/queries';
import classes from './app-layout.module.css';

/**
 * Link는 하위 주소에서도 스스로 aria-current를 붙인다. 버전 기록을 볼 때 상위 주소인 "값" 탭까지
 * 선택된 것처럼 보이므로, 정확히 일치할 때만 붙이게 하고 나머지는 직접 정한다
 */
const EXACT = { exact: true };

/** 로그인이 필요한 영역. 로그인하지 않았으면 /login으로, 승인 대기면 안내만 보여준다 */
export function AppLayout() {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) return <Loading />;
  if (me.isError) return <Text>사용자 정보를 불러오지 못했습니다.</Text>;
  if (!me.data) {
    // 이동하는 동안 이 레이아웃이 잠깐 남아 있으면 /login 주소를 다시 next에 담아 끝없이 이동하게 된다
    if (location.pathname === '/login') return null;
    return <Navigate to="/login" search={{ next: location.href }} replace />;
  }

  const active = me.data.status === 'active';
  return (
    <>
      <TopBar me={me.data} showNav={active} />
      <main className={classes.main}>
        {active ? <Outlet /> : <PendingPage login={me.data.login} />}
      </main>
    </>
  );
}

/** 위 줄은 앱 이름·주 메뉴·사용자 메뉴. 프로젝트 안에서는 프로젝트 이름과 탭이 아래 줄에 붙는다 */
function TopBar({ me, showNav }: { me: User; showNav: boolean }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = me.role === 'admin';
  const users = useUsers({ enabled: showNav && isAdmin });
  const pendingCount = users.data?.users.filter((user) => user.status === 'pending').length ?? 0;
  const project = pathname.match(/^\/projects\/([^/]+)(?:\/([a-z]+))?/);

  const logout = async () => {
    await api.POST('/api/v1/auth/logout');
    queryClient.clear();
    await navigate({ to: '/login' });
  };

  const item = (to: string, label: string, current: boolean, counter?: number) => (
    <Link
      to={to}
      className={classes.navItem}
      activeOptions={EXACT}
      aria-current={current ? 'page' : undefined}
    >
      {label}
      {counter ? <CounterLabel>{counter}</CounterLabel> : null}
    </Link>
  );

  return (
    <header className={classes.header}>
      <div className={classes.inner}>
        <div className={classes.top}>
          <Link to="/" className={classes.brand}>
            <KeyIcon size={20} />
            Stream Env Control
          </Link>
          {showNav && (
            <nav aria-label="주 메뉴" className={classes.nav}>
              {item('/', '프로젝트', pathname === '/' || project !== null)}
              {isAdmin &&
                item('/admin/users', '사용자 관리', pathname === '/admin/users', pendingCount)}
              {isAdmin && item('/admin/targets', '배포 대상', pathname === '/admin/targets')}
              {item('/me/local', '내 로컬 연결', pathname === '/me/local')}
              {item('/guide', '가이드', pathname === '/guide')}
            </nav>
          )}
          <div className={classes.user}>
            <ActionMenu>
              <ActionMenu.Button
                variant="invisible"
                leadingVisual={
                  me.avatarUrl ? () => <Avatar src={me.avatarUrl ?? ''} alt="" /> : undefined
                }
              >
                {me.login}
              </ActionMenu.Button>
              <ActionMenu.Overlay align="end">
                <ActionList>
                  <ActionList.Item variant="danger" onSelect={logout}>
                    로그아웃
                  </ActionList.Item>
                </ActionList>
              </ActionMenu.Overlay>
            </ActionMenu>
          </div>
        </div>
        {showNav && project?.[1] && <ProjectBar name={project[1]} tab={project[2] ?? 'values'} />}
      </div>
    </header>
  );
}

/** 프로젝트 안에서만 보이는 둘째 줄. 이름을 누르면 다른 프로젝트로 바로 옮긴다 */
function ProjectBar({ name, tab }: { name: string; tab: string }) {
  const info = useProject(name);
  const projects = useProjects();
  const navigate = useNavigate();
  const shared = name === 'shared';
  const Icon = shared ? StackIcon : RepoIcon;
  const go = (project: string) => navigate({ to: '/projects/$project', params: { project } });
  const current = (value: string) => (tab === value ? 'page' : undefined);
  const link = { as: Link, activeOptions: EXACT };

  return (
    <div className={classes.projectBar}>
      <div className={classes.project}>
        <h2 className={classes.projectName}>
          <ActionMenu>
            <ActionMenu.Button
              variant="invisible"
              leadingVisual={Icon}
              aria-label={`${name}, 다른 프로젝트로 이동`}
            >
              {name}
            </ActionMenu.Button>
            <ActionMenu.Overlay width="small">
              <ActionList selectionVariant="single">
                {(projects.data?.projects ?? []).map((other) => (
                  <ActionList.Item
                    key={other.name}
                    selected={other.name === name}
                    onSelect={() => go(other.name)}
                  >
                    {other.name}
                    <ActionList.Description>{other.displayName}</ActionList.Description>
                  </ActionList.Item>
                ))}
                <ActionList.Divider />
                <ActionList.Item selected={shared} onSelect={() => go('shared')}>
                  shared
                  <ActionList.Description>공유 그룹</ActionList.Description>
                </ActionList.Item>
              </ActionList>
            </ActionMenu.Overlay>
          </ActionMenu>
        </h2>
        <span className={classes.projectNote}>{info.data?.displayName}</span>
      </div>
      <UnderlineNav aria-label="프로젝트 메뉴" className={classes.tabs}>
        <UnderlineNav.Item
          {...link}
          to={`/projects/${name}`}
          icon={TableIcon}
          aria-current={current('values')}
        >
          값
        </UnderlineNav.Item>
        <UnderlineNav.Item
          {...link}
          to={`/projects/${name}/history`}
          icon={HistoryIcon}
          aria-current={current('history')}
        >
          버전 기록
        </UnderlineNav.Item>
        <UnderlineNav.Item
          {...link}
          to={`/projects/${name}/schema`}
          icon={ChecklistIcon}
          aria-current={current('schema')}
        >
          키 스키마
        </UnderlineNav.Item>
        {!shared && (
          <UnderlineNav.Item
            {...link}
            to={`/projects/${name}/targets`}
            icon={RocketIcon}
            aria-current={current('targets')}
          >
            배포
          </UnderlineNav.Item>
        )}
      </UnderlineNav>
    </div>
  );
}
