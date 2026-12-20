// 2人で遊ぶ(対戦・協力・自由に作る)ための部屋づくり、相手の料理人の表示、結果
import type { Action } from '../chef/composer';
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
  recipe: () => Omit<Match, 'seed' | 'coop'>;
  /** 協力で、自分の料理人の開始位置をずらす */
  place: (x: number) => void;
  partnerStep: (index: number) => void;
  /** team は2人の名前を並べたもの(部屋を作った側が先) */
  begin: (match: Match, team: string) => boolean;
  /** 自由に作る: 順番の決まった操作を反映する */
  cooked: (action: Action | 'serve', mine: boolean) => void;
  snapshot: () => Snapshot;
  picture: () => Node;
  /** 対戦を抜けてメニューへ戻る */
  exit: () => void;
};

export class Versus {
  /** 2人で料理中 */
  playing = false;
  coop = false;
  private freeMatch = false;
  /** こちらの準備より先に届いた操作 */
  private early: Extract<Message, { t: 'cook' }>[] = [];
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
  private readonly rivalFigure = new CookFigure(true); // 対戦相手は半透明
  private readonly mateFigure = new CookFigure(); // 協力の相棒は実体
  private figure = this.rivalFigure;
  private partnerMistakes = 0;
  private readonly name = el('b');
  private readonly info = el('small');
  private readonly bar = el('i');

  constructor(private readonly options: Options) {
    options.kitchen.scene.add(this.rivalFigure.group, this.mateFigure.group);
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
      el('h2', '', '2人で遊ぶ'),
      el('p', 'note', `対戦は、タイムにミス1回あたり${PENALTY_MS / 1000}秒を足して競います。協力は、1つのレシピを2人で作ります。お題なしで、2人で自由に作ることもできます。`),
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
      el('p', 'note', '対戦と協力は、メニューで選んでいるレシピと難易度で始めます'),
      hudButton('対戦を始める', () => this.start(false), { icon: 'play', className: 'primary' }),
      hudButton('協力して作る', () => this.start(true), { icon: 'chef', className: 'primary' }),
      hudButton('自由に作る', () => this.startFree(), { icon: 'edit', className: 'primary' }),
    );
  }

  /** 部屋を作った側が、問題を配る */
  private start(coop: boolean) {
    const match: Match = { ...this.options.recipe(), coop, seed: crypto.getRandomValues(new Uint32Array(1))[0] };
    this.room!.send({ t: 'start', ...match });
    this.countdown(match);
  }

  private startFree() {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const match: Match = { source: '', inputs: [], easy: true, coop: true, free: true, seed };
    this.room!.send({ t: 'start', ...match });
    this.countdown(match);
  }

  /** 2人で自由に作っている */
  get free() {
    return this.playing && this.freeMatch;
  }

  get isHost() {
    return this.hosting;
  }

  /** 部屋を作った側が、もう一度始める */
  again() {
    if (this.free && this.hosting) this.startFree();
  }

  /** 自分の操作を送る。部屋を作った側は、その場で順番が決まる */
  submit(action: Action | 'serve') {
    this.room?.send({ t: 'cook', seed: this.seed, by: this.hosting ? 'host' : 'guest', action });
    if (this.hosting) this.options.cooked(action, true);
  }

  private cook({ action, by }: Extract<Message, { t: 'cook' }>) {
    if (this.hosting) {
      // 受け取った順に反映して、同じ順番で送り返す
      this.room?.send({ t: 'cook', seed: this.seed, by: 'guest', action });
      this.options.cooked(action, false);
    } else this.options.cooked(action, by === 'guest');
  }

  /** 相棒が作業する身ぶり */
  partnerWork() {
    this.figure.work();
  }

  private countdown(match: Match) {
    this.playing = false;
    this.freeMatch = !!match.free;
    this.early = [];
    this.seed = match.seed;
    this.coop = match.coop;
    this.partnerMistakes = 0;
    this.figure.leave();
    this.figure = match.coop ? this.mateFigure : this.rivalFigure;
    this.mine = this.theirs = this.target = undefined;
    const round = ++this.round;
    const step = (left: number) => {
      if (round !== this.round || !this.room) return;
      if (left > 0) {
        showModal(el('h2', '', `${this.rival.name} と${match.free ? '自由に作る' : match.coop ? '協力' : '対戦'}`), el('div', 'code', String(left)));
        setTimeout(() => step(left - 1), 1000);
        return;
      }
      hideModal();
      const names = [this.options.profile().name, this.rival.name];
      if (!this.hosting) names.reverse();
      if (!this.options.begin(match, names.join(' & '))) return this.dropped('このレシピは料理できません');
      this.playing = true;
      this.heldKey = '';
      this.figure.appear(this.rival.name, this.rival.color);
      if (this.coop) {
        // 部屋を作った側は左、参加した側は右から始める
        this.options.place(this.hosting ? -7 : 7);
        this.figure.position.x = this.hosting ? 7 : -7;
      }
      this.options.panel.hidden = false;
      this.update(0, 0);
      for (const message of this.early.splice(0)) this.cook(message);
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
      this.partnerMistakes = message.mistakes;
      const key = JSON.stringify(message.held);
      if (key !== this.heldKey) {
        if (message.held) this.options.kitchen.fridge.open();
        this.heldKey = key;
        this.figure.hold(message.held ?? undefined);
      }
      this.update(message.progress, message.mistakes);
    } else if (message.t === 'cook' && message.seed === this.seed && this.freeMatch) {
      if (this.playing) this.cook(message);
      else this.early.push(message);
    } else if (message.t === 'step' && message.seed === this.seed) {
      if (this.coop) this.options.partnerStep(message.index);
    } else if (message.t === 'done' && message.seed === this.seed) {
      this.theirs = message;
      this.update(1, message.mistakes);
      if (this.mine) this.showResult();
    }
  }

  private update(progress: number, mistakes: number) {
    this.name.textContent = this.coop ? `相棒: ${this.rival.name}` : this.rival.name;
    this.info.textContent = this.theirs ? `完成 ${clock(this.theirs.time)}・ミス ${mistakes}` : `ミス ${mistakes}`;
    this.info.hidden = this.bar.parentElement!.hidden = this.freeMatch;
    this.bar.style.width = `${Math.round(Math.min(Math.max(progress, 0), 1) * 100)}%`;
  }

  /** 協力で、相棒が材料を出してくる位置 */
  get partnerHands() {
    return this.figure.hands;
  }

  step(index: number) {
    this.room?.send({ t: 'step', seed: this.seed, index });
  }

  tick(delta: number) {
    if (!this.playing) return;
    if (this.target) this.figure.shadow(this.target, delta);
    // 自分と重なる近さでは、ちらつくので隠す
    const mine = this.options.snapshot();
    const { x, z } = this.figure.position;
    this.figure.group.visible = this.coop || Math.hypot(mine.x - x, mine.z - z) > 1.6;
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
    if (this.coop) return this.showTeamResult(mine);
    const row = (name: string, result?: Result) => el('div', 'versus-row', el('b', '', name),
      el('span', '', result ? `${clock(result.time)}+ミス${result.mistakes}` : '料理中…'),
      el('strong', '', result ? clock(score(result)) : ''));
    const outcome = theirs ? judge(mine, theirs) : undefined;
    const title = outcome ? { win: 'あなたの勝ち!', lose: `${this.rival.name} の勝ち`, draw: '引き分け' }[outcome] : 'できあがり!';
    showModal(
      el('h2', '', title),
      this.options.picture(),
      row('あなた', mine),
      row(this.rival.name, theirs),
      ...(!theirs ? [el('p', 'note', '相手の完成を待っています')] : []),
      ...(theirs && this.hosting ? [hudButton('もう一戦', () => this.start(false), { icon: 'restart', className: 'primary' })] : []),
      ...(theirs && !this.hosting ? [el('p', 'note', '相手が次の対戦を始めるのを待てます')] : []),
      hudButton('メニューに戻る', () => this.quit(), { icon: 'menu' }),
    );
  }

  private showTeamResult(mine: Result) {
    showModal(
      el('h2', '', '2人でできあがり!'),
      this.options.picture(),
      el('div', 'versus-row', el('b', '', 'タイム'), el('span'), el('strong', '', clock(mine.time))),
      el('div', 'versus-row', el('b', '', '2人のミス'), el('span'), el('strong', '', String(mine.mistakes + this.partnerMistakes))),
      ...(this.theirs && this.hosting
        ? [hudButton('もう一度協力する', () => this.start(true), { icon: 'restart', className: 'primary' })]
        : []),
      hudButton('メニューに戻る', () => this.quit(), { icon: 'menu' }),
    );
  }

  private dropped(reason: string) {
    const { playing } = this;
    this.leave();
    if (!playing) return this.lobby(reason);
    showModal(
      el('h2', '', '2人プレイが終わりました'),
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
    this.coop = false;
    this.options.panel.hidden = true;
  }
}
