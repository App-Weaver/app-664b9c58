import type { NeonQueryFunction } from "@neondatabase/serverless";
import { getSql } from "@/lib/db";

type Sql = NeonQueryFunction<false, false>;

/** App-owned migrations, applied in order on first use. Append only; never edit one that has shipped. */
const MIGRATIONS: string[][] = [
  [
    `CREATE TABLE players (
      id text PRIMARY KEY,
      name text,
      prefs jsonb,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE runs (
      id uuid PRIMARY KEY,
      kind text NOT NULL CHECK (kind IN ('ranked', 'daily')),
      date_key text,
      player_id text NOT NULL,
      rules jsonb NOT NULL,
      shoe jsonb NOT NULL,
      salt text NOT NULL,
      commitment text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      submitted_at timestamptz,
      hands int,
      net numeric(12,2),
      ev_accuracy numeric(6,3),
      decisions int,
      correct int,
      avg_ms int,
      checks int,
      checks_correct int
    )`,
    `CREATE UNIQUE INDEX runs_daily_once ON runs (date_key, player_id) WHERE kind = 'daily'`,
    `CREATE INDEX runs_board ON runs (kind, submitted_at) WHERE submitted_at IS NOT NULL`,
    `CREATE TABLE daily_shoes (
      date_key text PRIMARY KEY,
      shoe jsonb NOT NULL,
      salt text NOT NULL,
      commitment text NOT NULL
    )`,
    `CREATE TABLE shoe_results (
      id text NOT NULL,
      user_id text NOT NULL,
      finished_at timestamptz NOT NULL,
      result jsonb NOT NULL,
      PRIMARY KEY (user_id, id)
    )`,
    `CREATE INDEX shoe_results_recent ON shoe_results (user_id, finished_at DESC)`,
    `CREATE TABLE rooms (
      code text PRIMARY KEY,
      version int NOT NULL DEFAULT 1,
      state jsonb NOT NULL,
      wake_at bigint,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE room_presence (
      code text NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
      player_id text NOT NULL,
      seen_at bigint NOT NULL,
      PRIMARY KEY (code, player_id)
    )`,
  ],
];

let ready: Promise<void> | null = null;

async function migrate(sql: Sql) {
  const [{ exists }] = (await sql`SELECT to_regclass('public.app_migrations') IS NOT NULL AS exists`) as { exists: boolean }[];
  const done = exists
    ? ((await sql`SELECT COALESCE(MAX(version), 0)::int AS v FROM app_migrations`) as { v: number }[])[0].v
    : 0;
  for (let v = done; v < MIGRATIONS.length; v++) {
    try {
      await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(664958)`,
        sql`CREATE TABLE IF NOT EXISTS app_migrations (version int PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
        // Fails on the primary key when another instance got here first, rolling this attempt back.
        sql`INSERT INTO app_migrations (version) VALUES (${v + 1})`,
        ...MIGRATIONS[v].map((statement) => sql.query(statement)),
      ]);
    } catch (error) {
      const [row] = await sql`SELECT 1 AS ok FROM app_migrations WHERE version = ${v + 1}`.catch(() => []);
      if (!row) throw error;
    }
  }
}

/** The database with app tables in place, or null when DATABASE_URL is unset. */
export async function getDb(): Promise<Sql | null> {
  const sql = getSql();
  if (!sql) return null;
  ready ??= migrate(sql).catch((error) => {
    ready = null;
    throw error;
  });
  await ready;
  return sql;
}
