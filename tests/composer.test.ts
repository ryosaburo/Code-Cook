import { describe, expect, it } from 'vitest';
import { compose, type Action } from '../src/chef/composer';
import { run } from '../src/chef/interpreter';
import { parse } from '../src/chef/parser';

const item = (base: string, value: number, liquid = false) => ({ base, value, liquid });

describe('料理人の操作からレシピを作る', () => {
  it('何もしていないレシピも解釈できる', () => {
    expect(run(parse(compose('Ryo', [], false)), () => {})).toBe('');
  });
  it('作ったレシピは実行できて、値の違う同じ材料は別の名前になる', () => {
    const actions: Action[] = [
      { op: 'put', item: item('flour', 3) },
      { op: 'combine', item: item('flour', 4) },
      { op: 'add', item: item('flour', 3) },
      { op: 'remove', item: item('eggs', 1) },
      { op: 'divide', item: item('sugar', 2) },
      { op: 'stir' }, { op: 'mix' },
      { op: 'pour' },
    ];
    const source = compose('Ryo.', actions, true);
    expect(source).toContain('4 g flour 2');
    expect(run(parse(source), () => {})).toBe('7');
  });
  it('液体・空にする操作', () => {
    const source = compose('', [
      { op: 'put', item: item('eggs', 1) }, { op: 'clean' },
      { op: 'put', item: item('milk', 65, true) }, { op: 'liquefy' }, { op: 'pour' },
    ], true);
    expect(run(parse(source), () => {})).toBe('A');
  });
});
