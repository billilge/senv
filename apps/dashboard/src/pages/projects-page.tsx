// biome-ignore-all lint/suspicious/noTemplateCurlyInString: ${shared.KEY} 참조 문법을 글자 그대로 쓴다
import { PlusIcon } from '@primer/octicons-react';
import { Button, Dialog, Flash, FormControl, Stack, TextInput } from '@primer/react';
import { type ApiSchemas, SenvApiError, unwrap } from '@senv/api-client';
import { ENVIRONMENT_NAMES } from '@senv/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { useApi } from '../api-context';
import { useMe } from '../auth/use-me';
import { PROJECTS_QUERY_KEY, useProjects } from '../project/queries';
import table from '../ui/data-table.module.css';
import { Loading, PageTitle } from '../ui/page';
import { Status } from '../ui/status';

type Project = ApiSchemas['ProjectListItem'];
type Summary = NonNullable<Project['summary']>;

export function ProjectsPage() {
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const projects = useProjects();

  return (
    <>
      <PageTitle
        title="프로젝트"
        description="프로젝트마다 환경별로 게시한 버전과 아직 비어 있는 값을 보여줍니다."
        actions={
          me.data?.role === 'admin' && (
            <Button variant="primary" leadingVisual={PlusIcon} onClick={() => setCreating(true)}>
              새 프로젝트
            </Button>
          )
        }
      />
      {projects.isPending && <Loading />}
      {projects.isError && <Flash variant="danger">프로젝트를 불러오지 못했습니다.</Flash>}
      {projects.data && <ProjectList projects={projects.data.projects} />}
      {creating && (
        <Dialog title="새 프로젝트" width="medium" onClose={() => setCreating(false)}>
          <CreateProjectForm onDone={() => setCreating(false)} />
        </Dialog>
      )}
    </>
  );
}

const day = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' });

/** 행은 프로젝트, 열은 환경. 값 화면의 매트릭스와 같은 방향으로 읽힌다 */
function ProjectList({ projects }: { projects: Project[] }) {
  return (
    <div className={table.container}>
      <table className={`${table.table} ${table.fixed}`}>
        <thead>
          <tr>
            <th scope="col">프로젝트</th>
            <th scope="col">빠진 값</th>
            {ENVIRONMENT_NAMES.map((env) => (
              <th key={env} scope="col">
                {env}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {projects.map((project) => (
            <tr key={project.name}>
              <th scope="row">
                <Link
                  className={table.name}
                  to="/projects/$project"
                  params={{ project: project.name }}
                >
                  {project.name}
                </Link>
                <span className={table.sub}>{project.displayName}</span>
              </th>
              <td>{project.summary && <Missing summary={project.summary} />}</td>
              {ENVIRONMENT_NAMES.map((env) => (
                <td key={env}>
                  <Published
                    environment={project.summary?.environments.find((other) => other.env === env)}
                  />
                </td>
              ))}
            </tr>
          ))}
          {projects.length === 0 && (
            <tr>
              <td colSpan={2 + ENVIRONMENT_NAMES.length}>
                <span className={table.muted}>아직 프로젝트가 없습니다.</span>
              </td>
            </tr>
          )}
          <tr>
            <th scope="row">
              <Link className={table.name} to="/projects/$project" params={{ project: 'shared' }}>
                공유 그룹
              </Link>
              <span className={table.sub}>shared</span>
            </th>
            <td colSpan={1 + ENVIRONMENT_NAMES.length}>
              <span className={table.muted}>
                여러 프로젝트가 같이 쓰는 값입니다. 다른 프로젝트에서{' '}
                <code className={table.mono}>{'${shared.KEY}'}</code>로 참조합니다.
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** 그 환경의 지금 버전과 게시한 날 */
function Published({ environment }: { environment?: Summary['environments'][number] }) {
  if (!environment) return null;
  if (environment.version === 0) return <span className={table.muted}>게시 전</span>;
  return (
    <>
      <span className={table.mono}>v{environment.version}</span>
      {environment.publishedAt && (
        <span className={table.sub}>{day.format(new Date(environment.publishedAt))}</span>
      )}
    </>
  );
}

/** 빠진 값 수. 필수가 비었을 때만 빨갛게, 선택 값은 노랗게 알린다 */
function Missing({ summary }: { summary: Summary }) {
  const optional = summary.missing - summary.missingRequired;
  if (summary.missingRequired > 0) {
    return (
      <Status tone="danger">
        필수 {summary.missingRequired}개{optional > 0 && `, 선택 ${optional}개`}
      </Status>
    );
  }
  if (optional > 0) return <Status tone="attention">선택 {optional}개</Status>;
  if (summary.environments.every(({ version }) => version === 0)) {
    return <Status tone="idle">값을 넣기 전</Status>;
  }
  return <Status tone="ok">없음</Status>;
}

/** 관리자만 연다 (M1에서 구조 변경은 관리자 몫) */
function CreateProjectForm({ onDone }: { onDone: () => void }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/projects', {
          body: { name, ...(displayName ? { displayName } : {}) },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      onDone();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };

  return (
    <form aria-label="새 프로젝트" onSubmit={submit}>
      <Stack>
        {create.isError && (
          <Flash variant="danger">
            {create.error instanceof SenvApiError ? create.error.message : '만들지 못했습니다.'}
          </Flash>
        )}
        <FormControl>
          <FormControl.Label>이름</FormControl.Label>
          <FormControl.Caption>소문자·숫자·하이픈, 32자 이하 (예: web-admin)</FormControl.Caption>
          <TextInput block value={name} onChange={(event) => setName(event.target.value)} />
        </FormControl>
        <FormControl>
          <FormControl.Label>표시 이름</FormControl.Label>
          <TextInput
            block
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </FormControl>
        <Stack direction="horizontal" justify="end" gap="condensed">
          <Button onClick={onDone}>취소</Button>
          <Button type="submit" variant="primary" disabled={!name || create.isPending}>
            프로젝트 만들기
          </Button>
        </Stack>
      </Stack>
    </form>
  );
}
