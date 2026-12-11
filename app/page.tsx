"use client";

import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { clientAuth, googleProvider } from "@/lib/firebase-client";
import type { Me, Saved } from "@/lib/types";
import { search } from "@/lib/search";
type Item = Omit<Saved, "ownerId">;
type Sel = { cuisine: string | null; region: string | null };

const PETALS = Array.from({ length: 14 });

// fetch with the Firebase ID token attached
async function api(path: string, init: RequestInit = {}) {
  const token = await clientAuth().currentUser?.getIdToken();
  const res = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token ?? ""}` },
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: `Server error ${res.status}. Check the terminal running npm run dev.` };
  }
}

function Petals() {
  return (
    <div className="petals" aria-hidden>
      {PETALS.map((_, i) => <span key={i} />)}
    </div>
  );
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const [items, setItems] = useState<Item[]>([]);
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [needsCaption, setNeedsCaption] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel>({ cuisine: null, region: null });
  const [openCuisines, setOpenCuisines] = useState<Set<string>>(new Set());
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  

  useEffect(() => {
    const shared = new URLSearchParams(location.search).get("url");
    if (shared) setUrl(shared);
    try {
      return onAuthStateChanged(clientAuth(), async (u) => {
        setUser(u);
        try {
          const m = u ? await api("/api/me") : null;
          if (m?.error) setError(m.error);
          setMe(m);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setAuthReady(true);
        }
      });
    } catch (e) {
      setError(`Firebase setup error: ${(e as Error).message}`);
      setAuthReady(true);
    }
  }, []);

  async function refresh(all = showAll) {
    const j = await api(`/api/recipes${all ? "?all=1" : ""}`);
    if (j.error) setError(j.error);
    else setItems(j.items);
  }

  useEffect(() => {
    if (me && !("error" in me)) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, showAll]);

  const tree = useMemo(() => {
    const t = new Map<string, Map<string, number>>();
    for (const it of items) {
      const { cuisine, region } = it.recipe;
      if (!t.has(cuisine)) t.set(cuisine, new Map());
      const r = t.get(cuisine)!;
      r.set(region, (r.get(region) ?? 0) + 1);
    }
    return [...t.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const inFolder = items.filter(
    (it) =>
      (!sel.cuisine || it.recipe.cuisine === sel.cuisine) &&
      (!sel.region || it.recipe.region === sel.region)
  );
  const searching = query.trim().length > 0;
  const shown = search(inFolder, query);

  async function login() {
    if (signingIn) return;
    setSigningIn(true);
    setError(null);
    try {
      await signInWithPopup(clientAuth(), googleProvider());
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        // user closed the popup or clicked twice: not an error
      } else if (code === "auth/popup-blocked") {
        setError("Your browser blocked the sign-in popup. Allow popups for localhost and try again.");
      } else {
        setError((e as Error).message);
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function logout() {
    await signOut(clientAuth());
    setItems([]);
    setShowAll(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const j = await api("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, caption: needsCaption ? caption : undefined }),
      });
      if (j.error) throw new Error(j.error);
      if (j.needsCaption) {
        setNeedsCaption(true);
        setError("Couldn't read the caption. Paste it below and press Save again.");
        return;
      }
      const it: Item = j.item;
      await refresh();
      setSel({ cuisine: it.recipe.cuisine, region: it.recipe.region });
      setOpenCuisines((s) => new Set(s).add(it.recipe.cuisine));
      setOpenCard(it.id);
      setUrl("");
      setCaption("");
      setNeedsCaption(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (confirmDel !== id) return setConfirmDel(id);
    const j = await api(`/api/recipes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (j.error) setError(j.error);
    setConfirmDel(null);
    await refresh();
  }

  function toggleCuisine(c: string) {
    setOpenCuisines((s) => {
      const n = new Set(s);
      n.has(c) ? n.delete(c) : n.add(c);
      return n;
    });
    setSel({ cuisine: c, region: null });
  }

  // ---------- screens ----------
  if (!authReady) {
    return (
      <>
        <Petals />
        <main><div className="panel login">Loading...</div></main>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <Petals />
        <main>
          <header className="hero">
            <div className="bubble">Irasshaimase!</div>
            <h1>Reel <span>Recipes</span></h1>
          </header>
          <div className="panel login">
            <h2>Sign in to start saving</h2>
            <p>
              You&apos;ll get a random anonymous name like <b>Spicy-Dosa-4821</b>. Your real
              name, email and photo are never shown in the app.
            </p>
            <button className="btn" onClick={login} disabled={signingIn}>
              {signingIn ? "Opening Google..." : "Continue with Google"}
            </button>
            {error && <p className="err">{error}</p>}
          </div>
        </main>
      </>
    );
  }

  const folderTitle = sel.cuisine
    ? sel.region
      ? `${sel.cuisine} / ${sel.region}`
      : sel.cuisine
    : showAll
    ? "Everyone's recipes"
    : "All my recipes";

  return (
    <>
      <Petals />
      <main>
        <div className="topbar">
          <span className="userchip">
            🍙 {me && "alias" in me ? me.alias : "..."}
            {me?.isAdmin && <span className="crown">👑 Admin</span>}
          </span>
          {me?.isAdmin && (
            <label className="toggle">
              <input
                type="checkbox"
                checked={showAll}
                onChange={(e) => {
                  setShowAll(e.target.checked);
                  setSel({ cuisine: null, region: null });
                }}
              />
              Everyone&apos;s recipes
            </label>
          )}
          <button className="btn small ghost" onClick={logout}>Sign out</button>
        </div>

        <header className="hero">
          <div className="bubble">Itadakimasu!</div>
          <h1>Reel <span>Recipes</span></h1>
          <p>Paste an Instagram reel. Get the recipe. Sorted by cuisine and region.</p>
        </header>

        <form className="panel saver" onSubmit={save}>
          <input
            placeholder="https://www.instagram.com/reel/..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />
          <button className="btn" disabled={busy}>{busy ? "Cooking..." : "Save"}</button>
          {needsCaption && (
            <textarea
              placeholder="Paste the caption from Instagram here"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
          )}
          {error && <p className="err">{error}</p>}
        </form>

        <div className="layout">
          <aside className="panel folders">
            <h2>Folders</h2>
            <button
              className={`folder ${!sel.cuisine ? "active" : ""}`}
              onClick={() => setSel({ cuisine: null, region: null })}
            >
              <span>📚 All</span>
              <em>{items.length}</em>
            </button>
            {tree.map(([cuisine, regions]) => {
              const total = [...regions.values()].reduce((a, b) => a + b, 0);
              const open = openCuisines.has(cuisine);
              return (
                <div key={cuisine}>
                  <button
                    className={`folder ${sel.cuisine === cuisine && !sel.region ? "active" : ""}`}
                    onClick={() => toggleCuisine(cuisine)}
                  >
                    <span>{open ? "📂" : "📁"} {cuisine}</span>
                    <em>{total}</em>
                  </button>
                  {open &&
                    [...regions.entries()]
                      .sort((a, b) => a[0].localeCompare(b[0]))
                      .map(([region, n]) => (
                        <button
                          key={region}
                          className={`folder sub ${
                            sel.cuisine === cuisine && sel.region === region ? "active" : ""
                          }`}
                          onClick={() => setSel({ cuisine, region })}
                        >
                          <span>🍥 {region}</span>
                          <em>{n}</em>
                        </button>
                      ))}
                </div>
              );
            })}
          </aside>

                    <section className="cards">
            <div className="panel search">
              <span aria-hidden>🔍</span>
              <input
                type="search"
                placeholder="Search recipes: chicken, paneer, Kerala..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {searching && (
                <button className="btn small ghost" onClick={() => setQuery("")}>Clear</button>
              )}
            </div>
            <h2 className="crumb">
              {folderTitle}
              {searching && ` · "${query.trim()}" · ${shown.length} found`}
            </h2>
            {shown.length === 0 && (
              <div className="panel empty">
                {searching
                  ? `No recipes match "${query.trim()}".`
                  : "Nothing here yet. Save your first reel above!"}
              </div>
            )}
            {shown.map((it) => {
              const r = it.recipe;
              const open = openCard === it.id;
              return (
                <article key={it.id} className="panel card">
                  <div className="row" onClick={() => setOpenCard(open ? null : it.id)}>
                    {it.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.thumbnail} alt="" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="noimg">🍜</div>
                    )}
                    <div className="info">
                      <div className="chips">
                        <span className="chip c1">{r.cuisine}</span>
                        <span className="chip c2">{r.region}</span>
                        {r.time && <span className="chip c3">⏱ {r.time}</span>}
                        {r.servings && <span className="chip c3">🍽 {r.servings}</span>}
                      </div>
                      <h3>{r.title}</h3>
                      {it.author && <p className="by">@{it.author.replace(/^@/, "")}</p>}
                      <p>{r.summary}</p>
                      {showAll && <p className="muted">saved by {it.ownerAlias}</p>}
                    </div>
                  </div>

                  {open && (
                    <div className="detail">
                      {!r.isRecipe && (
                        <p className="muted">No recipe in the caption. It may only be in the video.</p>
                      )}
                      {r.ingredients.length > 0 && (
                        <>
                          <h4>Ingredients</h4>
                          <ul>{r.ingredients.map((x, i) => <li key={i}>{x}</li>)}</ul>
                        </>
                      )}
                      {r.steps.length > 0 && (
                        <>
                          <h4>Steps</h4>
                          <ol>{r.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
                        </>
                      )}
                      {r.notes && <p className="muted">Note: {r.notes}</p>}
                    </div>
                  )}

                  <div className="actions">
                    <a className="btn small" href={it.url} target="_blank" rel="noreferrer">
                      ▶ Watch on Instagram
                    </a>
                    <button className="btn small ghost" onClick={() => setOpenCard(open ? null : it.id)}>
                      {open ? "Hide recipe" : "Show recipe"}
                    </button>
                    <button className="btn small danger" onClick={() => remove(it.id)}>
                      {confirmDel === it.id ? "Sure?" : "Delete"}
                    </button>
                    <span className="link">{it.url}</span>
                  </div>
                </article>
              );
            })}
          </section>
        </div>
      </main>
    </>
  );
}
