/** 本の1行。長い行は折り返して、同じ行番号を持つ */
export type Row = {
  no: number;
  text: string;
  first: boolean;
  /** text が元の行(または説明)の何文字目から始まるか */
  start: number;
  /** 日本語の説明の行 */
  note: boolean;
};

const widthOf = (char: string) => (char.charCodeAt(0) > 0x2e7f ? 2 : 1); // 全角は2文字分

/** 単語の切れ目で折り返す */
function wrap(line: string, columns: number): { text: string; start: number }[] {
  const rows: { text: string; start: number }[] = [];
  let text = '';
  let width = 0;
  let start = 0;
  const flush = () => {
    rows.push({ text: text.trimEnd(), start });
    start += text.length;
    text = '';
    width = 0;
  };
  for (const word of line.split(/(?<= )/)) {
    const size = [...word].reduce((sum, char) => sum + widthOf(char), 0);
    if (width && width + size > columns) flush();
    for (const char of word) {
      if (width + widthOf(char) > columns) flush();
      text += char;
      width += widthOf(char);
    }
  }
  if (text || !rows.length) flush();
  return rows;
}

/** 1ページの行数ごとに区切る。命令とその説明は、なるべく同じページに置く */
export function paginate(
  source: string,
  columns: number,
  rowsPerPage: number,
  notes: (string | undefined)[] = [],
  noteColumns = columns,
): Row[][] {
  const pages: Row[][] = [];
  let page: Row[] = [];
  source.replace(/\n$/, '').split('\n').forEach((line, index) => {
    const no = index + 1;
    const rows: Row[] = wrap(line, columns).map((row, i) => ({ ...row, no, first: i === 0, note: false }));
    const note = notes[index];
    if (note) rows.push(...wrap(note, noteColumns).map((row) => ({ ...row, no, first: false, note: true })));

    if (page.length && page.length + rows.length > rowsPerPage && rows.length <= rowsPerPage) {
      pages.push(page);
      page = [];
    }
    for (const row of rows) {
      if (page.length === rowsPerPage) {
        pages.push(page);
        page = [];
      }
      page.push(row);
    }
  });
  if (page.length) pages.push(page);
  return pages;
}
