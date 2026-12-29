import { PasteIcon, PlusIcon, TrashIcon } from '@primer/octicons-react';
import {
  Banner,
  Button,
  Checkbox,
  FormControl,
  IconButton,
  Label,
  Stack,
  Textarea,
  TextInput,
} from '@primer/react';
import { unwrap } from '@senv/api-client';
import {
  applyChangeSet,
  createChangeSet,
  DotenvParseError,
  diffVariables,
  hasChanges,
  isValidKeyName,
  parseDotenv,
  validateEnvironment,
} from '@senv/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useApi } from '../api-context';
import table from '../ui/data-table.module.css';
import list from '../ui/list-box.module.css';
import panel from '../ui/panel.module.css';
import { Status } from '../ui/status';
import { DiffList } from './diff-list';
import styles from './environment-editor.module.css';
import { PublishError } from './publish-error';
import {
  type EnvironmentValues,
  environmentKey,
  fetchEnvironmentValues,
  type KeySchema,
} from './queries';
import { isRequiredIn } from './required';

const KEY_RULE = '키 이름은 대문자·숫자·밑줄만 쓸 수 있고 숫자로 시작할 수 없습니다';

export interface EnvironmentEditorProps {
  project: string;
  values: EnvironmentValues;
  /** 아직 값이 없는 등록 키를 표에 같이 보여준다 */
  schema?: KeySchema[];
  onCancel: () => void;
  onPublished: (version: number) => void;
  /** 편집을 시작할 때 미리 담을 값 (환경 간 복사, 결정 47) */
  initialChanges?: Record<string, string>;
}

/** 한 환경의 값을 고쳐 변경을 확인한 뒤 한 번에 게시한다 (한 번 게시 = 한 버전) */
export function EnvironmentEditor({
  project,
  values,
  schema = [],
  onCancel,
  onPublished,
  initialChanges,
}: EnvironmentEditorProps) {
  const api = useApi();
  const queryClient = useQueryClient();
  const env = values.env;
  const [base, setBase] = useState(values);
  const [draft, setDraft] = useState<Record<string, string>>({
    ...values.variables,
    ...initialChanges,
  });
  const [reviewing, setReviewing] = useState(false);
  const [rebasedOn, setRebasedOn] = useState<number | null>(null);

  const diff = diffVariables(base.variables, draft);
  const changes = createChangeSet(base.variables, draft);
  const schemaByKey = new Map(schema.map((entry) => [entry.key, entry]));
  const keys = [
    ...new Set([
      ...Object.keys(base.variables),
      ...Object.keys(draft),
      ...schema.map((entry) => entry.key),
    ]),
  ].sort();
  const [pasting, setPasting] = useState(values.version === 0 && !initialChanges);
  // "넣기"를 누른 칸에서 바로 입력한다 (매트릭스에서 눌러 들어온 경우 포함)
  const [focusKey, setFocusKey] = useState(() =>
    Object.keys(initialChanges ?? {}).find((key) => initialChanges?.[key] === ''),
  );

  const publish = useMutation({
    mutationFn: (message: string) =>
      unwrap(
        api.POST('/api/v1/projects/{project}/envs/{env}/versions', {
          params: { path: { project, env } },
          body: { baseVersion: base.version, changes, ...(message ? { message } : {}) },
        }),
      ),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: environmentKey(project, env) });
      onPublished(result.version);
    },
  });

  /** 그 사이 게시된 최신 값을 받아 내 변경을 그 위에 다시 얹는다 */
  const reload = async () => {
    const latest = await queryClient.fetchQuery({
      queryKey: environmentKey(project, env),
      queryFn: () => fetchEnvironmentValues(api, project, env),
      staleTime: 0,
    });
    setBase(latest);
    setDraft(applyChangeSet(latest.variables, changes));
    setRebasedOn(latest.version);
    setReviewing(false);
    publish.reset();
  };

  const setValue = (key: string, value: string) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const remove = (key: string) =>
    setDraft((current) => Object.fromEntries(Object.entries(current).filter(([k]) => k !== key)));
  const merge = (set: Record<string, string>, remove: string[]) =>
    setDraft((current) =>
      Object.fromEntries(
        Object.entries({ ...current, ...set }).filter(([key]) => !remove.includes(key)),
      ),
    );

  const counts = (
    [
      ['추가', diff.added.length],
      ['변경', diff.changed.length],
      ['삭제', diff.removed.length],
    ] as const
  ).filter(([, count]) => count > 0);
  // 서버도 같은 규칙으로 막지만, 게시를 누르기 전에 이유를 먼저 보여준다 (PRD 7.2)
  const missing = validateEnvironment(schema, draft, env)
    .filter((issue) => issue.code === 'missing_required')
    .map((issue) => issue.key);
  const summary = counts.map(([label, count]) => `${label} ${count}`).join(', ');

  return (
    <Stack gap="normal">
      <div className={styles.head}>
        <h3 className={styles.heading}>
          {reviewing ? `${env}에 게시할 변경` : `${env} 편집`}
          <span className={table.muted}>
            {base.version === 0 ? '첫 게시' : `v${base.version}에서 시작`}
          </span>
        </h3>
        {!reviewing && (
          <Button
            leadingVisual={PasteIcon}
            aria-expanded={pasting}
            onClick={() => setPasting(!pasting)}
          >
            .env 붙여넣기
          </Button>
        )}
      </div>
      {rebasedOn !== null && (
        <Banner
          variant="info"
          title={`최신 값(v${rebasedOn}) 위에 내 변경을 다시 얹었습니다`}
          description="확인한 뒤 게시하세요."
        />
      )}
      {reviewing ? (
        <section aria-label="게시할 변경" className={styles.review}>
          <DiffList before={base.variables} after={draft} />
          <PublishForm
            env={env}
            next={base.version + 1}
            missing={missing}
            pending={publish.isPending}
            error={publish.error}
            onPublish={(message) => publish.mutate(message)}
            onReload={reload}
            onBack={() => setReviewing(false)}
          />
        </section>
      ) : (
        <>
          {pasting && (
            <PasteDotenv
              current={draft}
              onApply={(set, remove) => {
                merge(set, remove);
                setPasting(false);
              }}
            />
          )}
          <div className={table.container}>
            <table className={`${table.table} ${styles.table}`}>
              <thead>
                <tr>
                  <th scope="col">키</th>
                  <th scope="col">값</th>
                  <th scope="col" className={styles.stateCol}>
                    변경
                  </th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => {
                  const inDraft = Object.hasOwn(draft, key);
                  const inBase = Object.hasOwn(base.variables, key);
                  const entry = schemaByKey.get(key);
                  const required = isRequiredIn(entry, env);
                  const changed = diff.changed.includes(key);
                  return (
                    <tr key={key}>
                      <th scope="row">
                        <span
                          className={`${table.key} ${inBase && !inDraft ? styles.removed : ''}`}
                        >
                          {key}
                        </span>
                        {entry?.description && (
                          <span className={table.sub}>{entry.description}</span>
                        )}
                      </th>
                      <td className={styles.valueCell}>
                        {inDraft ? (
                          <Textarea
                            block
                            resize="none"
                            aria-label={`${key} 값`}
                            autoFocus={key === focusKey}
                            rows={Math.min(8, (draft[key] ?? '').split('\n').length)}
                            value={draft[key]}
                            onChange={(event) => setValue(key, event.target.value)}
                          />
                        ) : inBase ? (
                          <span className={table.muted}>게시하면 지워집니다</span>
                        ) : (
                          <div className={styles.missing}>
                            <Status tone={required ? 'danger' : 'attention'}>
                              {required ? '필수 값 없음' : '값 없음'}
                            </Status>
                            <Button
                              size="small"
                              aria-label={`${key} 값 넣기`}
                              onClick={() => {
                                setValue(key, '');
                                setFocusKey(key);
                              }}
                            >
                              넣기
                            </Button>
                          </div>
                        )}
                      </td>
                      <td>
                        <div className={styles.state}>
                          {inDraft && !inBase && <Label variant="success">추가</Label>}
                          {changed && <Label variant="accent">변경</Label>}
                          {inBase && !inDraft && <Label variant="danger">삭제</Label>}
                          {inDraft ? (
                            <IconButton
                              size="small"
                              variant="invisible"
                              icon={TrashIcon}
                              aria-label={`${key} 삭제`}
                              onClick={() => remove(key)}
                            />
                          ) : (
                            inBase && (
                              <Button
                                size="small"
                                variant="invisible"
                                aria-label={`${key} 되살리기`}
                                onClick={() => setValue(key, base.variables[key] ?? '')}
                              >
                                되살리기
                              </Button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                <AddKey existing={draft} onAdd={setValue} />
              </tbody>
            </table>
          </div>
          <div className={styles.bar}>
            <span className={hasChanges(diff) ? undefined : table.muted}>
              {hasChanges(diff) ? summary : '아직 바꾼 것이 없습니다'}
            </span>
            <div className={styles.barActions}>
              <Button onClick={onCancel}>취소</Button>
              <Button
                variant="primary"
                disabled={!hasChanges(diff)}
                onClick={() => setReviewing(true)}
              >
                변경 확인
              </Button>
            </div>
          </div>
        </>
      )}
    </Stack>
  );
}

/** 표의 마지막 줄. 키와 값을 적고 추가하면 위의 표로 올라간다 */
function AddKey({
  existing,
  onAdd,
}: {
  existing: Record<string, string>;
  onAdd: (key: string, value: string) => void;
}) {
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    if (!isValidKeyName(key)) return setError(KEY_RULE);
    if (Object.hasOwn(existing, key)) return setError('이미 있는 키입니다. 위에서 값을 고치세요');
    onAdd(key, value);
    setKey('');
    setValue('');
  };

  return (
    <tr className={styles.addRow}>
      <td>
        <TextInput
          block
          monospace
          aria-label="새 키"
          placeholder="NEW_KEY"
          validationStatus={error ? 'error' : undefined}
          value={key}
          onChange={(event) => {
            setKey(event.target.value);
            setError(null);
          }}
        />
        {error && <span className={styles.error}>{error}</span>}
      </td>
      <td className={styles.valueCell}>
        <Textarea
          block
          rows={1}
          resize="none"
          aria-label="새 값"
          placeholder="값"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </td>
      <td>
        <div className={styles.state}>
          <Button size="small" leadingVisual={PlusIcon} disabled={!key} onClick={add}>
            키 추가
          </Button>
        </div>
      </td>
    </tr>
  );
}

type PastePreview =
  | { error: string }
  | { values: Record<string, string>; added: string[]; changed: string[]; candidates: string[] };

/** 붙여넣은 .env를 지금 값과 견줘 추가·변경·삭제 후보로 나눈다 (PRD 7.2) */
function previewPaste(text: string, current: Record<string, string>): PastePreview | null {
  if (!text.trim()) return null;
  let values: Record<string, string>;
  try {
    values = parseDotenv(text);
  } catch (cause) {
    if (cause instanceof DotenvParseError) return { error: cause.message };
    throw cause;
  }
  const invalid = Object.keys(values).filter((key) => !isValidKeyName(key));
  if (invalid.length > 0) return { error: `${KEY_RULE}: ${invalid.join(', ')}` };
  const diff = diffVariables(current, { ...current, ...values });
  return {
    values,
    added: diff.added,
    changed: diff.changed,
    candidates: Object.keys(current)
      .filter((key) => !Object.hasOwn(values, key))
      .sort(),
  };
}

/** 삭제 후보는 기본으로 고르지 않는다. 고른 것만 지운다 (결정 48) */
function PasteDotenv({
  current,
  onApply,
}: {
  current: Record<string, string>;
  onApply: (set: Record<string, string>, remove: string[]) => void;
}) {
  const [text, setText] = useState('');
  const [removing, setRemoving] = useState<string[]>([]);
  const preview = previewPaste(text, current);
  const ready = preview !== null && !('error' in preview);

  const apply = () => {
    if (!ready) return;
    onApply(preview.values, removing);
    setText('');
    setRemoving([]);
  };

  return (
    <section className={panel.panel}>
      <Stack gap="condensed">
        <FormControl>
          <FormControl.Label>.env 붙여넣기</FormControl.Label>
          <FormControl.Caption>
            붙여넣으면 추가·변경·삭제 후보로 나눠 보여줍니다. 삭제 후보는 고른 것만 지웁니다
          </FormControl.Caption>
          <Textarea
            block
            rows={4}
            resize="vertical"
            className={styles.mono}
            placeholder={'API_URL=https://api.example.com\nDEBUG=false'}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {preview && 'error' in preview && (
            <FormControl.Validation variant="error">{preview.error}</FormControl.Validation>
          )}
        </FormControl>
        {ready && (
          <section aria-label="붙여넣은 내용">
            <ul className={list.box}>
              {preview.added.map((key) => (
                <li key={key} className={list.row}>
                  <Label variant="success">추가</Label> <code className={table.key}>{key}</code>
                </li>
              ))}
              {preview.changed.map((key) => (
                <li key={key} className={list.row}>
                  <Label variant="accent">변경</Label> <code className={table.key}>{key}</code>
                </li>
              ))}
              {preview.candidates.map((key) => (
                <li key={key} className={list.row}>
                  <Checkbox
                    aria-label={`${key} 지우기`}
                    checked={removing.includes(key)}
                    onChange={(event) =>
                      setRemoving((current) =>
                        event.target.checked
                          ? [...current, key]
                          : current.filter((other) => other !== key),
                      )
                    }
                  />
                  <Label variant="danger">삭제 후보</Label> <code className={table.key}>{key}</code>
                </li>
              ))}
              {preview.added.length + preview.changed.length + preview.candidates.length === 0 && (
                <li className={list.empty}>지금 값과 같습니다.</li>
              )}
            </ul>
          </section>
        )}
        <div>
          <Button leadingVisual={PasteIcon} disabled={!ready} onClick={apply}>
            붙여넣은 값 적용
          </Button>
        </div>
      </Stack>
    </section>
  );
}

function PublishForm({
  env,
  next,
  missing,
  pending,
  error,
  onPublish,
  onReload,
  onBack,
}: {
  env: string;
  next: number;
  /** 값이 없는 필수 키. 하나라도 있으면 게시할 수 없다 */
  missing: string[];
  pending: boolean;
  error: Error | null;
  onPublish: (message: string) => void;
  onReload: () => void;
  onBack: () => void;
}) {
  const [message, setMessage] = useState('');

  return (
    <div className={styles.publish}>
      <FormControl>
        <FormControl.Label>게시 메시지</FormControl.Label>
        <FormControl.Caption>선택 사항. 버전 기록에 남습니다</FormControl.Caption>
        <TextInput
          block
          value={message}
          maxLength={500}
          placeholder="예: API 주소 변경"
          onChange={(event) => setMessage(event.target.value)}
        />
      </FormControl>
      {error && (
        <PublishError error={error} reload={{ label: '최신 값 불러오기', onClick: onReload }} />
      )}
      {missing.length > 0 && (
        <Status tone="danger">
          필수 값이 없어 게시할 수 없습니다
          {missing.map((key) => (
            <code key={key} className={table.sub}>
              {key}
            </code>
          ))}
        </Status>
      )}
      <Button
        block
        variant="primary"
        disabled={pending || missing.length > 0}
        onClick={() => onPublish(message.trim())}
      >
        {`${env} v${next} 게시`}
      </Button>
      <Button block onClick={onBack}>
        편집으로 돌아가기
      </Button>
    </div>
  );
}
