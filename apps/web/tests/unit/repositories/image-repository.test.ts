import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { DatabaseError } from '@/src/lib/errors';
import { ImageRepository } from '@/src/repositories/image-repository';
import type { Database } from '@/src/types/database.types';

type Row = Database['public']['Tables']['lgtm_images']['Row'];

function buildRow(overrides: Partial<Row> = {}): Row {
  return {
    id: 'image-1',
    uploader_id: 'user-1',
    original_url: 'https://example.com/source.jpg',
    image_url: 'https://blob.example/x.webp',
    p_hash: '0'.repeat(1024),
    width: 800,
    height: 600,
    file_size_bytes: 12345,
    mime_type: 'image/webp',
    is_animated: false,
    status: 'active',
    deleted_at: null,
    created_at: '2026-05-04T00:00:00.000Z',
    updated_at: '2026-05-04T00:00:00.000Z',
    ...overrides,
  };
}

interface MaybeSingleResult {
  data: Row | null;
  error: { message: string } | null;
}

interface MaybeSingleStub {
  client: SupabaseClient<Database>;
  spies: {
    from: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
    eqId: ReturnType<typeof vi.fn>;
    eqStatus: ReturnType<typeof vi.fn>;
    maybeSingle: ReturnType<typeof vi.fn>;
  };
}

function createMaybeSingleStub(result: MaybeSingleResult): MaybeSingleStub {
  const maybeSingle = vi.fn().mockResolvedValue(result);
  const eqStatus = vi.fn().mockReturnValue({ maybeSingle });
  const eqId = vi.fn().mockReturnValue({ eq: eqStatus });
  const select = vi.fn().mockReturnValue({ eq: eqId });
  const from = vi.fn().mockReturnValue({ select });
  const client = { from } as unknown as SupabaseClient<Database>;
  return { client, spies: { from, select, eqId, eqStatus, maybeSingle } };
}

describe('ImageRepository.findActiveById', () => {
  it('行が存在する場合は LgtmImage を camelCase で返す', async () => {
    const stub = createMaybeSingleStub({ data: buildRow({ id: 'image-1' }), error: null });
    const repo = new ImageRepository(stub.client);

    const result = await repo.findActiveById('image-1');

    expect(stub.spies.from).toHaveBeenCalledWith('lgtm_images');
    expect(stub.spies.eqId).toHaveBeenCalledWith('id', 'image-1');
    expect(stub.spies.eqStatus).toHaveBeenCalledWith('status', 'active');
    expect(result?.id).toBe('image-1');
    expect(result?.uploaderId).toBe('user-1');
    expect(result?.imageUrl).toBe('https://blob.example/x.webp');
    expect(result?.createdAt).toEqual(new Date('2026-05-04T00:00:00.000Z'));
  });

  it('行が存在しない (= 不正 ID / status=deleted) 場合は null を返す', async () => {
    const stub = createMaybeSingleStub({ data: null, error: null });
    const repo = new ImageRepository(stub.client);

    expect(await repo.findActiveById('missing')).toBeNull();
  });

  it('error 時は DatabaseError を throw する', async () => {
    const stub = createMaybeSingleStub({ data: null, error: { message: 'oops' } });
    const repo = new ImageRepository(stub.client);

    await expect(repo.findActiveById('image-1')).rejects.toBeInstanceOf(DatabaseError);
  });
});

function createRpcStub(result: { data: unknown; error: { message: string } | null }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe('ImageRepository.findSimilarActiveId', () => {
  const pHash = '0'.repeat(1024);

  it('RPC に pHash・閾値・除外 ID を渡し、見つかった id を返す', async () => {
    const stub = createRpcStub({ data: 'image-1', error: null });
    const repo = new ImageRepository(stub.client);

    await expect(
      repo.findSimilarActiveId({ pHash, maxDistance: 10, excludeId: 'self' }),
    ).resolves.toBe('image-1');
    expect(stub.rpc).toHaveBeenCalledWith('find_similar_lgtm_image', {
      p_p_hash: pHash,
      p_max_distance: 10,
      p_exclude_id: 'self',
    });
  });

  it('該当が無ければ null を返す', async () => {
    const repo = new ImageRepository(createRpcStub({ data: null, error: null }).client);
    await expect(repo.findSimilarActiveId({ pHash, maxDistance: 10 })).resolves.toBeNull();
  });

  it('error 時は DatabaseError を throw する', async () => {
    const repo = new ImageRepository(
      createRpcStub({ data: null, error: { message: 'oops' } }).client,
    );
    await expect(repo.findSimilarActiveId({ pHash, maxDistance: 10 })).rejects.toBeInstanceOf(
      DatabaseError,
    );
  });
});

describe('ImageRepository.listRandomActive', () => {
  it('RPC に limit を渡し、返却順のまま LgtmImage に変換する', async () => {
    const stub = createRpcStub({
      data: [buildRow({ id: 'image-2' }), buildRow({ id: 'image-1' })],
      error: null,
    });
    const repo = new ImageRepository(stub.client);

    const images = await repo.listRandomActive(16);

    expect(stub.rpc).toHaveBeenCalledWith('list_random_lgtm_images', { p_limit: 16 });
    expect(images.map((i) => i.id)).toEqual(['image-2', 'image-1']);
    expect(images[0]?.createdAt).toEqual(new Date('2026-05-04T00:00:00.000Z'));
  });

  it('data が null なら空配列を返す', async () => {
    const repo = new ImageRepository(createRpcStub({ data: null, error: null }).client);
    await expect(repo.listRandomActive(16)).resolves.toEqual([]);
  });

  it('error 時は DatabaseError を throw する', async () => {
    const repo = new ImageRepository(
      createRpcStub({ data: null, error: { message: 'oops' } }).client,
    );
    await expect(repo.listRandomActive(16)).rejects.toBeInstanceOf(DatabaseError);
  });
});

interface ListResult {
  data: Row[] | null;
  error: { message: string } | null;
}

interface ListStub {
  client: SupabaseClient<Database>;
  spies: {
    from: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    order: ReturnType<typeof vi.fn>;
    limit: ReturnType<typeof vi.fn>;
    or: ReturnType<typeof vi.fn>;
  };
}

function createListStub(result: ListResult): ListStub {
  // select → eq → order → order → limit (→ or) と繋いだ後に await するため、
  // 自身を返し続けつつ Promise としても解決できる chainable なスタブにする。
  const spies = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    or: vi.fn(),
  };
  const builder: Record<string, unknown> = {
    then: (
      onfulfilled?: (value: ListResult) => unknown,
      onrejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(onfulfilled, onrejected),
  };
  for (const [name, spy] of Object.entries(spies)) {
    builder[name] = (...args: unknown[]) => {
      spy(...args);
      return builder;
    };
  }
  const from = vi.fn().mockReturnValue(builder);
  const client = { from } as unknown as SupabaseClient<Database>;
  return { client, spies: { from, ...spies } };
}

interface ActiveIdsPage {
  data: { id: string }[] | null;
  error: { message: string } | null;
}

/** await されるたびに次のページを返す chainable なスタブ */
function createActiveIdsStub(pages: ActiveIdsPage[]) {
  const spies = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(), gt: vi.fn() };
  const remaining = [...pages];
  const builder: Record<string, unknown> = {
    then: (onfulfilled?: (value: ActiveIdsPage) => unknown) =>
      Promise.resolve(remaining.shift() ?? { data: [], error: null }).then(onfulfilled),
  };
  for (const [name, spy] of Object.entries(spies)) {
    builder[name] = (...args: unknown[]) => {
      spy(...args);
      return builder;
    };
  }
  const from = vi.fn().mockReturnValue(builder);
  return { client: { from } as unknown as SupabaseClient<Database>, spies: { from, ...spies } };
}

describe('ImageRepository.listActiveIds', () => {
  // 応答は max_rows で切り詰められ得るので、件数に関わらず空ページまで読む (Issue #379)
  it('空ページになるまで id の keyset で読み進め、全件を返す', async () => {
    const stub = createActiveIdsStub([
      { data: [{ id: 'a' }, { id: 'b' }], error: null },
      { data: [{ id: 'c' }], error: null },
      { data: [], error: null },
    ]);
    const repo = new ImageRepository(stub.client);

    await expect(repo.listActiveIds()).resolves.toEqual(['a', 'b', 'c']);

    expect(stub.spies.from).toHaveBeenCalledTimes(3);
    expect(stub.spies.eq).toHaveBeenCalledWith('status', 'active');
    expect(stub.spies.order).toHaveBeenCalledWith('id', { ascending: true });
    expect(stub.spies.gt.mock.calls).toEqual([
      ['id', 'b'],
      ['id', 'c'],
    ]);
  });

  it.each([[[]], [null]])('data が %j なら空配列を返す', async (data) => {
    const repo = new ImageRepository(createActiveIdsStub([{ data, error: null }]).client);
    await expect(repo.listActiveIds()).resolves.toEqual([]);
  });

  it('途中のページで error になったら DatabaseError を throw する', async () => {
    const stub = createActiveIdsStub([
      { data: [{ id: 'a' }], error: null },
      { data: null, error: { message: 'oops' } },
    ]);
    const repo = new ImageRepository(stub.client);
    await expect(repo.listActiveIds()).rejects.toBeInstanceOf(DatabaseError);
  });
});
describe('ImageRepository.list', () => {
  it('cursor 無し: status=active を created_at desc, id desc で limit 件取得する', async () => {
    const stub = createListStub({ data: [buildRow({ id: 'image-1' })], error: null });
    const repo = new ImageRepository(stub.client);
    const results = await repo.list({ limit: 20 });

    expect(stub.spies.from).toHaveBeenCalledWith('lgtm_images');
    expect(stub.spies.select).toHaveBeenCalledWith('*');
    expect(stub.spies.eq).toHaveBeenCalledWith('status', 'active');
    expect(stub.spies.order).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(stub.spies.order).toHaveBeenCalledWith('id', { ascending: false });
    expect(stub.spies.limit).toHaveBeenCalledWith(20);
    expect(stub.spies.or).not.toHaveBeenCalled();
    expect(results).toHaveLength(1);
    expect(results[0]?.id).toBe('image-1');
    expect(results[0]?.createdAt).toEqual(new Date('2026-05-04T00:00:00.000Z'));
  });

  it('cursor 有り: 複合 keyset の or フィルタが呼ばれる', async () => {
    const cursor = {
      createdAt: '2026-05-04T00:00:00.000Z',
      id: '00000000-0000-4000-8000-000000000099',
    };
    const stub = createListStub({ data: [], error: null });
    const repo = new ImageRepository(stub.client);
    await repo.list({ limit: 5, cursor });
    expect(stub.spies.or).toHaveBeenCalledWith(
      `created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`,
    );
    expect(stub.spies.limit).toHaveBeenCalledWith(5);
  });

  it('同一 created_at の行がページ境界をまたいでも id で tie-break できるフィルタを組む', async () => {
    const sameTs = '2026-05-04T12:00:00.000Z';
    const cursor = {
      createdAt: sameTs,
      id: '00000000-0000-4000-8000-000000000002',
    };
    const stub = createListStub({
      data: [buildRow({ id: '00000000-0000-4000-8000-000000000001', created_at: sameTs })],
      error: null,
    });
    const results = await new ImageRepository(stub.client).list({ limit: 1, cursor });

    expect(stub.spies.or).toHaveBeenCalledWith(
      `created_at.lt."${sameTs}",and(created_at.eq."${sameTs}",id.lt.${cursor.id})`,
    );
    expect(results[0]?.id).toBe('00000000-0000-4000-8000-000000000001');
  });

  it('行が空のときは空配列を返す', async () => {
    const stub = createListStub({ data: [], error: null });
    const repo = new ImageRepository(stub.client);
    expect(await repo.list({ limit: 20 })).toEqual([]);
  });

  it('error 時は DatabaseError を throw する', async () => {
    const stub = createListStub({ data: null, error: { message: 'oops' } });
    const repo = new ImageRepository(stub.client);
    await expect(repo.list({ limit: 20 })).rejects.toBeInstanceOf(DatabaseError);
  });
});
