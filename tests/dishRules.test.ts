import { describe, expect, it } from 'vitest';
import { compose, type Action } from '../src/chef/composer';
import { DISH_RULES, judgeDish } from '../src/chef/dishRules';
import { run } from '../src/chef/interpreter';
import { parse } from '../src/chef/parser';

const item = (base: string) => ({ base, value: 2, liquid: base === 'milk' });
const make = (bases: string[], technique?: 'mix' | 'stir' | 'liquefy'): Action[] => [
  ...bases.map((base): Action => ({ op: 'put', item: item(base) })),
  ...(technique ? [{ op: technique } as Action] : []),
  { op: 'pour' },
];

describe('judgeDish', () => {
  it('図鑑のどの料理も、必要な材料と操作で作れる', () => {
    for (const rule of DISH_RULES) expect(judgeDish(make(rule.need, rule.technique)).id).toBe(rule.id);
  });
  it('当てはまらない組み合わせや、空にした材料は数えない', () => {
    expect(judgeDish(make(['flour', 'milk'])).id).toBe('mystery');
    expect(judgeDish([...make(['flour']).slice(0, -1), { op: 'clean' }, ...make(['eggs'])]).id).toBe('omelette');
  });
  it('料理名がレシピ名になり、そのまま実行できる', () => {
    const source = compose('Ryo', make(['eggs']), true, 'Omelette');
    expect(parse(source).main.title).toBe('Ryo Omelette');
    expect(() => run(parse(source), () => {})).not.toThrow();
  });
});
