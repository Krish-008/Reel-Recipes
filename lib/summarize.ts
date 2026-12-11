import type { Recipe } from "./types";

const PROMPT = `You extract recipes from Instagram captions.
Return ONLY a JSON object, no prose, with keys:
isRecipe (boolean), title (string), summary (1-2 sentences),
cuisine (string), region (string), servings (string|null), time (string|null),
ingredients (string[], each with amount + unit + item),
steps (string[], short imperative steps), notes (string|null).

cuisine: the broad cuisine in Title Case, usually a country or well-known tradition,
e.g. "Indian", "Italian", "Japanese", "Chinese", "Mexican", "Thai", "Korean",
"Middle Eastern", "American", "French". Use "Fusion" for clear mixes, "Other" if unknown.
region: a specific region, state or regional style within that cuisine ONLY when the dish
clearly belongs to it, e.g. Indian -> "Tamil Nadu", "Kerala", "Punjab", "Gujarat",
"Bengal", "Hyderabad", "Rajasthan"; Italian -> "Sicily", "Naples"; Chinese -> "Sichuan".
Otherwise use "General".

Use only what the caption says. Do not invent amounts. If a quantity is missing, leave it out.
Drop hashtags, sponsor lines and calls to follow/comment.
If the caption has no recipe, set isRecipe false and still fill title, summary, cuisine, region.`;

function clean(s: unknown, fallback: string): string {
  const v = String(s ?? "").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim();
  if (!v) return fallback;
  return v.replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function summarize(caption: string): Promise<Recipe> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PROMPT }] },
        contents: [{ role: "user", parts: [{ text: `Caption:\n"""\n${caption}\n"""` }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
      }),
    }
  );
  if (!res.ok) throw new Error(`LLM error ${res.status}: ${await res.text()}`);

  const j = await res.json();
  const text: string =
    j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  const r = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  return {
    isRecipe: !!r.isRecipe,
    title: r.title ?? "Untitled",
    summary: r.summary ?? "",
    cuisine: clean(r.cuisine, "Other"),
    region: clean(r.region, "General"),
    servings: r.servings ?? null,
    time: r.time ?? null,
    ingredients: Array.isArray(r.ingredients) ? r.ingredients : [],
    steps: Array.isArray(r.steps) ? r.steps : [],
    notes: r.notes ?? null,
  };
}
