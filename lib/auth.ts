// Server-side auth: verifies the Firebase ID token sent by the browser.
// Admins are decided ONLY by the ADMIN_EMAILS env var, never by the client.
import { NextResponse } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { getStore } from "./store";

// Google's public keys for Firebase ID tokens (cached by jose between requests)
const JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

type Decoded = { uid: string; email?: string; email_verified?: boolean };

// Firebase ID token check, per Firebase docs: RS256, issuer + audience = project id, non-empty sub.
async function verifyIdToken(token: string): Promise<Decoded> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("NEXT_PUBLIC_FIREBASE_PROJECT_ID is not set");
  const { payload } = await jwtVerify(token, JWKS, {
    algorithms: ["RS256"],
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  if (!payload.sub) throw new Error("token has no subject");
  return {
    uid: payload.sub,
    email: payload.email as string | undefined,
    email_verified: payload.email_verified as boolean | undefined,
  };
}

export type User = { uid: string; alias: string; isAdmin: boolean };

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireUser(req: Request): Promise<User> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) throw new HttpError(401, "Please sign in.");

  let decoded: Decoded;
  try {
    decoded = await verifyIdToken(token);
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