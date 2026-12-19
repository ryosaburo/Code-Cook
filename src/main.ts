import { parse } from './chef/parser';
import type { WorkerRequest, WorkerResponse } from './chef/types';
import factorial from './recipes/factorial.chef?raw';
import factorialInput from './recipes/factorial-input.chef?raw';
import fibonacci from './recipes/fibonacci.chef?raw';
import power from './recipes/power.chef?raw';
import hello from './recipes/hello.chef?raw';
import sauce from './recipes/sauce.chef?raw';
import shuffle from './recipes/shuffle.chef?raw';
import sum from './recipes/sum.chef?raw';
import { Animator } from './scene/animator';
import { CookFigure } from './scene/cook';
import { Kitchen } from './scene/kitchen';
import './style.css';
import { describe } from './ui/caption';
import { CookMode } from './ui/cookMode';
import { PlayMode } from './ui/playMode';
import { Player } from './ui/player';
import { RecipePanel } from './ui/recipePanel';
import { Walker } from './ui/walker';

const RECIPES: { label: string; source: string; inputs?: string }[] = [
  { label: '階乗', source: factorial },
  { label: '好きな数の階乗', source: factorialInput, inputs: '5' },
  { label: 'べき乗', source: power, inputs: '2 10' },
  { label: 'フィボナッチ', source: fibonacci, inputs: '10' },
  { label: '合計・カウントダウン', source: sum },
  { label: '順番の入れ替え', source: shuffle },
  { label: 'Hello', source: hello },
  { label: '補助レシピ', source: sauce },
];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const select = $<HTMLSelectElement>('recipe');
const playButton = $<HTMLButtonElement>('play');
const stepButton = $<HTMLButtonElement>('step');
const speed = $<HTMLSelectElement>('speed');
const caption = $('caption');
const editor = $<HTMLTextAreaElement>('editor');
const inputs = $<HTMLInputElement>('inputs');

const panel = new RecipePanel($('panel'), $('lines'), (width) => kitchen.setInset(width));
let worker: Worker | undefined;
let source = '';
let mine = ''; // 料理人が作ったレシピ
let error: { message: string; line: number } | undefined;

const kitchen: Kitchen = new Kitchen($('stage'), (delta) => {
  animator.tick(delta);
  cookMode.tick(delta);
  playMode.tick(delta);
});
const animator = new Animator(kitchen);
const figure = new CookFigure();
kitchen.scene.add(figure.group);
const walker = new Walker(figure, kitchen);
const cookMode: CookMode = new CookMode({
  hud: $('hud'),
  walker,
  animator,
  kitchen,
  caption,
  onRecipe: (text, title) => {
    panel.load(text);
    kitchen.book.load(text, title);
    // 最後の行が、今書き足した命令
    const rows = text.trimEnd().split('\n');
    if (rows.at(-1) !== 'Method.') {
      panel.highlight(rows.length);
      kitchen.book.highlight(rows.length);
    }
  },
  onExit: (text) => stopCooking(text),
});
const player = new Player(
  (event) => animator.animate(event),
  (event, _index, fast) => {
    panel.highlight(event.line);
    kitchen.book.highlight(event.line);
    caption.textContent = `${fast ? '⏩ ' : ''}${describe(event)}`;
  },
  () => {
    playButton.textContent = player.playing ? '⏸ 一時停止' : '▶ 再生';
    playButton.disabled = stepButton.disabled = player.finished;
    // エラーは、そこまでの命令を再生し終えてから見せる
    if (error && player.finished) showError();
  },
);

function showError() {
  const { message, line } = error!;
  caption.textContent = line ? `${line}行目: ${message}` : message;
  panel.highlight(line, true);
  kitchen.book.highlight(line, true);
}

function takesInput(text: string): boolean {
  try {
    const { main, aux } = parse(text);
    return [main, ...aux.values()].some((r) => r.method.some((ins) => ins.op === 'take'));
  } catch {
    return false; // 構文エラーは実行時に表示する
  }
}

/** レシピを Worker で実行し直して、最初から再生できる状態にする */
function load(next: string) {
  source = next;
  error = undefined;
  worker?.terminate();
  player.reset();
  const title = next.trim().split('\n')[0]?.replace(/\.$/, '') ?? '';
  animator.reset(title);
  inputs.hidden = !takesInput(next);
  panel.load(next);
  kitchen.book.load(next, title);
  caption.textContent = '▶ を押すと調理を始めます';

  worker = new Worker(new URL('./chef/worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    if (data.type === 'event') player.push(data.event);
    else {
      if (data.type === 'error') error = data;
      player.close();
    }
  };
  // 数字以外は NaN になり、実行時にエラーとして表示される
  const numbers = inputs.value.split(/[\s,、]+/).filter(Boolean).map(Number);
  worker.postMessage({ source: next, inputs: numbers } satisfies WorkerRequest);
}

select.append(...RECIPES.map(({ label }, i) => new Option(label, String(i))));
select.onchange = () => {
  const recipe: (typeof RECIPES)[number] =
    select.value === 'mine' ? { label: '自分のレシピ', source: mine } : RECIPES[Number(select.value)];
  inputs.value = recipe.inputs ?? '';
  load(recipe.source);
};
inputs.oninput = () => load(source);
inputs.onkeydown = (event) => {
  if (event.key !== 'Enter' || event.isComposing) return;
  inputs.blur();
  playButton.click();
};
playButton.onclick = () => (player.playing ? player.pause() : player.play());
stepButton.onclick = () => player.step();
$('restart').onclick = () => load(source);
speed.onchange = () => player.setSpeed(Number(speed.value));
$('book').onclick = () => kitchen.book.toggle();
$('toggle').onclick = () => panel.toggle();
$('edit').onclick = () => {
  editor.hidden = !editor.hidden;
  $('lines').hidden = !editor.hidden;
  $('edit').textContent = editor.hidden ? '編集' : 'この内容で実行';
  if (!editor.hidden) editor.value = source;
  else load(editor.value);
};

const playMode: PlayMode = new PlayMode({
  hud: $('hud'),
  walker,
  animator,
  kitchen,
  caption,
  highlight: (line) => {
    panel.highlight(line);
    kitchen.book.highlight(line);
  },
  onExit: () => {
    leaveKitchen();
    openMenu();
  },
});

const setup = $<HTMLFormElement>('setup');
const playRecipe = $<HTMLSelectElement>('play-recipe');
const playInputs = $<HTMLInputElement>('play-inputs');
const field = (id: string) => $<HTMLInputElement>(id).value;

/** メニューのレシピ欄を、今読み込んでいるレシピに合わせる */
function syncMenu() {
  playRecipe.replaceChildren(...[...select.options].map((o) => new Option(o.text, o.value)));
  playRecipe.value = select.value;
  playInputs.value = inputs.value;
  $('play-inputs-row').hidden = !takesInput(source);
}

function openMenu() {
  player.pause();
  syncMenu();
  setup.hidden = false;
}

/** 料理を始める前に、自動再生と画面の状態を片付ける */
function enterKitchen() {
  setup.hidden = true;
  (document.activeElement as HTMLElement | null)?.blur();
  worker?.terminate();
  player.reset();
  error = undefined;
  kitchen.book.close();
  editor.hidden = true;
  $('lines').hidden = false;
  $('edit').textContent = '編集';
  document.body.classList.add('cooking');
  panel.show(true);
}

function leaveKitchen() {
  cookMode.stop();
  playMode.stop();
  animator.origin = undefined;
  figure.leave();
  document.body.classList.remove('cooking', 'hard');
  panel.show(false);
  load(source);
}

$('cooking').onclick = openMenu;
playRecipe.onchange = () => {
  select.value = playRecipe.value;
  select.dispatchEvent(new Event('change'));
  syncMenu();
};
playInputs.oninput = () => {
  inputs.value = playInputs.value;
  load(source);
};
$('watch').onclick = () => {
  setup.hidden = true;
};
$('free').onclick = () => {
  enterKitchen();
  cookMode.start(field('cook-name'), field('cook-color'));
};
setup.onsubmit = (event) => {
  event.preventDefault();
  const numbers = inputs.value.split(/[\s,、]+/).filter(Boolean).map(Number);
  let cooked: ReturnType<typeof PlayMode.cook>;
  try {
    cooked = PlayMode.cook(source, numbers);
  } catch (failure) {
    caption.textContent = failure instanceof Error ? failure.message : String(failure);
    return;
  }
  const easy = field('level') === 'easy';
  enterKitchen();
  document.body.classList.toggle('hard', !easy);
  const title = cooked.recipe.title;
  animator.reset(title);
  kitchen.overview();
  panel.load(source);
  kitchen.book.load(source, title, easy);
  figure.appear(field('cook-name').trim() || 'ななし', field('cook-color'));
  playMode.start(cooked, easy);
};

/** text があれば、作ったレシピを最初から再生できる状態にする */
function stopCooking(text?: string) {
  if (text) {
    let option = select.querySelector<HTMLOptionElement>('option[value="mine"]');
    if (!option) select.append((option = new Option('自分のレシピ', 'mine')));
    mine = text;
    select.value = 'mine';
    inputs.value = '';
    source = text;
  }
  leaveKitchen();
  if (!text) openMenu();
}

addEventListener('keyup', (event) => walker.key(event, false));
addEventListener('blur', () => walker.release());
addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (!setup.hidden) return;
  if (cookMode.active || playMode.active) {
    if (walker.key(event, true)) event.preventDefault();
    else if (event.code === 'KeyR') kitchen.book.toggle();
    else if (event.code === 'Escape') kitchen.book.close();
    return;
  }
  if (event.code === 'KeyR') kitchen.book.toggle();
  else if (event.code === 'Escape') kitchen.book.close();
  else if (event.code === 'Space') {
    event.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    playButton.click();
  } else if (event.code === 'ArrowRight') stepButton.click();
});

load(RECIPES[0].source);
openMenu();
