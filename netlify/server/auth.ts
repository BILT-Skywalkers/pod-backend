/**
 * Sign in with Bilt: OAuth (PKCE + state) against Bilt's hackathon client, then one read of the lease over the
 * Member MCP. Pod keeps no Bilt tokens: it reads the building once, stores the member, and forgets the token.
 * Both cookies are signed, so this works across server instances with no session table.
 */
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Context, Hono } from "hono";
import { z } from "zod";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { NoHomeError, type Adapters } from "../../packages/adapters/src/index.ts";
import { DEMO_USER_ID, type Member } from "../../packages/core/src/index.ts";

const SESSION = "pod_session";
const FLOW = "pod_bilt_flow";
/** Browser-session cookie: closing the browser locks Pod again. Also expires after UNLOCK_HOURS. */
const UNLOCK = "pod_unlock";
const UNLOCK_HOURS = 12;
const MAX_FAILS = 5;
const SESSION_DAYS = 5; // Bilt's refresh limit; past it the member signs in again anyway
const ALL_SLOTS: Member["accepted_slots"] = ["morning", "midday", "evening", "weekend"];

const b64url = (b: Buffer) => b.toString("base64url");
const mac = (secret: string, v: string) => b64url(createHmac("sha256", secret).update(v).digest());
export function sign(secret: string, value: string) {
  return `${value}.${mac(secret, value)}`;
}
export function unsign(secret: string, signed: string | undefined): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i < 1) return null;
  const value = signed.slice(0, i);
  const a = Buffer.from(signed.slice(i + 1));
  const b = Buffer.from(mac(secret, value));
  return a.length === b.length && timingSafeEqual(a, b) ? value : null;
}

/** HMAC of the normalized building, so Pod never stores the address itself as a key. */
export const buildingHash = (pepper: string, key: string) =>
  `bldg_${createHmac("sha256", pepper).update(key.trim().toLowerCase().replace(/\s+/g, " ")).digest("hex").slice(0, 16)}`;

/** Claims from a JWT we just got from Bilt's token endpoint over TLS. Not used to trust anything else. */
function claims(jwt: string | undefined): Record<string, string | undefined> {
  try {
    return JSON.parse(Buffer.from(jwt!.split(".")[1]!, "base64url").toString());
  } catch {
    return {};
  }
}

const cookieOf = (header: string | null | undefined, name: string) => {
  const raw = header
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  return raw && decodeURIComponent(raw);
};

export function hashPasscode(code: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${scryptSync(code, salt, 32).toString("base64url")}`;
}
export function checkPasscode(code: string, stored: string | undefined) {
  const [kind, salt, hash] = stored?.split("$") ?? [];
  if (kind !== "scrypt" || !salt || !hash) return false;
  const a = scryptSync(code, Buffer.from(salt, "base64url"), 32);
  const b = Buffer.from(hash, "base64url");
  return a.length === b.length && timingSafeEqual(a, b);
}
const unlocked = (a: Adapters, header: string | null | undefined, user: string) => {
  const [uid, exp] = unsign(a.cfg.SESSION_SECRET!, cookieOf(header, UNLOCK))?.split("|") ?? [];
  return uid === user && Number(exp) > Date.now();
};

/**
 * The caller and whether Pod is locked for them. Locked: signed in with Bilt and has a passcode, but hasn't entered
 * it in this browser session. The sample resident (mock mode) is never locked.
 */
export async function whoIs(a: Adapters, header: string | null | undefined) {
  const user = userFor(a, header);
  if (!user || a.cfg.BILT_MODE !== "live") return { user, locked: false };
  const m = await a.store.getMember(user);
  return { user, locked: Boolean(m?.passcode_hash) && !unlocked(a, header, user) };
}

/** Who is calling: the signed-in member, the sample resident in mock mode, or nobody (""). */
export function userFor(a: Adapters, cookieHeader: string | null | undefined): string {
  const secret = a.cfg.SESSION_SECRET;
  // In mock mode a leftover Bilt cookie is ignored, so switching modes never strands the browser.
  if (a.cfg.BILT_MODE === "live" && secret && cookieHeader) {
    const v = unsign(secret, cookieOf(cookieHeader, SESSION));
    const [uid, exp] = v?.split("|") ?? [];
    if (uid && Number(exp) > Date.now()) return uid;
  }
  return a.cfg.BILT_MODE === "mock" ? DEMO_USER_ID : "";
}

const secure = (c: Context) => (c.req.header("x-forwarded-proto") ?? new URL(c.req.url).protocol).startsWith("https");

export function authRoutes(app: Hono<any>, deps: () => Promise<{ a: Adapters }>) {
  const setUnlock = (c: Context, a: Adapters, user: string) =>
    setCookie(c, UNLOCK, sign(a.cfg.SESSION_SECRET!, `${user}|${Date.now() + UNLOCK_HOURS * 3_600_000}`), {
      httpOnly: true,
      sameSite: "Lax",
      secure: secure(c),
      path: "/",
    });
  const signOut = (c: Context) => {
    deleteCookie(c, SESSION, { path: "/" });
    deleteCookie(c, UNLOCK, { path: "/" });
  };

  app.get("/api/auth/me", async (c) => {
    const { a } = await deps();
    const { user, locked } = await whoIs(a, c.req.header("cookie"));
    const real = Boolean(user) && user !== DEMO_USER_ID;
    const m = real ? await a.store.getMember(user) : null;
    return c.json({
      mode: a.bilt.mode,
      // A cookie for a member this server no longer knows (it restarted) counts as signed out.
      signed_in: Boolean(m),
      has_passcode: Boolean(m?.passcode_hash),
      locked: Boolean(m) && locked,
    });
  });

  /** Set (or, right after a Bilt sign-in, reset) the passcode. Needs an unlocked session. */
  app.post("/api/auth/passcode", async (c) => {
    const { a } = await deps();
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(await c.req.json());
    if (a.bilt.mode === "mock") return c.json({ ok: true, demo: true });
    const { user, locked } = await whoIs(a, c.req.header("cookie"));
    const m = user ? await a.store.getMember(user) : null;
    if (!m) return c.json({ error: { code: "signed_out", message: "Sign in to continue.", retryable: false } }, 401);
    if (locked)
      return c.json({ error: { code: "locked", message: "Enter your passcode first.", retryable: false } }, 401);
    await a.store.putMember({ ...m, passcode_hash: hashPasscode(code), passcode_fails: 0 });
    setUnlock(c, a, user);
    return c.json({ ok: true });
  });

  /** Opens Pod with the passcode. Too many wrong tries signs out, so the next way in is Bilt sign-in. */
  app.post("/api/auth/unlock", async (c) => {
    const { a } = await deps();
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(await c.req.json());
    const user = userFor(a, c.req.header("cookie"));
    const m = user && a.bilt.mode === "live" ? await a.store.getMember(user) : null;
    if (!m?.passcode_hash) {
      signOut(c);
      return c.json({ error: { code: "signed_out", message: "Sign in to continue.", retryable: false } }, 401);
    }
    if (checkPasscode(code, m.passcode_hash)) {
      await a.store.putMember({ ...m, passcode_fails: 0 });
      setUnlock(c, a, user);
      return c.json({ ok: true });
    }
    const fails = (m.passcode_fails ?? 0) + 1;
    if (fails >= MAX_FAILS) {
      const { passcode_hash: _, ...rest } = m;
      await a.store.putMember({ ...rest, passcode_fails: 0 });
      signOut(c);
      return c.json(
        { error: { code: "signed_out", message: "Too many wrong tries. Sign in with Bilt again.", retryable: false } },
        401,
      );
    }
    await a.store.putMember({ ...m, passcode_fails: fails });
    const left = MAX_FAILS - fails;
    return c.json(
      {
        error: {
          code: "wrong_passcode",
          message: `That's not it. ${left} ${left === 1 ? "try" : "tries"} left.`,
          retryable: true,
        },
      },
      401,
    );
  });

  /** "Continue" on the sign-in screen lands here. Mock mode skips straight to the demo building. */
  app.get("/api/auth/bilt/start", async (c) => {
    const { a } = await deps();
    if (a.bilt.mode === "mock") return c.redirect("/sign-in/finding");
    const verifier = b64url(randomBytes(32));
    const state = b64url(randomBytes(16));
    setCookie(c, FLOW, sign(a.cfg.SESSION_SECRET!, `${state}|${verifier}|${Date.now() + 10 * 60_000}`), {
      httpOnly: true,
      sameSite: "Lax",
      secure: secure(c),
      path: "/",
      maxAge: 600,
    });
    const url = new URL(a.cfg.BILT_OAUTH_AUTHORIZE_URL);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: a.cfg.BILT_CLIENT_ID,
      redirect_uri: a.cfg.BILT_REDIRECT_URI,
      scope: "openid",
      state,
      code_challenge: b64url(createHash("sha256").update(verifier).digest()),
      code_challenge_method: "S256",
    }).toString();
    return c.redirect(url.toString());
  });

  /** Bilt sends the member back here (in local dev through Vite's /callback on port 45454). */
  app.get("/api/auth/bilt/callback", async (c) => {
    const { a } = await deps();
    const fail = (why: string) => {
      deleteCookie(c, FLOW, { path: "/" });
      return c.redirect(`/sign-in?error=${why}`);
    };
    if (a.bilt.mode === "mock") return c.redirect("/sign-in/finding");
    const { code, state, error } = c.req.query();
    if (error) return fail(error === "access_denied" ? "cancelled" : "bilt_sign_in_failed");
    const [flowState, verifier, exp] = unsign(a.cfg.SESSION_SECRET!, getCookie(c, FLOW))?.split("|") ?? [];
    if (!code || !state || state !== flowState || !(Number(exp) > Date.now())) return fail("expired");

    let tokens: { access_token?: string; id_token?: string };
    try {
      const r = await fetch(a.cfg.BILT_OAUTH_TOKEN_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: a.cfg.BILT_REDIRECT_URI,
          client_id: a.cfg.BILT_CLIENT_ID,
          code_verifier: verifier!,
        }),
      });
      tokens = await r.json();
      if (!r.ok || !tokens.access_token) throw new Error(`token endpoint ${r.status}`);
    } catch (e) {
      console.error("Bilt token exchange failed:", (e as Error).message);
      return fail("bilt_sign_in_failed");
    }

    const who = { ...claims(tokens.access_token), ...claims(tokens.id_token) };
    if (!who.sub) return fail("bilt_sign_in_failed");
    let lease;
    try {
      lease = await a.bilt.readLease(tokens.access_token);
    } catch (e) {
      if (e instanceof NoHomeError) return fail("no_home");
      console.error("Bilt lease read failed:", (e as Error).message);
      return fail("bilt_sign_in_failed");
    }

    const user_id = `bilt-${who.sub}`;
    const old = await a.store.getMember(user_id);
    const name = who.name ?? ([who.given_name, who.family_name].filter(Boolean).join(" ") || "Bilt member");
    await a.store.putMember({
      user_id,
      name,
      unit: lease.unit,
      building_hash: buildingHash(a.cfg.BUILDING_HASH_PEPPER!, lease.building_key ?? lease.building_address),
      building_name: lease.building_name,
      dropoff: lease.dropoff,
      accepted_slots: old?.accepted_slots ?? ALL_SLOTS,
      preferred_slot: old?.preferred_slot ?? "evening",
      card: old?.card ?? null,
      ...((who.email ?? old?.email) && { email: who.email ?? old?.email }),
      demo: false,
    });

    deleteCookie(c, FLOW, { path: "/" });
    setUnlock(c, a, user_id);
    setCookie(c, SESSION, sign(a.cfg.SESSION_SECRET!, `${user_id}|${Date.now() + SESSION_DAYS * 86_400_000}`), {
      httpOnly: true,
      sameSite: "Lax",
      secure: secure(c),
      path: "/",
      maxAge: SESSION_DAYS * 86_400,
    });
    return c.redirect("/sign-in/finding");
  });

  app.post("/api/auth/logout", (c) => {
    signOut(c);
    return c.json({ ok: true });
  });
}
