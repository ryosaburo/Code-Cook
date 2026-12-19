import type { ChefEvent } from '../chef/types';

/** 今の命令を日本語1行にする */
export function describe(event: ChefEvent): string {
  const { ingredient, value } = event;
  const bowl = `ボウル${event.bowl ?? 1}`;
  switch (event.op) {
    case 'put': return `${ingredient}(${value})を${bowl}に入れる`;
    case 'fold': return `${bowl}の一番上を取り出して ${ingredient}(${value})にする`;
    case 'add': return `${bowl}の一番上に ${ingredient}(${value})を足す`;
    case 'remove': return `${bowl}の一番上から ${ingredient}(${value})を引く`;
    case 'combine': return `${bowl}の一番上に ${ingredient}(${value})を掛ける`;
    case 'divide': return `${bowl}の一番上を ${ingredient}(${value})で割る`;
    case 'liquefy': return ingredient ? `${ingredient}を液体にする` : `${bowl}の中身を液体にする`;
    case 'stir': return `${bowl}を混ぜる: 一番上が${event.count}段沈む`;
    case 'mix': return `${bowl}をよく混ぜて順番をばらばらにする`;
    case 'clean': return `${bowl}を空にする`;
    case 'pour': return `${bowl}の中身を焼き皿${event.dish}に流し込む`;
    case 'loopStart':
      return event.iteration === 0
        ? `${ingredient}が0になったのでループを抜ける`
        : `ループ${event.iteration}回目(${ingredient} = ${value})`;
    case 'loopEnd': return ingredient ? `冷蔵庫の ${ingredient} を1減らす(残り ${value})` : 'ループの先頭に戻る';
    case 'setAside': return 'ループを途中で抜ける';
    case 'serveWith':
      return event.phase === 'call' ? `補助レシピ「${event.recipe}」を作る` : '補助レシピのボウルを持ち帰る';
    case 'take': return `冷蔵庫から ${ingredient} を出す(入力: ${value})`;
    case 'addDry': return `乾いた材料の合計(${value})を${bowl}に入れる`;
    case 'refrigerate': return '冷蔵庫に入れて、調理を終える';
    case 'serves': return `盛り付け: ${event.output || '(出力なし)'}`;
  }
}
