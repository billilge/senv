import { XIcon } from '@primer/octicons-react';
import { Button, Flash, FormControl, IconButton, Select, Stack, TextInput } from '@primer/react';
import { SenvApiError, unwrap } from '@senv/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useApi } from '../api-context';
import table from '../ui/data-table.module.css';
import { SidebarSection } from '../ui/page';
import styles from './role-assignments.module.css';

const ASSIGNMENTS_KEY = ['role-assignments'] as const;

/** 아직 로그인하지 않은 GitHub 사용자의 역할을 미리 정한다 (결정 45) */
export function RoleAssignments() {
  const api = useApi();
  const queryClient = useQueryClient();
  const [login, setLogin] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const assignments = useQuery({
    queryKey: ASSIGNMENTS_KEY,
    queryFn: () => unwrap(api.GET('/api/v1/role-assignments')),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ASSIGNMENTS_KEY });
  const assign = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT('/api/v1/role-assignments/{login}', {
          params: { path: { login: login.trim() } },
          body: { role },
        }),
      ),
    onSuccess: async () => {
      setLogin('');
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (target: string) =>
      unwrap(
        api.DELETE('/api/v1/role-assignments/{login}', { params: { path: { login: target } } }),
      ),
    onSuccess: refresh,
  });
  const error = assign.error ?? remove.error;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    assign.mutate();
  };

  return (
    <SidebarSection title="역할 미리 지정">
      <Stack gap="normal">
        <p>
          아직 로그인하지 않은 사람의 역할을 정해 두면, 처음 로그인할 때 승인 없이 바로 쓸 수
          있습니다.
        </p>
        {error && (
          <Flash variant="danger">
            {error instanceof SenvApiError ? error.message : '처리하지 못했습니다.'}
          </Flash>
        )}
        <form onSubmit={submit}>
          <Stack gap="condensed">
            <FormControl>
              <FormControl.Label>GitHub 사용자명</FormControl.Label>
              <TextInput
                block
                monospace
                placeholder="octocat"
                value={login}
                onChange={(event) => setLogin(event.target.value)}
              />
            </FormControl>
            <FormControl>
              <FormControl.Label>역할</FormControl.Label>
              <Select
                block
                value={role}
                onChange={(event) => setRole(event.target.value as 'member' | 'admin')}
              >
                <Select.Option value="member">멤버</Select.Option>
                <Select.Option value="admin">관리자</Select.Option>
              </Select>
            </FormControl>
            <Button type="submit" block disabled={!login.trim() || assign.isPending}>
              지정
            </Button>
          </Stack>
        </form>
        {assignments.data && assignments.data.assignments.length > 0 && (
          <ul className={styles.list} aria-label="미리 지정한 사람">
            {assignments.data.assignments.map((assignment) => (
              <li key={assignment.login} className={styles.row}>
                <span>
                  <code className={table.key}>{assignment.login}</code>
                  <span className={table.sub}>
                    {assignment.role === 'admin' ? '관리자' : '멤버'}, 첫 로그인 전
                  </span>
                </span>
                <IconButton
                  size="small"
                  variant="invisible"
                  icon={XIcon}
                  aria-label={`${assignment.login} 지정 취소`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(assignment.login)}
                />
              </li>
            ))}
          </ul>
        )}
      </Stack>
    </SidebarSection>
  );
}
