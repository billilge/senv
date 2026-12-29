import { ClockIcon } from '@primer/octicons-react';
import { Button } from '@primer/react';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { ME_QUERY_KEY } from '../auth/use-me';
import card from '../ui/card.module.css';

/** 처음 로그인한 사람이 승인되기 전까지 보는 화면 (PRD 9.2) */
export function PendingPage({ login }: { login: string }) {
  const queryClient = useQueryClient();
  const checking = useIsFetching({ queryKey: ME_QUERY_KEY }) > 0;
  return (
    <div className={card.page}>
      <div className={card.card}>
        <ClockIcon size={24} className={card.icon} />
        <h2 className={card.title}>관리자 승인을 기다리고 있습니다</h2>
        <p className={card.note}>
          <strong>{login}</strong> 계정으로 요청했습니다. 관리자가 승인하면 값을 보고 내려받을 수
          있습니다. 급하면 관리자에게 직접 알려 주세요.
        </p>
        <Button
          loading={checking}
          onClick={() => queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })}
        >
          승인됐는지 확인
        </Button>
      </div>
    </div>
  );
}
