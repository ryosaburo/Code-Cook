// レシピの実行結果(イベント)を、料理人がこなすお題にする
import type { ChefEvent, ChefOp } from './types';

export type Station = 'fridge' | 'bowl' | 'dish';

/** 料理人が選んだ操作 */
export type Choice = { op: ChefOp; ingredient?: string; count?: number };

export type Task = Choice & { station: Station };

/** 料理人の操作が要らないイベント(ループの判定、補助レシピの中身と戻り)は null */
export function taskOf(event: ChefEvent): Task | null {
  if (event.depth > 0 && !(event.op === 'serveWith' && event.phase === 'call' && event.depth === 1)) return null;
  if (event.op === 'loopStart' || (event.op === 'serveWith' && event.phase === 'return')) return null;
  const { op } = event;
  // 材料の数を1減らすのは、その材料がしまってある冷蔵庫でする
  const countDown = op === 'loopEnd' && event.ingredient !== undefined;
  const station = op === 'take' || op === 'refrigerate' || countDown ? 'fridge' : op === 'serves' ? 'dish' : 'bowl';
  if (op === 'stir') return { op, station, count: event.count };
  const named = !['addDry', 'mix', 'clean', 'pour', 'serveWith', 'serves', 'refrigerate', 'setAside'].includes(op);
  return { op, station, ingredient: named ? event.ingredient : undefined };
}

/** 手に材料を持ってからする操作か */
export const needsItem = (task: Task) => task.ingredient !== undefined && task.station === 'bowl';

export const matches = (task: Task, choice: Choice) =>
  task.op === choice.op && task.ingredient === choice.ingredient && task.count === choice.count;
