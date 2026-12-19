// 料理人の操作から Chef のレシピ本文を組み立てる

export type Held = { base: string; value: number; liquid: boolean };

export type Action =
  | { op: 'put' | 'add' | 'remove' | 'combine' | 'divide'; item: Held }
  | { op: 'liquefy' | 'stir' | 'mix' | 'clean' | 'pour' };

const PREPOSITION = { put: 'into', add: 'to', remove: 'from', combine: 'into', divide: 'into' } as const;
const PLAIN = {
  liquefy: 'Liquefy contents of the mixing bowl.',
  stir: 'Stir for 1 minute.',
  mix: 'Mix well.',
  clean: 'Clean mixing bowl.',
  pour: 'Pour contents of the mixing bowl into the baking dish.',
};

export const titleOf = (cook: string, dish = 'Special') => `${cook.replace(/[.\r\n]/g, ' ').trim() || 'Nameless'} ${dish}`;

export function compose(cook: string, actions: Action[], served: boolean, dish?: string): string {
  // Chef の材料は名前ごとに値が1つなので、値が違えば別の名前にする
  const names = new Map<string, string>();
  const ingredients: string[] = [];
  const nameOf = ({ base, value, liquid }: Held) => {
    const key = `${base}:${value}:${liquid}`;
    let name = names.get(key);
    if (!name) {
      const same = [...names.keys()].filter((k) => k.startsWith(`${base}:`)).length;
      name = same ? `${base} ${same + 1}` : base;
      names.set(key, name);
      ingredients.push(`${value} ${liquid ? 'ml' : 'g'} ${name}`);
    }
    return name;
  };
  const method = actions.map((action) =>
    'item' in action
      ? `${action.op[0].toUpperCase()}${action.op.slice(1)} ${nameOf(action.item)} ${PREPOSITION[action.op]} mixing bowl.`
      : PLAIN[action.op],
  );
  const blocks = [`${titleOf(cook, dish)}.`, ['Ingredients.', ...ingredients].join('\n'), ['Method.', ...method].join('\n')];
  if (served) blocks.push('Serves 1.');
  return `${blocks.join('\n\n')}\n`;
}
