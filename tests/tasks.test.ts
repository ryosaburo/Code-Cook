import { describe, expect, it } from 'vitest';
import { run } from '../src/chef/interpreter';
import { parse } from '../src/chef/parser';
import { matches, needsItem, taskOf } from '../src/chef/tasks';
import type { ChefEvent } from '../src/chef/types';

const files = import.meta.glob<string>('../src/recipes/*.chef', { query: '?raw', import: 'default', eager: true });
const tasksOf = (name: string, inputs: number[] = []) => {
  const events: ChefEvent[] = [];
  run(parse(files[`../src/recipes/${name}.chef`]), (e) => events.push(e), { inputs, random: () => 0 });
  return events.map(taskOf).filter((t) => t !== null);
};

describe('料理人のお題', () => {
  it('ループの判定は自動で、1減らすのは料理人の仕事', () => {
    const tasks = tasksOf('factorial');
    expect(tasks.filter((t) => t.op === 'combine')).toHaveLength(5);
    expect(tasks.some((t) => t.op === 'loopStart')).toBe(false);
    expect(tasks[1]).toEqual({ op: 'combine', station: 'bowl', ingredient: 'eggs' });
    expect(needsItem(tasks[1])).toBe(true);
    expect(tasks.at(-1)).toMatchObject({ op: 'serves', station: 'dish' });
  });
  it('1減らすのは、材料を持たずに冷蔵庫でする', () => {
    const countDown = tasksOf('factorial').find((t) => t.op === 'loopEnd')!;
    expect(countDown).toEqual({ op: 'loopEnd', station: 'fridge', ingredient: 'eggs' });
    expect(needsItem(countDown)).toBe(false);
  });
  it('補助レシピは呼び出しだけが料理人の仕事', () => {
    expect(tasksOf('sauce').map((t) => t.op)).toEqual(['put', 'serveWith', 'add', 'pour', 'serves']);
  });
  it('操作と材料の両方が合っていれば正解', () => {
    const [put] = tasksOf('factorial');
    expect(matches(put, { op: 'put', ingredient: 'flour' })).toBe(true);
    expect(matches(put, { op: 'put', ingredient: 'eggs' })).toBe(false);
    expect(matches(put, { op: 'add', ingredient: 'flour' })).toBe(false);
  });
});
