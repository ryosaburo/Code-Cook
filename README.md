# Code Cook

Chef(ネタ言語)のレシピを1命令ずつ実行し、3Dのキッチンで材料が動く様子を見せるデモ。要件は `requirements.md`。

```sh
npm install
npm run dev    # 開発サーバー
npm test       # Chefエンジンのテスト
npm run build  # 型チェックと本番ビルド
```

## 操作

| 操作 | キー |
| --- | --- |
| 再生・一時停止 | Space |
| 1ステップ | → |
| レシピ本を開く・閉じる | R(本のクリックでも開く。Esc か本の外のクリックで閉じる) |
| ページをめくる | 開いた本の左右のページをクリック |

「✏️ 編集」で開くパネルから本文を書き換えて、その場で実行できる。デモ用レシピは `src/recipes/`。

## 仮決めした値

| 項目 | 値 | 場所 |
| --- | --- | --- |
| 補間ライブラリ | gsap | - |
| 最大ステップ数 | 10,000 | `src/chef/interpreter.ts` の `MAX_STEPS` |
| 早送り | 同じ行が5回を超えたら5倍速 | `src/ui/player.ts` の `FAST_AFTER` |
| 材料の値 | 大きさ(対数)と数字の両方 | `src/scene/ingredient.ts` |
