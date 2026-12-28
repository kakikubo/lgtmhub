# 機能設計書 (Functional Design Document)

## システム構成図

```mermaid
graph TB
    User[ブラウザ / ユーザー]

    subgraph Vercel
        Next[Next.js App Router]
        API[API Routes<br/>Route Handlers]
        Blob[(Vercel Blob<br/>CDN)]
    end

    subgraph Supabase
        Auth[Auth<br/>GitHub OAuth]
        DB[(PostgreSQL)]
    end

    Sharp[Sharp<br/>画像処理]

    User --> Next
    Next --> API
    API --> Auth
    API --> DB
    API --> Sharp
    Sharp --> Blob
    Next --> Blob
    Next --> DB
```

---

## 技術スタック

技術選定の詳細（バージョン・選定理由）は [`docs/architecture.md`](./architecture.md) の「テクノロジースタック」を正とする。本ドキュメントでは各コンポーネントの機能設計上の役割（システム構成図参照）のみ扱う。

---

## データモデル定義

### エンティティ: User

Supabase Authが管理するユーザー情報を補完するプロフィールテーブル。

```typescript
interface UserProfile {
  id: string;          // Supabase Auth の UUID（auth.users.id と一致）
  githubLogin: string; // GitHubのユーザー名
  displayName: string; // 表示名（GitHub display name）
  avatarUrl: string;   // GitHubアバター画像URL
  isAdmin: boolean;    // 管理者フラグ
  createdAt: Date;
  updatedAt: Date;
}
```

**制約**:
- `id` は `auth.users.id` への外部キー
- `githubLogin` はUNIQUE制約

---

### エンティティ: LgtmImage

登録済みのLGTM画像。

```typescript
interface LgtmImage {
  id: string;           // UUID
  uploaderId: string;   // UserProfile.id（登録者）
  originalUrl: string;  // 元画像のURL（登録時に指定したURL）
  imageUrl: string;     // Vercel Blobに保存されたLGTM合成済み画像のURL
  pHash: string;        // 知覚ハッシュ（重複チェック用）
  width: number;        // 幅（px）
  height: number;       // 高さ（px）
  fileSizeBytes: number;
  mimeType: 'image/webp';
  status: 'processing' | 'active' | 'deleted';
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
```

**制約**:
- `pHash` にINDEX（重複チェック時の検索用）
- `status = 'deleted'` の場合は一覧に表示しない（論理削除）
- `uploaderId` は `user_profiles.id` への外部キー

**`status` のライフサイクルとUI表示ルール**:
- `active`: 公開可能な状態。**画像一覧 / お気に入り一覧APIは `active` のみを返す**（RLSポリシー、およびお気に入り一覧は `lgtm_images!inner` の JOIN フィルタで担保）。MVP の画像登録 API は合成・Blob 保存・DB INSERT を同期で完了させ、`active` で直接 INSERT する
- `processing`: 将来の非同期アップロードパイプライン (例: ジョブキュー化・大容量ファイル対応) のために予約された中間状態。MVP では使用しない（CHECK 制約のみ存在）
- `deleted`: 論理削除済み。一覧・詳細APIともに 404 として扱う

UI 側ではAPI 登録レスポンス（201）= `active` 確定とみなして遷移する。`processing` を運用に組み込む際は、画像一覧 API のフィルタ・RLS ポリシー・本セクションの記述を併せて更新すること。

---

### エンティティ: Favorite

ユーザーのお気に入り登録。

```typescript
interface Favorite {
  id: string;
  userId: string;       // UserProfile.id
  lgtmImageId: string;  // LgtmImage.id
  createdAt: Date;
}
```

**制約**:
- `(userId, lgtmImageId)` にUNIQUE制約（同一画像の二重お気に入りを防止）

---

### エンティティ: DailyUploadCount

1日の投稿数制限チェック用。

```typescript
interface DailyUploadCount {
  userId: string;   // UserProfile.id（複合主キーの一部）
  date: string;     // 'YYYY-MM-DD' 形式（複合主キーの一部）
  count: number;    // その日の登録数
}
```

**制約**:
- 主キー: `(userId, date)` の複合主キー（独立した `id` カラムは持たない）
- `userId` は `user_profiles.id` への外部キー
- `count` の上限は10（アプリケーションレベルで制御）
- UPSERT による atomic な INCREMENT を行う（マイグレーションで `ON CONFLICT (user_id, date) DO UPDATE` を利用）

---

### ER図

```mermaid
erDiagram
    USER_PROFILES ||--o{ LGTM_IMAGES : "uploads"
    USER_PROFILES ||--o{ FAVORITES : "favorites"
    LGTM_IMAGES ||--o{ FAVORITES : "favorited by"
    USER_PROFILES ||--o{ DAILY_UPLOAD_COUNTS : "has"

    USER_PROFILES {
        uuid id PK
        string github_login UK
        string display_name
        string avatar_url
        boolean is_admin
        timestamp created_at
        timestamp updated_at
    }

    LGTM_IMAGES {
        uuid id PK
        uuid uploader_id FK
        text original_url
        text image_url
        string p_hash
        int width
        int height
        int file_size_bytes
        string mime_type
        string status
        timestamp deleted_at
        timestamp created_at
        timestamp updated_at
    }

    FAVORITES {
        uuid id PK
        uuid user_id FK
        uuid lgtm_image_id FK
        timestamp created_at
    }

    DAILY_UPLOAD_COUNTS {
        uuid user_id PK,FK
        date date PK
        int count
    }
```

---

## 画面遷移図

```mermaid
stateDiagram-v2
    [*] --> 画像一覧: トップページ（/）

    画像一覧 --> 画像詳細: 画像クリック
    画像詳細 --> 画像一覧: 戻る

    画像一覧 --> GitHub認証: ログインボタン
    GitHub認証 --> 画像一覧: 認証成功

    画像一覧 --> 画像登録: 登録ボタン（ログイン済み）
    画像登録 --> 画像一覧: 登録完了 / キャンセル
    画像登録 --> 既存画像詳細: 重複検出時リダイレクト

    画像一覧 --> お気に入り一覧: ヘッダーの「お気に入り」リンク（ログイン済みのみ表示）
    お気に入り一覧 --> 画像詳細: 画像クリック
```

---

## API設計

### 画像一覧取得

```text
GET /api/images
```

**クエリパラメータ**:
| パラメータ | 型 | デフォルト | 説明 |
|-----------|----|-----------|----|
| `cursor` | string | - | ページネーション用カーソル（`{ createdAt, id }` の JSON 文字列。`createdAt` は ISO 8601、`id` は `lgtm_images.id`） |
| `limit` | number | 16 | 取得件数（最大50、デフォルトは `LIST_IMAGES_DEFAULT_LIMIT`） |

**レスポンス**:
```json
{
  "images": [
    {
      "id": "uuid",
      "imageUrl": "https://...",
      "uploaderId": "uuid",
      "createdAt": "2026-05-02T00:00:00Z"
    }
  ],
  "nextCursor": "{\"createdAt\":\"2026-05-01T23:59:59.000Z\",\"id\":\"uuid\"}"
}
```

**フィールド絞り込み方針**:
- 一覧 API は CDN 経由の画像表示と「コピー / お気に入り」操作だけを満たせばよいため、`imageUrl` と `id` を中心に最小フィールドのみ返す
- `width` / `height` は画像詳細ページ (`/images/[id]`) で `next/image` の `width` / `height` 属性に流し込み、実画像比率を保ちながら CLS を防ぐために公開する。一覧 API も詳細ページ用と整合させて同じフィールドを返す
- `pHash` / `fileSizeBytes` は内部用途専用で公開しない
- 投稿者の表示名・アバターは MVP の一覧UIでは表示しない方針（PRD「画像一覧画面」受け入れ条件参照）。将来的に必要になった場合は `GET /api/users/:id` を別途追加するか、本APIのレスポンスに `uploader: { displayName, avatarUrl }` を拡張する

**エラーレスポンス**:
- 400 Bad Request: limitが不正な値

---

### 画像ランダム取得（Issue #109）

```text
GET /api/images/random
```

全 `active` 画像からサーバーサイドでランダムに最大 `LIST_IMAGES_DEFAULT_LIMIT`（16）枚を抽出して返す。一覧画面先頭の「ランダム表示」ボタンが押下時のみ呼び出す。

**クエリパラメータ**: なし（抽出件数は #108 の共通定数 `LIST_IMAGES_DEFAULT_LIMIT` に固定）

**レスポンス**:
```json
{
  "images": [
    {
      "id": "uuid",
      "imageUrl": "https://...",
      "uploaderId": "uuid",
      "width": 266,
      "height": 199,
      "createdAt": "2026-05-02T00:00:00Z"
    }
  ]
}
```

**設計メモ**:
- ランダム表示は 16 枚で完結するため `nextCursor` を返さない（カーソルは `created_at` 基準でランダム順と不整合）。「もっと読み込む」は UI 側でも描画しない。
- 抽出は RPC `list_random_lgtm_images(p_limit)`（`order by random()`）で DB 側に寄せる。全 active id をアプリへ取得する方式は、PostgREST の `max_rows`（1000）で黙って切り詰められ母集団が偏るため使わない（Issue #379）。
- 押下のたびに別の組み合わせを返すため、ルート単位・レスポンス双方でキャッシュさせない（`Cache-Control: no-store` / `dynamic = 'force-dynamic'`）。
- ランダム状態はクライアントの一時状態。リロード・再訪問で通常表示（新着順 16 枚 + もっと読み込む）へ自動的に戻る。

**エラーレスポンス**:
- 429 Too Many Requests: 同一 IP から 60 秒間に 30 回を超えた（`Retry-After: 60`、`Cache-Control: no-store`）
- 500 Internal Server Error: サーバー内部エラー

---

### 画像登録

```text
POST /api/images
```

**認証**: 必須（Supabaseセッション）

**リクエスト**:
```json
{
  "imageUrl": "https://example.com/image.jpg"
}
```

**処理フロー**:

1. セッション確認（未ログインなら 401）
2. リクエストレート制限（同一ユーザー 60 秒 5 回、または同一 IP 60 秒 20 回を超えたら 429。`Retry-After: 60`）
3. 入力検証
4. `daily_upload_counts` を atomic に +1（10 枚以上なら 429。取得・合成より前）
5. 外部URL取得・SSRF検証・フォーマット/サイズ検証（失敗なら 400。消費した日次枠は戻す）
6. pHash計算 → DB全件と比較し重複検出（重複なら 409・`existingImageId`を返却。消費した日次枠は戻す）
7. LGTM文字合成 + WebP変換 + 長辺 400px にリサイズ（元アスペクト比保持）。アニメーションGIF / アニメーションWebP入力 (フレーム数 ≤ 150) は全フレームに同じ LGTM 文字を焼き込んだアニメーション WebP として保存し、`is_animated = true` で記録する
8. Vercel Blob にアップロード
9. `lgtm_images` レコード作成（失敗時は Blob を削除し、消費した日次枠を戻す）

詳細は本ドキュメント末尾の「ユースケース: 画像登録フロー」シーケンス図を参照。

**レスポンス**:
```json
{
  "id": "uuid",
  "imageUrl": "https://blob.vercel-storage.com/..."
}
```

**エラーレスポンス**:
- 400 Bad Request: URLが無効、対応外フォーマット、ファイルサイズ超過
- 401 Unauthorized: 未ログイン
- 409 Conflict: 重複画像あり（`existingImageId` を返す）
- 429 Too Many Requests: リクエストレート制限、または 1日の登録上限（10枚）超過
- 500 Internal Server Error: 画像取得・合成失敗

---

### 画像削除

```text
DELETE /api/images/:id
```

**認証**: 必須（自分が登録した画像 or 管理者）

**処理フロー**:

| 操作者 | 削除種別 | 挙動 |
|--------|---------|------|
| 自分の画像のオーナー（PRD機能2） | 論理削除のみ | `status = 'deleted'`・`deletedAt` 更新。Blob は残置（30日後にPRD機能8で物理削除） |
| 管理者（PRD機能6 / P1） | 論理削除 + 即時物理削除 | `status = 'deleted'`・`deletedAt` 更新後、Vercel Blob `del()` を即時実行。30日待機ルールの例外。管理者操作ログを記録 |

管理者削除のフラグは `user_profiles.is_admin` で判定し、Service 層内で分岐する。

**レスポンス**: `204 No Content`

**エラーレスポンス**:
- 401 Unauthorized: 未ログイン
- 403 Forbidden: 自分の画像でない（管理者以外）
- 404 Not Found: 画像が存在しない
- 500 Internal Server Error: 管理者削除時のBlob物理削除に失敗（DBの論理削除はロールバックする）

---

### 画像再生成（管理者限定 / Issue #195）

```text
POST /api/images/:id/regenerate
```

**認証**: 必須（`user_profiles.is_admin = true` のみ）。認可は `src/lib/auth/require-admin.ts` の `requireAdmin(supabase)` 共通ゲートで行い、非管理者は 403 に倒す。将来の管理者機能（PRD 機能6 の管理者削除など）でも同じヘルパーを共有する。

**リクエスト**:
```json
{
  "originalUrl": "https://example.com/replaced.jpg"
}
```

- `originalUrl` を省略すると既存の `original_url` から再取得する（元画像の作り直し）。
- 指定すると元画像 URL の差し替えとして扱い、`original_url` も更新する。

**処理フロー**:

1. `findActiveById` で対象存在確認。無ければ 404。
2. `safeFetch` → `validateImage` → `calculatePHash` → 重複判定（**自レコード ID を除外**）→ `composeLgtmImage` → 新 Blob キーで `put`。
3. `updateAfterRegenerate` で DB を更新（`image_url`, `p_hash`, `width`, `height`, `file_size_bytes`, `is_animated`, `updated_at` を必ず、`original_url` は差し替え時のみ）。失敗時は新 Blob を best-effort `del` してロールバック。
4. 更新成功後、旧 Blob を best-effort `del`（失敗時は warning ログを残し、日次クリーンアップに委ねる）。
5. `revalidateTag(HOME_IMAGES_CACHE_TAG, 'max')` で一覧、`revalidateTag(imageDetailCacheTag(id), { expire: 0 })` で詳細のキャッシュを破棄。
6. `console.info` で `requesterId` / `imageId` / `urlChanged` / `previousImageUrl` / `newImageUrl` を監査ログ出力（監査カラムは追加しない）。

**日次アップロード上限は加算しない**（新規投稿ではなく既存の作り直しのため）。同一管理者から 60 秒間に 5 回を超える再生成は 429（`Retry-After: 60`）。

**レスポンス**: `200 OK`
```json
{ "id": "<uuid>", "imageUrl": "https://blob.example/lgtm/<new-uuid>.webp" }
```

**エラーレスポンス**:
- 400 Bad Request: 画像 ID が UUID 形式でない / `originalUrl` バリデーション NG / 取得・検証失敗（`safeFetch` / `validateImage`）
- 401 Unauthorized: 未ログイン
- 403 Forbidden: 非管理者
- 404 Not Found: 画像が存在しない / 論理削除済み
- 409 Conflict: 差し替え先が他の active 画像と実質同一（重複判定は自レコードを除外）
- 429 Too Many Requests: リクエストレート制限
- 500 Internal Server Error: それ以外

---

### お気に入り追加（PRD機能 4-A）

```text
POST /api/favorites
```

**認証**: 必須

**リクエスト**:
```json
{
  "lgtmImageId": "uuid"
}
```

**レスポンス**:
```json
{
  "id": "uuid",
  "lgtmImageId": "uuid"
}
```

**エラーレスポンス**:
- 400 Bad Request: `lgtmImageId` が UUID 形式でない / ボディが JSON でない
- 401 Unauthorized: 未ログイン
- 404 Not Found: 画像が存在しない / 論理削除済み
- 409 Conflict: すでにお気に入り登録済み（UNIQUE 制約 `(user_id, lgtm_image_id)` 違反）
- 500 Internal Server Error: それ以外

`user_id` はリクエストボディからは受け取らず、必ずセッション（`supabase.auth.getUser()`）の値を使う。

---

### お気に入り解除（PRD機能 4-A）

```text
DELETE /api/favorites/:lgtmImageId
```

**認証**: 必須

**レスポンス**: `204 No Content`

**エラーレスポンス**:
- 400 Bad Request: `lgtmImageId` が UUID 形式でない
- 401 Unauthorized: 未ログイン
- 404 Not Found: 当該ユーザーの該当お気に入りが存在しない（既に解除済みも含む）
- 500 Internal Server Error: それ以外

**冪等性**: 同一URLへの DELETE は冪等として扱う。「すでに解除済み」のケースは 404 を返却し、UIはこれをエラー扱いせずに「解除済み」と表示する。

---

### お気に入り一覧取得（PRD機能 4-B）

```text
GET /api/favorites
```

**認証**: 必須（自分のお気に入りのみ）

**クエリパラメータ**:
| パラメータ | 型 | デフォルト | 説明 |
|-----------|----|-----------|----|
| `cursor` | string | - | ページネーション用カーソル（`{ createdAt, id }` の JSON 文字列。`createdAt` はお気に入り登録日時、`id` は `favorites.id`） |
| `limit` | number | 20 | 取得件数（最大50） |

**レスポンス**: 画像一覧 API（`GET /api/images`）と同じ形。カード / グリッド / ページネーションの
コンポーネントをそのまま流用するため、フィールドを揃えている。

```json
{
  "images": [
    {
      "id": "uuid",
      "imageUrl": "https://...",
      "uploaderId": "uuid",
      "width": 266,
      "height": 199,
      "isAnimated": false,
      "createdAt": "2026-05-02T00:00:00Z"
    }
  ],
  "nextCursor": "{\"createdAt\":\"2026-05-01T23:59:59.000Z\",\"id\":\"favorite-uuid\"}"
}
```

`createdAt` は **お気に入り登録日時**（`favorites.created_at`）を返す。画像の登録日時ではない点に注意（一覧の並び順がお気に入り追加順となるため）。

論理削除済み（`status = 'deleted'`）の画像は、Repository の埋め込み JOIN
`lgtm_images!inner(...)` + `lgtm_images.status = 'active'` により行ごと除外される。

**エラーレスポンス**:
- 400 Bad Request: `cursor` が複合 keyset JSON でない / `limit` が不正な値
- 401 Unauthorized: 未ログイン
- 500 Internal Server Error: それ以外

---

### お気に入り済み画像 ID 一覧（PRD機能 4-A の補助）

```text
GET /api/favorites/ids?imageIds=<uuid>,<uuid>
```

**認証**: 必須

**クエリパラメータ**:
- `imageIds`: 必須。状態を知りたい画像 ID のカンマ区切り（1〜50 件）

**レスポンス**には、指定した画像のうちお気に入り済みの ID だけが入る。お気に入りの全件を返さないのは、
PostgREST の `max_rows`（1000）で黙って切り詰められ、ハートの初期状態が欠けるため（Issue #379）。

**レスポンス**:
```json
{ "lgtmImageIds": ["uuid", "uuid"] }
```

**エラーレスポンス**:
- 400 Bad Request: `imageIds` が無い / UUID でない値を含む / 50 件を超える
- 401 Unauthorized: 未ログイン（クライアントはこれを「未ログイン」の判定に使う）
- 500 Internal Server Error: それ以外

**存在理由**: トップの画像一覧は `'use cache'` で匿名キャッシュされ、「もっと読み込む」「ランダム表示」は
クライアント fetch でカードを増やすため、サーバー側でユーザー固有のハート状態を埋め込めない。
クライアント側のお気に入りストア（`components/favorite-store.ts`）が、描画されたハートの分を
まとめてこの API に問い合わせ、ハートの初期状態（塗りつぶし / 輪郭）を決める。後から増えたカードは
増えた分だけ問い合わせる。401 を受けたら以降は問い合わせない。

ストアを Context Provider ではなくモジュールスコープに置いているのは、クライアント
コンポーネントでレイアウトを包むと、サーバーコンポーネントの Suspense 境界を跨ぐことになり、
ハイドレーション中に一覧・ヘッダーの DOM が一時的に二重化するため（実測で約 100ms）。
`useSyncExternalStore` で購読すればツリーにラッパーを挿さずに済む。

なお静的セグメント `ids` は動的セグメント `[lgtmImageId]` より優先されるため、
`DELETE /api/favorites/:lgtmImageId` とルートは衝突しない。

**キャッシュ**: お気に入り API 4 本はいずれもユーザー固有の非公開データを返すため、
`Cache-Control: private, no-store` を明示し CDN / 共有キャッシュに載せない。

---

## ユースケース: 画像登録フロー

```mermaid
sequenceDiagram
    participant U as ユーザー
    participant FE as Next.js（フロント）
    participant API as API Route
    participant Ext as 外部サーバー
    participant Sharp as Sharp
    participant Blob as Vercel Blob
    participant DB as Supabase DB

    U->>FE: 画像URLを入力して送信
    FE->>API: POST /api/images { imageUrl }
    API->>API: セッション確認（未ログインなら401）
    API->>DB: リクエストレート制限を消費
    alt レート超過
        API-->>FE: 429 Too Many Requests
        FE-->>U: 「リクエストが多すぎます」
    end
    API->>DB: daily_upload_counts を atomic に +1
    alt 日次上限超過
        API-->>FE: 429 Too Many Requests
        FE-->>U: 「本日の登録上限に達しました」
    end
    API->>Ext: 画像URL取得（fetch）
    alt 取得失敗 or 非対応フォーマット or サイズ超過
        API->>DB: 日次枠を 1 戻す
        API-->>FE: 400 Bad Request
        FE-->>U: エラーメッセージ
    end
    API->>Sharp: pHash計算
    Sharp-->>API: pHash値
    API->>DB: 同一pHashの画像を検索
    alt 重複あり
        API->>DB: 日次枠を 1 戻す
        API-->>FE: 409 Conflict { existingImageId }
        FE-->>U: 既存画像ページへリダイレクト
    end
    API->>Sharp: LGTM文字合成 + WebP変換 + 長辺 400px リサイズ（元アスペクト比保持）
    Sharp-->>API: 合成済み画像バッファ
    API->>Blob: 画像をアップロード
    Blob-->>API: 公開URL
    API->>DB: lgtm_imagesレコード作成
    DB-->>API: 作成済みレコード
    API-->>FE: 201 Created { id, imageUrl }
    FE-->>U: 「登録完了！」+ 画像詳細へ遷移
```

---

## アルゴリズム設計: 重複チェック（pHash）

### 目的

同一または酷似した画像の重複登録を防ぎ、一覧の多様性を維持する。

### 処理フロー

#### ステップ1: pHash計算

```typescript
async function calculatePHash(imageBuffer: Buffer): Promise<string> {
  // 32x32のグレースケール画像にリサイズ
  const resized = await sharp(imageBuffer)
    .resize(32, 32, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer();

  // 全ピクセルの平均値を計算
  const pixels = new Uint8Array(resized);
  const avg = pixels.reduce((sum, v) => sum + v, 0) / pixels.length;

  // 各ピクセルが平均以上なら1、未満なら0のビット列を生成
  return Array.from(pixels)
    .map(v => (v >= avg ? '1' : '0'))
    .join('');
}
```

#### ステップ2: ハミング距離による類似判定

```typescript
function hammingDistance(hash1: string, hash2: string): number {
  return hash1.split('').filter((bit, i) => bit !== hash2[i]).length;
}

// 閾値: 10（32x32=1024ビット中10ビット以内の差異は同一とみなす）
const DUPLICATE_THRESHOLD = 10;
```

#### ステップ3: DB検索との組み合わせ

DBには全ての`pHash`を保存し、新規登録時に **`status='active'` の全件** と比較する。論理削除済み (`status='deleted'`) 画像との重複は許容する（ユーザー導線上参照できないため、再登録できる方が UX として自然）。

比較は RPC `find_similar_lgtm_image(p_p_hash, p_max_distance, p_exclude_id)` が DB 側で行い、閾値以下で最も近い 1 件の id を返す。全件の `pHash` をアプリへ取得すると PostgREST の `max_rows`（1000）で黙って切り詰められ、1001 件目以降との重複を見逃すため（Issue #379）。閾値はアプリの `DUPLICATE_THRESHOLD` を引数で渡す。
画像数が増えた場合はpgvector等への移行を検討する（現時点はスコープ外）。

---

## アルゴリズム設計: LGTM文字合成

### 目的

登録画像に白文字+黒縁の「LGTM」を合成し、どんな背景でも読めるようにする。

### 処理フロー

> 実装詳細は `src/lib/image/compose-lgtm.ts` を参照。以下は概要を示す擬似コード。

```typescript
const MAX_LONG_SIDE = 400;

async function composeLgtmImage(imageBuffer: Buffer): Promise<Buffer> {
  // 1. 原画サイズを取得
  const { width, height } = await sharp(imageBuffer).metadata();

  // 2. 長辺を MAX_LONG_SIDE に揃える（元アスペクト比保持・原画 < MAX は拡大しない）
  //    短辺は floor で切り捨て
  let targetWidth = width;
  let targetHeight = height;
  if (Math.max(width, height) > MAX_LONG_SIDE) {
    if (width >= height) {
      targetWidth = MAX_LONG_SIDE;
      targetHeight = Math.floor((height * MAX_LONG_SIDE) / width);
    } else {
      targetHeight = MAX_LONG_SIDE;
      targetWidth = Math.floor((width * MAX_LONG_SIDE) / height);
    }
  }

  // 3. opentype.js でアウトラインから SVG <path> を生成し、白文字+黒縁の LGTM オーバーレイを構築
  //    fontSize は出力 width に応じて可変 (Math.max(24, Math.floor(targetWidth * 0.15)))
  //    Vercel サーバレスでは Pango+fontconfig が効かないため <text> ではなく <path> を使う
  const overlay = await buildLgtmOverlay(targetWidth, targetHeight, 'LGTM');

  // 4. 算出した W/H はアスペクト比を保持済みなので fit: 'fill' でも歪まない
  return sharp(imageBuffer)
    .resize(targetWidth, targetHeight, { fit: 'fill' })
    .composite([{ input: overlay, blend: 'over' }])
    .webp({ quality: 85 })
    .toBuffer();
}
```

---

## UI設計

### 画像一覧画面

**レイアウト**: レスポンシブグリッド
- PC（1280px以上）: 4カラム
- タブレット（768px以上）: 3カラム
- モバイル: 2カラム

**各カード表示項目**:
| 項目 | 説明 |
|------|------|
| LGTM合成済み画像 | `object-cover` でトリミング表示 |
| マークダウンコピーボタン | クリックでクリップボードにコピー、完了後「コピーしました✓」に変化（2秒後に戻る） |
| お気に入りボタン | ハートアイコン（lucide `Heart`）。未ログインでも表示し、押下で GitHub ログインへ誘導する |

**ナビゲーション**:
- ヘッダー: サービスロゴ / 「画像を登録する」ボタン（ログイン時）/ ログイン・ログアウトボタン
- お気に入りへの導線はタブではなくヘッダーのリンクで提供する（ログイン時のみ表示）

### 画像登録画面

```text
┌─────────────────────────────────────┐
│ 画像URLを入力してください              │
│ ┌───────────────────────────────┐   │
│ │ https://example.com/image.jpg │   │
│ └───────────────────────────────┘   │
│ [キャンセル]  [登録する →]           │
│                                     │
│  ⚠ 1日10枚まで登録できます（残り 8枚）│
└─────────────────────────────────────┘
```

### マークダウンリンクのフォーマット

```markdown
![LGTM](https://blob.vercel-storage.com/lgtm/{uuid}.webp)
```

---

## コンポーネント設計

### ページ構成（App Router）

```text
app/
├── (site)/                     # 画面ルートグループ（共通レイアウト）
│   ├── layout.tsx              # ヘッダー等の共通レイアウト
│   ├── page.tsx                # 画像一覧（トップページ）
│   ├── images/
│   │   ├── new/page.tsx        # 画像登録フォーム
│   │   └── [id]/page.tsx       # 画像詳細
│   └── favorites/
│       └── page.tsx            # お気に入り一覧
├── api/
│   ├── auth/
│   │   ├── callback/route.ts   # GitHub OAuth コールバック
│   │   └── test-signin/route.ts    # E2E 用テストサインイン
│   ├── images/
│   │   ├── route.ts            # GET（一覧）/ POST（登録）
│   │   ├── random/route.ts     # GET（ランダム取得）
│   │   └── [id]/
│   │       ├── route.ts            # DELETE（削除）
│   │       └── regenerate/route.ts # POST（再生成、管理者限定）
│   └── favorites/
│       ├── route.ts            # GET（一覧）/ POST（追加）
│       └── [lgtmImageId]/route.ts  # DELETE（解除）
└── layout.tsx                  # ルートレイアウト
```

詳細なディレクトリ構造は [`docs/repository-structure.md`](./repository-structure.md) を正典とする。

### サーバーサイドサービス

**ImageService**（`src/services/image-service.ts`）

```typescript
interface ListImagesParams {
  cursor?: { createdAt: string; id: string }; // 前ページ末尾の (createdAt, id)
  limit?: number;        // デフォルト 16 (LIST_IMAGES_DEFAULT_LIMIT)、最大 50
}

interface ListImagesResult {
  images: PublicLgtmImage[];   // {id, imageUrl, uploaderId, createdAt} のみ公開
  nextCursor: string | null;   // { createdAt, id } の JSON。次ページが無ければ null
}

class ImageService {
  // 画像一覧を取得（カーソルページネーション・公開フィールドのみ）
  listImages(params?: ListImagesParams): Promise<ListImagesResult>;

  // 画像を登録（ダウンロード→合成→保存→DB登録）
  createImage(uploaderId: string, imageUrl: string): Promise<LgtmImage>;

  // 画像を削除（権限チェック込み）
  deleteImage(imageId: string, requesterId: string): Promise<void>;
}
```

**FavoriteService**（`src/services/favorite-service.ts`）

```typescript
interface ListFavoritesParams {
  userId: string;
  cursor?: { createdAt: string; id: string }; // createdAt=お気に入り登録日時, id=favorites.id
  limit?: number;        // デフォルト 20 (LIST_FAVORITES_DEFAULT_LIMIT)、最大 50
}

interface ListFavoritesResult {
  images: PublicLgtmImage[];   // createdAt にはお気に入り登録日時が入る
  nextCursor: string | null;   // { createdAt, id } の JSON。次ページが無ければ null
}

class FavoriteService {
  // お気に入り一覧を取得（カーソルページネーション、お気に入り登録日時の降順）
  listFavorites(params: ListFavoritesParams): Promise<ListFavoritesResult>;

  // お気に入りに追加（画像の存在 / active を先に検証してから INSERT）
  addFavorite(userId: string, lgtmImageId: string): Promise<Favorite>;

  // お気に入りから削除（削除行数 0 なら NotFoundError）
  removeFavorite(userId: string, lgtmImageId: string): Promise<void>;

  // 自分がお気に入り登録済みの画像 ID 一覧（ハートの初期状態用）
  listFavoriteImageIds(userId: string): Promise<string[]>;
}
```

---

## セキュリティ考慮事項

| 脅威 | 対策 |
|------|------|
| SSRF（外部URL取得時） | 宛先 IP が公開ユニキャスト以外（プライベート・ループバック・リンクローカル等）ならブロック。接続先は検証済みの IP に固定し、リダイレクトは禁止 |
| 不正な画像形式 | Sharpのメタデータ検証でMIMEタイプを確認（JPEG/PNG/GIF/WebPのみ許可） |
| 他ユーザーの画像削除 | APIレベルで `uploaderId === requesterId` を検証（削除 RPC の WHERE 句でも二重チェック） |
| 登録フローを迂回した直接書き込み | `lgtm_images` の書き込み権限を anon / authenticated から剥奪し、service_role 専用 RPC のみに限定 |
| 1日10枚制限の回避 | `daily_upload_counts` を取得・合成の前に DB 側で atomic にインクリメントし、失敗時は枠を戻す。増減の RPC は service_role 専用 |
| 高コスト API の連打 | `rate_limit_buckets` の固定ウィンドウ。`/api/images/random` は IP、`POST /api/images` は IP とユーザー、再生成は管理者ユーザー |
| セッション偽装 | Supabase Auth JWTを全APIルートで検証 |

### Supabase RLS ポリシー

```sql
-- lgtm_images: 閲覧は全員OK + 所有者・管理者は status を問わず可視、登録は本人のみ、更新 (論理削除含む) は本人または管理者
CREATE POLICY "anyone can view active images"
  ON lgtm_images FOR SELECT
  USING (status = 'active');

-- 所有者は自分が uploader の画像を status を問わず SELECT 可
-- 目的: 論理削除 (status='active' → 'deleted') 時の post-update 可視性チェックを通すため
-- 副作用: アプリ層は WHERE 句で status='active' を強制しているため、一覧/詳細 API に deleted 行は混入しない
CREATE POLICY "owner can view own images"
  ON lgtm_images FOR SELECT
  USING (auth.uid() = uploader_id);

-- 管理者は全ての画像を SELECT 可 (将来の管理者削除/モデレーションの前提)
CREATE POLICY "admin can view all images"
  ON lgtm_images FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM user_profiles WHERE id = auth.uid() AND is_admin = true
  ));

-- 書き込み (登録 / 論理削除 / 再生成) は anon / authenticated から権限を剥奪し、
-- service_role だけが実行できる SECURITY DEFINER RPC に限定する。
-- 登録フロー (日次上限・取得・検証・重複判定・合成) を通らない書き込みを DB 側で拒否するため。
REVOKE INSERT, UPDATE, DELETE ON lgtm_images FROM anon, authenticated;
-- create_lgtm_image(...)                  : status='active' 固定で 1 行作成
-- soft_delete_lgtm_image(id, uploader_id) : 本人の active 行だけを論理削除し、更新行数を返す
-- update_lgtm_image_after_regenerate(...) : requester が管理者でなければ 42501、active 行だけを更新
-- いずれも EXECUTE は service_role のみ (アプリは ImageWriteRepository から呼ぶ)

-- daily_upload_counts: 本人の行だけ SELECT 可能。書き込みポリシーは作らない。
-- increment_daily_upload_count(user_id, date, max) : 上限内のときだけ atomic に +1、超過は P0001
-- release_daily_upload_count(user_id, date)        : 登録失敗時に 1 枠戻す (0 未満にはしない)
-- EXECUTE は service_role のみ。引数はサーバーが検証済みの値を渡す (DailyUploadCountRepository)

-- favorites: 自分のお気に入りのみ操作可能。
-- UPDATE ポリシーは作らない（お気に入りは「作る / 消す」しかなく更新の余地がない）
CREATE POLICY "users can view own favorites"
  ON favorites FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "users can insert own favorites"
  ON favorites FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "users can delete own favorites"
  ON favorites FOR DELETE
  USING (auth.uid() = user_id);
```

`favorites` は RLS（行）に加えて GRANT（列）でも防御する。Supabase のプロジェクト作成時期によって
`public` スキーマのデフォルト権限が異なるため、暗黙の付与に依存せず必要な権限を明示する:

```sql
REVOKE ALL ON TABLE favorites FROM anon, authenticated;  -- anon には一切付与しない
GRANT SELECT, DELETE ON TABLE favorites TO authenticated;
GRANT INSERT (user_id, lgtm_image_id) ON TABLE favorites TO authenticated;  -- id / created_at は default 生成
```

---

## エラーハンドリング

| エラー種別 | 処理 | ユーザーへの表示 |
|-----------|------|-----------------|
| 画像URLが無効（404等） | 処理中断 | 「画像を取得できませんでした。URLを確認してください」 |
| 非対応フォーマット | 処理中断 | 「JPEG・PNG・GIF・WebP 形式の画像 URL を入力してください」 |
| アニメGIF / アニメWebPのフレーム数超過（150フレーム超） | 処理中断 | 「フレーム数が多すぎます (150 フレーム以下にしてください)」 |
| ファイルサイズ超過（10MB超） | 処理中断 | 「10MB以下の画像を使用してください」 |
| 重複画像 | 既存画像へリダイレクト | 「同じ画像がすでに登録されています」 |
| 1日の登録上限超過 | 処理中断 | 「本日の登録上限（10枚）に達しました。明日また試してください」 |
| 未ログイン状態での登録 | ログインへリダイレクト | 「画像の登録にはログインが必要です」 |
| Vercel Blob保存失敗 | ロールバック・処理中断 | 「画像の保存に失敗しました。しばらく経ってから再試行してください」 |
| SSRF検出 | 処理中断 | 「このURLは使用できません」 |

---

## テスト戦略

### ユニットテスト

- `calculatePHash()`: 同一画像と異なる画像でのハッシュ比較
- `hammingDistance()`: ビット列の差異計算
- `composeLgtmImage()`: 合成画像のメタデータ検証（WebP形式、長辺 400px・元アスペクト比保持、原画 < 400px は拡大しない）
- SSRF検証ロジック: プライベートIPがブロックされること

### 統合テスト

> **注**: 以下は Route Handler に対して検証すべき観点の一覧。実装上は `tests/integration/`（Supabase Local 実起動）ではなく `tests/unit/api/` で Supabase クライアントをモックしてカバーしている。RLS ポリシーや DB 制約の実起動検証が必要になった時点で `tests/integration/` に追加する（[`docs/development-guidelines.md`](./development-guidelines.md) の「統合テスト」節を参照）。

- `POST /api/images`: 正常登録・重複検出・上限超過・SSRF・未ログイン
- `DELETE /api/images/:id`: 本人削除・他人削除（403）・管理者削除
- `POST /api/images/:id/regenerate`: 管理者による再生成・非管理者 403・URL 差し替え・重複判定で自己除外・daily count 非加算・取得失敗時の無傷性
- `POST /api/favorites` / `DELETE /api/favorites/:lgtmImageId`: 追加・解除・重複追加（409）・冪等な解除（404）

### E2Eテスト

- 未ログインユーザーが画像一覧を閲覧し、マークダウンをコピーできる
  - **ユーザビリティ検証**: トップページ到達 → 画像クリック → コピーボタンクリック → コピー完了確認 が **5ステップ以内・ページ遷移なし** で完結すること（PRD非機能要件「5分以内に基本操作を習得」を担保）
- ログイン済みユーザーが画像URLを登録し、一覧に表示される
- ログイン済みユーザーがお気に入りに追加・解除できる（PRD機能 4-A）
- ログイン済みユーザーがお気に入り一覧画面で自分のお気に入り画像のみを閲覧できる（PRD機能 4-B）
- 自分の画像を削除すると一覧から消える
