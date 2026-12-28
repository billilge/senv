import { EyeIcon, PencilIcon } from '@primer/octicons-react';
import { Button, IconButton } from '@primer/react';
import table from '../ui/data-table.module.css';
import { Status } from '../ui/status';
import { useReveal } from '../ui/use-reveal';
import styles from './matrix.module.css';
import type { EnvironmentName, EnvironmentValues, KeySchema } from './queries';
import { isRequiredIn } from './required';

/** 환경 이름 뒤에 붙는 조사 (로컬→과, 디벨롭먼트→와, 프로덕션→과) */
const WITH: Record<EnvironmentName, string> = { local: '과', development: '와', production: '과' };

export interface MatrixProps {
  envs: readonly EnvironmentName[];
  values: Partial<Record<EnvironmentName, EnvironmentValues>>;
  schema?: KeySchema[];
  /** 열 머리의 편집, 빈 칸의 값 넣기 */
  onEdit: (env: EnvironmentName, initialChanges?: Record<string, string>) => void;
}

/** 행은 키, 열은 환경. 편집은 그 환경의 열 머리에서, 빠진 값은 그 칸에서 바로 넣는다 */
export function Matrix({ envs, values, schema = [], onEdit }: MatrixProps) {
  const schemaByKey = new Map(schema.map((entry) => [entry.key, entry]));
  const keys = [
    ...new Set([
      ...envs.flatMap((env) => Object.keys(values[env]?.variables ?? {})),
      ...schema.map((entry) => entry.key),
    ]),
  ].sort();

  return (
    <div className={table.container}>
      <table className={`${table.table} ${styles.table}`}>
        <colgroup>
          <col className={styles.keyCol} />
          {envs.map((env) => (
            <col key={env} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">키</th>
            {envs.map((env) => {
              const version = values[env]?.version ?? 0;
              return (
                <th key={env} scope="col">
                  <div className={styles.env}>
                    <span>
                      <span className={styles.envName}>{env}</span>
                      {version === 0 ? '게시 전' : `v${version}`}
                    </span>
                    <IconButton
                      size="small"
                      variant="invisible"
                      icon={PencilIcon}
                      aria-label={`${env} 편집`}
                      onClick={() => onEdit(env)}
                    />
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => {
            const entry = schemaByKey.get(key);
            const note = [entry?.visibility === 'public' && 'public', entry?.description]
              .filter(Boolean)
              .join(' · ');
            return (
              <tr key={key}>
                <th scope="row">
                  <span className={`${table.key} ${styles.keyName}`}>{key}</span>
                  {note && <span className={table.sub}>{note}</span>}
                </th>
                {envs.map((env, index) => {
                  const value = values[env]?.variables[key];
                  const required = isRequiredIn(entry, env);
                  if (value === undefined) {
                    return (
                      <td
                        key={env}
                        className={required ? styles.missingRequired : styles.missingOptional}
                      >
                        <div className={styles.missing}>
                          <Status tone={required ? 'danger' : 'attention'}>
                            {required ? '필수 값 없음' : '값 없음'}
                          </Status>
                          <Button
                            size="small"
                            aria-label={`${key} ${env} 값 넣기`}
                            onClick={() => onEdit(env, { [key]: '' })}
                          >
                            넣기
                          </Button>
                        </div>
                      </td>
                    );
                  }
                  return (
                    <td key={env}>
                      <Value
                        name={`${key} ${env}`}
                        value={value}
                        visible={entry?.visibility === 'public'}
                        // 왼쪽 열과 같을 때만 한 번 알린다. 양쪽 칸에 두 번 쓰지 않는다
                        sameAs={envs
                          .slice(0, index)
                          .filter((other) => values[other]?.variables[key] === value)}
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {keys.length === 0 && (
            <tr>
              <td colSpan={envs.length + 1}>
                <span className={`${table.muted} ${styles.empty}`}>
                  아직 키가 없습니다. 환경 이름 옆의 연필을 눌러 키를 넣거나 .env를 붙여넣으세요.
                </span>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Value({
  name,
  value,
  visible,
  sameAs,
}: {
  name: string;
  value: string;
  visible: boolean;
  sameAs: EnvironmentName[];
}) {
  const { revealed, reveal } = useReveal();
  const last = sameAs.at(-1);
  return (
    <>
      <div className={styles.value}>
        {visible || revealed ? (
          <code className={table.mono}>{value}</code>
        ) : (
          <>
            <span className={`${table.mono} ${styles.masked}`}>••••••••</span>
            <IconButton
              size="small"
              variant="invisible"
              className={styles.reveal}
              icon={EyeIcon}
              aria-label={`${name} 값 보기`}
              onClick={reveal}
            />
          </>
        )}
      </div>
      {last && <span className={table.sub}>{`${sameAs.join('·')}${WITH[last]} 같음`}</span>}
    </>
  );
}
