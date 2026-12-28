import {
  Banner,
  Button,
  Dialog,
  Flash,
  FormControl,
  Label,
  SegmentedControl,
  Spinner,
  Stack,
  TextInput,
} from '@primer/react';
import { unwrap } from '@senv/api-client';
import { type EnvironmentName, versionRo } from '@senv/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useApi } from '../api-context';
import table from '../ui/data-table.module.css';
import list from '../ui/list-box.module.css';
import { Loading } from '../ui/page';
import { DiffList } from './diff-list';
import { PublishError } from './publish-error';
import { environmentKey, useVersions, useVersionValues, type VersionInfo } from './queries';
import styles from './version-history.module.css';

const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

export interface VersionHistoryProps {
  project: string;
  envs: readonly EnvironmentName[];
  env: EnvironmentName;
  onEnvChange: (env: EnvironmentName) => void;
}

/** 환경별 버전 기록: 이전 버전과 비교, 지난 버전으로 되돌리기 (PRD 7.1, 결정 40·41) */
export function VersionHistory({ project, envs, env, onEnvChange }: VersionHistoryProps) {
  return (
    <Stack gap="normal">
      <SegmentedControl
        className={styles.envs}
        aria-label="환경"
        onChange={(index) => {
          const next = envs[index];
          if (next) onEnvChange(next);
        }}
      >
        {envs.map((name) => (
          <SegmentedControl.Button key={name} selected={name === env}>
            {name}
          </SegmentedControl.Button>
        ))}
      </SegmentedControl>
      {/* 환경이 바뀌면 비교·되돌리기 상태를 버린다 */}
      <EnvironmentHistory key={env} project={project} env={env} />
    </Stack>
  );
}

function EnvironmentHistory({ project, env }: { project: string; env: EnvironmentName }) {
  const versions = useVersions(project, env);
  const [picked, setPicked] = useState<number | null>(null);
  const [rollingBack, setRollingBack] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (versions.isPending) return <Loading />;
  if (versions.isError) return <Flash variant="danger">버전 기록을 불러오지 못했습니다.</Flash>;

  const items = versions.data.versions;
  const current = items[0]?.version ?? 0;
  // 고르지 않았으면 가장 최근 버전을 펼쳐 둔다
  const selected = items.find((item) => item.version === picked) ?? items[0];
  if (!selected) {
    return (
      <div className={list.box}>
        <p className={list.empty}>아직 게시한 버전이 없습니다.</p>
      </div>
    );
  }

  return (
    <Stack gap="normal">
      {notice && <Banner variant="success" title={notice} onDismiss={() => setNotice(null)} />}
      <div className={styles.layout}>
        <ol className={styles.versions} aria-label={`${env} 버전`}>
          {items.map((item) => (
            <li key={item.version}>
              <button
                type="button"
                className={styles.version}
                aria-current={item.version === selected.version}
                onClick={() => setPicked(item.version)}
              >
                <span className={styles.number}>v{item.version}</span>
                <span className={styles.message}>{item.message || '메시지 없음'}</span>
                {item.version === current && <Label variant="success">현재</Label>}
                <span className={styles.by}>
                  {item.author.login ?? '토큰'} · {dateFormat.format(new Date(item.createdAt))}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <Detail
          project={project}
          env={env}
          item={selected}
          isCurrent={selected.version === current}
          onRollback={() => {
            setNotice(null);
            setRollingBack(selected.version);
          }}
        />
      </div>
      {rollingBack !== null && (
        <RollbackDialog
          project={project}
          env={env}
          toVersion={rollingBack}
          current={current}
          onClose={() => setRollingBack(null)}
          onDone={(version) => {
            setNotice(`${versionRo(rollingBack)} 되돌렸습니다: ${env} v${version}`);
            setRollingBack(null);
            setPicked(null);
          }}
        />
      )}
    </Stack>
  );
}

/** 고른 버전에서 바뀐 키. 되돌리기는 무엇이 바뀌는지 본 자리에서 한다 */
function Detail({
  project,
  env,
  item,
  isCurrent,
  onRollback,
}: {
  project: string;
  env: EnvironmentName;
  item: VersionInfo;
  isCurrent: boolean;
  onRollback: () => void;
}) {
  const before = useVersionValues(project, env, item.version - 1);
  const after = useVersionValues(project, env, item.version);
  const title =
    item.version === 1 ? '첫 버전에 들어간 키' : `v${item.version - 1}에서 v${item.version}로`;

  return (
    <section aria-label={title} className={styles.detail}>
      <div className={styles.detailHead}>
        <div>
          <h3 className={styles.detailTitle}>{item.message || '메시지 없음'}</h3>
          <span className={table.muted}>{title}</span>
        </div>
        {!isCurrent && (
          <Button aria-label={`${versionRo(item.version)} 되돌리기`} onClick={onRollback}>
            이 버전으로 되돌리기
          </Button>
        )}
      </div>
      {before.isError || after.isError ? (
        <Flash variant="danger">버전 값을 불러오지 못했습니다.</Flash>
      ) : before.data && after.data ? (
        <DiffList before={before.data.variables} after={after.data.variables} />
      ) : (
        <Loading />
      )}
    </section>
  );
}

function RollbackDialog({
  project,
  env,
  toVersion,
  current,
  onClose,
  onDone,
}: {
  project: string;
  env: EnvironmentName;
  toVersion: number;
  current: number;
  onClose: () => void;
  onDone: (version: number) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const now = useVersionValues(project, env, current);
  const target = useVersionValues(project, env, toVersion);
  const rollback = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/projects/{project}/envs/{env}/rollback', {
          params: { path: { project, env } },
          body: {
            toVersion,
            baseVersion: current,
            ...(message.trim() ? { message: message.trim() } : {}),
          },
        }),
      ),
    onSuccess: async (result) => {
      // 값과 버전 기록을 함께 새로 받는다 (versionsKey가 environmentKey 아래에 있다)
      await queryClient.invalidateQueries({ queryKey: environmentKey(project, env) });
      onDone(result.version);
    },
  });

  return (
    <Dialog
      title={`${versionRo(toVersion)} 되돌리기`}
      width="large"
      onClose={onClose}
      // 바뀌는 키가 많거나 오류가 떠도 버튼이 화면 밖으로 밀리지 않게 창 아래에 고정한다
      footerButtons={[
        { content: '취소', onClick: onClose },
        {
          content: '되돌리기',
          buttonType: 'danger',
          disabled: rollback.isPending,
          onClick: () => rollback.mutate(),
        },
      ]}
    >
      <Stack gap="normal">
        <p className={table.muted}>
          {env}의 현재 값(v{current})을 v{toVersion}의 값으로 바꿔 새 버전으로 게시합니다. 기록은
          지우지 않습니다.
        </p>
        {now.data && target.data ? (
          <DiffList before={now.data.variables} after={target.data.variables} />
        ) : (
          <Spinner size="small" />
        )}
        <FormControl>
          <FormControl.Label>메시지</FormControl.Label>
          <TextInput
            block
            maxLength={500}
            placeholder={`${versionRo(toVersion)} 되돌림`}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </FormControl>
        {rollback.error && (
          <PublishError
            error={rollback.error}
            reload={{
              label: '최신 기록 불러오기',
              onClick: () => {
                void queryClient.invalidateQueries({ queryKey: environmentKey(project, env) });
                onClose();
              },
            }}
          />
        )}
      </Stack>
    </Dialog>
  );
}
