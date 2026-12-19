import { describe, expect, it } from 'vitest';
import { paginate } from '../src/scene/pages';

describe('レシピ本のページ分け', () => {
  it('長い行は単語で折り返し、行番号を引き継ぐ', () => {
    expect(paginate('aaa bbb ccc\n\nd', 8, 10)[0]).toMatchObject([
      { no: 1, text: 'aaa bbb', first: true },
      { no: 1, text: 'ccc', first: false },
      { no: 2, text: '', first: true },
      { no: 3, text: 'd', first: true },
    ]);
  });
  it('1ページの行数で区切る', () => {
    expect(paginate('a\nb\nc', 8, 2).map((page) => page.length)).toEqual([2, 1]);
  });
});
