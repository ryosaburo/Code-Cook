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
    this.rows = source.replace(/\n$/, '').split('\n').map((text, index) => {
      const row = document.createElement('li');
      row.dataset.no = String(index + 1);
      row.textContent = text;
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
