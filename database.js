import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import pg from "pg";

export function localDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  if (
    !db
      .prepare("PRAGMA table_info(editions)")
      .all()
      .some((c) => c.name === "selection")
  )
    db.exec("ALTER TABLE editions ADD COLUMN selection TEXT");
  return db;
}

export async function postgresDatabase(env) {
  if (!env.PGHOST || !env.PGUSER || !env.PGDATABASE || !env.PGPASSWORD_FILE)
    throw Error("Set PGHOST, PGUSER, PGDATABASE and PGPASSWORD_FILE");
  const pool = new pg.Pool({
    host: env.PGHOST,
    port: Number(env.PGPORT || 5432),
    user: env.PGUSER,
    database: env.PGDATABASE,
    password: readFileSync(env.PGPASSWORD_FILE, "utf8").trim(),
    application_name: "stories-editor",
    max: 5,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });
  pool.on("error", () => console.error("PostgreSQL connection interrupted"));
  try {
    for (const table of [
      "revisions",
      "editions",
      "publications",
      "translations",
      "translated_parts",
      "feedback_cache",
    ])
      await pool.query("SELECT * FROM " + table + " LIMIT 0");
  } catch (e) {
    await pool.end();
    throw e;
  }
  // Shared queries use ? only as placeholders. All values stay bound parameters.
  return {
    prepare(sql) {
      let i = 0;
      const text = sql.replaceAll("?", () => "$" + ++i);
      async function all(...params) {
        const result = await pool.query(text, params);
        // PostgreSQL bigint timestamps arrive as decimal strings.
        for (const row of result.rows)
          for (const col of ["saved", "due"])
            if (row[col] != null) row[col] = Number(row[col]);
        return result.rows;
      }
      return {
        all,
        async get(...params) {
          return (await all(...params))[0];
        },
        async run(...params) {
          return { changes: (await pool.query(text, params)).rowCount };
        },
      };
    },
    close: () => pool.end(),
  };
}
