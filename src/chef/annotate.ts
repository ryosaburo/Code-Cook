import { parse, type Instruction, type Program } from './parser';

/** 色分けの種類 */
export type Style = 'title' | 'heading' | 'move' | 'calc' | 'shuffle' | 'loop' | 'serve' | 'ingredient';

export type Span = { start: number; end: number; style: Style };

export type Annotation = {
  /** 行の中で色を付ける範囲(前から順、重ならない) */
  spans: Span[];
  /** 日本語の説明 */
  note?: string;
};

const STYLE_OF: Record<Instruction['op'], Style> = {
  put: 'move', fold: 'move', pour: 'move', clean: 'move',
  add: 'calc', remove: 'calc', combine: 'calc', divide: 'calc',
  liquefy: 'shuffle', stir: 'shuffle', mix: 'shuffle',
  loopStart: 'loop', loopEnd: 'loop', setAside: 'loop',
  serveWith: 'serve',
  take: 'move', addDry: 'calc', refrigerate: 'serve',
};

/** 命令の意味を、実行前でも分かる言葉にする */
export function explain(ins: Instruction): string {
  const bowl = 'bowl' in ins ? `ボウル${ins.bowl ?? 1}` : '';
  switch (ins.op) {
    case 'put': return `${ins.ingredient} を${bowl}に入れる`;
    case 'fold': return `${bowl}の一番上を取り出して ${ins.ingredient} にする`;
    case 'add': return `${bowl}の一番上に ${ins.ingredient} を足す`;
    case 'remove': return `${bowl}の一番上から ${ins.ingredient} を引く`;
    case 'combine': return `${bowl}の一番上に ${ins.ingredient} を掛ける`;
    case 'divide': return `${bowl}の一番上を ${ins.ingredient} で割る`;
    case 'liquefy': return ins.ingredient ? `${ins.ingredient} を液体(文字)にする` : `${bowl}の中身を液体(文字)にする`;
    case 'stir': return `${bowl}の一番上を ${ins.minutes ?? ins.ingredient} 段沈める`;
    case 'mix': return `${bowl}の順番をばらばらにする`;
    case 'clean': return `${bowl}を空にする`;
    case 'pour': return `${bowl}の中身を焼き皿${ins.dish}に流し込む`;
    case 'loopStart': return `${ins.ingredient} が0になるまで繰り返す`;
    case 'loopEnd': return ins.ingredient ? `冷蔵庫の ${ins.ingredient} を1減らして繰り返しの先頭へ` : '繰り返しの先頭へ戻る';
    case 'setAside': return '繰り返しを途中で抜ける';
    case 'take': return `入力された数を ${ins.ingredient} の値にする`;
    case 'addDry': return `乾いた材料の値を全部足して${bowl}に入れる`;
    case 'refrigerate': return ins.hours ? `焼き皿${ins.hours}枚を出力して、ここで終わる` : 'ここで終わる';
    case 'serveWith': return `補助レシピ「${ins.recipe}」を作って、ボウルの中身をもらう`;
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 行の中の材料名。長い名前を優先し、単語の途中は拾わない */
function ingredientSpans(text: string, names: string[]): Span[] {
  if (!names.length) return [];
  const pattern = [...names].sort((a, b) => b.length - a.length).map(escape).join('|');
  return [...text.matchAll(new RegExp(`(?<!\\w)(?:${pattern})(?!\\w)`, 'g'))].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    style: 'ingredient',
  }));
}

/** 文の先頭の単語(命令の動詞)。1行に複数の文があっても順に拾う */
function verbSpans(text: string, styles: Style[]): Span[] {
  return [...text.matchAll(/(?:^\s*|\.\s*)(Set aside|Serve with|\w+)/g)].slice(0, styles.length).map((m, i) => ({
    start: m.index + m[0].length - m[1].length,
    end: m.index + m[0].length,
    style: styles[i],
  }));
}

/** レシピの各行に、色分けと説明を付ける。書きかけで解釈できないときは見出しだけ色を付ける */
export function annotate(source: string): Annotation[] {
  let program: Program | undefined;
  try {
    program = parse(source);
  } catch {
    // エラーは実行時に行番号つきで表示される
  }
  const recipes = program ? [program.main, ...program.aux.values()] : [];
  const titles = new Set(recipes.map((r) => r.line));
  const names = [...new Set(recipes.flatMap((r) => [...r.ingredients.keys()]))];
  const byLine = new Map<number, Instruction[]>();
  for (const ins of recipes.flatMap((r) => r.method)) byLine.set(ins.line, [...(byLine.get(ins.line) ?? []), ins]);

  let inIngredients = false;
  return source.replace(/\n$/, '').split('\n').map((text, index): Annotation => {
    const whole = (style: Style, note?: string) => ({ spans: [{ start: 0, end: text.length, style }], note });
    const trimmed = text.trim();
    if (!trimmed) inIngredients = false;
    if (titles.has(index + 1)) return whole('title');
    if (/^Ingredients\.$/i.test(trimmed)) {
      inIngredients = true;
      return whole('heading', '材料と、最初の値');
    }
    if (/^Method\.$/i.test(trimmed)) return whole('heading', '手順');
    const serves = trimmed.match(/^Serves (\d+)\.$/i);
    if (serves) return whole('heading', `焼き皿を${serves[1]}枚盛り付けて出力する`);
    if (inIngredients) return { spans: ingredientSpans(text, names) };

    const instructions = byLine.get(index + 1);
    if (!instructions) return { spans: [] };
    const verbs = verbSpans(text, instructions.map((ins) => STYLE_OF[ins.op]));
    const others = ingredientSpans(text, names).filter((s) => verbs.every((v) => s.end <= v.start || s.start >= v.end));
    return {
      spans: [...verbs, ...others].sort((a, b) => a.start - b.start),
      note: instructions.map(explain).join(' / '),
    };
  });
}

/** 範囲の境目で文字列を区切る。offset は text が元の行の何文字目から始まるか */
export function split(text: string, spans: Span[], offset = 0): { text: string; style?: Style }[] {
  const parts: { text: string; style?: Style }[] = [];
  let at = 0;
  for (const span of spans) {
    const start = Math.max(span.start - offset, at);
    const end = Math.min(span.end - offset, text.length);
    if (start >= end) continue;
    if (start > at) parts.push({ text: text.slice(at, start) });
    parts.push({ text: text.slice(start, end), style: span.style });
    at = end;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}
