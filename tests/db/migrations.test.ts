// @vitest-environment node
/**
 * Applies the real migrations to an in-process Postgres (PGlite) with a minimal
 * stand-in for Supabase's auth and storage schemas, then checks RLS isolation,
 * constraints and triggers as the `authenticated` role.
 *
 * This validates our SQL. It does not replace testing against a real Supabase
 * project (see DATABASE_SETUP.md, "Verifying the setup").
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations')
const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema storage to authenticated;
grant all on storage.objects to authenticated;
grant select on storage.buckets to authenticated;

create schema if not exists extensions;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
`

let db: PGlite

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(user ? `set role authenticated; set request.jwt.claim.sub = '${user}';` : `set role anon; set request.jwt.claim.sub = '';`)
  try {
    return await fn()
  } finally {
    await db.exec('reset role; reset request.jwt.claim.sub;')
  }
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE_STUB)
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  }
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ALICE}', 'alice@example.test', '{"display_name":"Alice"}'),
      ('${BOB}', 'bob@example.test', '{}');
  `)
}, 60_000)

afterAll(async () => {
  await db?.close()
})

describe('migrations', () => {
  it('creates a profile for each new auth user', async () => {
    const { rows } = await db.query<{ id: string; display_name: string | null; theme: string }>('select id, display_name, theme from public.profiles order by id')
    expect(rows).toEqual([
      { id: ALICE, display_name: 'Alice', theme: 'dark' },
      { id: BOB, display_name: null, theme: 'dark' },
    ])
  })

  it('creates four private buckets', async () => {
    const { rows } = await db.query<{ id: string; public: boolean }>('select id, public from storage.buckets order by id')
    expect(rows.map((r) => r.id)).toEqual(['backups', 'imports', 'strategy-images', 'trade-screenshots'])
    expect(rows.every((r) => r.public === false)).toBe(true)
  })

  it('enables RLS on every public table', async () => {
    const { rows } = await db.query<{ relname: string }>(
      `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    )
    expect(rows).toEqual([])
  })
})

describe('row level security', () => {
  let aliceTrade: string

  beforeAll(async () => {
    aliceTrade = await as(ALICE, async () => {
      const r = await db.query<{ id: string }>(
        `insert into public.trades (trade_date, pair, direction, outcome, pnl, result_r) values ('2026-11-24', 'EURUSD', 'buy', 'win', 120.5, 1.2) returning id`,
      )
      return r.rows[0].id
    })
  })

  it('defaults user_id to the caller', async () => {
    const { rows } = await db.query<{ user_id: string }>('select user_id from public.trades where id = $1', [aliceTrade])
    expect(rows[0].user_id).toBe(ALICE)
  })

  it('hides other users’ trades, profiles and daily summaries', async () => {
    await as(BOB, async () => {
      expect((await db.query('select * from public.trades')).rows).toHaveLength(0)
      expect((await db.query('select * from public.daily_trade_summary')).rows).toHaveLength(0)
      const profiles = await db.query<{ id: string }>('select id from public.profiles')
      expect(profiles.rows.map((r) => r.id)).toEqual([BOB])
    })
    await as(ALICE, async () => {
      expect((await db.query('select * from public.trades')).rows).toHaveLength(1)
      const s = await db.query<{ net_pnl: string; wins: number }>('select net_pnl, wins from public.daily_trade_summary')
      expect(Number(s.rows[0].net_pnl)).toBe(120.5)
    })
  })

  it('blocks inserting rows owned by someone else', async () => {
    await as(BOB, async () => {
      await expect(db.query(`insert into public.trades (user_id, trade_date, pair, direction) values ('${ALICE}', '2026-11-24', 'GBPUSD', 'sell')`)).rejects.toThrow(/row-level security/)
    })
  })

  it('makes other users’ rows unchangeable and undeletable', async () => {
    await as(BOB, async () => {
      const u = await db.query(`update public.trades set pnl = 0 where id = $1`, [aliceTrade])
      expect(u.affectedRows).toBe(0)
      const d = await db.query(`delete from public.trades where id = $1`, [aliceTrade])
      expect(d.affectedRows).toBe(0)
    })
    const { rows } = await db.query<{ pnl: string }>('select pnl from public.trades where id = $1', [aliceTrade])
    expect(Number(rows[0].pnl)).toBe(120.5)
  })

  it('prevents attaching a note to another user’s trade', async () => {
    await as(BOB, async () => {
      await expect(db.query(`insert into public.trade_notes (trade_id, body) values ($1, 'sneaky')`, [aliceTrade])).rejects.toThrow()
    })
  })

  it('gives anonymous callers no access', async () => {
    await as(null, async () => {
      await expect(db.query('select * from public.trades')).rejects.toThrow(/permission denied/)
    })
  })

  it('restricts storage objects to the owner folder', async () => {
    await as(ALICE, async () => {
      await db.query(`insert into storage.objects (bucket_id, name) values ('trade-screenshots', '${ALICE}/t1/a.webp')`)
      await expect(db.query(`insert into storage.objects (bucket_id, name) values ('trade-screenshots', '${BOB}/t1/a.webp')`)).rejects.toThrow(/row-level security/)
    })
    await as(BOB, async () => {
      expect((await db.query(`select * from storage.objects`)).rows).toHaveLength(0)
    })
  })
})

describe('constraints', () => {
  const insert = (sql: string) => as(ALICE, () => db.query(sql))

  it('rejects malformed currency pairs and directions', async () => {
    await expect(insert(`insert into public.trades (trade_date, pair, direction) values ('2026-11-24', 'eur/usd', 'buy')`)).rejects.toThrow()
    await expect(insert(`insert into public.trades (trade_date, pair, direction) values ('2026-11-24', 'EURUSD', 'long')`)).rejects.toThrow()
  })

  it('rejects a winning trade with negative P/L', async () => {
    await expect(insert(`insert into public.trades (trade_date, pair, direction, outcome, pnl) values ('2026-11-24', 'EURUSD', 'buy', 'win', -5)`)).rejects.toThrow()
  })

  it('prevents duplicate inserts that reuse a client_ref', async () => {
    const ref = '33333333-3333-4333-8333-333333333333'
    await insert(`insert into public.trades (client_ref, trade_date, pair, direction) values ('${ref}', '2026-11-25', 'USDJPY', 'sell')`)
    await expect(insert(`insert into public.trades (client_ref, trade_date, pair, direction) values ('${ref}', '2026-11-25', 'USDJPY', 'sell')`)).rejects.toThrow(/duplicate key/)
  })

  it('requires weekly plans to start on a Monday and keeps one per week', async () => {
    await expect(insert(`insert into public.weekly_plans (week_start) values ('2026-11-26')`)).rejects.toThrow()
    await insert(`insert into public.weekly_plans (week_start, target_r) values ('2026-11-23', 5)`)
    await expect(insert(`insert into public.weekly_plans (week_start) values ('2026-11-23')`)).rejects.toThrow(/duplicate key/)
  })

  it('requires screenshot paths inside the owner folder', async () => {
    const trade = await as(ALICE, async () => (await db.query<{ id: string }>(`select id from public.trades limit 1`)).rows[0].id)
    await expect(
      insert(`insert into public.trade_images (trade_id, storage_path, mime_type, size_bytes) values ('${trade}', '${BOB}/x.png', 'image/png', 100)`),
    ).rejects.toThrow()
    await insert(`insert into public.trade_images (trade_id, storage_path, mime_type, size_bytes) values ('${trade}', '${ALICE}/${trade}/x.png', 'image/png', 100)`)
  })

  it('maintains updated_at on update', async () => {
    await as(ALICE, async () => {
      const before = (await db.query<{ updated_at: Date }>(`select updated_at from public.profiles where id = '${ALICE}'`)).rows[0].updated_at
      await db.exec(`select pg_sleep(0.01)`)
      await db.query(`update public.profiles set theme = 'light' where id = '${ALICE}'`)
      const after = (await db.query<{ updated_at: Date }>(`select updated_at from public.profiles where id = '${ALICE}'`)).rows[0].updated_at
      expect(after.getTime()).toBeGreaterThan(before.getTime())
    })
  })
})

describe('MetaTrader 5', () => {
  const upsert = `insert into public.trades (trade_date, pair, direction, outcome, pnl, external_source, external_account, external_id)
    values ('2026-11-20', 'EURUSD', 'buy', $1, $2, 'mt5', '51234567', '700001')
    on conflict (user_id, external_source, external_account, external_id) do update set outcome = excluded.outcome, pnl = excluded.pnl`

  it('stores one trade per MT5 position and updates it on re-import', async () => {
    await as(ALICE, async () => {
      await db.query(upsert, ['open', null])
      await db.query(`update public.trades set analysis = 'my notes' where external_id = '700001'`)
      await db.query(upsert, ['win', 50])
    })
    const { rows } = await db.query<{ outcome: string; pnl: string; analysis: string }>(`select outcome, pnl, analysis from public.trades where external_id = '700001'`)
    expect(rows).toEqual([{ outcome: 'win', pnl: '50.00', analysis: 'my notes' }])
    // The same position id in another user's account is a separate trade.
    await as(BOB, () => db.query(upsert, ['win', 10]))
    expect((await db.query(`select 1 from public.trades where external_id = '700001'`)).rows).toHaveLength(2)
  })

  it('requires all three MT5 identifiers together', async () => {
    await expect(
      as(ALICE, () => db.query(`insert into public.trades (trade_date, pair, direction, external_source) values ('2026-11-20', 'EURUSD', 'buy', 'mt5')`)),
    ).rejects.toThrow(/trades_external_all_or_none/)
  })

  it('lets owners rename or revoke a connection but not change its key or status', async () => {
    const id = await as(ALICE, async () => {
      const r = await db.query<{ id: string }>(`insert into public.mt5_connections (label, key_hash, key_hint) values ('Live', repeat('a', 64), 'abcd') returning id`)
      return r.rows[0].id
    })
    await as(ALICE, () => db.query(`update public.mt5_connections set label = 'Renamed', revoked_at = now() where id = $1`, [id]))
    await expect(as(ALICE, () => db.query(`update public.mt5_connections set key_hash = repeat('b', 64) where id = $1`, [id]))).rejects.toThrow(/permission denied/)
    await expect(as(ALICE, () => db.query(`update public.mt5_connections set total_synced = 999 where id = $1`, [id]))).rejects.toThrow(/permission denied/)
    expect((await as(BOB, () => db.query(`select 1 from public.mt5_connections`))).rows).toEqual([])
  })
})
