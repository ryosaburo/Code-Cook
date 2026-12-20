// 2人で遊ぶときに送り合う内容と、対戦の勝敗の決め方
import type { Action } from './composer';

/** ミス1回につき、タイムに足す時間 */
export const PENALTY_MS = 5000;

export type Held = { name: string; value: number; liquid: boolean };
export type Result = { time: number; mistakes: number };
export type Match = { source: string; inputs: number[]; easy: boolean; seed: number; coop: boolean; free?: boolean };

export type Message =
  | { t: 'hello'; name: string; color: string }
  | ({ t: 'start' } & Match)
  | { t: 'state'; seed: number; x: number; z: number; turn: number; progress: number; mistakes: number; held: Held | null }
  | ({ t: 'done'; seed: number } & Result)
  | { t: 'step'; seed: number; index: number } // 協力: index 番目の命令をこなした
  // 自由に作る: 部屋を作った側が順番を決めて、by の操作として2台に反映する
  | { t: 'cook'; seed: number; by: 'host' | 'guest'; action: Action | 'serve' }
  | { t: 'bye' };

export const score = ({ time, mistakes }: Result) => time + mistakes * PENALTY_MS;

export function judge(mine: Result, theirs: Result): 'win' | 'lose' | 'draw' {
  const difference = score(mine) - score(theirs);
  return difference === 0 ? 'draw' : difference < 0 ? 'win' : 'lose';
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isHeld = (v: any) => v === null || (!!v && isText(v.name, 80) && isNumber(v.value) && typeof v.liquid === 'boolean');

// 材料名はレシピ本文になるので、冷蔵庫にあるものだけを通す
const BASES = ['flour', 'sugar', 'eggs', 'butter', 'milk'];
const isAction = (a: any) =>
  a === 'serve' ||
  (!!a && (['liquefy', 'stir', 'mix', 'clean', 'pour'].includes(a.op) ||
    (['put', 'add', 'remove', 'combine', 'divide'].includes(a.op) && !!a.item && BASES.includes(a.item.base) &&
      Number.isInteger(a.item.value) && a.item.value >= 0 && a.item.value <= 999 && typeof a.item.liquid === 'boolean')));

/** 相手から届いた値は信用せず、形が合わなければ捨てる */
export function parseMessage(data: unknown): Message | null {
  const m = data as any;
  if (!m || typeof m !== 'object') return null;
  const ok =
    m.t === 'bye' ||
    (m.t === 'hello' && isText(m.name, 12) && isText(m.color, 7) && /^#[0-9a-f]{6}$/i.test(m.color)) ||
    (m.t === 'start' && isText(m.source, 20000) && Array.isArray(m.inputs) && m.inputs.length <= 100 &&
      m.inputs.every((v: unknown) => typeof v === 'number') && typeof m.easy === 'boolean' && typeof m.coop === 'boolean' && isNumber(m.seed) &&
      (m.free === undefined || typeof m.free === 'boolean')) ||
    (m.t === 'cook' && isNumber(m.seed) && (m.by === 'host' || m.by === 'guest') && isAction(m.action)) ||
    (m.t === 'step' && isNumber(m.seed) && Number.isInteger(m.index) && m.index >= 0) ||
    (m.t === 'state' && [m.seed, m.x, m.z, m.turn, m.progress, m.mistakes].every(isNumber) && isHeld(m.held)) ||
    (m.t === 'done' && [m.seed, m.time, m.mistakes].every(isNumber));
  return ok ? (m as Message) : null;
}

/** 同じ種からは、2人とも同じ乱数になる(Mix の結果をそろえる) */
export function seeded(seed: number) {
  let value = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}
