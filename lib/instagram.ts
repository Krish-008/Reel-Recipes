// Get caption + metadata for a public Instagram post/reel, without logging in.
// Source 1: Meta's tokenless oEmbed endpoint (official).
// Source 2: Open Graph tags on the public page (fallback).

export type PostInfo = {
  url: string;
  caption: string;
  author: string | null;
  thumbnail: string | null;
};

export function normalizeUrl(input: string): string | null {
  const m = input.trim().match(/instagram\.com\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]+)/i);
  if (!m) return null;
  const kind = m[1].toLowerCase() === "p" ? "p" : "reel";
  return `https://www.instagram.com/${kind}/${m[2]}/`;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*/g, "\n")
    .trim();
}

async function fromOembed(url: string): Promise<Partial<PostInfo>> {
  const api = `https://graph.facebook.com/v25.0/instagram_oembed?url=${encodeURIComponent(url)}`;
  const res = await fetch(api, { cache: "no-store" });
  if (!res.ok) return {};
  const j = await res.json();
  const text = j.html
    ? htmlToText(j.html)
        .replace(/View this post on Instagram/gi, "")
        .replace(/A post shared by[\s\S]*$/i, "")
        .trim()
    : "";
  return {
    caption: (j.title as string) || text,
    author: j.author_name ?? null,
    thumbnail: j.thumbnail_url ?? null,
  };
}

function meta(html: string, prop: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`,
    "i"
  );
  const m = html.match(re);
  return m ? decodeEntities(m[1]) : null;
}

async function fromOpenGraph(url: string): Promise<Partial<PostInfo>> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: { "User-Agent": "facebookexternalhit/1.1", "Accept-Language": "en-US" },
  });
  if (!res.ok) return {};
  const html = await res.text();
  const desc = meta(html, "og:description") ?? meta(html, "description") ?? "";
  // Typical shape: '123 likes, 4 comments - handle on May 1, 2026: "caption..."'
  const m = desc.match(/^[\s\S]*?:\s*"([\s\S]*)"\.?\s*$/);
  const title = meta(html, "og:title") ?? "";
  const author = title.match(/^(.+?) on Instagram/i)?.[1] ?? null;
  return {
    caption: m ? m[1] : desc,
    author,
    thumbnail: meta(html, "og:image"),
  };
}

export async function getPost(url: string): Promise<PostInfo> {
  const [a, b] = await Promise.all([
    fromOembed(url).catch(() => ({} as Partial<PostInfo>)),
    fromOpenGraph(url).catch(() => ({} as Partial<PostInfo>)),
  ]);
  const caps = [a.caption ?? "", b.caption ?? ""].sort((x, y) => y.length - x.length);
  return {
    url,
    caption: caps[0].trim(),
    author: a.author ?? b.author ?? null,
    thumbnail: a.thumbnail ?? b.thumbnail ?? null,
  };
}
