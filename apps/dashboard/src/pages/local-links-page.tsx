import {
  DeviceDesktopIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
} from '@primer/octicons-react';
import {
  Banner,
  Button,
  Dialog,
  Flash,
  FormControl,
  Select,
  Stack,
  TextInput,
} from '@primer/react';
import { SenvApiError, unwrap } from '@senv/api-client';
import { isValidLocalPath, SHARED_PROJECT_NAME } from '@senv/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useApi } from '../api-context';
import { Command } from '../guide/command';
import { linkSummary } from '../local/link-status';
import {
  type AgentDevice,
  DEVICES_KEY,
  isRunning,
  LOCAL_LINKS_KEY,
  type LocalLink,
  useDevices,
  useLocalLinks,
} from '../local/queries';
import { useProjects } from '../project/queries';
import table from '../ui/data-table.module.css';
import list from '../ui/list-box.module.css';
import { Loading, PageTitle } from '../ui/page';
import { RowMenu } from '../ui/row-menu';
import { Status } from '../ui/status';
import styles from './local-links-page.module.css';

const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

const errorText = (error: unknown, fallback: string) =>
  error instanceof SenvApiError ? error.message : fallback;

/** 로컬 자동 받기: 내 PC와 폴더 연결 (M1.1, PRD 결정 60~63) */
export function LocalLinksPage() {
  const api = useApi();
  const queryClient = useQueryClient();
  const devices = useDevices();
  const links = useLocalLinks();
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: LOCAL_LINKS_KEY }),
      queryClient.invalidateQueries({ queryKey: DEVICES_KEY }),
    ]);
  const byId = (link: LocalLink) => ({ params: { path: { id: link.id } } });

  const pause = useMutation({
    mutationFn: (link: LocalLink) =>
      unwrap(
        api.PATCH('/api/v1/me/local-links/{id}', {
          ...byId(link),
          body: { paused: link.status !== 'paused' },
        }),
      ),
    onSuccess: refresh,
  });
  const overwrite = useMutation({
    mutationFn: (link: LocalLink) =>
      unwrap(api.POST('/api/v1/me/local-links/{id}/overwrite', byId(link))),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (link: LocalLink) => unwrap(api.DELETE('/api/v1/me/local-links/{id}', byId(link))),
    onSuccess: refresh,
  });
  const removeDevice = useMutation({
    mutationFn: (device: AgentDevice) =>
      unwrap(api.DELETE('/api/v1/me/devices/{id}', { params: { path: { id: device.id } } })),
    onSuccess: refresh,
  });
  const failure = pause.error ?? overwrite.error ?? remove.error ?? removeDevice.error;
  const deviceList = devices.data?.devices ?? [];
  const allLinks = links.data?.links ?? [];

  return (
    <>
      <PageTitle
        title="내 로컬 연결"
        description="local 값이 게시되면 senv agent가 이 폴더들의 값 파일을 자동으로 바꿉니다."
        actions={
          <Button
            variant="primary"
            leadingVisual={PlusIcon}
            disabled={deviceList.length === 0}
            onClick={() => setAdding(true)}
          >
            연결 추가
          </Button>
        }
      />
      <Stack gap="spacious">
        {notice && <Banner variant="success" title={notice} onDismiss={() => setNotice(null)} />}
        {failure && (
          <Banner variant="critical" title={errorText(failure, '처리하지 못했습니다.')} />
        )}
        {devices.isPending || links.isPending ? (
          <Loading />
        ) : devices.isError || links.isError ? (
          <Flash variant="danger">
            {errorText(devices.error ?? links.error, '연결 목록을 불러오지 못했습니다.')}
          </Flash>
        ) : (
          deviceList.map((device) => {
            const own = allLinks.filter((link) => link.device.id === device.id);
            const running = isRunning(device);
            return (
              <section key={device.id} aria-label={device.name}>
                <div className={styles.device}>
                  <DeviceDesktopIcon className={list.icon} />
                  <h3 className={styles.deviceName}>{device.name}</h3>
                  {running ? (
                    <Status tone="ok">에이전트 실행 중</Status>
                  ) : (
                    <Status tone="idle">
                      {device.lastSeenAt
                        ? `꺼져 있음, 마지막 확인 ${dateFormat.format(new Date(device.lastSeenAt))}`
                        : '아직 확인하지 않음'}
                    </Status>
                  )}
                  <div className={list.end}>
                    <RowMenu
                      label={device.name}
                      items={[
                        {
                          label: 'PC 삭제',
                          icon: TrashIcon,
                          disabled: removeDevice.isPending,
                          onSelect: () => removeDevice.mutate(device),
                          danger: {
                            title: `${device.name}을(를) 지울까요?`,
                            body: '이 PC의 폴더 연결도 함께 끊깁니다. 이미 쓴 값 파일은 PC에 남습니다.',
                            confirm: 'PC 삭제',
                          },
                        },
                      ]}
                    />
                  </div>
                </div>
                <ul className={list.box}>
                  {own.map((link) => (
                    <LinkRow
                      key={link.id}
                      link={link}
                      busy={overwrite.isPending || pause.isPending || remove.isPending}
                      onOverwrite={() => overwrite.mutate(link)}
                      onPause={() => pause.mutate(link)}
                      onRemove={() => remove.mutate(link)}
                    />
                  ))}
                  {own.length === 0 && <li className={list.empty}>이 PC에는 연결이 없습니다.</li>}
                </ul>
              </section>
            );
          })
        )}
        {devices.data && deviceList.length === 0 && (
          <div className={list.box}>
            <p className={list.empty}>
              등록된 PC가 없습니다. 값을 받을 PC에서 <code>senv agent install</code>을 실행하세요.
            </p>
          </div>
        )}
      </Stack>

      {adding && (
        <AddLinkDialog
          devices={deviceList}
          onClose={() => setAdding(false)}
          onAdded={async (link) => {
            setAdding(false);
            setNotice(
              `${link.project} → ${link.path} 연결을 추가했습니다. ${link.device.name}에서 senv link approve ${link.id}로 승인하면 씁니다.`,
            );
            await refresh();
          }}
        />
      )}
    </>
  );
}

function LinkRow({
  link,
  busy,
  onOverwrite,
  onPause,
  onRemove,
}: {
  link: LocalLink;
  busy: boolean;
  onOverwrite: () => void;
  onPause: () => void;
  onRemove: () => void;
}) {
  const modified = link.lastState?.state === 'modified';
  const paused = link.status === 'paused';
  const pending = link.status === 'pending';
  const broken = link.lastState !== null && link.lastState.state !== 'ok';

  return (
    <li className={styles.link}>
      <div>
        <span className={list.title}>{link.project}</span>
        <span className={`${table.sub} ${styles.path}`}>{link.path}</span>
      </div>
      <div className={styles.state}>
        {pending ? (
          <>
            <Status tone="attention">이 PC에서 한 번 승인해야 씁니다</Status>
            <Command label="승인 명령">{`senv link approve ${link.id}`}</Command>
          </>
        ) : paused ? (
          <Status tone="idle">일시정지</Status>
        ) : modified ? (
          <Status tone="attention">
            {link.overwriteRequested ? '다음 확인 때 덮어씁니다' : linkSummary(link)}
          </Status>
        ) : (
          <Status tone={broken ? 'danger' : 'ok'}>{linkSummary(link)}</Status>
        )}
      </div>
      <div className={list.end}>
        {modified && !link.overwriteRequested && (
          <Button
            size="small"
            aria-label={`${link.path} 덮어쓰기`}
            disabled={busy}
            onClick={onOverwrite}
          >
            덮어쓰기
          </Button>
        )}
        <RowMenu
          label={link.path}
          items={[
            ...(pending
              ? []
              : [
                  {
                    label: paused ? '다시 켜기' : '일시정지',
                    icon: paused ? PlayIcon : PauseIcon,
                    disabled: busy,
                    onSelect: onPause,
                  },
                ]),
            {
              label: '연결 삭제',
              icon: TrashIcon,
              disabled: busy,
              onSelect: onRemove,
              danger: {
                title: `${link.project} 연결을 지울까요?`,
                body: `${link.path}의 값 파일은 그대로 두고, 앞으로는 바꾸지 않습니다.`,
                confirm: '연결 삭제',
              },
            },
          ]}
        />
      </div>
    </li>
  );
}

function AddLinkDialog({
  devices,
  onClose,
  onAdded,
}: {
  devices: AgentDevice[];
  onClose: () => void;
  onAdded: (link: LocalLink) => void;
}) {
  const api = useApi();
  const projects = useProjects();
  const choices = (projects.data?.projects ?? []).filter(
    (project) => project.name !== SHARED_PROJECT_NAME,
  );
  const [deviceId, setDeviceId] = useState(devices[0]?.id ?? '');
  const [project, setProject] = useState('');
  const [path, setPath] = useState('');
  const chosenProject = project || choices[0]?.name || '';
  const pathInvalid = path !== '' && !isValidLocalPath(path);
  const add = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/me/local-links', { body: { deviceId, project: chosenProject, path } }),
      ),
    onSuccess: onAdded,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate();
  };

  return (
    <Dialog title="연결 추가" width="medium" onClose={onClose}>
      <form onSubmit={submit}>
        <Stack gap="normal">
          {add.isError && (
            <Flash variant="danger">{errorText(add.error, '추가하지 못했습니다.')}</Flash>
          )}
          <FormControl>
            <FormControl.Label>기기</FormControl.Label>
            <Select block value={deviceId} onChange={(event) => setDeviceId(event.target.value)}>
              {devices.map((device) => (
                <Select.Option key={device.id} value={device.id}>
                  {device.name}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
          <FormControl>
            <FormControl.Label>프로젝트</FormControl.Label>
            <Select
              block
              value={chosenProject}
              onChange={(event) => setProject(event.target.value)}
            >
              {choices.map((choice) => (
                <Select.Option key={choice.name} value={choice.name}>
                  {choice.name}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
          <FormControl>
            <FormControl.Label>폴더 경로</FormControl.Label>
            <FormControl.Caption>
              그 PC에서 senv.json이 있는 폴더의 절대 경로 (예: /Users/me/work/web)
            </FormControl.Caption>
            <TextInput
              block
              autoComplete="off"
              value={path}
              onChange={(event) => setPath(event.target.value)}
            />
            {pathInvalid && (
              <FormControl.Validation variant="error">
                절대 경로여야 합니다 (.. 없이, 512자 이하)
              </FormControl.Validation>
            )}
          </FormControl>
          <Stack direction="horizontal" gap="condensed" justify="end">
            <Button onClick={onClose}>취소</Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!deviceId || !chosenProject || path === '' || pathInvalid || add.isPending}
            >
              추가
            </Button>
          </Stack>
        </Stack>
      </form>
    </Dialog>
  );
}
