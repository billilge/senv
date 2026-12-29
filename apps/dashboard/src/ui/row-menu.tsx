import { type Icon, KebabHorizontalIcon } from '@primer/octicons-react';
import { ActionList, ActionMenu, IconButton, useConfirm } from '@primer/react';

export interface RowMenuItem {
  label: string;
  icon?: Icon;
  disabled?: boolean;
  /** 지금은 할 수 없는 이유. 있으면 항목 아래에 보이고 눌리지 않는다 */
  blocked?: string;
  onSelect: () => void;
  /** 되돌리기 어려운 동작. 아래로 따로 두고, 누르면 한 번 더 확인한다 */
  danger?: { title: string; body: string; confirm: string };
}

/** 줄마다 하나인 "더 보기" 메뉴. 자주 쓰지 않는 동작과 삭제를 여기로 모은다 */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const confirm = useConfirm();
  const safe = items.filter((item) => !item.danger);
  const danger = items.filter((item) => item.danger);

  const render = (item: RowMenuItem) => (
    <ActionList.Item
      key={item.label}
      variant={item.danger ? 'danger' : 'default'}
      disabled={item.disabled}
      inactiveText={item.blocked}
      onSelect={async () => {
        if (item.blocked) return;
        if (item.danger) {
          const ok = await confirm({
            title: item.danger.title,
            content: item.danger.body,
            cancelButtonContent: '취소',
            confirmButtonContent: item.danger.confirm,
            confirmButtonType: 'danger',
          });
          if (!ok) return;
        }
        item.onSelect();
      }}
    >
      {item.icon && (
        <ActionList.LeadingVisual>
          <item.icon />
        </ActionList.LeadingVisual>
      )}
      {item.label}
    </ActionList.Item>
  );

  return (
    <ActionMenu>
      <ActionMenu.Anchor>
        <IconButton
          icon={KebabHorizontalIcon}
          variant="invisible"
          size="small"
          aria-label={`${label} 더 보기`}
        />
      </ActionMenu.Anchor>
      <ActionMenu.Overlay align="end" width="small">
        <ActionList>
          {safe.map(render)}
          {safe.length > 0 && danger.length > 0 && <ActionList.Divider />}
          {danger.map(render)}
        </ActionList>
      </ActionMenu.Overlay>
    </ActionMenu>
  );
}
