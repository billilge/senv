import { type LocalLinkState, localLinkSyncState } from '@senv/core';
import type { StatusTone } from '../ui/status';
import type { LocalLink } from './queries';

export const STATE_LABEL: Record<LocalLinkState, string> = {
  ok: '정상',
  no_config: '폴더나 senv.json이 없음',
  project_mismatch: 'senv.json의 프로젝트가 다름',
  not_ignored: '출력 파일이 git에서 무시되지 않음',
  symlink: '출력 파일이 심볼릭 링크',
  modified: '직접 고친 파일이라 덮어쓰지 않음',
  exposure: '공개 접두사에 secret이 있음',
  error: '오류',
};

/** 연결 목록에 쓰는 상태 문장 (승인 대기는 화면이 명령을 따로 보여준다) */
export function linkSummary(link: LocalLink): string {
  if (link.status === 'pending') return '이 PC에서 승인해야 씁니다';
  if (link.status === 'paused') return '일시정지';
  if (link.lastState && link.lastState.state !== 'ok') {
    return link.lastState.message ?? STATE_LABEL[link.lastState.state];
  }
  const written = link.lastWritten;
  switch (localLinkSyncState(link.current, written)) {
    case 'never':
      return '아직 쓰지 않음';
    case 'synced':
      return `v${written?.version} 반영됨`;
    case 'behind':
      return `v${written?.version} 반영됨, v${link.current.version} 반영 대기`;
  }
}

/** 프로젝트 화면 요약 줄에 쓰는 내 PC 상태. 손볼 것이 있을 때만 눈에 띄게 한다 */
export function linkStatus(link: LocalLink): { tone: StatusTone; text: string } {
  if (link.status === 'pending') return { tone: 'attention', text: '내 PC에서 승인이 필요합니다' };
  if (link.status === 'paused') return { tone: 'idle', text: '내 PC 자동 받기 일시정지' };
  if (link.lastState && link.lastState.state !== 'ok') {
    return { tone: 'attention', text: '내 PC 연결을 확인하세요' };
  }
  const written = link.lastWritten;
  switch (localLinkSyncState(link.current, written)) {
    case 'never':
      return { tone: 'waiting', text: '내 PC에 아직 쓰지 않음' };
    case 'synced':
      return { tone: 'ok', text: `내 PC에 local v${written?.version} 반영됨` };
    case 'behind':
      return { tone: 'waiting', text: `내 PC에 local v${link.current.version} 반영 대기` };
  }
}
