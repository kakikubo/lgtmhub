# max_rows による切り詰めをなくす (#379)

## 結論

PostgREST の `max_rows = 1000` で黙って切り詰められる「全件取得してアプリで計算する」処理をやめる。

| 対象 | 対応 |
|---|---|
| 重複判定 | RPC `find_similar_lgtm_image` が DB 側でハミング距離を計算し、最も近い 1 件の id を返す |
| ランダム表示 | RPC `list_random_lgtm_images` が `order by random()` で抽出する |
| お気に入り状態 | `GET /api/favorites/ids?imageIds=` に変え、描画したハートの分だけ問い合わせる |
| sitemap (Issue に記載なし) | 同じ `listActiveIds` を使っており同様に欠けるため、id の keyset で空ページまで読む |

## 設計

- RPC は 2 つとも SECURITY INVOKER とし、行の可視範囲は RLS に従う。`find_similar_lgtm_image` は計算が重く登録・再生成でしか使わないため、anon には実行権限を与えない
- 閾値はアプリの `DUPLICATE_THRESHOLD` を引数で渡し、SQL に二重に持たない
- お気に入りストアは同時に描画されたハートを microtask でまとめ、50 件ごとに分割して問い合わせる。確定するまでは `pendingIds` に入れてボタンを止める。401 を受けたら以降は問い合わせない

## 検討した代替案

| 案 | 却下理由 |
|---|---|
| `max_rows` を引き上げる | 上限がずれるだけで、超えたときに黙って壊れる性質が残る |
| すべて keyset で全件読む | 登録・ランダム表示のたびに全件転送が増える。sitemap はキャッシュされるため許容する |
| 重複判定を pgvector に移す | 1 万件で約 130ms (ローカル実測) なので、まだ不要 |

## リリース時の注意

main へのマージで Vercel のデプロイとマイグレーション適用が並行する。適用が終わるまでの間、画像登録・再生成・ランダム表示は RPC が無くエラーになる。
