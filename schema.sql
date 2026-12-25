CREATE TABLE IF NOT EXISTS publications (
 id TEXT NOT NULL, target TEXT NOT NULL, digest TEXT NOT NULL,
 PRIMARY KEY (id, target)
);
CREATE TABLE IF NOT EXISTS revisions (
 id TEXT NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL, saved BIGINT NOT NULL,
 PRIMARY KEY (id, rev)
);
CREATE TABLE IF NOT EXISTS editions (
 id TEXT PRIMARY KEY, rev INTEGER NOT NULL, selection TEXT,
 FOREIGN KEY (id, rev) REFERENCES revisions(id, rev)
);
CREATE TABLE IF NOT EXISTS translations (
 id TEXT NOT NULL, target TEXT NOT NULL, hash TEXT NOT NULL, lang TEXT NOT NULL,
 source TEXT, due BIGINT, PRIMARY KEY (id, target)
);
CREATE TABLE IF NOT EXISTS translated_parts (
 key TEXT PRIMARY KEY, result TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback_cache (
 id TEXT NOT NULL, target TEXT NOT NULL, saved BIGINT NOT NULL, data TEXT NOT NULL,
 PRIMARY KEY (id, target)
);
