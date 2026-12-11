// Storage with two backends:
//  - Local dev: JSON files in data/recipes/<Cuisine>/<Region>/<title>-<id>.json
//               and data/users.json (uid -> anonymous alias)
//  - Cloud (Vercel): Upstash Redis, used automatically when its env vars are set.
import { promises as fs } from "fs";
import path from "path";
import { Redis } from "@upstash/redis";
import { createClient } from "redis";
import { randomAlias } from "./alias";
import type { Saved } from "./types";

interface Store {
  list(): Promise<Saved[]>;
  save(item: Saved): Promise<void>;
  remove(id: string): Promise<void>;
  getAlias(uid: string): Promise<string>;
}

// ---------- local folders ----------
const DATA = path.join(process.cwd(), "data");
const ROOT = path.join(DATA, "recipes");
const USERS = path.join(DATA, "users.json");

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "recipe";

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: import("fs").Dirent[] = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (e.name.endsWith(".json")) out.push(p);
  }
  return out;
}

async function pruneEmpty(dir: string) {
  while (dir.startsWith(ROOT) && dir !== ROOT) {
    const left = await fs.readdir(dir).catch(() => ["x"]);
    if (left.length) return;
    await fs.rmdir(dir).catch(() => {});
    dir = path.dirname(dir);
  }
}

const readJson = async (f: string) => JSON.parse(await fs.readFile(f, "utf8"));

const fileStore: Store = {
  async list() {
    const items: Saved[] = await Promise.all((await walk(ROOT)).map(readJson));
    return items.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  },
  async save(item) {
    for (const f of await walk(ROOT)) {
      const old: Saved = await readJson(f);
      if (old.url === item.url && old.ownerId === item.ownerId) {
        await fs.unlink(f);
        await pruneEmpty(path.dirname(f));
      }
    }
    const dir = path.join(ROOT, item.recipe.cuisine, item.recipe.region);
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${slug(item.recipe.title)}-${item.id.slice(0, 8)}.json`);
    await fs.writeFile(file, JSON.stringify(item, null, 2));
  },
  async remove(id) {
    for (const f of await walk(ROOT)) {
      if (path.basename(f).endsWith(`-${id.slice(0, 8)}.json`)) {
        await fs.unlink(f);
        await pruneEmpty(path.dirname(f));
      }
    }
  },
  async getAlias(uid) {
    const users: Record<string, string> = await readJson(USERS).catch(() => ({}));
    if (users[uid]) return users[uid];
    const taken = new Set(Object.values(users));
    let alias = randomAlias();
    while (taken.has(alias)) alias = randomAlias();
    users[uid] = alias;
    await fs.mkdir(DATA, { recursive: true });
    await fs.writeFile(USERS, JSON.stringify(users, null, 2));
    return alias;
  },
};

// ---------- Upstash Redis ----------
function redisStore(url: string, token: string): Store {
  const redis = new Redis({ url, token });
  const KEY = "reel-recipes";
  const ALIASES = "reel-recipes:aliases"; // uid -> alias
  const NAMES = "reel-recipes:alias-names"; // set of taken aliases
  return {
    async list() {
      const all = (await redis.hgetall<Record<string, Saved>>(KEY)) ?? {};
      return Object.values(all).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    },
    async save(item) {
      const all = (await redis.hgetall<Record<string, Saved>>(KEY)) ?? {};
      const dupes = Object.values(all)
        .filter((s) => s.url === item.url && s.ownerId === item.ownerId)
        .map((s) => s.id);
      if (dupes.length) await redis.hdel(KEY, ...dupes);
      await redis.hset(KEY, { [item.id]: item });
    },
    async remove(id) {
      await redis.hdel(KEY, id);
    },
    async getAlias(uid) {
      const existing = await redis.hget<string>(ALIASES, uid);
      if (existing) return existing;
      for (;;) {
        const alias = randomAlias();
        if (await redis.sadd(NAMES, alias)) {
          await redis.hset(ALIASES, { [uid]: alias });
          return alias;
        }
      }
    },
  };
}

// ---------- Redis over TCP (REDIS_URL, e.g. Vercel's "Redis" integration) ----------
async function connectTcp(url: string) {
  const c = createClient({ url });
  c.on("error", (e) => console.error("redis", e));
  await c.connect();
  return c;
}
// one connection reused across requests in the same serverless instance
let tcpConn: ReturnType<typeof connectTcp> | null = null;
const tcpClient = (url: string) => (tcpConn ??= connectTcp(url));

function tcpRedisStore(url: string): Store {
  const KEY = "reel-recipes";
  const ALIASES = "reel-recipes:aliases";
  const NAMES = "reel-recipes:alias-names";
  const all = async () => {
    const raw = await (await tcpClient(url)).hGetAll(KEY);
    return Object.values(raw).map((v) => JSON.parse(v) as Saved);
  };
  return {
    async list() {
      return (await all()).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    },
    async save(item) {
      const c = await tcpClient(url);
      const dupes = (await all())
        .filter((s) => s.url === item.url && s.ownerId === item.ownerId)
        .map((s) => s.id);
      if (dupes.length) await c.hDel(KEY, dupes);
      await c.hSet(KEY, item.id, JSON.stringify(item));
    },
    async remove(id) {
      await (await tcpClient(url)).hDel(KEY, id);
    },
    async getAlias(uid) {
      const c = await tcpClient(url);
      const existing = await c.hGet(ALIASES, uid);
      if (existing) return existing;
      for (;;) {
        const alias = randomAlias();
        if (await c.sAdd(NAMES, alias)) {
          await c.hSet(ALIASES, uid, alias);
          return alias;
        }
      }
    },
  };
}

export function getStore(): Store {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (url && token) return redisStore(url, token);
  if (process.env.REDIS_URL) return tcpRedisStore(process.env.REDIS_URL);
  if (process.env.VERCEL) {
    throw new Error("No cloud storage configured. Connect a Redis database (Upstash or Redis) to this Vercel project and redeploy.");
  }
  return fileStore;
}
