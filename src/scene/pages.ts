/** 本の1行。長い行は折り返して、同じ行番号を持つ */
export type Row = { no: number; text: string; first: boolean };

const widthOf = (char: string) => (char.charCodeAt(0) > 0x2e7f ? 2 : 1); // 全角は2文字分

/** 単語の切れ目で折り返し、1ページの行数ごとに区切る */
export function paginate(source: string, columns: number, rowsPerPage: number): Row[][] {
  const rows: Row[] = [];
  source.replace(/\n$/, '').split('\n').forEach((line, index) => {
    let text = '';
    let width = 0;
    let first = true;
    const flush = () => {
      rows.push({ no: index + 1, text: text.trimEnd(), first });
      text = '';
      width = 0;
      first = false;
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
    if (text || first) flush();
  });

  const pages: Row[][] = [];
  for (let i = 0; i < rows.length; i += rowsPerPage) pages.push(rows.slice(i, i + rowsPerPage));
  return pages;
}
