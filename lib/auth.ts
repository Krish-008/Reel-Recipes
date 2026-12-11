// Server-side auth: verifies the Firebase ID token sent by the browser.
// Admins are decided ONLY by the ADMIN_EMAILS env var, never by the client.
import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getStore } from "./store";

export type User = { uid: string; alias: string; isAdmin: boolean };

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function adminApp() {
  // Verifying ID tokens only needs the project id; no service-account key required.
  return getApps()[0] ?? initializeApp({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID });
}

export async function requireUser(req: Request): Promise<User> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) throw new HttpError(401, "Please sign in.");

  let decoded;
  try {
    decoded = await getAuth(adminApp()).verifyIdToken(token);
  } catch {
    throw new HttpError(401, "Session expired. Sign in again.");
  }

  const admins = (process.env.ADMIN_EMAILS ?? "")
    .toLowerCase()
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const isAdmin =
    !!decoded.email && decoded.email_verified === true && admins.includes(decoded.email.toLowerCase());

  const alias = await getStore().getAlias(decoded.uid);
  return { uid: decoded.uid, alias, isAdmin };
}

export function fail(e: unknown) {
  const status = e instanceof HttpError ? e.status : 500;
  return NextResponse.json({ error: (e as Error).message }, { status });
}