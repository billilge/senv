import { Spinner } from '@primer/react';
import type { ReactNode } from 'react';
import styles from './page.module.css';

/** 화면 제목 한 줄: 왼쪽은 제목과 짧은 설명, 오른쪽은 주 동작 하나 */
export function PageTitle({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={styles.head}>
      <div>
        <h2 className={styles.title}>{title}</h2>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}

/** 본문 + 오른쪽 296px 옆단. GitHub 저장소 첫 화면의 About처럼 설정은 옆으로 뺀다 */
export function WithSidebar({ children, sidebar }: { children: ReactNode; sidebar: ReactNode }) {
  return (
    <div className={styles.split}>
      <div className={styles.main}>{children}</div>
      <aside className={styles.sidebar}>{sidebar}</aside>
    </div>
  );
}

export function SidebarSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} aria-label={title}>
      <div className={styles.sectionHead}>
        <h3 className={styles.sectionTitle}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Loading() {
  return (
    <div className={styles.loading}>
      <Spinner srText="불러오는 중" />
    </div>
  );
}
