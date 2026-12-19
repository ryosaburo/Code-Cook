// 見回す感度の設定画面。値はブラウザに保存する
import { DEFAULT_LOOK, type LookSettings } from '../scene/follow';

const KEY = 'code-cook:look';
const clamp = (value: unknown) => (typeof value === 'number' && value >= 0.2 && value <= 3 ? value : 1);

function load(): LookSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { vertical: clamp(saved.vertical), horizontal: clamp(saved.horizontal), invert: saved.invert === true };
  } catch {
    return { ...DEFAULT_LOOK };
  }
}

export function bindLookSettings(panel: HTMLElement, toggle: HTMLElement, apply: (settings: LookSettings) => void) {
  const input = (name: string) => panel.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const vertical = input('vertical');
  const horizontal = input('horizontal');
  const invert = input('invert');

  const show = (settings: LookSettings) => {
    vertical.value = String(settings.vertical);
    horizontal.value = String(settings.horizontal);
    invert.checked = settings.invert;
    for (const range of [vertical, horizontal]) {
      range.nextElementSibling!.textContent = `${Number(range.value).toFixed(1)}×`;
    }
    apply(settings);
  };
  const save = () => {
    const settings = { vertical: Number(vertical.value), horizontal: Number(horizontal.value), invert: invert.checked };
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // 保存できなくても、この画面の間は使える
    }
    show(settings);
  };

  panel.oninput = save;
  // マウスで触ったあとは、矢印キーがスライダーではなく料理人に効くようにする
  panel.onpointerup = () => (document.activeElement as HTMLElement | null)?.blur();
  panel.querySelector('button')!.onclick = () => {
    show({ ...DEFAULT_LOOK });
    save();
  };
  toggle.onclick = () => {
    toggle.blur();
    panel.hidden = !panel.hidden;
  };
  show(load());
}
