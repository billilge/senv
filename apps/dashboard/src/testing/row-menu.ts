import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** 그 줄의 "더 보기"를 열고 항목을 고른다 */
export async function pickFromMenu(actor: UserEvent, label: string, item: string | RegExp) {
  await actor.click(await screen.findByRole('button', { name: `${label} 더 보기` }));
  await actor.click(await screen.findByRole('menuitem', { name: item }));
}

/** 되묻는 창에서 버튼을 누른다 */
export async function answerConfirm(actor: UserEvent, button: string) {
  const dialog = await screen.findByRole('alertdialog');
  await actor.click(within(dialog).getByRole('button', { name: button }));
}
