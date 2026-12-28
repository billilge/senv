import { PencilIcon, PlusIcon, TrashIcon } from '@primer/octicons-react';
import {
  Banner,
  Button,
  Checkbox,
  Dialog,
  Flash,
  FormControl,
  Select,
  Stack,
  TextInput,
} from '@primer/react';
import { SenvApiError, unwrap } from '@senv/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useApi } from '../api-context';
import {
  CONNECTIONS_KEY,
  providerName,
  type TargetConnection,
  type TargetProvider,
  useConnections,
  useProviders,
} from '../targets/queries';
import table from '../ui/data-table.module.css';
import { Loading, PageTitle } from '../ui/page';
import { RowMenu } from '../ui/row-menu';
import styles from './targets-page.module.css';

const errorText = (error: unknown, fallback: string) =>
  error instanceof SenvApiError ? error.message : fallback;

/** 배포 대상 연결 (관리자, PRD 7.1·8.1, 결정 56) */
export function TargetsPage() {
  const api = useApi();
  const queryClient = useQueryClient();
  const providers = useProviders();
  const connections = useConnections();
  const [dialog, setDialog] = useState<{ editing?: TargetConnection } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });

  const test = useMutation({
    mutationFn: async (connection: TargetConnection) => {
      await unwrap(
        api.POST('/api/v1/targets/connections/{id}/test', {
          params: { path: { id: connection.id } },
        }),
      );
      return connection;
    },
    onSuccess: (connection) => setNotice(`${connection.name}: 연결됨`),
  });
  const remove = useMutation({
    mutationFn: (connection: TargetConnection) =>
      unwrap(
        api.DELETE('/api/v1/targets/connections/{id}', {
          params: { path: { id: connection.id } },
        }),
      ),
    onSuccess: refresh,
  });
  const failure = test.error ?? remove.error;

  return (
    <>
      <PageTitle
        title="배포 대상"
        description="게시한 값을 넣을 인프라입니다. 어느 환경을 어느 앱에 넣을지는 프로젝트의 배포 탭에서 정합니다."
        actions={
          <Button variant="primary" leadingVisual={PlusIcon} onClick={() => setDialog({})}>
            연결 추가
          </Button>
        }
      />
      <Stack gap="normal">
        {notice && <Banner variant="success" title={notice} onDismiss={() => setNotice(null)} />}
        {failure && (
          <Banner variant="critical" title={errorText(failure, '처리하지 못했습니다.')} />
        )}
        {connections.isPending ? (
          <Loading />
        ) : connections.isError ? (
          <Flash variant="danger">
            {errorText(connections.error, '연결 목록을 불러오지 못했습니다.')}
          </Flash>
        ) : (
          <div className={table.container}>
            <table className={`${table.table} ${styles.table}`}>
              <thead>
                <tr>
                  <th scope="col">연결</th>
                  <th scope="col">주소</th>
                  <th scope="col">쓰는 곳</th>
                  <th scope="col" className={table.actions}>
                    관리
                  </th>
                </tr>
              </thead>
              <tbody>
                {connections.data.connections.map((connection) => (
                  <tr key={connection.id}>
                    <th scope="row">
                      <span className={table.name}>{connection.name}</span>
                      <span className={table.sub}>
                        {providerName(providers.data?.providers, connection.type)}
                      </span>
                    </th>
                    <td>
                      <span className={table.mono}>
                        {Object.values(connection.config)
                          .filter((value) => typeof value === 'string')
                          .join(' · ')}
                      </span>
                    </td>
                    <td>
                      {connection.mappingCount > 0 ? (
                        `매핑 ${connection.mappingCount}개`
                      ) : (
                        <span className={table.muted}>아직 없음</span>
                      )}
                    </td>
                    <td className={table.actions}>
                      <Stack direction="horizontal" gap="condensed" align="center" justify="end">
                        <Button
                          size="small"
                          aria-label={`${connection.name} 연결 확인`}
                          disabled={test.isPending}
                          onClick={() => {
                            setNotice(null);
                            test.mutate(connection);
                          }}
                        >
                          연결 확인
                        </Button>
                        <RowMenu
                          label={connection.name}
                          items={[
                            {
                              label: '편집',
                              icon: PencilIcon,
                              onSelect: () => setDialog({ editing: connection }),
                            },
                            {
                              label: '연결 삭제',
                              icon: TrashIcon,
                              disabled: remove.isPending,
                              blocked:
                                connection.mappingCount > 0
                                  ? `매핑 ${connection.mappingCount}개를 먼저 지우세요`
                                  : undefined,
                              onSelect: () => remove.mutate(connection),
                              danger: {
                                title: `${connection.name} 연결을 지울까요?`,
                                body: '저장한 주소와 API 토큰을 지웁니다. 다시 쓰려면 토큰을 새로 넣어야 합니다.',
                                confirm: '연결 삭제',
                              },
                            },
                          ]}
                        />
                      </Stack>
                    </td>
                  </tr>
                ))}
                {connections.data.connections.length === 0 && (
                  <tr>
                    <td colSpan={4}>
                      <span className={table.muted}>
                        아직 연결이 없습니다. Coolify 같은 배포 인프라를 연결하세요.
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Stack>
      {dialog && providers.data && (
        <ConnectionDialog
          providers={providers.data.providers}
          editing={dialog.editing}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            await refresh();
          }}
        />
      )}
    </>
  );
}

/** 제공자가 내준 필드 명세로 폼을 그린다. 비밀 필드는 가리고, 고칠 때 비우면 기존 값을 쓴다 */
function ConnectionDialog({
  providers,
  editing,
  onClose,
  onSaved,
}: {
  providers: TargetProvider[];
  editing?: TargetConnection;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useApi();
  const [type, setType] = useState(editing?.type ?? providers[0]?.type ?? '');
  const [name, setName] = useState(editing?.name ?? '');
  const [config, setConfig] = useState<Record<string, unknown>>(editing?.config ?? {});
  const provider = providers.find((candidate) => candidate.type === type);
  const save = useMutation({
    mutationFn: () =>
      editing
        ? unwrap(
            api.PATCH('/api/v1/targets/connections/{id}', {
              params: { path: { id: editing.id } },
              body: { name, config },
            }),
          )
        : unwrap(api.POST('/api/v1/targets/connections', { body: { name, type, config } })),
    onSuccess: onSaved,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <Dialog title={editing ? `${editing.name} 편집` : '연결 추가'} width="medium" onClose={onClose}>
      <form onSubmit={submit}>
        <Stack gap="normal">
          {save.isError && (
            <Flash variant="danger">{errorText(save.error, '저장하지 못했습니다.')}</Flash>
          )}
          {!editing && (
            <FormControl>
              <FormControl.Label>종류</FormControl.Label>
              <Select block value={type} onChange={(event) => setType(event.target.value)}>
                {providers.map((candidate) => (
                  <Select.Option key={candidate.type} value={candidate.type}>
                    {candidate.displayName}
                  </Select.Option>
                ))}
              </Select>
            </FormControl>
          )}
          <FormControl>
            <FormControl.Label>이름</FormControl.Label>
            <TextInput
              block
              placeholder="coolify-main"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormControl>
          {provider?.connectionFields.map((field) =>
            field.kind === 'boolean' ? (
              <FormControl key={field.name}>
                <Checkbox
                  checked={config[field.name] === true}
                  onChange={(event) => setConfig({ ...config, [field.name]: event.target.checked })}
                />
                <FormControl.Label>{field.label}</FormControl.Label>
              </FormControl>
            ) : (
              <FormControl key={field.name}>
                <FormControl.Label>{field.label}</FormControl.Label>
                {field.description && (
                  <FormControl.Caption>{field.description}</FormControl.Caption>
                )}
                <TextInput
                  block
                  type={field.kind === 'secret' ? 'password' : 'text'}
                  autoComplete="off"
                  placeholder={
                    editing && field.kind === 'secret' ? '비워 두면 그대로 둡니다' : undefined
                  }
                  value={String(config[field.name] ?? '')}
                  onChange={(event) => setConfig({ ...config, [field.name]: event.target.value })}
                />
              </FormControl>
            ),
          )}
          <Stack direction="horizontal" gap="condensed" justify="end">
            <Button onClick={onClose}>취소</Button>
            <Button type="submit" variant="primary" disabled={!name.trim() || save.isPending}>
              {editing ? '저장' : '연결 확인 후 저장'}
            </Button>
          </Stack>
        </Stack>
      </form>
    </Dialog>
  );
}
