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
import { nextView, VIEW_LABELS } from './scene/follow';
import { Kitchen } from './scene/kitchen';
import './style.css';
import { describe } from './ui/caption';
import { CookMode } from './ui/cookMode';
import { el, hideModal, modalOpen, pressAction } from './ui/hud';
import { bindLookSettings } from './ui/lookSettings';
import { icon, type IconName } from './ui/icons';
import { PlayMode } from './ui/playMode';
import { Player } from './ui/player';
import { RecipePanel } from './ui/recipePanel';
import { Versus } from './ui/versus';
import { Walker } from './ui/walker';
import { showZukan } from './ui/zukan';
import { seeded, type Match } from './chef/versus';

const RECIPES: { label: string; source: string; inputs?: string; about: string; level: number }[] = [
  { label: '階乗', source: factorial, about: '5! をくり返しで作る', level: 2 },
  { label: '好きな数の階乗', source: factorialInput, inputs: '5', about: '注文された数の階乗', level: 2 },
  { label: 'べき乗', source: power, inputs: '2 10', about: '2 を 10 回掛ける', level: 2 },
  { label: 'フィボナッチ', source: fibonacci, inputs: '10', about: '材料を入れ替えながら足す', level: 3 },
  { label: '合計・カウントダウン', source: sum, about: '5 から 1 まで足す', level: 1 },
  { label: '順番の入れ替え', source: shuffle, about: '積んだ順番を逆にする', level: 3 },
  { label: 'Hello', source: hello, about: '数を文字にして出す', level: 1 },
  { label: '補助レシピ', source: sauce, about: 'ソースは別の台で作る', level: 1 },
];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const select = $<HTMLSelectElement>('recipe');
const playButton = $<HTMLButtonElement>('play');
const stepButton = $<HTMLButtonElement>('step');
const speed = $<HTMLSelectElement>('speed');
const caption = $('caption');
const editor = $<HTMLTextAreaElement>('editor');
const inputs = $<HTMLInputElement>('inputs');

const panel = new RecipePanel($('panel'), $('lines'), (width) => {
  kitchen.setInset(width);
  document.body.classList.toggle('with-panel', width > 0);
});
let showRecipe = false; // 料理中にレシピを開いておくか
let random = false; // メニューで「ランダム」を選んでいる
const randomIndex = () => Math.floor(Math.random() * RECIPES.length);
let worker: Worker | undefined;
let source = '';
let mine = ''; // 料理人が作ったレシピ
let error: { message: string; line: number } | undefined;

const kitchen: Kitchen = new Kitchen($('stage'), (delta) => {
  cookMode.tick(delta);
  playMode.tick(delta);
  versus.tick(delta);
});
const animator = new Animator(kitchen);
const figure = new CookFigure();
kitchen.watch(figure);
const walker = new Walker(figure, kitchen);
const cookMode: CookMode = new CookMode({
  hud: $('hud'),
  status: $('status'),
  walker,
  animator,
  kitchen,
  caption,
  // versus はこの後で作るので、使うときに読む
  get versus() {
    return versus;
  },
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
    caption.textContent = `${fast ? '早送り ・ ' : ''}${describe(event)}`;
  },
  () => {
    setPlayButton(player.playing);
    playButton.disabled = stepButton.disabled = player.finished;
    // エラーは、そこまでの命令を再生し終えてから見せる
    if (error && player.finished) showError();
  },
);

/** 再生ボタンの中身は、状態が変わったときだけ作り直す */
function setPlayButton(playing: boolean) {
  playButton.replaceChildren(icon(playing ? 'pause' : 'play'), el('span', '', playing ? '一時停止' : '再生'));
}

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
  caption.textContent = '再生を押すと、お手本の調理が始まります';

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
  random = false;
  const recipe: { source: string; inputs?: string } =
    select.value === 'mine' ? { source: mine } : RECIPES[Number(select.value)];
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
function toggleRecipe() {
  panel.toggle();
  if (document.body.classList.contains('cooking')) showRecipe = !$('panel').hidden;
}
$('toggle').onclick = () => {
  $('toggle').blur();
  toggleRecipe();
};
$('edit').onclick = () => {
  editor.hidden = !editor.hidden;
  $('lines').hidden = !editor.hidden;
  $('edit').textContent = editor.hidden ? '編集' : 'この内容で実行';
  if (!editor.hidden) editor.value = source;
  else load(editor.value);
};

const readInputs = () => inputs.value.split(/[\s,、]+/).filter(Boolean).map(Number);
const versus: Versus = new Versus({
  kitchen,
  panel: $('rival'),
  profile: () => ({ name: field('cook-name').trim() || 'ななし', color: choice('color') }),
  recipe: () => {
    const easy = choice('level') === 'easy';
    if (!random) return { source, inputs: readInputs(), easy };
    // 対戦・協力は、始めるたびに引き直して相手にも配る
    const picked = RECIPES[randomIndex()];
    return { source: picked.source, inputs: (picked.inputs ?? '').split(' ').filter(Boolean).map(Number), easy };
  },
  begin: (match, team) => {
    if (cookMode.active || playMode.active) leaveKitchen();
    if (!match.free) return startCooking(match);
    enterKitchen();
    cookMode.start(field('cook-name'), choice('color'), team);
    return true;
  },
  cooked: (action, mine) => cookMode.apply(action, mine),
  snapshot: () => (cookMode.active ? cookMode.snapshot : playMode.snapshot),
  picture: () => playMode.picture,
  place: (x) => void (figure.position.x = x),
  partnerStep: (index) => playMode.partnerStep(index),
  exit: () => {
    leaveKitchen();
    openMenu();
  },
});

const playMode: PlayMode = new PlayMode({
  versus,
  hud: $('hud'),
  status: $('status'),
  onRetry: () => {
    leaveKitchen();
    startCooking();
  },
  walker,
  animator,
  kitchen,
  caption,
  highlight: (line) => {
    panel.highlight(line);
    kitchen.book.highlight(line);
  },
  onExit: () => {
    versus.leave();
    leaveKitchen();
    openMenu();
  },
});

const setup = $<HTMLFormElement>('setup');
const playInputs = $<HTMLInputElement>('play-inputs');
const field = (id: string) => $<HTMLInputElement>(id).value;
const choice = (name: string) => setup.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value;

/** メニューのレシピ欄を、今読み込んでいるレシピに合わせる */
function syncMenu() {
  $('recipe-cards').replaceChildren(...[...select.options].map((option) => {
    const recipe = RECIPES[Number(option.value)];
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'recipe';
    radio.checked = !random && option.value === select.value;
    radio.onchange = () => {
      select.value = option.value;
      select.dispatchEvent(new Event('change'));
      syncMenu();
      setup.querySelector<HTMLInputElement>('input[name="recipe"]:checked')?.focus();
    };
    const level = el('span', 'level');
    level.title = '手順の複雑さ';
    for (let i = 0; i < 3; i++) level.append(el('i', i < (recipe?.level ?? 0) ? 'on' : ''));
    return el('label', 'recipe-card', radio,
      el('span', '', el('b', '', option.text), el('small', '', recipe?.about ?? '自分で作ったレシピ'), level));
  }), randomCard());
  playInputs.value = inputs.value;
  $('play-inputs-row').hidden = random || !takesInput(source);
}

/** 8つのレシピのどれかを、始めるときに引く */
function randomCard() {
  const radio = el('input');
  radio.type = 'radio';
  radio.name = 'recipe';
  radio.checked = random;
  radio.onchange = () => {
    random = true;
    syncMenu();
    setup.querySelector<HTMLInputElement>('input[name="recipe"]:checked')?.focus();
  };
  return el('label', 'recipe-card wide', radio,
    el('span', '', el('b', '', 'ランダム'), el('small', '', `${RECIPES.length}つのレシピのどれかに挑戦`)));
}

/** ランダムを選んでいたら、ここで1つに決めて読み込む(やり直しは同じレシピ) */
function drawRecipe() {
  if (!random) return;
  const index = randomIndex();
  select.value = String(index);
  inputs.value = RECIPES[index].inputs ?? '';
  load(RECIPES[index].source);
}

function openMenu() {
  player.pause();
  syncMenu();
  setup.hidden = false;
  document.body.classList.add('in-menu');
  kitchen.setInset(setup.offsetWidth); // キッチンがメニューに隠れないようにする
}

/** タイトル画面の操作マニュアルを出し入れする */
function showManual(show: boolean) {
  $('manual').hidden = !show;
  $('manual-toggle').setAttribute('aria-expanded', String(show));
}
$('zukan').onclick = () => {
  showManual(false);
  showZukan();
};
$('manual-toggle').onclick = () => showManual(Boolean($('manual').hidden));

function closeMenu() {
  showManual(false);
  setup.hidden = true;
  document.body.classList.remove('in-menu');
  kitchen.setInset(0);
  if (!$('panel').hidden) panel.show(true);
}

/** 料理を始める前に、自動再生と画面の状態を片付ける */
function enterKitchen() {
  closeMenu();
  (document.activeElement as HTMLElement | null)?.blur();
  worker?.terminate();
  player.reset();
  error = undefined;
  kitchen.book.close();
  editor.hidden = true;
  $('lines').hidden = false;
  $('edit').textContent = '編集';
  document.body.classList.add('cooking');
  panel.show(showRecipe);
}

function leaveKitchen() {
  cookMode.stop();
  playMode.stop();
  $('look').hidden = true;
  animator.origin = undefined;
  figure.leave();
  document.body.classList.remove('cooking', 'hard');
  panel.show(false);
  load(source);
}

$('cooking').onclick = openMenu;

/** 後ろから → 目線 → 全体 の順に切り替える */
function switchView() {
  const follow = kitchen.follow!;
  follow.mode = nextView(follow.mode);
  follow.reset();
  showView();
}
function showView() {
  $('view').querySelector('span')!.textContent = `視点: ${VIEW_LABELS[kitchen.follow!.mode]}`;
}
bindLookSettings($('look'), $('sense'), (settings) => (kitchen.follow!.settings = settings));
$('view').onclick = () => {
  $('view').blur();
  switchView();
};
showView();
playInputs.oninput = () => {
  inputs.value = playInputs.value;
  load(source);
};
$('watch').onclick = () => {
  drawRecipe();
  closeMenu();
};
$('free').onclick = () => {
  enterKitchen();
  cookMode.start(field('cook-name'), choice('color'));
};
/** match があれば、対戦で配られた問題を料理する */
function startCooking(match?: Match): boolean {
  const text = match?.source ?? source;
  let cooked: ReturnType<typeof PlayMode.cook>;
  try {
    cooked = PlayMode.cook(text, match?.inputs ?? readInputs(), match && seeded(match.seed));
  } catch (failure) {
    caption.textContent = failure instanceof Error ? failure.message : String(failure);
    return false;
  }
  const easy = match?.easy ?? choice('level') === 'easy';
  enterKitchen();
  document.body.classList.toggle('hard', !easy);
  const title = cooked.recipe.title;
  animator.reset(title);
  kitchen.overview();
  panel.load(text);
  kitchen.book.load(text, title, easy);
  figure.appear(field('cook-name').trim() || 'ななし', choice('color'));
  playMode.start(cooked, easy);
  return true;
}

setup.onsubmit = (event) => {
  event.preventDefault();
  drawRecipe();
  startCooking();
};
$('versus').onclick = () => versus.lobby();

/** text があれば、作ったレシピを最初から再生できる状態にする */
function stopCooking(text?: string) {
  versus.leave();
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
  if (!setup.hidden) {
    if (event.code === 'Escape') {
      showManual(false);
      if (document.querySelector('#modal .zukan')) hideModal();
    }
    return;
  }
  if (cookMode.active || playMode.active) {
    if (playMode.active && event.code === 'Escape' && !kitchen.book.isOpen) playMode.togglePause();
    else if (modalOpen()) {
      if (cookMode.active && event.code === 'Escape') hideModal();
      return;
    }
    else if (kitchen.book.isOpen) {
      // 読んでいる間は、歩いたり操作したりしない
      if (event.code === 'KeyR' || event.code === 'Escape') kitchen.book.close();
      return;
    }
    else if (event.code === 'KeyV') switchView();
    else if (event.code === 'KeyQ') toggleRecipe();
    else if (walker.key(event, true)) event.preventDefault();
    else if (pressAction($('hud'), event.key)) event.preventDefault();
    else if (event.code === 'KeyR') {
      walker.release(); // 押したままのキーで歩き続けない
      kitchen.book.toggle();
    }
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

for (const button of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  button.prepend(icon(button.dataset.icon as IconName));
}
setPlayButton(false);
load(RECIPES[0].source);
openMenu();
