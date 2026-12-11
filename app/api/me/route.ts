import { NextResponse } from "next/server";
import { fail, requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requireUser(req);
    return NextResponse.json({ alias: u.alias, isAdmin: u.isAdmin });
  } catch (e) {
    return fail(e);
  }
}