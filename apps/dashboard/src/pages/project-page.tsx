import { CopyIcon } from '@primer/octicons-react';
import { Banner, Button, Flash, Stack } from '@primer/react';
import { SenvApiError } from '@senv/api-client';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { linkStatus } from '../local/link-status';
import { useLocalLinks } from '../local/queries';
import { CopyDialog } from '../project/copy-dialog';
import { EnvironmentEditor } from '../project/environment-editor';
import { ExampleSourcePanel } from '../project/example-source';
import { KeySchemaPanel, PublicPrefixesPanel } from '../project/key-schema';
import { Matrix } from '../project/matrix';
import { ProjectTargets } from '../project/project-targets';
import {
  type EnvironmentName,
  type EnvironmentValues,
  type KeySchema,
  useEnvironmentValues,
  useKeySchema,
  useProject,
} from '../project/queries';
import { isRequiredIn } from '../project/required';
import { VersionHistory } from '../project/version-history';
import table from '../ui/data-table.module.css';
import { Loading, WithSidebar } from '../ui/page';
import { Status } from '../ui/status';
import styles from './project-page.module.css';

export type ProjectTab = 'values' | 'history' | 'schema' | 'targets';

export function ProjectPage({
  project,
  tab = 'values',
  env,
}: {
  project: string;
  tab?: ProjectTab;
  /** 버전 기록 탭에서 보는 환경 (기본 local) */
  env?: EnvironmentName;
}) {
  const info = useProject(project);
  const navigate = useNavigate();

  if (info.isPending) return <Loading />;
  if (info.isError) {
    return (
      <Flash variant="danger">
        {info.error instanceof SenvApiError
          ? info.error.message
          : '프로젝트를 불러오지 못했습니다.'}
      </Flash>
    );
  }
  const { kind, environments: envs } = info.data;

  if (tab === 'values') return <ProjectValues project={project} kind={kind} envs={envs} />;
  if (tab === 'targets') return <ProjectTargets project={project} envs={envs} />;
  if (tab === 'schema') {
    return (
      <WithSidebar
        sidebar={
          <>
            {kind === 'app' && <ExampleSourcePanel project={project} />}
            <PublicPrefixesPanel project={project} />
          </>
        }
      >
        <KeySchemaPanel project={project} envs={envs} />
      </WithSidebar>
    );
  }
  return (
    <VersionHistory
      project={project}
      envs={envs}
      env={env ?? 'local'}
      onEnvChange={(next) =>
        navigate({
          to: '/projects/$project/history',
          params: { project },
          search: { env: next },
        })
      }
    />
  );
}

function ProjectValues({
  project,
  kind,
  envs,
}: {
  project: string;
  kind: 'app' | 'shared';
  envs: EnvironmentName[];
}) {
  const results = useEnvironmentValues(project, envs);
  // 스키마를 못 받아도 값은 보여준다 (모든 값을 가린다)
  const schema = useKeySchema(project);
  // 내 로컬 연결을 못 받아도 값은 보여준다
  const myLink = useLocalLinks().data?.links.find((link) => link.project === project);
  const [editing, setEditing] = useState<{
    env: EnvironmentName;
    initialChanges?: Record<string, string>;
  } | null>(null);
  const [copying, setCopying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  if (results.some((result) => result.isPending)) return <Loading />;
  if (results.some((result) => result.isError)) {
    return <Flash variant="danger">값을 불러오지 못했습니다.</Flash>;
  }

  const values: Partial<Record<EnvironmentName, EnvironmentValues>> = {};
  envs.forEach((env, index) => {
    const data = results[index]?.data;
    if (data) values[env] = data;
  });
  const required = (schema.data?.keys ?? []).filter((entry) => entry.required);
  const keys = new Set([
    ...envs.flatMap((env) => Object.keys(values[env]?.variables ?? {})),
    ...(schema.data?.keys ?? []).map((entry) => entry.key),
  ]);
  const exampleKey = [...keys].sort()[0] ?? 'KEY';
  const editingValues = editing && values[editing.env];
  const startEditing = (env: EnvironmentName, initialChanges?: Record<string, string>) => {
    setNotice(null);
    setEditing({ env, initialChanges });
  };

  if (editing && editingValues) {
    return (
      <EnvironmentEditor
        key={editing.env}
        project={project}
        values={editingValues}
        schema={schema.data?.keys}
        initialChanges={editing.initialChanges}
        onCancel={() => setEditing(null)}
        onPublished={(version) => {
          setEditing(null);
          setNotice(`게시했습니다: ${editing.env} v${version}`);
        }}
      />
    );
  }

  return (
    <Stack gap="normal">
      {notice && <Banner variant="success" title={notice} onDismiss={() => setNotice(null)} />}
      <div className={styles.toolbar}>
        <div className={styles.summary}>
          <span className={table.name}>키 {keys.size}개</span>
          {kind === 'shared' ? (
            <span className={table.muted}>
              다른 프로젝트에서{' '}
              <code className={table.mono}>
                {'${shared.'}
                {exampleKey}
                {'}'}
              </code>
              처럼 참조합니다
            </span>
          ) : (
            <MissingRequired required={required} envs={envs} values={values} />
          )}
          {myLink && (
            <Link to="/me/local" className={styles.myPc}>
              <Status tone={linkStatus(myLink).tone}>{linkStatus(myLink).text}</Status>
            </Link>
          )}
        </div>
        <Button leadingVisual={CopyIcon} onClick={() => setCopying(true)}>
          환경 간 복사
        </Button>
      </div>
      {copying && (
        <CopyDialog
          envs={envs}
          values={values}
          onClose={() => setCopying(false)}
          onApply={(target, changes) => {
            setCopying(false);
            startEditing(target, changes);
          }}
        />
      )}
      <Matrix envs={envs} values={values} schema={schema.data?.keys} onEdit={startEditing} />
    </Stack>
  );
}

/** 표 위 한 줄: 게시를 막는 필수 값 누락이 어느 환경에 있는지 */
function MissingRequired({
  required,
  envs,
  values,
}: {
  required: KeySchema[];
  envs: EnvironmentName[];
  values: Partial<Record<EnvironmentName, EnvironmentValues>>;
}) {
  const missing = envs.flatMap((env) => {
    const count = required.filter(
      (entry) => isRequiredIn(entry, env) && values[env]?.variables[entry.key] === undefined,
    ).length;
    return count > 0 ? [`${env}에 필수 값 ${count}개`] : [];
  });
  if (required.length === 0) return null;
  if (missing.length === 0) return <Status tone="ok">필수 값이 모두 있습니다</Status>;
  return <Status tone="danger">{missing.join(', ')}가 없습니다</Status>;
}
