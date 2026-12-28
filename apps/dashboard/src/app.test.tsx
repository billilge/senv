import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FakeApi, unauthorized, user } from './testing/fake-api';
import { renderApp } from './testing/render-app';

const projectsReply = { status: 200, body: { projects: [] } };

describe('로그인 상태에 따른 화면', () => {
  it('로그인하지 않았으면 /login으로 보내고 GitHub 로그인 링크를 보여준다', async () => {
    const api = new FakeApi().reply('GET', '/api/v1/me', unauthorized);
    const { history } = renderApp('/projects/web', api);

    expect(await screen.findByRole('link', { name: /GitHub로 로그인/ })).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(new URLSearchParams(history.location.search).get('next')).toBe('/projects/web');
  });

  it('승인 대기 사용자는 승인을 기다린다는 안내만 본다', async () => {
    const api = new FakeApi().reply('GET', '/api/v1/me', {
      status: 200,
      body: user({ status: 'pending' }),
    });
    renderApp('/', api);
    expect(
      await screen.findByRole('heading', { name: '관리자 승인을 기다리고 있습니다' }),
    ).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByText('alice')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '프로젝트' })).not.toBeInTheDocument();
  });

  it('승인 대기 사용자는 새로고침하지 않고 승인됐는지 확인할 수 있다', async () => {
    const api = new FakeApi()
      .reply(
        'GET',
        '/api/v1/me',
        { status: 200, body: user({ status: 'pending' }) },
        { status: 200, body: user() },
      )
      .reply('GET', '/api/v1/projects', projectsReply);
    const { user: actor } = renderApp('/', api);

    await actor.click(await screen.findByRole('button', { name: '승인됐는지 확인' }));
    expect(await screen.findByRole('heading', { name: '프로젝트' })).toBeInTheDocument();
  });

  it('활성 사용자는 위쪽 헤더에서 앱 이름·프로젝트 메뉴와 자기 사용자 메뉴를 본다', async () => {
    const api = new FakeApi()
      .reply('GET', '/api/v1/me', { status: 200, body: user() })
      .reply('GET', '/api/v1/projects', projectsReply);
    const { user: actor } = renderApp('/', api);

    const header = await screen.findByRole('banner');
    expect(within(header).getByRole('link', { name: 'Stream Env Control' })).toHaveAttribute(
      'href',
      '/',
    );
    const tabs = within(header).getByRole('navigation', { name: '주 메뉴' });
    const projectsTab = within(tabs).getByRole('link', { name: /^프로젝트/ });
    expect(projectsTab).toHaveAttribute('href', '/');
    expect(projectsTab).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('main')).toBeInTheDocument();

    await actor.click(within(header).getByRole('button', { name: /alice/ }));
    expect(await screen.findByRole('menuitem', { name: '로그아웃' })).toBeInTheDocument();
  });

  it('로그아웃하면 서버에 알리고 로그인 화면으로 간다', async () => {
    let loggedOut = false;
    const api = new FakeApi()
      .on('GET', '/api/v1/me', () => (loggedOut ? unauthorized : { status: 200, body: user() }))
      .reply('GET', '/api/v1/projects', projectsReply)
      .on('POST', '/api/v1/auth/logout', () => {
        loggedOut = true;
        return { status: 204 };
      });
    const { user: actor, history } = renderApp('/', api);

    await actor.click(await screen.findByRole('button', { name: /alice/ }));
    await actor.click(await screen.findByRole('menuitem', { name: '로그아웃' }));

    await waitFor(() => expect(history.location.pathname).toBe('/login'));
    expect(api.requests.some((r) => r.method === 'POST' && r.path === '/api/v1/auth/logout')).toBe(
      true,
    );
  });

  it('관리자에게만 사용자 관리 메뉴가 보인다', async () => {
    const memberApi = new FakeApi()
      .reply('GET', '/api/v1/me', { status: 200, body: user() })
      .reply('GET', '/api/v1/projects', projectsReply);
    const { unmount } = renderApp('/', memberApi);
    await screen.findByText('alice');
    expect(screen.queryByRole('link', { name: /^사용자 관리/ })).not.toBeInTheDocument();
    unmount();

    const adminApi = new FakeApi()
      .reply('GET', '/api/v1/me', { status: 200, body: user({ login: 'boss', role: 'admin' }) })
      .reply('GET', '/api/v1/projects', projectsReply);
    renderApp('/', adminApi);
    expect(await screen.findByRole('link', { name: /^사용자 관리/ })).toBeInTheDocument();
  });

  it('승인을 기다리는 사람이 있을 때만 사용자 관리 메뉴에 인원을 붙인다', async () => {
    const api = new FakeApi()
      .reply('GET', '/api/v1/me', { status: 200, body: user({ role: 'admin' }) })
      .reply('GET', '/api/v1/projects', {
        status: 200,
        body: {
          projects: ['server', 'web'].map((name) => ({
            name,
            displayName: name,
            kind: 'app',
            environments: ['local', 'development', 'production'],
          })),
        },
      })
      .reply('GET', '/api/v1/users', {
        status: 200,
        body: { users: [user({ id: 'u2', login: 'bob', status: 'pending' }), user()] },
      });
    renderApp('/', api);

    expect(await screen.findByRole('link', { name: /^사용자 관리.*1/ })).toBeInTheDocument();
    // 할 일이 아닌 프로젝트 수는 붙이지 않는다
    await screen.findByRole('link', { name: 'server' });
    const menu = screen.getByRole('navigation', { name: '주 메뉴' });
    expect(within(menu).getByRole('link', { name: '프로젝트' })).toBeInTheDocument();
  });
});

describe('프로젝트 안의 둘째 줄 (이름과 탭)', () => {
  const project = (name: string, displayName: string) => ({
    name,
    displayName,
    kind: 'app',
    environments: ['local', 'development', 'production'],
  });

  /** web의 값 화면까지 그릴 수 있는 서버. 두 프로젝트가 있다 */
  const server = () => {
    const web = project('web', 'Stream 웹');
    const api = project('server', 'Stream API');
    const fake = new FakeApi()
      .reply('GET', '/api/v1/me', { status: 200, body: user() })
      .reply('GET', '/api/v1/projects', { status: 200, body: { projects: [api, web] } });
    for (const info of [web, api]) {
      fake.reply('GET', `/api/v1/projects/${info.name}`, { status: 200, body: info });
      for (const env of info.environments) {
        fake.reply('GET', `/api/v1/projects/${info.name}/envs/${env}`, {
          status: 200,
          body: { project: info.name, env, version: 0, variables: {} },
        });
        fake.reply('GET', `/api/v1/projects/${info.name}/envs/${env}/versions`, {
          status: 200,
          body: { versions: [] },
        });
      }
    }
    return fake;
  };

  it('프로젝트 밖에서는 보이지 않고, 안에서는 지금 탭 하나만 선택된 것으로 표시한다', async () => {
    const { unmount } = renderApp('/', server());
    await screen.findByRole('link', { name: 'web' });
    expect(screen.queryByRole('navigation', { name: '프로젝트 메뉴' })).not.toBeInTheDocument();
    unmount();

    renderApp('/projects/web/history', server());
    const tabs = await screen.findByRole('navigation', { name: '프로젝트 메뉴' });
    expect(screen.getByRole('banner')).toContainElement(tabs);
    expect(await screen.findByText('Stream 웹')).toBeInTheDocument();
    const current = within(tabs)
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current.map((link) => link.textContent)).toEqual(['버전 기록']);
    // 위쪽 메뉴에서는 프로젝트가 선택된 채로 남는다
    expect(
      within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', {
        name: '프로젝트',
      }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('프로젝트 이름을 눌러 다른 프로젝트나 공유 그룹으로 바로 옮긴다', async () => {
    const { user: actor, history } = renderApp('/projects/web', server());

    await actor.click(await screen.findByRole('button', { name: /^web, 다른 프로젝트로 이동/ }));
    expect(await screen.findByRole('menuitemradio', { name: /^shared/ })).toBeInTheDocument();
    await actor.click(await screen.findByRole('menuitemradio', { name: /^server/ }));

    await waitFor(() => expect(history.location.pathname).toBe('/projects/server'));
    expect(await screen.findByText('Stream API')).toBeInTheDocument();
  });

  it('공유 그룹에는 배포 탭이 없다', async () => {
    renderApp('/projects/shared', server());
    const tabs = await screen.findByRole('navigation', { name: '프로젝트 메뉴' });
    expect(within(tabs).queryByRole('link', { name: '배포' })).not.toBeInTheDocument();
  });
});
