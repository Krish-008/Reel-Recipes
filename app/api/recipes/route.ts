import { NextResponse } from "next/server";
import { fail, HttpError, requireUser } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

// GET /api/recipes          -> my recipes
// GET /api/recipes?all=1    -> everyone's (admin only)
export async function GET(req: Request) {
  try {
    const u = await requireUser(req);
    const all = new URL(req.url).searchParams.get("all") === "1";
    if (all && !u.isAdmin) throw new HttpError(403, "Admins only.");
    const items = (await getStore().list()).filter((s) => all || s.ownerId === u.uid);
    // never send owner uids to the browser
    return NextResponse.json({ items: items.map(({ ownerId: _o, ...rest }) => rest) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requireUser(req);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) throw new HttpError(400, "missing id");
    const store = getStore();
    const item = (await store.list()).find((s) => s.id === id);
    if (!item) throw new HttpError(404, "Not found.");
    if (item.ownerId !== u.uid && !u.isAdmin) throw new HttpError(403, "Not your recipe.");
    await store.remove(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}