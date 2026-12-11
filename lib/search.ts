// Client-side recipe search.
// Every word in the query must appear somewhere in the recipe
// (title, summary, ingredients, steps, cuisine, region, notes, creator).
// Case/accents are ignored and simple plurals match ("chickens" -> "chicken").
import type { Recipe } from "./types";

type Searchable = { author: string | null; recipe: Recipe };

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const stem = (w: string) =>
  w.length > 4 && w.endsWith("es") ? w.slice(0, -2)
  : w.length > 3 && w.endsWith("s") ? w.slice(0, -1)
  : w;

const terms = (q: string) => norm(q).split(/\s+/).filter(Boolean).map(stem);

function fields(it: Searchable) {
  const r = it.recipe;
  return {
    title: norm(r.title),
    ingredients: norm(r.ingredients.join(" ")),
    rest: norm(
      [r.summary, r.cuisine, r.region, r.notes ?? "", it.author ?? "", ...r.steps].join(" ")
    ),
  };
}

// 0 = no match; higher = better (title hits rank above ingredient hits above the rest)
export function score(it: Searchable, query: string): number {
  const ts = terms(query);
  if (!ts.length) return 1;
  const f = fields(it);
  let s = 0;
  for (const t of ts) {
    if (f.title.includes(t)) s += 3;
    else if (f.ingredients.includes(t)) s += 2;
    else if (f.rest.includes(t)) s += 1;
    else return 0;
  }
  return s;
}

export function search<T extends Searchable>(items: T[], query: string): T[] {
  if (!terms(query).length) return items;
  return items
    .map((it) => ({ it, s: score(it, query) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.it);
}