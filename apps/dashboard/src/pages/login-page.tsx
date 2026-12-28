import { KeyIcon, MarkGithubIcon } from '@primer/octicons-react';
import { Banner, LinkButton } from '@primer/react';
import { useRouter } from '@tanstack/react-router';
import { Fragment, useEffect } from 'react';
import { useMe } from '../auth/use-me';
import { Loading } from '../ui/page';
import styles from './login-page.module.css';

/** 서버가 /login?error=<code>로 알려주는 로그인 실패 (PRD 결정 기록, web-auth.controller) */
const LOGIN_ERRORS: Record<string, string> = {
  not_org_member:
    '허용된 GitHub 조직의 멤버만 로그인할 수 있습니다. 조직 초대를 수락했는지 확인하세요.',
  user_disabled: '비활성화된 사용자입니다. 관리자에게 문의하세요.',
  invalid_state: '로그인 요청이 만료되었거나 올바르지 않습니다. 다시 시도하세요.',
  github_auth_failed: 'GitHub 인증에 실패했습니다. 다시 시도하세요.',
  github_unavailable: 'GitHub에 연결할 수 없습니다. 잠시 후 다시 시도하세요.',
};

export function LoginPage({ next, error }: { next?: string; error?: string }) {
  const me = useMe();
  const target = safePath(next) ?? '/';

  if (me.isPending) return <Loading />;
  if (me.data) return <RedirectTo href={target} />;

  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <span className={styles.brand}>
          <KeyIcon size={20} />
          Stream Env Control
        </span>
        <h1 className={styles.title}>
          Stream 서비스의 환경변수를
          <br />
          한곳에서 관리합니다
        </h1>
        {error && (
          <Banner
            variant="critical"
            title="로그인하지 못했습니다"
            description={LOGIN_ERRORS[error] ?? '다시 시도하세요.'}
          />
        )}
        <div className={styles.action}>
          <LinkButton
            href={`/auth/github?next=${encodeURIComponent(target)}`}
            variant="primary"
            size="large"
            leadingVisual={MarkGithubIcon}
          >
            GitHub로 로그인
          </LinkButton>
          <p className={styles.small}>billilge 조직 멤버만 로그인할 수 있습니다.</p>
        </div>
      </div>
      <Glimpse />
    </main>
  );
}

const GLIMPSE = [
  ['API_PORT', 1, 1, 1],
  ['AUTH_SECRET', 1, 1, 1],
  ['DATABASE_URL', 1, 1, 1],
  ['PAYMENT_KEY', 1, 1, 0],
  ['REDIS_URL', 1, 1, 1],
  ['SENTRY_DSN', 1, 1, 1],
  ['UPLOAD_BUCKET', 1, 1, 1],
] as const;

/** 이 도구의 중심 화면인 키 × 환경 표를 그대로 줄인 그림. 읽을 내용은 아니다 */
function Glimpse() {
  return (
    <div className={styles.glimpse} aria-hidden="true">
      <div className={styles.grid}>
        <span />
        <span>local</span>
        <span>development</span>
        <span>production</span>
        {GLIMPSE.map(([key, ...cells]) => (
          <Fragment key={key}>
            <span className={styles.key}>{key}</span>
            {cells.map((filled, index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: 순서가 바뀌지 않는 장식용 칸
                key={index}
                className={filled ? styles.cell : `${styles.cell} ${styles.hole}`}
              >
                {filled ? '••••••••' : '값 없음'}
              </span>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/** 쿼리가 붙은 주소로 이동한다 (라우트 경로만 받는 Navigate 대신) */
function RedirectTo({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    router.history.replace(href);
  }, [router, href]);
  return null;
}

/** 같은 사이트 안의 경로만 돌아갈 곳으로 받는다 (서버와 같은 규칙) */
function safePath(value?: string): string | undefined {
  if (!value?.startsWith('/') || value.startsWith('//') || value.startsWith('/\\'))
    return undefined;
  return value;
}
