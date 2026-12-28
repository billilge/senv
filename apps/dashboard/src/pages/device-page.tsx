import { CheckCircleIcon, TerminalIcon, XCircleIcon } from '@primer/octicons-react';
import { Banner, Button, FormControl, Stack, TextInput } from '@primer/react';
import { SenvApiError, unwrap } from '@senv/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useApi } from '../api-context';
import { useMe } from '../auth/use-me';
import card from '../ui/card.module.css';

type Decision = 'approve' | 'deny';

/** senv login이 연 주소. 터미널에 보이는 코드를 확인하고 승인하거나 거절한다 (PRD 9.2) */
export function DevicePage({ code }: { code?: string }) {
  const api = useApi();
  const me = useMe();
  const [userCode, setUserCode] = useState(code ?? '');
  const decide = useMutation({
    mutationFn: async (decision: Decision) => {
      await unwrap(api.POST('/api/v1/auth/device/approve', { body: { userCode, decision } }));
      return decision;
    },
  });

  if (decide.isSuccess) {
    const approved = decide.data === 'approve';
    return (
      <div className={card.page}>
        <div className={card.card}>
          {approved ? (
            <CheckCircleIcon size={24} className={card.iconOk} />
          ) : (
            <XCircleIcon size={24} className={card.icon} />
          )}
          <h2 className={card.title}>
            {approved ? 'CLI 로그인을 승인했습니다' : 'CLI 로그인 요청을 거절했습니다'}
          </h2>
          <p className={card.note}>
            {approved ? '터미널로 돌아가세요. 이 창은 닫아도 됩니다.' : '이 창은 닫아도 됩니다.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={card.page}>
      <div className={card.card}>
        <TerminalIcon size={24} className={card.icon} />
        <h2 className={card.title}>터미널에도 이 코드가 보이나요?</h2>
        {code ? (
          <output className={card.bigCode}>{userCode}</output>
        ) : (
          <FormControl>
            <FormControl.Label>터미널에 보이는 코드</FormControl.Label>
            <TextInput
              block
              size="large"
              className={card.code}
              placeholder="XXXX-XXXX"
              value={userCode}
              onChange={(event) => setUserCode(event.target.value)}
            />
          </FormControl>
        )}
        <p className={card.note}>
          승인하면 이 터미널이 <strong>{me.data?.login}</strong> 계정으로 값을 내려받을 수 있습니다.
          직접 실행한 <code>senv login</code>이 아니면 거절하세요.
        </p>
        {decide.isError && (
          <Banner
            variant="critical"
            title={
              decide.error instanceof SenvApiError
                ? decide.error.message
                : '요청을 보내지 못했습니다.'
            }
          />
        )}
        <Stack direction="horizontal" gap="condensed">
          <Button
            variant="primary"
            size="large"
            disabled={!userCode || decide.isPending}
            onClick={() => decide.mutate('approve')}
          >
            승인
          </Button>
          <Button
            size="large"
            disabled={!userCode || decide.isPending}
            onClick={() => decide.mutate('deny')}
          >
            거절
          </Button>
        </Stack>
      </div>
    </div>
  );
}
