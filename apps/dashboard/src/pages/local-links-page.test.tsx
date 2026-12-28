import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FakeApi, user } from '../testing/fake-api';
import { renderApp } from '../testing/render-app';
import { answerConfirm, pickFromMenu } from '../testing/row-menu';

const AT = '2026-10-09T09:00:00.000Z';
const recently = () => new Date(Date.now() - 10_000).toISOString();

const device = (overrides: Record<string, unknown> = {}) => ({
  id: 'd1',
  name: 'alice-mbp',
  createdAt: AT,
  lastSeenAt: recently(),
  ...overrides,
});

const link = (overrides: Record<string, unknown> = {}) => ({
  id: 'l1',
  device: { id: 'd1', name: 'alice-mbp' },
  project: 'web',
  path: '/Users/alice/work/web',
  status: 'active',
  approvedAt: AT,
  current: { version: 3, sharedVersion: 1 },
  lastWritten: { version: 3, sharedVersion: 1, at: AT },
  lastState: { state: 'ok', message: null, at: AT },
  overwriteRequested: false,
  createdAt: AT,
  ...overrides,
});

const project = (name: string) => ({
  name,
  displayName: `${name} 앱`,
  kind: 'app',
  environments: ['local', 'development', 'production'],
});

function server(devices: unknown[], links: unknown[]) {
  return new FakeApi()
    .reply('GET', '/api/v1/me', { status: 200, body: user() })
    .reply('GET', '/api/v1/projects', {
      status: 200,
      body: { projects: [project('web'), project('api')] },
    })
    .reply('GET', '/api/v1/me/devices', { status: 200, body: { devices } })
    .reply('GET', '/api/v1/me/local-links', { status: 200, body: { links } });
}

const linkRow = async (path: string) =>
  (await screen.findByText(path)).closest('li') as HTMLElement;

describe('내 로컬 연결', () => {
  it('위쪽 메뉴에서 들어가 PC마다 실행 여부와 그 PC의 연결 상태를 본다', async () => {
    const api = server(
      [device(), device({ id: 'd2', name: 'desk', lastSeenAt: '2026-01-01T00:00:00.000Z' })],
      [
        link(),
        link({
          id: 'l2',
          project: 'api',
          path: '/Users/alice/work/api',
          current: { version: 5, sharedVersion: 1 },
          lastWritten: { version: 4, sharedVersion: 1, at: AT },
        }),
      ],
    );
    const { user: actor } = renderApp('/', api);

    await actor.click(await screen.findByRole('link', { name: '내 로컬 연결' }));

    expect(await screen.findByRole('heading', { name: '내 로컬 연결' })).toBeInTheDocument();
    const mbp = within(await screen.findByRole('region', { name: 'alice-mbp' }));
    expect(mbp.getByText('에이전트 실행 중')).toBeInTheDocument();
    expect(mbp.getByText('/Users/alice/work/web')).toBeInTheDocument();
    expect(mbp.getByText('/Users/alice/work/api')).toBeInTheDocument();
    const desk = within(screen.getByRole('region', { name: 'desk' }));
    expect(desk.queryByText('에이전트 실행 중')).not.toBeInTheDocument();
    expect(desk.getByText(/꺼져 있음/)).toBeInTheDocument();
    expect(desk.getByText('이 PC에는 연결이 없습니다.')).toBeInTheDocument();

    expect(
      within(await linkRow('/Users/alice/work/web')).getByText(/v3 반영됨/),
    ).toBeInTheDocument();
    expect(
      within(await linkRow('/Users/alice/work/api')).getByText(/v5 반영 대기/),
    ).toBeInTheDocument();
  });

  it('기기가 없으면 senv agent install을 안내하고 연결 추가를 막는다', async () => {
    renderApp('/me/local', server([], []));

    expect(await screen.findByText(/senv agent install/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '연결 추가' })).toBeDisabled();
  });

  it('승인 대기 연결은 PC에서 승인하는 명령을, 고친 파일은 이유와 덮어쓰기를 보여준다', async () => {
    const api = server(
      [device()],
      [
        link({
          id: 'l2',
          status: 'pending',
          approvedAt: null,
          lastWritten: null,
          lastState: null,
          path: '/p',
        }),
        link({
          id: 'l3',
          path: '/m',
          lastState: {
            state: 'modified',
            message: '직접 고친 것 같아 덮어쓰지 않았습니다',
            at: AT,
          },
        }),
      ],
    ).reply('POST', '/api/v1/me/local-links/l3/overwrite', {
      status: 200,
      body: link({ id: 'l3', path: '/m', overwriteRequested: true }),
    });
    const { user: actor } = renderApp('/me/local', api);

    const waiting = within(await linkRow('/p'));
    expect(waiting.getByText('senv link approve l2')).toBeInTheDocument();
    expect(waiting.getByRole('button', { name: /복사/ })).toBeInTheDocument();
    const modified = await linkRow('/m');
    expect(within(modified).getByText(/직접 고친 것 같아/)).toBeInTheDocument();

    await actor.click(within(modified).getByRole('button', { name: '/m 덮어쓰기' }));

    await waitFor(() =>
      expect(
        api.requests.some((r) => r.method === 'POST' && r.path.endsWith('/l3/overwrite')),
      ).toBe(true),
    );
  });

  it('연결 추가: 기기·프로젝트·폴더 경로를 보내고, 절대 경로가 아니면 막는다', async () => {
    const api = server([device()], []).reply('POST', '/api/v1/me/local-links', {
      status: 201,
      body: link({ status: 'pending', approvedAt: null }),
    });
    const { user: actor } = renderApp('/me/local', api);

    await actor.click(await screen.findByRole('button', { name: '연결 추가' }));
    const dialog = await screen.findByRole('dialog');
    await actor.selectOptions(within(dialog).getByRole('combobox', { name: '프로젝트' }), 'api');
    const path = within(dialog).getByRole('textbox', { name: '폴더 경로' });
    await actor.type(path, 'work/api');
    expect(within(dialog).getByText(/절대 경로여야 합니다/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '추가' })).toBeDisabled();

    await actor.clear(path);
    await actor.type(path, '/Users/alice/work/api');
    await actor.click(within(dialog).getByRole('button', { name: '추가' }));

    await waitFor(() =>
      expect(api.requests.find((r) => r.method === 'POST')?.body).toEqual({
        deviceId: 'd1',
        project: 'api',
        path: '/Users/alice/work/api',
      }),
    );
    expect(await screen.findByText(/senv link approve/)).toBeInTheDocument();
  });

  it('일시정지는 바로 하고, 연결을 지울 때는 한 번 더 확인한다', async () => {
    const api = server([device()], [link()])
      .reply('PATCH', '/api/v1/me/local-links/l1', {
        status: 200,
        body: link({ status: 'paused' }),
      })
      .reply('DELETE', '/api/v1/me/local-links/l1', { status: 204 });
    const { user: actor } = renderApp('/me/local', api);

    await pickFromMenu(actor, '/Users/alice/work/web', '일시정지');
    await waitFor(() =>
      expect(api.requests.find((r) => r.method === 'PATCH')?.body).toEqual({ paused: true }),
    );
    await pickFromMenu(actor, '/Users/alice/work/web', '연결 삭제');
    expect(api.requests.some((r) => r.method === 'DELETE')).toBe(false);
    await answerConfirm(actor, '연결 삭제');
    await waitFor(() => expect(api.requests.some((r) => r.method === 'DELETE')).toBe(true));
  });

  it('PC를 지울 때는 폴더 연결도 끊긴다고 알리고 한 번 더 확인한다', async () => {
    const api = server([device()], [link()]).reply('DELETE', '/api/v1/me/devices/d1', {
      status: 204,
    });
    const { user: actor } = renderApp('/me/local', api);

    await pickFromMenu(actor, 'alice-mbp', 'PC 삭제');
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('폴더 연결도 함께 끊깁니다');
    expect(api.requests.some((r) => r.method === 'DELETE')).toBe(false);
    await answerConfirm(actor, 'PC 삭제');
    await waitFor(() => expect(api.requests.some((r) => r.method === 'DELETE')).toBe(true));
  });
});

describe('프로젝트 화면의 내 PC 상태', () => {
  const projectWith = (overrides: Record<string, unknown>) => {
    const api = server([device()], [link(overrides)]).reply('GET', '/api/v1/projects/web', {
      status: 200,
      body: project('web'),
    });
    for (const env of ['local', 'development', 'production']) {
      api.reply('GET', `/api/v1/projects/web/envs/${env}`, {
        status: 200,
        body: {
          project: 'web',
          env,
          version: env === 'local' ? 4 : 0,
          variables: env === 'local' ? { API_URL: 'http://localhost:3000' } : {},
        },
      });
    }
    return api;
  };
  const current = { version: 4, sharedVersion: 1 };

  it.each([
    ['아직 반영되지 않은 버전', { current }, '내 PC에 local v4 반영 대기'],
    ['반영된 버전', { current, lastWritten: { ...current, at: AT } }, '내 PC에 local v4 반영됨'],
    ['한 번도 쓰지 않음', { current, lastWritten: null }, '내 PC에 아직 쓰지 않음'],
    ['승인 대기', { status: 'pending', approvedAt: null }, '내 PC에서 승인이 필요합니다'],
    ['일시정지', { status: 'paused' }, '내 PC 자동 받기 일시정지'],
    [
      '손볼 것이 있는 연결',
      { lastState: { state: 'modified', message: '직접 고침', at: AT } },
      '내 PC 연결을 확인하세요',
    ],
  ])('%s: 표 위에서 알려주고 내 로컬 연결로 보낸다', async (_, overrides, text) => {
    renderApp('/projects/web', projectWith(overrides));
    expect(await screen.findByRole('link', { name: text })).toHaveAttribute('href', '/me/local');
  });
});
