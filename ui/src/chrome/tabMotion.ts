import { store } from '../state';
import { closeTab } from '../actions';

const CLOSE_ANIM_MS = 180;

export function requestCloseTab(tabId: string): void {
  const item = [...document.querySelectorAll<HTMLElement>('.tab-item')]
    .find((el) => el.dataset.tabId === tabId);
  if (!item) {
    void closeTab(tabId);
    return;
  }
  if (item.classList.contains('is-closing')) return;
  item.classList.add('is-closing');
  window.setTimeout(() => {
    if (!store.state.tabs.some((t) => t.id === tabId)) return;
    void closeTab(tabId);
  }, CLOSE_ANIM_MS);
}