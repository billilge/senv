import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FakeApi, user } from '../testing/fake-api';
import { renderApp } from '../testing/render-app';

const ENVS = ['local', 'development', 'production'] as const;
const at = '2026-10-08T05:30:00.000Z';

const version = (n: number, message: string, login: string | null = 'alice') => ({
  version: n,
  message,
  createdAt: at,
  author: { id: login ? `u-${login}` : 'token_ci', login },
});

/** web 프로젝트 development: v1 {A:1, B:1} → v2 {A:2, C:3} */
function server() {
  const api = new FakeApi()
    .reply('GET', '/api/v1/me', { status: 200, body: user() })
    .reply('GET', '/api/v1/projects', { status: 200, body: { projects: [] } })
    .reply('GET', '/api/v1/projects/web', {
      status: 200,
      body: { name: 'web', displayName: 'Stream 웹', kind: 'app', environments: [...ENVS] },
    })
    .reply('GET', '/api/v1/projects/web/envs/development/versions', {
      status: 200,
      body: { versions: [version(2, 'API 주소 변경', null), version(1, '첫 게시')] },
    })
    .reply('GET', '/api/v1/projects/web/envs/development/versions/1', {
      status: 200,
      body: { project: 'web', env: 'development', version: 1, variables: { A: '1', B: '1' } },
    })
    .reply('GET', '/api/v1/projects/web/envs/development/versions/2', {
      status: 200,
      body: { project: 'web', env: 'development', version: 2, variables: { A: '2', C: '3' } },
    });
  for (const env of ['local', 'production']) {
    api.reply('GET', `/api/v1/projects/web/envs/${env}/versions`, {
      status: 200,
      body: { versions: [] },
    });
  }
  for (const env of ENVS) {
    api.reply('GET', `/api/v1/projects/web/envs/${env}`, {
      status: 200,
      body: { project: 'web', env, version: 0, variables: {} },
    });
  }
  return api;
}

/** 왼쪽 버전 목록의 한 줄 */
const versionItem = (label: RegExp) =>
  within(screen.getByRole('list', { name: 'development 버전' })).getByRole('button', {
    name: label,
  });

describe('버전 기록', () => {
  it('프로젝트 화면의 버전 기록 탭으로 가면 local 환경의 기록부터 보여준다', async () => {
    const { user: actor, history } = renderApp('/projects/web', server());

    await actor.click(await screen.findByRole('link', { name: '버전 기록' }));

    await waitFor(() => expect(history.location.pathname).toBe('/projects/web/history'));
    expect(await screen.findByText(/아직 게시한 버전이 없습니다/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'local' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('버전을 최신부터 메시지·작성자와 함께 보여주고, 최신 버전에 현재 표시를 단다', async () => {
    renderApp('/projects/web/history?env=development', server());

    await screen.findByRole('list', { name: 'development 버전' });
    expect(versionItem(/API 주소 변경/)).toHaveTextContent(/^v2.*현재.*토큰/);
    expect(versionItem(/첫 게시/)).toHaveTextContent(/^v1.*alice/);
    expect(versionItem(/첫 게시/)).not.toHaveTextContent('현재');
  });

  it('환경을 바꾸면 그 환경의 기록을 보여준다', async () => {
    const { user: actor, history } = renderApp('/projects/web/history?env=development', server());
    await screen.findByRole('list', { name: 'development 버전' });

    await actor.click(screen.getByRole('button', { name: 'production' }));

    expect(await screen.findByText(/아직 게시한 버전이 없습니다/)).toBeInTheDocument();
    expect(new URLSearchParams(history.location.search).get('env')).toBe('production');
  });

  it('가장 최근 버전에서 바뀐 키를 바로 보여주고, 값은 눌러야 보인다', async () => {
    const { user: actor } = renderApp('/projects/web/history?env=development', server());

    const detail = within(await screen.findByRole('region', { name: 'v1에서 v2로' }));
    expect(versionItem(/API 주소 변경/)).toHaveAttribute('aria-current', 'true');
    expect((await detail.findByText('A')).closest('li')).toHaveTextContent('변경');
    expect(detail.getByText('B').closest('li')).toHaveTextContent('삭제');
    expect(detail.getByText('C').closest('li')).toHaveTextContent('추가');
    expect(detail.queryByText('2')).not.toBeInTheDocument();
    // 지금 쓰는 버전으로는 되돌릴 것이 없다
    expect(detail.queryByRole('button', { name: /되돌리기/ })).not.toBeInTheDocument();

    await actor.click(detail.getByRole('button', { name: 'A 값 보기' }));
    expect(detail.getByText('1')).toBeInTheDocument();
    expect(detail.getByText('2')).toBeInTheDocument();
  });

  it('목록에서 버전을 고르면 그 버전에서 바뀐 키로 바뀐다', async () => {
    const { user: actor } = renderApp('/projects/web/history?env=development', server());
    await screen.findByRole('region', { name: 'v1에서 v2로' });

    await actor.click(versionItem(/첫 게시/));

    const detail = within(screen.getByRole('region', { name: '첫 버전에 들어간 키' }));
    expect((await detail.findByText('B')).closest('li')).toHaveTextContent('추가');
    expect(versionItem(/첫 게시/)).toHaveAttribute('aria-current', 'true');
    expect(versionItem(/API 주소 변경/)).not.toHaveAttribute('aria-current', 'true');
    expect(detail.getByRole('button', { name: 'v1로 되돌리기' })).toBeInTheDocument();
  });

  it('되돌리면 바뀔 내용을 확인한 뒤 기준 버전과 함께 요청하고 결과를 알려준다', async () => {
    const api = server().reply('POST', '/api/v1/projects/web/envs/development/rollback', {
      status: 201,
      body: { version: 3, diff: { added: ['B'], removed: ['C'], changed: ['A'], unchanged: [] } },
    });
    const { user: actor } = renderApp('/projects/web/history?env=development', api);

    await screen.findByRole('list', { name: 'development 버전' });
    await actor.click(versionItem(/첫 게시/));
    await actor.click(await screen.findByRole('button', { name: 'v1로 되돌리기' }));
    const dialog = await screen.findByRole('dialog', { name: 'v1로 되돌리기' });
    expect(await within(dialog).findByText('C')).toBeInTheDocument();
    await actor.type(within(dialog).getByRole('textbox', { name: '메시지' }), '사고 복구');
    await actor.click(within(dialog).getByRole('button', { name: '되돌리기' }));

    expect(await screen.findByText(/v1로 되돌렸습니다.*development v3/)).toBeInTheDocument();
    expect(api.requests.find((r) => r.path.endsWith('/rollback'))?.body).toEqual({
      toVersion: 1,
      baseVersion: 2,
      message: '사고 복구',
    });
  });

  it('그 사이 다른 게시가 있었으면(409) 대화상자에서 알려준다', async () => {
    const api = server().reply('POST', '/api/v1/projects/web/envs/development/rollback', {
      status: 409,
      body: {
        code: 'version_conflict',
        message: '그 사이 다른 게시가 있었습니다 (기준 v2, 현재 v3)',
      },
    });
    const { user: actor } = renderApp('/projects/web/history?env=development', api);

    await screen.findByRole('list', { name: 'development 버전' });
    await actor.click(versionItem(/첫 게시/));
    await actor.click(await screen.findByRole('button', { name: 'v1로 되돌리기' }));
    const dialog = await screen.findByRole('dialog', { name: 'v1로 되돌리기' });
    await actor.click(within(dialog).getByRole('button', { name: '되돌리기' }));

    expect(await within(dialog).findByText(/현재 v3/)).toBeInTheDocument();
  });
});
