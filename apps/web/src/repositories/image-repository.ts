import type { SupabaseClient } from '@supabase/supabase-js';
import { DatabaseError } from '@/src/lib/errors';
import { buildKeysetOrFilter, type KeysetCursor } from '@/src/lib/pagination/keyset-cursor';
import type { Database } from '@/src/types/database.types';
import type { ImageStatus, LgtmImage } from '@/src/types/image';

type LgtmImageRow = Database['public']['Tables']['lgtm_images']['Row'];

// supabase/config.toml の max_rows と同じ値。これより大きくしても 1 回で返る行数は増えない。
const ACTIVE_IDS_PAGE_SIZE = 1000;

export interface FindSimilarOptions {
  pHash: string;
  maxDistance: number;
  /** 再生成時に自分自身を重複とみなさないための除外 ID */
  excludeId?: string;
}

export interface ListImagesOptions {
  cursor?: KeysetCursor;
  limit: number;
}

export function toLgtmImage(row: LgtmImageRow): LgtmImage {
  return {
    id: row.id,
    uploaderId: row.uploader_id,
    originalUrl: row.original_url,
    imageUrl: row.image_url,
    pHash: row.p_hash,
    width: row.width,
    height: row.height,
    fileSizeBytes: row.file_size_bytes,
    mimeType: row.mime_type,
    isAnimated: row.is_animated,
    // DB 側の CHECK 制約 (status in ('processing','active','deleted')) で値域は保証済み。
    // Supabase 自動生成の型は CHECK を反映しないため、ガイドライン許容例外として narrowing する。
    status: row.status as ImageStatus,
    deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export class ImageRepository {
  constructor(private readonly supabase: SupabaseClient<Database>) {}

  /**
   * 詳細ページ用に閲覧可能 (status='active') な 1 件を取得する。
   * 該当無し / 論理削除済み (status='deleted') は `null` を返す。
   */
  async findActiveById(id: string): Promise<LgtmImage | null> {
    const { data, error } = await this.supabase
      .from('lgtm_images')
      .select('*')
      .eq('id', id)
      .eq('status', 'active')
      .maybeSingle();

    if (error) throw new DatabaseError(error.message);
    if (!data) return null;
    return toLgtmImage(data);
  }

  /**
   * 閲覧可能な (status='active') 画像のうち、pHash のハミング距離が `maxDistance` 以下で
   * 最も近い 1 件の id を返す。該当が無ければ `null`。
   *
   * 全件の pHash を取得してアプリで比較すると PostgREST の max_rows で黙って切り詰められ、
   * 1001 件目以降との重複を見逃すため、判定を DB 側の RPC で行う (Issue #379)。
   */
  async findSimilarActiveId(options: FindSimilarOptions): Promise<string | null> {
    const { data, error } = await this.supabase.rpc('find_similar_lgtm_image', {
      p_p_hash: options.pHash,
      p_max_distance: options.maxDistance,
      p_exclude_id: options.excludeId,
    });

    if (error) throw new DatabaseError(error.message);
    return data ?? null;
  }

  /**
   * 閲覧可能な (status='active') 画像の id を全件取得する (sitemap 用)。
   *
   * 1 回の応答は PostgREST の max_rows で黙って切り詰められるため、id の keyset で
   * 空ページになるまで読む。「件数がページサイズ未満なら終わり」としないのは、
   * max_rows がページサイズより小さい環境で途中終了しないため (Issue #379)。
   */
  async listActiveIds(): Promise<string[]> {
    const ids: string[] = [];
    let lastId: string | undefined;

    while (true) {
      let query = this.supabase
        .from('lgtm_images')
        .select('id')
        .eq('status', 'active')
        .order('id', { ascending: true })
        .limit(ACTIVE_IDS_PAGE_SIZE);
      if (lastId !== undefined) query = query.gt('id', lastId);

      const { data, error } = await query;
      if (error) throw new DatabaseError(error.message);

      lastId = data?.at(-1)?.id;
      if (!data || lastId === undefined) return ids;
      ids.push(...data.map((row) => row.id));
    }
  }

  /**
   * 閲覧可能な (status='active') 画像全体から、ランダムに最大 `limit` 件をランダム順で返す。
   * 抽出は DB 側の RPC で行い、件数が max_rows を超えても母集団が偏らない (Issue #379)。
   */
  async listRandomActive(limit: number): Promise<LgtmImage[]> {
    const { data, error } = await this.supabase.rpc('list_random_lgtm_images', { p_limit: limit });

    if (error) throw new DatabaseError(error.message);
    return (data ?? []).map(toLgtmImage);
  }

  /**
   * 一覧表示用に閲覧可能な (status='active') 画像を新着順で取得する。
   * 並びは `(created_at desc, id desc)`。cursor は前ページ末尾の `{ createdAt, id }` を渡し、
   * PostgREST `.or()` の複合 keyset で次ページを取得する (Issue #327)。
   */
  async list(options: ListImagesOptions): Promise<LgtmImage[]> {
    let query = this.supabase
      .from('lgtm_images')
      .select('*')
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(options.limit);

    if (options.cursor) {
      query = query.or(buildKeysetOrFilter(options.cursor));
    }

    const { data, error } = await query;
    if (error) throw new DatabaseError(error.message);
    return (data ?? []).map(toLgtmImage);
  }
}
