// 対戦の部屋づくり、相手の料理人の表示、勝敗
import { judge, PENALTY_MS, score, type Held, type Match, type Message, type Result } from '../chef/versus';
import { Room } from '../net/room';
import { CookFigure } from '../scene/cook';
import type { Kitchen } from '../scene/kitchen';
import { clock, el, hideModal, hudButton, showModal } from './hud';

const SEND_SECONDS = 0.08;
const COUNTDOWN = 3;

type Snapshot = {
  x: number; z: number; turn: number; progress: number; mistakes: number; held: Held | null;
};

type Options = {
  kitchen: Kitchen;
  panel: HTMLElement;
  profile: () => { name: string; color: string };
  /** 今メニューで選んでいるレシピ(部屋を作った側のものを使う) */
  recipe: () => Omit<Match, 'seed'>;
  begin: (match: Match) => boolean;
  snapshot: () => Snapshot;
  /** 対戦を抜けてメニューへ戻る */
  exit: () => void;
};

export class Versus {
  /** 対戦の料理中 */
  playing = false;
  private room?: Room;
  private hosting = false;
  private seed = 0;
  private rival = { name: '相手', color: '#c8452f' };
  private target?: { x: number; z: number; turn: number };
  private mine?: Result;
  private theirs?: Result;
  private heldKey = '';
  private sendIn = 0;
  private round = 0;
  private readonly figure = new CookFigure(true);
  private readonly name = el('b');
  private readonly info = el('small');
  private readonly bar = el('i');

  constructor(private readonly options: Options) {
    options.kitchen.scene.add(this.figure.group);
    options.panel.append(this.name, this.info, el('div', 'progress', this.bar));
    addEventListener('pagehide', () => this.room?.close());
  }

  get connected() {
    return !!this.room;
  }

  lobby(message = '') {
    this.leave();
    const code = el('input');
    code.maxLength = 5;
    code.placeholder = '合言葉';
    code.ariaLabel = '合言葉';
    const join = () => code.value.trim().length === 5 ? void this.join(code.value) : code.focus();
    code.onkeydown = (event) => {
      if (event.key === 'Enter' && !event.isComposing) join();
    };
    showModal(
      el('h2', '', '対戦する'),
      el('p', 'note', `同じレシピを同時に作ります。タイムにミス1回あたり${PENALTY_MS / 1000}秒を足して、短い方の勝ちです。`),
      ...(message ? [el('p', 'warn', message)] : []),
      hudButton('部屋を作る', () => void this.host(), { icon: 'chef', className: 'primary' }),
      el('div', 'join', code, hudButton('参加する', join)),
      hudButton('閉じる', () => hideModal(), { icon: 'menu' }),
    );
  }

  private connect() {
    const room: Room = new Room({
      onOpen: () => this.room === room && this.greet(),
      onMessage: (message) => this.room === room && this.receive(message),
      onClose: (reason) => this.room === room && this.dropped(reason),
    });
    return (this.room = room);
  }

  private waiting(...children: Node[]) {
    showModal(...children, hudButton('やめる', () => this.quit(), { icon: 'menu' }));
  }

  private async host() {
    this.hosting = true;
    const room = this.connect();
    this.waiting(el('h2', '', '部屋を作っています…'));
    try {
      const code = await room.host();
      if (this.room !== room) return;
      this.waiting(
        el('h2', '', '相手を待っています'),
        el('p', 'note', 'この合言葉を相手に伝えてください'),
        el('div', 'code', code),
      );
    } catch (error) {
      if (this.room === room) this.dropped((error as Error).message);
    }
  }

  private async join(code: string) {
    this.hosting = false;
    const room = this.connect();
    this.waiting(el('h2', '', 'つないでいます…'));
    try {
      await room.join(code);
    } catch (error) {
      if (this.room === room) this.dropped((error as Error).message);
    }
  }

  private greet() {
    this.room!.send({ t: 'hello', ...this.options.profile() });
  }

  private ready() {
    const title = el('h2', '', `${this.rival.name} とつながりました`);
    if (!this.hosting) return this.waiting(title, el('p', 'note', '相手が始めるのを待っています'));
    this.waiting(
      title,
      el('p', 'note', 'メニューで選んでいるレシピと難易度で対戦します'),
      hudButton('対戦を始める', () => this.start(), { icon: 'play', className: 'primary' }),
    );
  }

  /** 部屋を作った側が、問題を配る */
  private start() {
    const match: Match = { ...this.options.recipe(), seed: crypto.getRandomValues(new Uint32Array(1))[0] };
    this.room!.send({ t: 'start', ...match });
    this.countdown(match);
  }

  private countdown(match: Match) {
    this.playing = false;
    this.seed = match.seed;
    this.mine = this.theirs = this.target = undefined;
    const round = ++this.round;
    const step = (left: number) => {
      if (round !== this.round || !this.room) return;
      if (left > 0) {
        showModal(el('h2', '', `${this.rival.name} と対戦`), el('div', 'code', String(left)));
        setTimeout(() => step(left - 1), 1000);
        return;
      }
      hideModal();
      if (!this.options.begin(match)) return this.dropped('このレシピは料理できません');
      this.playing = true;
      this.heldKey = '';
      this.figure.appear(this.rival.name, this.rival.color);
      this.options.panel.hidden = false;
      this.update(0, 0);
    };
    step(COUNTDOWN);
  }

  private receive(message: Message) {
    if (message.t === 'hello') {
      this.rival = { name: message.name || '相手', color: message.color };
      this.ready();
    } else if (message.t === 'start') {
      if (!this.hosting) this.countdown(message);
    } else if (message.t === 'state' && message.seed === this.seed) {
      this.target = message;
      const key = JSON.stringify(message.held);
      if (key !== this.heldKey) {
        this.heldKey = key;
        this.figure.hold(message.held ?? undefined);
      }
      this.update(message.progress, message.mistakes);
    } else if (message.t === 'done' && message.seed === this.seed) {
      this.theirs = message;
      this.update(1, message.mistakes);
      if (this.mine) this.showResult();
    }
  }

  private update(progress: number, mistakes: number) {
    this.name.textContent = this.rival.name;
    this.info.textContent = this.theirs ? `完成 ${clock(this.theirs.time)}・ミス ${mistakes}` : `ミス ${mistakes}`;
    this.bar.style.width = `${Math.round(Math.min(Math.max(progress, 0), 1) * 100)}%`;
  }

  tick(delta: number) {
    if (!this.playing) return;
    if (this.target) this.figure.shadow(this.target, delta);
    // 自分と重なる近さでは、ちらつくので隠す
    const mine = this.options.snapshot();
    const { x, z } = this.figure.position;
    this.figure.group.visible = Math.hypot(mine.x - x, mine.z - z) > 1.6;
    this.sendIn -= delta;
    if (this.sendIn > 0) return;
    this.sendIn = SEND_SECONDS;
    this.room?.send({ t: 'state', seed: this.seed, ...this.options.snapshot() });
  }

  finish(result: Result) {
    this.mine = result;
    this.room?.send({ t: 'state', seed: this.seed, ...this.options.snapshot() });
    this.room?.send({ t: 'done', seed: this.seed, ...result });
    this.showResult();
  }

  private showResult() {
    const { mine, theirs } = this;
    if (!mine) return;
    const row = (name: string, result?: Result) => el('div', 'versus-row', el('b', '', name),
      el('span', '', result ? `${clock(result.time)}+ミス${result.mistakes}` : '料理中…'),
      el('strong', '', result ? clock(score(result)) : ''));
    const outcome = theirs ? judge(mine, theirs) : undefined;
    const title = outcome ? { win: 'あなたの勝ち!', lose: `${this.rival.name} の勝ち`, draw: '引き分け' }[outcome] : 'できあがり!';
    showModal(
      el('h2', '', title),
      row('あなた', mine),
      row(this.rival.name, theirs),
      ...(!theirs ? [el('p', 'note', '相手の完成を待っています')] : []),
      ...(theirs && this.hosting ? [hudButton('もう一戦', () => this.start(), { icon: 'restart', className: 'primary' })] : []),
      ...(theirs && !this.hosting ? [el('p', 'note', '相手が次の対戦を始めるのを待てます')] : []),
      hudButton('メニューに戻る', () => this.quit(), { icon: 'menu' }),
    );
  }

  private dropped(reason: string) {
    const { playing } = this;
    this.leave();
    if (!playing) return this.lobby(reason);
    showModal(
      el('h2', '', '対戦が終わりました'),
      el('p', 'warn', reason),
      hudButton(this.mine ? '閉じる' : 'このまま料理を続ける', () => hideModal(), { icon: 'play', className: 'primary' }),
      hudButton('メニューに戻る', () => this.options.exit(), { icon: 'menu' }),
    );
  }

  private quit() {
    const { playing } = this;
    this.leave();
    hideModal();
    if (playing) this.options.exit();
  }

  /** 部屋を出て、相手の表示を片付ける */
  leave() {
    this.room?.close();
    this.room = undefined;
    this.playing = false;
    this.round++;
    this.figure.leave();
    this.options.panel.hidden = true;
  }
}
