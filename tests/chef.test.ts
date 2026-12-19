import { describe, expect, it } from 'vitest';
import { run } from '../src/chef/interpreter';
import { parse } from '../src/chef/parser';
import type { ChefEvent } from '../src/chef/types';

const cook = (source: string) => {
  const events: ChefEvent[] = [];
  const output = run(parse(source), (e) => events.push(e), { random: () => 0 });
  return { events, output };
};
const files = import.meta.glob<string>('../src/recipes/*.chef', { query: '?raw', import: 'default', eager: true });
const recipe = (name: string) => files[`../src/recipes/${name}.chef`];
const dishOf = (method: string) =>
  cook(`T.\n\nIngredients.\n1 g a\n2 g b\n3 g c\n\nMethod.\n${method} Pour contents of the mixing bowl into the baking dish.\n\nServes 1.`).output;

describe('デモ用レシピ', () => {
  it.each([
    ['factorial', '120'],
    ['sum', '15'],
    ['shuffle', '1 2 3'],
    ['hello', 'Hello'],
    ['sauce', '44 10'],
  ])('%s', (name, expected) => {
    expect(cook(recipe(name)).output).toBe(expected);
  });
});

describe('命令', () => {
  const three = 'Put a into mixing bowl. Put b into mixing bowl. Put c into mixing bowl.';

  it('四則演算は一番上の材料に効く', () => {
    expect(dishOf('Put c into mixing bowl. Remove a.')).toBe('2');
    expect(dishOf('Put c into mixing bowl. Divide b into mixing bowl.')).toBe('1');
  });
  it('Stir は上の材料を指定の数だけ沈める', () => {
    expect(dishOf(`${three} Stir for 1 minutes.`)).toBe('2 3 1');
    expect(dishOf(`${three} Stir for 9 minutes.`)).toBe('2 1 3');
  });
  it('Set aside はループを抜ける', () => {
    expect(dishOf('Put a into mixing bowl. Fry the c. Add c. Set aside. Fry until fried.')).toBe('4');
  });
  it('値が0ならループを実行しない', () => {
    expect(dishOf('Put a into mixing bowl. Remove a. Put b into mixing bowl. Fold a into mixing bowl. Put a into mixing bowl.')).toBe('2 0');
  });
  it('イベントは上から順の状態と行番号を持つ', () => {
    const { events } = cook(recipe('factorial'));
    expect(events[0]).toMatchObject({ op: 'put', ingredient: 'flour', bowl: 1, line: 10 });
    expect(events[0].after.bowls[1][0].value).toBe(1);
    expect(events.filter((e) => e.op === 'combine')).toHaveLength(5);
  });
});

describe('エラー', () => {
  const wrap = (method: string) => `T.\n\nIngredients.\n1 g a\n\nMethod.\n${method}`;

  it('構文エラーは行番号つき', () => {
    expect(() => parse(wrap('Put a into mixing bowl.\nPut b into mixing bowl.'))).toThrowError(
      expect.objectContaining({ line: 8 }),
    );
    expect(() => parse(wrap('Fry the a.'))).toThrow('閉じていません');
  });
  it('無限ループは打ち切る', () => {
    expect(() => cook(wrap('Fry the a. Fry until fried.'))).toThrow('打ち切りました');
  });
});

describe('入力と追加の命令', () => {
  const withInputs = (source: string, inputs: number[]) => run(parse(source), () => {}, { inputs });
  const t = (method: string) => `T.\n\nIngredients.\n1 g a\n2 g b\n3 ml c\nn\n\nMethod.\n${method}\n\nServes 1.`;
  const pour = 'Pour contents of the mixing bowl into the baking dish.';

  it.each([
    ['factorial-input', [6], '720'],
    ['factorial-input', [0], '1'],
    ['power', [2, 10], '1024'],
    ['fibonacci', [10], '55'],
    ['fibonacci', [1], '1'],
    ['fibonacci', [0], '0'],
  ] as const)('%s %j', (name, inputs, expected) => {
    expect(withInputs(recipe(name), [...inputs])).toBe(expected);
  });
  it('入力が足りない・不正なら行番号つきのエラー', () => {
    const source = t('Take n from refrigerator.');
    for (const inputs of [[], [NaN], [-1]]) {
      expect(() => withInputs(source, inputs)).toThrowError(expect.objectContaining({ line: 10 }));
    }
  });
  it('Add dry ingredients は乾いた材料だけ足す', () => {
    expect(withInputs(t(`Add dry ingredients to mixing bowl. ${pour}`), [])).toBe('3');
  });
  it('Refrigerate はそこで終わり、時間があれば出力する', () => {
    const put = `Put a into mixing bowl. ${pour}`;
    expect(withInputs(t(`${put} Refrigerate. Put b into mixing bowl.`), [])).toBe('');
    expect(withInputs(t(`${put} Refrigerate for 1 hour. ${pour}`), [])).toBe('1');
  });
});
