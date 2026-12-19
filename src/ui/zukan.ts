// 料理図鑑: 自由に作るで完成させた料理を、このブラウザに記録する
import { DISH_RULES } from '../chef/dishRules';
import { dishImage } from '../scene/dishes';
import { el, hideModal, hudButton, showModal } from './hud';

const KEY = 'codecook-dishes';
const memory = new Set<string>(); // 保存できないブラウザでも、開いている間は覚える

function found(): Set<string> {
  try {
    for (const id of JSON.parse(localStorage.getItem(KEY) ?? '[]')) memory.add(String(id));
  } catch {
    // 読めなければ、覚えている分だけを使う
  }
  return memory;
}

/** 記録して、初めて作った料理なら true */
export function discover(id: string): boolean {
  const ids = found();
  if (ids.has(id) || !DISH_RULES.some((rule) => rule.id === id)) return false;
  ids.add(id);
  try {
    localStorage.setItem(KEY, JSON.stringify([...ids]));
  } catch {
    // 保存できなくても遊べる
  }
  return true;
}

export function showZukan() {
  const ids = found();
  const entries = DISH_RULES.map((rule) => {
    const known = ids.has(rule.id);
    const image = dishImage(rule.title);
    image.alt = known ? rule.label : 'まだ作っていない料理';
    return el('li', known ? '' : 'unknown', image,
      el('b', '', known ? rule.label : '？？？'),
      el('small', '', known ? rule.how : rule.hint));
  });
  const count = DISH_RULES.filter((rule) => ids.has(rule.id)).length;
  showModal(
    el('h2', '', '料理図鑑'),
    el('p', 'note', `${count} / ${DISH_RULES.length} 品 ・ 「自由に作る」で見つけよう`),
    el('ul', 'zukan', ...entries),
    hudButton('閉じる', hideModal, { className: 'primary' }),
  );
}
