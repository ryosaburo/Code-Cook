import { describe, expect, it } from 'vitest';
import { judge, parseMessage, score, seeded } from '../src/chef/versus';

describe('対戦', () => {
  it('タイムにミス1回あたり5秒を足して比べる', () => {
    expect(score({ time: 60000, mistakes: 2 })).toBe(70000);
    expect(judge({ time: 60000, mistakes: 0 }, { time: 55000, mistakes: 2 })).toBe('win');
    expect(judge({ time: 60000, mistakes: 1 }, { time: 65000, mistakes: 0 })).toBe('draw');
  });
  it('自由に作る操作は、冷蔵庫の材料と 0〜999 の数だけ通す', () => {
    const cook = (action: unknown) => parseMessage({ t: 'cook', seed: 1, by: 'guest', action });
    const put = (base: string, value: number) => ({ op: 'put', item: { base, value, liquid: false } });
    expect(cook('serve')).not.toBeNull();
    expect(cook({ op: 'mix' })).not.toBeNull();
    expect(cook(put('flour', 3))).not.toBeNull();
    expect(cook(put('flour.\nServes 1', 3))).toBeNull();
    expect(cook(put('flour', 1000))).toBeNull();
    expect(cook({ op: 'take' })).toBeNull();
  });
  it('同じ種なら、同じ乱数になる', () => {
    const a = seeded(12345);
    const b = seeded(12345);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it('形の合わないメッセージは捨てる', () => {
    expect(parseMessage({ t: 'hello', name: 'Ryo', color: '#2f6f6a' })).not.toBeNull();
    expect(parseMessage({ t: 'hello', name: 'Ryo', color: 'red' })).toBeNull();
    expect(parseMessage({ t: 'state', seed: 1, x: NaN, z: 0, turn: 0, progress: 0, mistakes: 0, held: null })).toBeNull();
    expect(parseMessage({ t: 'start', source: 'x', inputs: ['1'], easy: true, seed: 1 })).toBeNull();
    expect(parseMessage('bye')).toBeNull();
    expect(parseMessage({ t: 'step', seed: 1, index: 3 })).not.toBeNull();
    expect(parseMessage({ t: 'step', seed: 1, index: -1 })).toBeNull();
  });
});
