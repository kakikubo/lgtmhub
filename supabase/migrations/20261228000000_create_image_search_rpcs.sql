-- Issue #379: PostgREST の max_rows (1000) で全件取得が黙って切り詰められる問題への対応。
-- アプリで全件を受け取って計算していた重複判定とランダム抽出を DB 側で完結させる。
--
-- どちらも SECURITY INVOKER (既定) のまま、呼び出し元の RLS に従って lgtm_images を読む。

-- 指定した pHash とのハミング距離が p_max_distance 以下の公開画像のうち、最も近い 1 件の id を返す。
-- 該当が無ければ null。p_exclude_id は再生成時に自分自身を除外するために使う。
-- 長さの違うビット列同士の `#` はエラーになるため、CASE で先に長さを確認する
-- (WHERE の AND は評価順が保証されない)。
create or replace function public.find_similar_lgtm_image(
  p_p_hash text,
  p_max_distance integer,
  p_exclude_id uuid default null
)
returns uuid
language sql
stable
set search_path = public
as $$
  select candidate.id
  from (
    select
      image.id,
      image.created_at,
      case
        when length(image.p_hash) = length(p_p_hash)
          then bit_count(image.p_hash::varbit # p_p_hash::varbit)
      end as distance
    from public.lgtm_images as image
    where image.status = 'active'
      and (p_exclude_id is null or image.id <> p_exclude_id)
  ) as candidate
  where candidate.distance <= p_max_distance
  order by candidate.distance, candidate.created_at, candidate.id
  limit 1;
$$;

-- 登録 / 再生成 (いずれもログイン必須) からだけ呼ぶ。
revoke all on function public.find_similar_lgtm_image(text, integer, uuid) from public, anon;
grant execute on function public.find_similar_lgtm_image(text, integer, uuid)
  to authenticated, service_role;

-- 公開画像全体からランダムに最大 p_limit 件を返す。行の並びもランダム。
-- 並べ替えの対象を id だけにして、p_hash などを含む行全体のソートを避ける。
create or replace function public.list_random_lgtm_images(p_limit integer)
returns setof public.lgtm_images
language sql
volatile
set search_path = public
as $$
  select image.*
  from (
    select id
    from public.lgtm_images
    where status = 'active'
    order by random()
    limit least(greatest(p_limit, 0), 50)
  ) as sampled
  join public.lgtm_images as image on image.id = sampled.id
  order by random();
$$;

-- ランダム表示はログイン不要。
revoke all on function public.list_random_lgtm_images(integer) from public;
grant execute on function public.list_random_lgtm_images(integer)
  to anon, authenticated, service_role;
