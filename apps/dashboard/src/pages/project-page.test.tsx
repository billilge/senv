// biome-ignore-all lint/suspicious/noTemplateCurlyInString: ${shared.KEY} 참조 문법을 글자 그대로 쓴다
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeApi, user } from '../testing/fake-api';
import { renderApp } from '../testing/render-app';

const ENVS = ['local', 'development', 'production'] as const;

function projectServer(
  name: string,
  values: Record<(typeof ENVS)[number], { version: number; variables: Record<string, string> }>,
  kind = 'app',
) {
  const api = new FakeApi()
    .reply('GET', '/api/v1/me', { status: 200, body: user() })
    .reply('GET', `/api/v1/projects/${name}`, {
      status: 200,
      body: { name, displayName: `${name} 앱`, kind, environments: [...ENVS] },
    });
  for (const env of ENVS) {
    api.reply('GET', `/api/v1/projects/${name}/envs/${env}`, {
      status: 200,
      body: { project: name, env, ...values[env] },
    });
  }
  return api;
}

const webValues = {
  local: { version: 2, variables: { API_URL: 'http://localhost:3000', DEBUG: 'true' } },
  development: { version: 1, variables: { API_URL: 'https://dev.api', DEBUG: 'true' } },
  production: { version: 0, variables: {} },
};

const row = (key: string) => {
  const cell = screen.getByRole('rowheader', { name: key });
  return cell.closest('tr') as HTMLTableRowElement;
};

afterEach(() => {
  vi.useRealTimers();
});

describe('키 × 환경 매트릭스', () => {
  it('키를 행으로, 환경을 열로 그리고 열 머리글에 현재 버전을 보여준다', async () => {
    renderApp('/projects/web', projectServer('web', webValues));

    expect(await screen.findByRole('columnheader', { name: /local.*v2/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /development.*v1/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /production.*게시 전/ })).toBeInTheDocument();
    expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual([
      'API_URL',
      'DEBUG',
    ]);
  });

  it('값은 가려서 보여주고, 없는 칸은 값 없음으로 표시한다', async () => {
    renderApp('/projects/web', projectServer('web', webValues));
    await screen.findByRole('rowheader', { name: 'API_URL' });

    const apiUrl = within(row('API_URL'));
    expect(apiUrl.getAllByText('••••••••')).toHaveLength(2);
    expect(apiUrl.getByText('값 없음')).toBeInTheDocument();
    expect(screen.queryByText('http://localhost:3000')).not.toBeInTheDocument();
  });

  it('왼쪽 환경과 값이 같으면 뒤쪽 칸에 한 번만 알려준다', async () => {
    renderApp('/projects/web', projectServer('web', webValues));
    await screen.findByRole('rowheader', { name: 'DEBUG' });
    expect(within(row('DEBUG')).getByText('local과 같음')).toBeInTheDocument();
    expect(within(row('DEBUG')).queryByText(/development와 같음/)).not.toBeInTheDocument();
    expect(within(row('API_URL')).queryByText(/같음/)).not.toBeInTheDocument();
  });

  it('보기를 누르면 그 칸의 값을 30초 동안 보여준다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const actor = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/projects/web', projectServer('web', webValues));

    await actor.click(await screen.findByRole('button', { name: 'API_URL local 값 보기' }));
    expect(screen.getByText('http://localhost:3000')).toBeInTheDocument();
    expect(screen.queryByText('https://dev.api')).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(screen.queryByText('http://localhost:3000')).not.toBeInTheDocument();
  });

  it('아직 아무 값도 없어도 환경 열과 편집 버튼은 그대로 두고 비어 있다고 안내한다', async () => {
    const empty = { version: 0, variables: {} };
    renderApp(
      '/projects/web',
      projectServer('web', { local: empty, development: empty, production: empty }),
    );
    expect(await screen.findByText(/아직 키가 없습니다/)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /production.*게시 전/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'production 편집' })).toBeInTheDocument();
  });

  it('빈 칸의 넣기를 누르면 그 환경의 편집이 열리고 그 키를 바로 입력할 수 있다', async () => {
    const { user: actor } = renderApp('/projects/web', projectServer('web', webValues));

    await actor.click(await screen.findByRole('button', { name: 'DEBUG production 값 넣기' }));

    expect(screen.getByRole('heading', { name: /production 편집/ })).toBeInTheDocument();
    const input = screen.getByRole('textbox', { name: 'DEBUG 값' });
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('textbox', { name: 'API_URL 값' })).not.toBeInTheDocument();
  });

  it('표 위에서 키 개수와, 게시를 막는 필수 값이 어느 환경에 없는지 알려준다', async () => {
    const schema = (optionalIn: string[]) => ({
      status: 200,
      body: {
        publicPrefixes: [],
        keys: [
          {
            key: 'API_URL',
            type: 'url',
            visibility: 'secret',
            required: true,
            optionalIn,
            buildTime: false,
            description: 'API 주소',
          },
        ],
      },
    });
    const api = projectServer('web', webValues).reply(
      'GET',
      '/api/v1/projects/web/schema',
      schema([]),
    );
    const { unmount } = renderApp('/projects/web', api);
    expect(await screen.findByText('production에 필수 값 1개가 없습니다')).toBeInTheDocument();
    expect(screen.getByText('키 2개')).toBeInTheDocument();
    const apiUrl = screen.getByRole('rowheader', { name: /API_URL/ });
    expect(apiUrl).toHaveTextContent('API 주소');
    expect(
      within(apiUrl.closest('tr') as HTMLElement).getByText('필수 값 없음'),
    ).toBeInTheDocument();
    unmount();

    const relaxed = projectServer('web', webValues).reply(
      'GET',
      '/api/v1/projects/web/schema',
      schema(['production']),
    );
    renderApp('/projects/web', relaxed);
    expect(await screen.findByText('필수 값이 모두 있습니다')).toBeInTheDocument();
    expect(screen.queryByText('필수 값 없음')).not.toBeInTheDocument();
  });

  it('공유 그룹 화면은 ${shared.KEY}로 참조하는 법을 알려준다', async () => {
    renderApp('/projects/shared', projectServer('shared', webValues, 'shared'));
    expect(await screen.findByText(/\$\{shared\.API_URL\}/)).toBeInTheDocument();
  });

  it('없는 프로젝트면 서버의 안내를 보여준다', async () => {
    const api = new FakeApi()
      .reply('GET', '/api/v1/me', { status: 200, body: user() })
      .reply('GET', '/api/v1/projects/ghost', {
        status: 404,
        body: { code: 'project_not_found', message: '프로젝트가 없습니다: ghost' },
      });
    renderApp('/projects/ghost', api);
    expect(await screen.findByText('프로젝트가 없습니다: ghost')).toBeInTheDocument();
  });
});
