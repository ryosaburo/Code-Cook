import { annotate, split } from '../chef/annotate';

/** レシピ本文を重ねて表示し、実行中の行を目立たせる */
export class RecipePanel {
  private rows: HTMLElement[] = [];

  constructor(
    private readonly panel: HTMLElement,
    private readonly list: HTMLElement,
    private readonly onVisibility: (width: number) => void,
  ) {}

  toggle() {
    this.show(Boolean(this.panel.hidden));
  }

  load(source: string) {
    const annotations = annotate(source);
    this.rows = source.replace(/\n$/, '').split('\n').map((text, index) => {
      const row = document.createElement('li');
      row.dataset.no = String(index + 1);
      const { spans, note } = annotations[index];
      const body = document.createElement('div');
      body.append(...split(text, spans).map((part) => {
        const span = document.createElement('span');
        if (part.style) span.className = `ink-${part.style}`;
        span.textContent = part.text;
        return span;
      }));
      if (note) {
        const small = document.createElement('small');
        small.textContent = note;
        body.append(small);
      }
      row.append(body);
      return row;
    });
    this.list.replaceChildren(...this.rows);
  }

  highlight(line: number, error = false) {
    for (const row of this.rows) row.classList.remove('current', 'error');
    this.rows[line - 1]?.classList.add(error ? 'error' : 'current');
    if (error) this.show(true);
    else this.reveal();
  }

  private show(visible: boolean) {
    this.panel.hidden = !visible;
    this.onVisibility(visible ? this.panel.offsetLeft + this.panel.offsetWidth : 0);
    this.reveal();
  }

  private reveal() {
    if (!this.panel.hidden) this.list.querySelector('.current, .error')?.scrollIntoView({ block: 'nearest' });
  }
}
