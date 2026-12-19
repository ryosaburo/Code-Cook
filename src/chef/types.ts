// Worker(実行層)とメインスレッド(演出層)で共有する型

export type Kind = 'dry' | 'liquid';

export type Item = {
  id: number; // 演出層が同じ材料を追いかけるためのID
  name: string;
  value: number;
  kind: Kind;
};

/** キーはボウル/焼き皿の番号(1始まり)。配列は [0] が一番上 */
export type Stacks = Record<number, Item[]>;

export type KitchenState = {
  bowls: Stacks;
  dishes: Stacks;
};

export type ChefOp =
  | 'put' | 'fold' | 'add' | 'remove' | 'combine' | 'divide'
  | 'liquefy' | 'stir' | 'mix' | 'clean' | 'pour'
  | 'loopStart' | 'loopEnd' | 'setAside' | 'serveWith' | 'serves'
  | 'take' | 'addDry' | 'refrigerate';

export type ChefEvent = {
  step: number;
  line: number;
  op: ChefOp;
  ingredient?: string;
  bowl?: number;
  dish?: number;
  before: KitchenState;
  after: KitchenState;
  output?: string;
  /** 0 = メインのレシピ、1以上 = 補助レシピ */
  depth: number;
  /** 実行中のレシピ名 */
  recipe: string;
  /** 対象の材料の値(実行後) */
  value?: number;
  kind?: Kind;
  /** stir で沈む数 */
  count?: number;
  /** ループの何回目か。0 は「ループを抜ける」 */
  iteration?: number;
  /** serveWith: 呼び出しか戻りか */
  phase?: 'call' | 'return';
};

export type WorkerRequest = { source: string; inputs: number[] };

export type WorkerResponse =
  | { type: 'event'; event: ChefEvent }
  | { type: 'done'; output: string }
  | { type: 'error'; message: string; line: number };
