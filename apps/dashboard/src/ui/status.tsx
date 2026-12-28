import {
  AlertFillIcon,
  CheckCircleIcon,
  CircleIcon,
  ClockIcon,
  XCircleFillIcon,
} from '@primer/octicons-react';
import type { ReactNode } from 'react';
import styles from './status.module.css';

const ICON = {
  ok: CheckCircleIcon,
  attention: AlertFillIcon,
  danger: XCircleFillIcon,
  waiting: ClockIcon,
  idle: CircleIcon,
} as const;

export type StatusTone = keyof typeof ICON;

/** 상태 한 줄. 색은 손볼 것이 있을 때(attention, danger)만 글자까지 입힌다 */
export function Status({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const Icon = ICON[tone];
  return (
    <span className={`${styles.status} ${styles[tone]}`}>
      <Icon size={16} className={styles.icon} />
      <span>{children}</span>
    </span>
  );
}
