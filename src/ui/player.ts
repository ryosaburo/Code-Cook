import type { ChefEvent } from '../chef/types';

/** 同じ行をこの回数より多く実行したら早送りする */
export const FAST_AFTER = 5;
const FAST_RATE = 5;

/** イベントを順番に1つずつ再生する */
export class Player {
  private events: ChefEvent[] = [];
  private index = 0;
  private current?: gsap.core.Timeline;
  private visits = new Map<number, number>();
  private boost = 1;
  private speed = 1;
  playing = false;
  /** Worker がまだイベントを送っている間は true */
  private open = true;

  constructor(
    private readonly animate: (event: ChefEvent) => gsap.core.Timeline,
    private readonly onEvent: (event: ChefEvent, index: number, fast: boolean) => void,
    private readonly onChange: () => void,
  ) {}

  reset() {
    this.current?.kill();
    this.current = undefined;
    this.events = [];
    this.visits.clear();
    this.index = 0;
    this.playing = false;
    this.open = true;
    this.onChange();
  }

  push(event: ChefEvent) {
    this.events.push(event);
    if (this.playing && !this.current) this.next();
  }

  close() {
    this.open = false;
    if (!this.current && this.finished) this.playing = false;
    this.onChange();
  }

  get finished() {
    return !this.open && this.index >= this.events.length;
  }

  setSpeed(speed: number) {
    this.speed = speed;
    this.current?.timeScale(speed * this.boost);
  }

  play() {
    this.playing = true;
    if (this.current) this.current.play();
    else this.next();
    this.onChange();
  }

  pause() {
    this.playing = false;
    this.current?.pause();
    this.onChange();
  }

  /** 1命令だけ再生して止まる */
  step() {
    this.playing = false;
    if (this.current) this.current.play();
    else this.next();
    this.onChange();
  }

  private next() {
    const event = this.events[this.index];
    if (!event) return;
    const visit = (this.visits.get(event.line) ?? 0) + 1;
    this.visits.set(event.line, visit);
    this.boost = visit > FAST_AFTER ? FAST_RATE : 1;
    this.onEvent(event, this.index++, this.boost > 1);
    const timeline = this.animate(event).timeScale(this.speed * this.boost);
    this.current = timeline;
    timeline.eventCallback('onComplete', () => {
      this.current = undefined;
      if (this.finished) this.playing = false;
      if (this.playing) this.next();
      this.onChange();
    });
  }
}
