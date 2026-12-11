import { NextResponse } from "next/server";
import { getPost, normalizeUrl } from "@/lib/instagram";
import { summarize } from "@/lib/summarize";
import { getStore } from "@/lib/store";
import { fail, HttpError, requireUser } from "@/lib/auth";
import type { Saved } from "@/lib/types";

export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const { url: raw, caption: manual } = await req.json();
    const url = normalizeUrl(String(raw ?? ""));
    if (!url) throw new HttpError(400, "Not an Instagram post/reel link");

    const post = manual
      ? { url, caption: String(manual), author: null, thumbnail: null }
      : await getPost(url);

    if (post.caption.length < 30) {
      return NextResponse.json({ needsCaption: true, url });
    }

    const recipe = await summarize(post.caption);
    const item: Saved = {
      id: crypto.randomUUID(),
      ownerId: u.uid,
      ownerAlias: u.alias,
      url: post.url,
      author: post.author,
      thumbnail: post.thumbnail,
      caption: post.caption,
      savedAt: new Date().toISOString(),
      recipe,
    };
    await getStore().save(item);
    const { ownerId: _o, ...safe } = item;
    return NextResponse.json({ item: safe });
  } catch (e) {
    return fail(e);
  }
}