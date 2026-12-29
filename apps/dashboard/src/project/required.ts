import type { KeySchema } from './queries';

/** 그 환경에서 비어 있으면 게시할 수 없는 키인지 (결정 42) */
export const isRequiredIn = (entry: KeySchema | undefined, env: string): boolean =>
  entry?.required === true && !entry.optionalIn.some((name) => name === env);
