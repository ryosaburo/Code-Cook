// 自由に作るモードで、入れた材料と操作から出来上がる料理を決める
import type { Action } from './composer';

type Base = 'flour' | 'sugar' | 'eggs' | 'butter' | 'milk';
type Technique = 'mix' | 'stir' | 'liquefy';

export type DishRule = {
  id: string;
  label: string; // 図鑑に出す名前
  title: string; // レシピ名の末尾になる英語名(完成品の形もこれで決まる)
  need: Base[];
  may?: Base[]; // 入れても入れなくてもよい材料
  technique?: Technique;
  hint: string; // まだ作っていないときのヒント
  how: string;
};

/** 上から順に調べて、最初に当てはまった料理になる */
export const DISH_RULES: DishRule[] = [
  { id: 'pudding', label: 'プリン', title: 'Pudding', need: ['eggs', 'milk', 'sugar'], technique: 'liquefy',
    hint: '甘くて、とろりと溶かして作るおやつ', how: '卵・牛乳・砂糖を入れて、液体にする' },
  { id: 'souffle', label: 'スフレ', title: 'Souffle', need: ['eggs', 'sugar'], may: ['butter', 'milk'], technique: 'mix',
    hint: '粉を使わず、泡立ててふくらませる', how: '卵・砂糖(好みでバターや牛乳)を、よく混ぜる' },
  { id: 'pancakes', label: 'パンケーキ', title: 'Pancakes', need: ['flour', 'eggs', 'milk'], may: ['sugar'], technique: 'mix',
    hint: '朝ごはんに重ねて焼く。バターはいらない', how: '小麦粉・卵・牛乳(好みで砂糖)を、よく混ぜる' },
  { id: 'cake', label: 'ケーキ', title: 'Cake', need: ['flour', 'eggs', 'sugar', 'butter'], may: ['milk'], technique: 'mix',
    hint: 'お祝いの日の主役。ふんわり混ぜる', how: '小麦粉・卵・砂糖・バター(好みで牛乳)を、よく混ぜる' },
  { id: 'financier', label: 'フィナンシェ', title: 'Financier', need: ['flour', 'eggs', 'sugar', 'butter'], technique: 'stir',
    hint: 'ケーキと同じ材料。混ぜ方が違う', how: '小麦粉・卵・砂糖・バターを入れて、1段沈める' },
  { id: 'cookie', label: 'クッキー', title: 'Cookie', need: ['flour', 'butter', 'sugar'],
    hint: '卵も牛乳も使わない、さくさくの焼き菓子', how: '小麦粉・バター・砂糖を合わせる' },
  { id: 'parfait', label: 'パフェ', title: 'Parfait', need: ['milk', 'sugar'], may: ['butter'], technique: 'stir',
    hint: '冷たい甘味。層を重ねるように', how: '牛乳・砂糖(好みでバター)を入れて、1段沈める' },
  { id: 'omelette', label: 'オムレツ', title: 'Omelette', need: ['eggs'], may: ['butter', 'milk'],
    hint: 'いちばん簡単な卵料理。甘くしない', how: '卵(好みでバターや牛乳)だけで作る' },
];

export const MYSTERY = { id: 'mystery', label: 'なぞの料理', title: 'Mystery' };

/** 焼き皿に注がれた材料と、そのときまでに使った技法 */
function contents(actions: Action[]) {
  const bowl = new Set<string>();
  const done = new Set<Technique>();
  const dish = new Set<string>();
  const used = new Set<Technique>();
  for (const action of actions) {
    if ('item' in action) {
      // 引く・割るは数を減らすだけで、材料は加わらない
      if (action.op !== 'remove' && action.op !== 'divide') bowl.add(action.item.base);
    } else if (action.op === 'clean') {
      bowl.clear();
      done.clear();
    } else if (action.op === 'pour') {
      for (const base of bowl) dish.add(base);
      for (const technique of done) used.add(technique);
    } else done.add(action.op);
  }
  return { dish, used };
}

export function judgeDish(actions: Action[]): DishRule | typeof MYSTERY {
  const { dish, used } = contents(actions);
  return DISH_RULES.find(({ need, may = [], technique }) =>
    need.every((base) => dish.has(base))
    && [...dish].every((base) => [...need, ...may].includes(base as Base))
    && (!technique || used.has(technique))) ?? MYSTERY;
}
