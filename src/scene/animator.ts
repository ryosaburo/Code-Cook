import gsap from 'gsap';
import * as THREE from 'three';
import type { ChefEvent, Item, KitchenState } from '../chef/types';
import { COUNTER_TOP, Vessel, DISH } from './bowl';
import { IngredientView } from './ingredient';
import { createDish, fitScale } from './dishes';
import { Kitchen, SHELF, STATION_X } from './kitchen';
import { createLabel } from './label';
import { Toolset, type ToolName } from './tools';

const TAU = Math.PI * 2;

/** 命令ごとに使う道具。材料が飛んでくる命令は、着いてから使う */
const TOOL_FOR: Partial<Record<ChefEvent['op'], { tool: ToolName; at: number }>> = {
  loopStart: { tool: 'whisk', at: 0 }, loopEnd: { tool: 'whisk', at: 0 }, mix: { tool: 'whisk', at: 0 },
  stir: { tool: 'spoon', at: 0 }, pour: { tool: 'spatula', at: 0.3 }, liquefy: { tool: 'pan', at: 0 },
  add: { tool: 'ladle', at: 0.4 }, addDry: { tool: 'ladle', at: 0.2 },
  remove: { tool: 'knife', at: 0.4 }, divide: { tool: 'knife', at: 0.4 }, combine: { tool: 'pin', at: 0.4 },
};

/** 1つの調理台の上にある器をまとめて管理する */
class Station {
  readonly group = new THREE.Group();
  readonly tools = new Toolset();
  private readonly vessels = new Map<string, Vessel>();

  constructor(x: number) {
    this.group.position.set(x, COUNTER_TOP, 0);
    this.group.add(this.tools.group);
  }

  vessel(type: 'bowl' | 'dish', number: number): Vessel {
    const key = `${type}${number}`;
    let vessel = this.vessels.get(key);
    if (!vessel) {
      vessel = new Vessel(type, number);
      const x = type === 'bowl' ? -2.3 + (number - 1) * 2 : 2.3 + (number - 1) * 2.6;
      vessel.group.position.set(x, 0, type === 'bowl' ? 0.2 : 0.5);
      this.vessels.set(key, vessel);
      this.group.add(vessel.group);
    }
    return vessel;
  }

  sync(state: KitchenState) {
    this.vessel('bowl', 1);
    this.vessel('dish', 1);
    for (const n of Object.keys(state.bowls)) this.vessel('bowl', Number(n));
    for (const n of Object.keys(state.dishes)) this.vessel('dish', Number(n));
    for (const vessel of this.vessels.values()) {
      const stacks = vessel.type === 'bowl' ? state.bowls : state.dishes;
      vessel.sync(stacks[vessel.number] ?? []);
    }
  }
}

/** ChefEvent を受けてアニメーションを組み立てる */
export class Animator {
  private readonly stations: Station[];
  private readonly props = new Set<THREE.Object3D>(); // 演出中だけ出す物
  private readonly counter = createLabel('', { height: 0.36, bg: 'rgba(201,69,47,0.96)' });
  private readonly result = createLabel('', { height: 0.8, bg: 'rgba(255,214,102,0.98)', color: '#2a1c10' });
  /** 材料が出てくる位置。指定がなければ棚 */
  origin?: THREE.Vector3;

  constructor(private readonly kitchen: Kitchen) {
    this.stations = STATION_X.map((x) => new Station(x));
    kitchen.scene.add(...this.stations.map((s) => s.group), this.counter, this.result);
    this.reset('');
  }

  reset(title: string) {
    this.clearProps();
    for (const station of this.stations) {
      station.sync({ bowls: {}, dishes: {} });
      station.tools.reset();
      station.vessel('dish', 1).plate();
    }
    this.kitchen.resetCamera();
    this.kitchen.stationTitles[0].setText(title);
    this.kitchen.stationTitles[1].setText('');
    this.placeCounter(0);
    this.counter.setText('');
    this.result.setText('');
  }

  /** ループの回数の札は、道具立ての上に出す */
  private placeCounter(station: number) {
    this.counter.position.set(STATION_X[station] - 4.48, COUNTER_TOP + 2.05, 0.32);
  }

  private prop<T extends THREE.Object3D>(object: T): T {
    this.props.add(object);
    this.kitchen.scene.add(object);
    return object;
  }

  private clearProps() {
    for (const object of this.props) {
      if (object instanceof IngredientView) object.dispose();
      else object.removeFromParent();
    }
    this.props.clear();
  }

  animate(event: ChefEvent): gsap.core.Timeline {
    const index = Math.min(event.depth, 1);
    const station = this.stations[index];
    const tl = gsap.timeline();
    const finish = () => {
      this.clearProps();
      // Serves は焼き皿を空にするが、盛り付けた料理は見せたままにする
      station.sync(event.op === 'serves' ? event.before : event.after);
    };

    tl.call(() => {
      this.placeCounter(index);
      this.kitchen.stationTitles[index].setText(event.recipe);
    });

    const bowl = station.vessel('bowl', event.bowl ?? 1);
    const before = event.before.bowls[bowl.number] ?? [];
    const after = event.after.bowls[bowl.number] ?? [];
    // 材料は冷蔵庫から出てくる。離れた補助レシピの台だけは、そばの棚から
    const { fridge } = this.kitchen;
    const shelf = () =>
      this.origin?.clone() ??
      (index === 0 ? fridge.inside.clone() : SHELF.clone().add(station.group.position).sub(new THREE.Vector3(0, COUNTER_TOP, 0)));
    const inWorld = (vessel: Vessel, local: THREE.Vector3) =>
      local.add(vessel.group.position).add(station.group.position);

    /** 放物線を描いて移動する */
    const fly = (object: THREE.Object3D, to: THREE.Vector3, at: number | string, duration = 0.7) => {
      tl.to(object.position, { x: to.x, z: to.z, duration, ease: 'none' }, at);
      tl.to(object.position, { y: Math.max(object.position.y, to.y) + 0.8, duration: duration / 2, ease: 'power2.out' }, '<');
      tl.to(object.position, { y: to.y, duration: duration / 2, ease: 'power2.in' }, '>');
    };
    /** 残りの材料を新しい位置へ */
    const settle = (vessel: Vessel, items: Item[], at: number | string) =>
      items.forEach((item, i) => {
        const view = vessel.views.get(item.id);
        if (view) tl.to(view.position, { ...vessel.slot(i, items), duration: 0.35 }, at);
      });
    /** 棚から出てくる材料 */
    const fromShelf = () => {
      const view = this.prop(new IngredientView({ name: event.ingredient!, value: event.value!, kind: event.kind! }));
      view.position.copy(shelf());
      view.visible = false;
      if (!this.origin && index === 0 && event.op !== 'take') {
        tl.call(() => {
          fridge.ensure(event.ingredient!, event.kind === 'liquid');
          fridge.open();
        });
      }
      tl.call(() => void (view.visible = true));
      return view;
    };
    // 補助レシピの台は冷蔵庫から離れているので、道具の動きだけにする
    const countDown = event.op === 'loopEnd' && !!event.ingredient && !event.depth;
    const pop = (object: THREE.Object3D, scale: number, at: number | string) =>
      tl.to(object.scale, { x: scale, y: scale, z: scale, duration: 0.18, yoyo: true, repeat: 1 }, at);

    switch (event.op) {
      case 'put':
      case 'addDry': {
        const view = bowl.view(after[0]);
        view.position.copy(shelf().sub(bowl.group.position).sub(station.group.position));
        view.visible = false;
        settle(bowl, after.slice(1), 0);
        tl.call(() => void (view.visible = true), [], 0);
        fly(view, bowl.slot(0, after), 0);
        tl.to(view.scale, { y: 0.7, duration: 0.1, yoyo: true, repeat: 1 });
        break;
      }
      case 'fold': {
        const view = bowl.view(before[0]);
        fly(view, shelf().sub(bowl.group.position).sub(station.group.position), 0, 0.8);
        tl.to(view.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.2 }, '>-0.1');
        settle(bowl, after, 0.3);
        break;
      }
      case 'add':
      case 'remove':
      case 'combine':
      case 'divide': {
        const ghost = fromShelf();
        const top = bowl.view(after[0]);
        const target = inWorld(bowl, bowl.slot(0, before));
        fly(ghost, target, 0, 0.6);
        tl.call(() => {
          ghost.visible = false;
          top.update(after[0]);
        });
        if (event.op === 'combine' || event.op === 'add') {
          pop(top, event.op === 'combine' ? 1.7 : 1.35, '>');
        } else {
          pop(top, 0.6, '>');
          // 減った分のかけらが飛び散る
          for (const side of [-1, 1]) {
            const piece = this.prop(new IngredientView({ name: after[0].name, value: 0, kind: after[0].kind }));
            piece.hideLabel();
            piece.position.copy(target);
            piece.visible = false;
            tl.call(() => void (piece.visible = true), [], '<');
            fly(piece, target.clone().add(new THREE.Vector3(side * 1.3, -0.6, 0.6)), '<', 0.45);
          }
        }
        break;
      }
      case 'liquefy': {
        if (event.ingredient) {
          const ghost = fromShelf();
          fly(ghost, station.group.position.clone().add(new THREE.Vector3(0, 2.6, 0.8)), 0);
          tl.to(ghost.scale, { y: 0.2, x: 1.3, duration: 0.3 });
          tl.to(ghost.scale, { y: 1, x: 1, duration: 0.3 });
          tl.to({}, { duration: 0.2 });
        } else {
          after.forEach((item, i) => {
            const view = bowl.view(item);
            const at = i * 0.12;
            tl.to(view.scale, { y: 0.2, duration: 0.2 }, at);
            tl.call(() => view.update(item), [], at + 0.2);
            tl.to(view.scale, { y: 1, duration: 0.2 }, at + 0.2);
          });
        }
        break;
      }
      case 'stir': {
        tl.to(bowl.shell.rotation, { y: TAU, duration: 0.9 }, 0);
        after.forEach((item, i) => {
          const view = bowl.view(item);
          const moved = before[i]?.id !== item.id;
          const to = bowl.slot(i, after);
          if (moved) tl.to(view.position, { z: i === 0 ? -0.9 : 0.9, duration: 0.35, yoyo: true, repeat: 1 }, 0.1);
          tl.to(view.position, { y: to.y, duration: 0.7 }, 0.1);
        });
        break;
      }
      case 'mix': {
        tl.to(bowl.shell.rotation, { z: 0.18, duration: 0.09, yoyo: true, repeat: 7 }, 0);
        for (const item of before) {
          const view = bowl.view(item);
          const jump = { x: gsap.utils.random(-1, 1), y: view.position.y + gsap.utils.random(0.2, 1), z: gsap.utils.random(-0.6, 0.6) };
          tl.to(view.position, { ...jump, duration: 0.35 }, 0.1);
        }
        settle(bowl, after, 0.55);
        break;
      }
      case 'clean': {
        tl.to(bowl.shell.rotation, { z: 1.9, duration: 0.4 }, 0);
        tl.to(bowl.shell.position, { y: 0.9, duration: 0.4 }, 0);
        before.forEach((item, i) => {
          const view = bowl.view(item);
          tl.to(view.position, { x: -2.2, y: -0.2, z: 1.6 + (i % 3) * 0.2, duration: 0.5, ease: 'power2.in' }, 0.25 + i * 0.03);
          tl.to(view.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.2 }, '>-0.1');
        });
        break;
      }
      case 'pour': {
        const dish = station.vessel('dish', event.dish!);
        const poured = event.after.dishes[event.dish!] ?? [];
        const offset = dish.group.position.clone().sub(bowl.group.position);
        tl.to(bowl.shell.position, { x: offset.x - 1.3, y: 2.2, duration: 0.5 }, 0);
        tl.to(bowl.contents.position, { x: offset.x - 1.3, y: 2.2, duration: 0.5 }, 0);
        tl.to(bowl.shell.rotation, { z: -1.5, duration: 0.3 }, 0.45);
        const count = after.length;
        for (let i = count - 1; i >= 0; i--) {
          const view = dish.view(poured[i]);
          view.position.copy(bowl.slot(i, after)).sub(offset).add(new THREE.Vector3(offset.x - 1.3, 2.2, 0));
          view.visible = false;
          const at = 0.6 + (count - 1 - i) * Math.min(0.12, 1.2 / count);
          tl.call(() => {
            view.visible = true;
            bowl.views.get(after[i].id)!.visible = false;
          }, [], at);
          tl.to(view.position, { ...dish.slot(i, poured), duration: 0.45, ease: 'power1.in' }, at);
        }
        settle(dish, poured.slice(count), 0.6);
        tl.to(bowl.shell.position, { x: 0, y: 0, duration: 0.4 }, '>');
        tl.to(bowl.shell.rotation, { z: 0, duration: 0.4 }, '<');
        tl.call(() => void bowl.contents.position.set(0, 0, 0));
        break;
      }
      case 'take': {
        const ghost = fromShelf();
        ghost.position.copy(this.kitchen.fridge.inside); // 冷蔵庫から出てくる
        tl.add(this.kitchen.fridge.open(), 0);
        fly(ghost, station.group.position.clone().add(new THREE.Vector3(0, 2.6, 0.8)), 0.35);
        pop(ghost, 1.6, '>');
        tl.to({}, { duration: 0.4 });
        break;
      }
      case 'refrigerate': {
        tl.call(() => {
          this.counter.setText('冷蔵庫へ: 調理終了');
        });
        tl.add(this.kitchen.fridge.open());
        break;
      }
      case 'loopStart':
      case 'loopEnd': {
        const leaving = event.op === 'loopStart' && event.iteration === 0;
        tl.call(() => {
          this.counter.setText(leaving ? 'ループ終了' : `ループ ${event.iteration}回目`);
        });
        // 冷蔵庫の扉を開けて、材料の数が1つ減るところを見せる
        if (countDown) {
          const item = { name: event.ingredient!, value: event.value!, kind: event.kind! };
          const stock = this.prop(new IngredientView({ ...item, value: item.value + 1 }));
          const piece = this.prop(new IngredientView({ ...item, value: 0 }));
          piece.hideLabel();
          const front = fridge.inside.clone().add(new THREE.Vector3(1.9, -1.2, 1.4));
          stock.position.copy(front);
          piece.position.copy(front);
          stock.visible = piece.visible = false;
          tl.call(() => {
            fridge.ensure(item.name, item.kind === 'liquid');
            fridge.open();
            stock.visible = true;
          });
          tl.call(() => {
            stock.update(item);
            piece.visible = true;
          }, [], 0.55);
          pop(stock, 0.7, 0.55);
          fly(piece, front.clone().add(new THREE.Vector3(1.4, -1.6, 0.6)), 0.55, 0.45);
          tl.to(piece.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.2 }, '>-0.1');
          tl.to({}, { duration: 0.5 });
        }
        break;
      }
      case 'setAside': {
        tl.call(() => this.counter.setText('Set aside: ループを抜ける'));
        tl.to({}, { duration: 0.6 });
        break;
      }
      case 'serveWith': {
        if (event.phase === 'call') {
          tl.call(() => station.sync(event.after), [], 0);
          tl.add(this.kitchen.moveTo(index));
        } else {
          tl.add(this.kitchen.moveTo(index));
          const count = after.length - before.length;
          for (let i = count - 1; i >= 0; i--) {
            const view = bowl.view(after[i]);
            view.position.set(STATION_X[1] - STATION_X[0], 2.5, 0);
            view.visible = false;
            tl.call(() => void (view.visible = true), [], '>-0.2');
            fly(view, bowl.slot(i, after), '<', 0.6);
          }
          tl.call(() => {
            if (index === 0) this.kitchen.stationTitles[1].setText('');
          });
        }
        break;
      }
      case 'serves': {
        const dish = station.vessel('dish', 1);
        this.result.position.copy(inWorld(dish, new THREE.Vector3(0.6, 3, 0.4)));
        const food = createDish(event.recipe);
        // 縁の内側に、少し余白を残して盛る
        const size = fitScale(food, DISH.width - 0.3, DISH.depth - 0.3);
        food.scale.setScalar(0.01);
        tl.call(() => dish.plate(food));
        tl.to(food.scale, { x: size, y: size, z: size, duration: 0.6, ease: 'back.out' });
        tl.call(() => {
          this.counter.setText('');
          this.result.setText(`できあがり: ${event.output || '(なし)'}`);
        });
        tl.fromTo(
          this.result.position,
          { y: COUNTER_TOP + 0.5 },
          { y: COUNTER_TOP + 3, duration: 0.7, ease: 'back.out', immediateRender: false },
        );
        break;
      }
    }

    const use = TOOL_FOR[event.op];
    const leavingLoop = event.op === 'loopStart' && event.iteration === 0;
    if (use && !leavingLoop && !countDown) station.tools.use(use.tool, tl, bowl.group.position, use.at);

    // 何も動かない命令でも字幕が読める長さは確保する
    tl.to({}, { duration: 0.15 });
    tl.call(finish);
    return tl;
  }
}
