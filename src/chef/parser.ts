import type { Kind } from './types';

export class ChefError extends Error {
  constructor(message: string, readonly line: number) {
    super(message);
  }
}

export type Ingredient = { name: string; value?: number; kind: Kind };

export type Instruction = { line: number } & (
  | { op: 'put' | 'fold'; ingredient: string; bowl: number }
  | { op: 'add' | 'remove' | 'combine' | 'divide'; ingredient: string; bowl: number }
  | { op: 'liquefy'; ingredient?: string; bowl?: number }
  | { op: 'stir'; bowl: number; minutes?: number; ingredient?: string }
  | { op: 'mix' | 'clean'; bowl: number }
  | { op: 'pour'; bowl: number; dish: number }
  | { op: 'loopStart'; verb: string; ingredient: string; end: number }
  | { op: 'loopEnd'; verbed: string; ingredient?: string; start: number }
  | { op: 'setAside'; end: number }
  | { op: 'serveWith'; recipe: string }
  | { op: 'take'; ingredient: string }
  | { op: 'addDry'; bowl: number }
  | { op: 'refrigerate'; hours?: number }
);

export type Recipe = {
  title: string;
  line: number;
  ingredients: Map<string, Ingredient>;
  method: Instruction[];
  serves?: { count: number; line: number };
};

export type Program = { main: Recipe; aux: Map<string, Recipe> };

type Line = { text: string; no: number };

const DRY = ['g', 'kg', 'pinch', 'pinches'];
const LIQUID = ['ml', 'l', 'dash', 'dashes'];
const EITHER = ['cup', 'cups', 'teaspoon', 'teaspoons', 'tablespoon', 'tablespoons'];

export function parse(source: string): Program {
  const blocks = toBlocks(source);
  const recipes: Recipe[] = [];
  let i = 0;
  while (i < blocks.length) i = parseRecipe(blocks, i, recipes);
  if (recipes.length === 0) throw new ChefError('レシピが空です', 1);

  const [main, ...rest] = recipes;
  const aux = new Map(rest.map((r) => [r.title.toLowerCase(), r]));
  for (const recipe of recipes) {
    for (const ins of recipe.method) {
      if (ins.op === 'serveWith' && !aux.has(ins.recipe.toLowerCase())) {
        throw new ChefError(`補助レシピ「${ins.recipe}」がありません`, ins.line);
      }
    }
  }
  return { main, aux };
}

/** 空行で区切った段落にする */
function toBlocks(source: string): Line[][] {
  const blocks: Line[][] = [];
  let current: Line[] = [];
  source.split(/\r?\n/).forEach((raw, index) => {
    const text = raw.trim();
    if (text) current.push({ text, no: index + 1 });
    else if (current.length) {
      blocks.push(current);
      current = [];
    }
  });
  if (current.length) blocks.push(current);
  return blocks;
}

function parseRecipe(blocks: Line[][], start: number, recipes: Recipe[]): number {
  const head = blocks[start][0];
  if (!head.text.endsWith('.')) throw new ChefError('レシピ名はピリオドで終わる必要があります', head.no);
  const recipe: Recipe = {
    title: head.text.slice(0, -1),
    line: head.no,
    ingredients: new Map(),
    method: [],
  };

  let i = start + 1;
  let hasMethod = false;
  let commented = false;
  while (i < blocks.length && !hasMethod) {
    const block = blocks[i];
    const first = block[0].text;
    if (/^Ingredients\.$/i.test(first)) {
      for (const line of block.slice(1)) {
        const ingredient = parseIngredient(line);
        recipe.ingredients.set(ingredient.name, ingredient);
      }
    } else if (/^Method\.$/i.test(first)) {
      recipe.method = parseMethod(block.slice(1), recipe);
      hasMethod = true;
    } else if (!/^(Cooking time:|Pre-heat oven)/i.test(first)) {
      if (commented) throw new ChefError(`ここは解釈できません: ${first}`, block[0].no);
      commented = true;
    }
    i++;
  }
  if (!hasMethod) throw new ChefError(`「${recipe.title}」に Method. がありません`, head.no);

  const serves = blocks[i]?.[0];
  const match = serves?.text.match(/^Serves (\d+)\.$/i);
  if (match) {
    recipe.serves = { count: Number(match[1]), line: serves!.no };
    i++;
  }
  recipes.push(recipe);
  return i;
}

function parseIngredient({ text, no }: Line): Ingredient {
  const words = text.split(/\s+/);
  let value: number | undefined;
  let kind: Kind = 'dry';
  if (/^\d+$/.test(words[0])) value = Number(words.shift());
  let forcedDry = false;
  if (words[0] === 'heaped' || words[0] === 'level') {
    forcedDry = true;
    words.shift();
  }
  const measure = words[0];
  if (words.length > 1 && [...DRY, ...LIQUID, ...EITHER].includes(measure)) {
    words.shift();
    if (!forcedDry && LIQUID.includes(measure)) kind = 'liquid';
  }
  const name = words.join(' ');
  if (!name) throw new ChefError('材料名がありません', no);
  return { name, value, kind };
}

/** Method をピリオドごとの文に分ける(文の開始行を覚えておく) */
function toSentences(lines: Line[]): Line[] {
  const sentences: Line[] = [];
  let text = '';
  let no = 0;
  for (const line of lines) {
    const parts = line.text.split('.');
    parts.forEach((part, index) => {
      const piece = part.trim();
      if (piece) {
        if (!text) no = line.no;
        text = text ? `${text} ${piece}` : piece;
      }
      if (index < parts.length - 1 && text) {
        sentences.push({ text, no });
        text = '';
      }
    });
  }
  if (text) throw new ChefError('文がピリオドで終わっていません', no);
  return sentences;
}

const BOWL = '(?:(?:the )?(?:(\\d+)(?:st|nd|rd|th) )?mixing bowl)';
const DISH = '(?:(?:the )?(?:(\\d+)(?:st|nd|rd|th) )?baking dish)';
const re = (pattern: string) => new RegExp(`^${pattern}$`, 'i');
const num = (text?: string) => (text ? Number(text) : 1);

function parseMethod(lines: Line[], recipe: Recipe): Instruction[] {
  const method: Instruction[] = [];
  const loops: { index: number; verb: string; breaks: number[] }[] = [];

  const need = (name: string, line: number) => {
    if (!recipe.ingredients.has(name)) throw new ChefError(`材料「${name}」が Ingredients にありません`, line);
    return name;
  };

  for (const { text, no: line } of toSentences(lines)) {
    let m: RegExpMatchArray | null;
    if ((m = text.match(re(`Take (.+?) from (?:the )?refrigerator`)))) {
      method.push({ op: 'take', ingredient: need(m[1], line), line });
    } else if ((m = text.match(re(`Add dry ingredients(?: (?:to|into) ${BOWL})?`)))) {
      method.push({ op: 'addDry', bowl: num(m[1]), line });
    } else if ((m = text.match(re(`Refrigerate(?: for (\\d+) hours?)?`)))) {
      method.push({ op: 'refrigerate', hours: m[1] ? Number(m[1]) : undefined, line });
    } else if ((m = text.match(re(`(Put|Fold) (.+?) into ${BOWL}`)))) {
      const op = m[1].toLowerCase() as 'put' | 'fold';
      method.push({ op, ingredient: need(m[2], line), bowl: num(m[3]), line });
    } else if ((m = text.match(re(`(Add|Remove|Combine|Divide) (.+?)(?: (?:to|into|from) ${BOWL})?`)))) {
      const op = m[1].toLowerCase() as 'add' | 'remove' | 'combine' | 'divide';
      method.push({ op, ingredient: need(m[2], line), bowl: num(m[3]), line });
    } else if ((m = text.match(re(`Liqu[ei]fy (?:the )?contents of ${BOWL}`)))) {
      method.push({ op: 'liquefy', bowl: num(m[1]), line });
    } else if ((m = text.match(re(`Liqu[ei]fy (?:the )?(.+)`)))) {
      method.push({ op: 'liquefy', ingredient: need(m[1], line), line });
    } else if ((m = text.match(re(`Stir(?: ${BOWL})? for (\\d+) minutes?`)))) {
      method.push({ op: 'stir', bowl: num(m[1]), minutes: Number(m[2]), line });
    } else if ((m = text.match(re(`Stir (.+?) into ${BOWL}`)))) {
      method.push({ op: 'stir', bowl: num(m[2]), ingredient: need(m[1], line), line });
    } else if ((m = text.match(re(`Mix(?: ${BOWL})? well`)))) {
      method.push({ op: 'mix', bowl: num(m[1]), line });
    } else if ((m = text.match(re(`Clean(?: ${BOWL})?`)))) {
      method.push({ op: 'clean', bowl: num(m[1]), line });
    } else if ((m = text.match(re(`Pour contents of ${BOWL} into ${DISH}`)))) {
      method.push({ op: 'pour', bowl: num(m[1]), dish: num(m[2]), line });
    } else if ((m = text.match(re(`Serve with (.+)`)))) {
      method.push({ op: 'serveWith', recipe: m[1], line });
    } else if (re('Set aside').test(text)) {
      const loop = loops[loops.length - 1];
      if (!loop) throw new ChefError('Set aside はループの中でだけ使えます', line);
      loop.breaks.push(method.length);
      method.push({ op: 'setAside', end: -1, line });
    } else if ((m = text.match(re(`\\w+(?: (?:the )?(.+?))? until (\\w+)`)))) {
      const loop = loops.pop();
      if (!loop) throw new ChefError('対応するループの始まりがありません', line);
      if (!isPastOf(m[2], loop.verb)) {
        throw new ChefError(`ループの動詞が合いません(始まりは「${loop.verb}」)`, line);
      }
      const ingredient = m[1] ? need(m[1], line) : undefined;
      const end = method.length;
      for (const index of [loop.index, ...loop.breaks]) (method[index] as { end: number }).end = end;
      method.push({ op: 'loopEnd', verbed: m[2], ingredient, start: loop.index, line });
    } else if ((m = text.match(re(`(\\w+) (?:the )?(.+)`)))) {
      loops.push({ index: method.length, verb: m[1], breaks: [] });
      method.push({ op: 'loopStart', verb: m[1], ingredient: need(m[2], line), end: -1, line });
    } else {
      throw new ChefError(`解釈できない命令です: ${text}`, line);
    }
  }
  const open = loops.pop();
  if (open) throw new ChefError(`ループ「${open.verb}」が閉じていません`, method[open.index].line);
  return method;
}

function isPastOf(verbed: string, verb: string): boolean {
  const v = verb.toLowerCase();
  const past = [`${v}ed`, `${v}d`, `${v}${v.slice(-1)}ed`];
  if (v.endsWith('y')) past.push(`${v.slice(0, -1)}ied`);
  return past.includes(verbed.toLowerCase());
}
