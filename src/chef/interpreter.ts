import { ChefError, type Ingredient, type Program, type Recipe } from './parser';
import type { ChefEvent, Item, KitchenState, Stacks } from './types';

export const MAX_STEPS = 10_000;
const MAX_DEPTH = 30;
const MAX_ITEMS = 500;

const copyStacks = (stacks: Stacks): Stacks =>
  Object.fromEntries(Object.entries(stacks).map(([k, items]) => [k, items.map((item) => ({ ...item }))]));

const snapshot = (state: KitchenState): KitchenState => ({
  bowls: copyStacks(state.bowls),
  dishes: copyStacks(state.dishes),
});

type Extra = Partial<Omit<ChefEvent, 'step' | 'line' | 'op' | 'before' | 'after' | 'depth' | 'recipe'>>;

/** プログラムを実行し、1命令ごとに emit を呼ぶ。戻り値は Serves の出力 */
export function run(
  program: Program,
  emit: (event: ChefEvent) => void,
  options: { maxSteps?: number; random?: () => number; inputs?: number[] } = {},
): string {
  const maxSteps = options.maxSteps ?? MAX_STEPS;
  const random = options.random ?? Math.random;
  let step = 0;
  let nextId = 1;
  const inputs = [...(options.inputs ?? [])];

  const clone = (item: Item): Item => ({ ...item, id: nextId++ });

  /** Refrigerate で終えたときは、出力する焼き皿の枚数を返す */
  function cook(recipe: Recipe, state: KitchenState, depth: number): number | undefined {
    const ingredients = new Map<string, Ingredient>(
      [...recipe.ingredients].map(([name, ing]) => [name, { ...ing }]),
    );
    const iterations = new Map<number, number>();
    const bowl = (n: number) => (state.bowls[n] ??= []);
    const dish = (n: number) => (state.dishes[n] ??= []);

    let pc = 0;
    while (pc < recipe.method.length) {
      const ins = recipe.method[pc];
      const line = ins.line;
      if (++step > maxSteps) {
        throw new ChefError(`${maxSteps}ステップを超えたので打ち切りました(無限ループの可能性)`, line);
      }
      const before = snapshot(state);
      const send = (extra: Extra = {}) =>
        emit({
          step, line, op: ins.op, depth, recipe: recipe.title,
          before, after: snapshot(state), ...extra,
        });

      const get = (name: string) => ingredients.get(name)!;
      const valueOf = (name: string) => {
        const value = get(name).value;
        if (value === undefined) throw new ChefError(`材料「${name}」の値がありません`, line);
        return value;
      };
      const topOf = (n: number) => {
        const top = bowl(n)[0];
        if (!top) throw new ChefError(`ボウル${n}が空です`, line);
        return top;
      };
      const about = (name: string) => ({ ingredient: name, value: get(name).value, kind: get(name).kind });

      switch (ins.op) {
        case 'put': {
          const value = valueOf(ins.ingredient);
          if (bowl(ins.bowl).length >= MAX_ITEMS) throw new ChefError('ボウルがあふれました', line);
          bowl(ins.bowl).unshift({ id: nextId++, name: ins.ingredient, value, kind: get(ins.ingredient).kind });
          send({ ...about(ins.ingredient), bowl: ins.bowl });
          break;
        }
        case 'fold': {
          topOf(ins.bowl);
          const top = bowl(ins.bowl).shift()!;
          const ing = get(ins.ingredient);
          ing.value = top.value;
          ing.kind = top.kind;
          send({ ...about(ins.ingredient), bowl: ins.bowl });
          break;
        }
        case 'add':
        case 'remove':
        case 'combine':
        case 'divide': {
          const value = valueOf(ins.ingredient);
          const top = topOf(ins.bowl);
          if (ins.op === 'divide' && value === 0) throw new ChefError('0 で割れません', line);
          const result =
            ins.op === 'add' ? top.value + value
            : ins.op === 'remove' ? top.value - value
            : ins.op === 'combine' ? top.value * value
            : Math.trunc(top.value / value);
          if (!Number.isSafeInteger(result)) throw new ChefError('数が大きくなりすぎました', line);
          top.value = result;
          send({ ...about(ins.ingredient), bowl: ins.bowl });
          break;
        }
        case 'take': {
          const value = inputs.shift();
          if (value === undefined) throw new ChefError(`「${ins.ingredient}」の入力が足りません`, line);
          if (!Number.isSafeInteger(value) || value < 0) throw new ChefError('入力は0以上の整数にしてください', line);
          get(ins.ingredient).value = value;
          send(about(ins.ingredient));
          break;
        }
        case 'addDry': {
          const value = [...ingredients.values()]
            .filter((ing) => ing.kind === 'dry')
            .reduce((sum, ing) => sum + (ing.value ?? 0), 0);
          if (bowl(ins.bowl).length >= MAX_ITEMS) throw new ChefError('ボウルがあふれました', line);
          const item: Item = { id: nextId++, name: 'dry ingredients', value, kind: 'dry' };
          bowl(ins.bowl).unshift(item);
          send({ ingredient: item.name, value, kind: item.kind, bowl: ins.bowl });
          break;
        }
        case 'refrigerate':
          send({ count: ins.hours });
          return ins.hours ?? 0;
        case 'liquefy': {
          if (ins.ingredient !== undefined) {
            get(ins.ingredient).kind = 'liquid';
            send(about(ins.ingredient));
          } else {
            for (const item of bowl(ins.bowl!)) item.kind = 'liquid';
            send({ bowl: ins.bowl });
          }
          break;
        }
        case 'stir': {
          const count = ins.minutes ?? valueOf(ins.ingredient!);
          const items = bowl(ins.bowl);
          if (items.length > 1 && count > 0) {
            const top = items.shift()!;
            items.splice(Math.min(count, items.length), 0, top);
          }
          send({ bowl: ins.bowl, ingredient: ins.ingredient, count });
          break;
        }
        case 'mix': {
          const items = bowl(ins.bowl);
          for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [items[i], items[j]] = [items[j], items[i]];
          }
          send({ bowl: ins.bowl });
          break;
        }
        case 'clean':
          state.bowls[ins.bowl] = [];
          send({ bowl: ins.bowl });
          break;
        case 'pour':
          if (dish(ins.dish).length + bowl(ins.bowl).length > MAX_ITEMS) {
            throw new ChefError('焼き皿があふれました', line);
          }
          dish(ins.dish).unshift(...bowl(ins.bowl).map(clone));
          send({ bowl: ins.bowl, dish: ins.dish });
          break;
        case 'loopStart': {
          const done = valueOf(ins.ingredient) === 0;
          const iteration = done ? 0 : (iterations.get(pc) ?? 0) + 1;
          if (done) iterations.delete(pc);
          else iterations.set(pc, iteration);
          send({ ...about(ins.ingredient), iteration });
          if (done) pc = ins.end;
          break;
        }
        case 'loopEnd': {
          if (ins.ingredient !== undefined) get(ins.ingredient).value = valueOf(ins.ingredient) - 1;
          send({
            ...(ins.ingredient !== undefined ? about(ins.ingredient) : {}),
            iteration: iterations.get(ins.start),
          });
          pc = ins.start;
          continue;
        }
        case 'setAside': {
          const end = recipe.method[ins.end] as { start: number };
          iterations.delete(end.start);
          send({ iteration: 0 });
          pc = ins.end;
          break;
        }
        case 'serveWith': {
          if (depth >= MAX_DEPTH) throw new ChefError('補助レシピの呼び出しが深すぎます', line);
          const sub = program.aux.get(ins.recipe.toLowerCase())!;
          const subState = snapshot(state);
          emit({
            step, line, op: 'serveWith', depth: depth + 1, recipe: sub.title, phase: 'call',
            before, after: snapshot(subState),
          });
          cook(sub, subState, depth + 1);
          const callerBefore = snapshot(state);
          bowl(1).unshift(...(subState.bowls[1] ?? []).map(clone));
          emit({
            step: ++step, line, op: 'serveWith', depth, recipe: recipe.title, phase: 'return', bowl: 1,
            before: callerBefore, after: snapshot(state),
          });
          break;
        }
      }
      pc++;
    }
  }

  const state: KitchenState = { bowls: {}, dishes: {} };
  const { main } = program;
  const refrigerated = cook(main, state, 0);

  const dishes = refrigerated ?? main.serves?.count;
  if (!dishes) return '';
  const servesLine = main.serves?.line ?? main.line;
  const before = snapshot(state);
  const parts: string[] = [];
  let lastWasNumber = false;
  for (let n = 1; n <= dishes; n++) {
    for (const item of state.dishes[n]?.splice(0) ?? []) {
      if (item.kind === 'liquid') {
        if (item.value < 0 || item.value > 0x10ffff) {
          throw new ChefError(`${item.value} は文字にできません`, servesLine);
        }
        parts.push(String.fromCodePoint(item.value));
        lastWasNumber = false;
      } else {
        parts.push(lastWasNumber ? ` ${item.value}` : String(item.value));
        lastWasNumber = true;
      }
    }
  }
  const output = parts.join('');
  emit({
    step: ++step, line: servesLine, op: 'serves', depth: 0, recipe: main.title,
    before, after: snapshot(state), output,
  });
  return output;
}
