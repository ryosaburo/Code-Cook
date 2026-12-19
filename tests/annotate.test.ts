import { describe, expect, it } from 'vitest';
import { annotate, split } from '../src/chef/annotate';
import { paginate } from '../src/scene/pages';

const source = `T.

Ingredients.
1 g flour
5 eggs

Method.
Put flour into mixing bowl. Whisk the eggs.
Combine eggs into mixing bowl.
Whisk until whisked.

Serves 1.`;

const colored = (line: number) => {
  const text = source.split('\n')[line - 1];
  return split(text, annotate(source)[line - 1].spans).filter((p) => p.style).map((p) => `${p.style}:${p.text}`);
};

describe('レシピの注釈', () => {
  it('命令と材料に色の種類を付ける', () => {
    expect(colored(4)).toEqual(['ingredient:flour']);
    expect(colored(8)).toEqual(['move:Put', 'ingredient:flour', 'loop:Whisk', 'ingredient:eggs']);
    expect(colored(9)).toEqual(['calc:Combine', 'ingredient:eggs']);
  });
  it('日本語の説明を付ける', () => {
    expect(annotate(source)[8].note).toBe('ボウル1の一番上に eggs を掛ける');
    expect(annotate(source)[7].note).toContain(' / ');
  });
  it('解釈できない本文でも行数は保つ', () => {
    expect(annotate('T.\n\nMethod.\nxxx')).toHaveLength(4);
  });
  it('命令と説明は同じページに置く', () => {
    const pages = paginate('a\nb', 10, 3, ['あ', 'い']);
    expect(pages.map((rows) => rows.map((r) => r.text))).toEqual([['a', 'あ'], ['b', 'い']]);
  });
});
