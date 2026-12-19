// 料理中の画面(行き先の案内、操作バー、ミスと時間、一時停止と結果)の部品
import { icon, type IconName } from './icons';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: (Node | string)[]) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
}

type ButtonOptions = { disabled?: boolean; icon?: IconName; className?: string; swatch?: string };

/** Space や矢印キーが効かないように、押したらフォーカスを外す */
export function hudButton(label: string, onClick: () => void, options: ButtonOptions = {}) {
  const button = el('button', `btn ${options.className ?? ''}`);
  button.type = 'button';
  if (options.icon) button.append(icon(options.icon));
  if (options.swatch) {
    const dot = el('i', 'swatch');
    dot.style.background = options.swatch;
    button.append(dot);
  }
  button.append(el('span', '', label));
  button.disabled = options.disabled ?? false;
  button.onclick = () => {
    button.blur();
    onClick();
  };
  return button;
}

/** 下の操作バー。ボタンは左から数字キーで押せる */
export function actionBar(title: string, actions: HTMLButtonElement[], note = '', progress?: number) {
  actions.slice(0, 9).forEach((button, i) => button.append(el('kbd', '', String(i + 1))));
  const head = el('div', 'bar-head', el('strong', '', title), el('span', 'bar-note', note));
  const parts: HTMLElement[] = [head];
  if (progress !== undefined) {
    const fill = el('i');
    fill.style.width = `${Math.round(progress * 100)}%`;
    parts.push(el('div', 'progress', fill));
  }
  if (actions.length) parts.push(el('div', 'actions', ...actions));
  return parts;
}

/** 数字キーに対応するボタンを押す */
export function pressAction(hud: HTMLElement, key: string): boolean {
  if (!/^[1-9]$/.test(key)) return false;
  hud.querySelectorAll<HTMLButtonElement>('.actions button')[Number(key) - 1]?.click();
  return true;
}

export function stat(name: IconName, label: string, value: string) {
  const output = el('b', '', value);
  return { element: el('div', 'stat', icon(name), el('small', '', label), output), output };
}

export const clock = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const modal = () => document.getElementById('modal')!;

export function showModal(...children: Node[]) {
  modal().replaceChildren(el('div', 'card', ...children));
  modal().hidden = false;
}

export function hideModal() {
  modal().hidden = true;
}

export const modalOpen = () => !modal().hidden;
