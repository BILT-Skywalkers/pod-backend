/**
 * Sign in with Bilt: OAuth (PKCE + state) against Bilt's hackathon client, then one read of the lease over the
 * Member MCP. Pod keeps no Bilt tokens: it reads the building once, stores the member, and forgets the token.
 * Both cookies are signed, so this works across server instances with no session table.
 */
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Context, Hono } from "hono";
import { z } from "zod";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  ConflictError,
  NoHomeError,
  type Adapters,
  type Lease,
  type PodCloser,
} from "../../packages/adapters/src/index.ts";
import { openSampleCarts } from "./neighbors.ts";
import { DEMO_BUILDING, DEMO_USER_ID, matchProperty, type Member } from "../../packages/core/src/index.ts";

const SESSION = "pod_session";
const FLOW = "pod_bilt_flow";
/** The public demo's visitors. A random key, and only its hash is the user ID, so an ID alone can't sign anyone in. */
const GUEST = "pod_guest";
const GUESTS_PER_DAY = 1_000;
/** Browser-session cookie: closing the browser locks Pod again. Also expires after UNLOCK_HOURS. */
const UNLOCK = "pod_unlock";
const UNLOCK_HOURS = 12;
const MAX_FAILS = 5;
const SESSION_DAYS = 5; // Bilt's refresh limit; past it the member signs in again anyway
const ALL_SLOTS: Member["accepted_slots"] = ["morning", "midday", "evening", "weekend"];

const b64url = (b: Buffer) => b.toString("base64url");
/** The purpose is signed too, so one kind of cookie can never stand in for another. */
const mac = (secret: string, purpose: string, v: string) =>
  b64url(createHmac("sha256", secret).update(`${purpose}\n${v}`).digest());
export function sign(secret: string, purpose: string, value: string) {
  return `${value}.${mac(secret, purpose, value)}`;
}
export function unsign(secret: string, purpose: string, signed: string | undefined): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i < 1) return null;
  const value = signed.slice(0, i);
  const a = Buffer.from(signed.slice(i + 1));
  const b = Buffer.from(mac(secret, purpose, value));
  return a.length === b.length && timingSafeEqual(a, b) ? value : null;
}
const newId = () => b64url(randomBytes(12));

/** HMAC of the normalized building, so Pod never stores the address itself as a key. */
export const buildingHash = (pepper: string, key: string) =>
  `bldg_${createHmac("sha256", pepper).update(key.trim().toLowerCase().replace(/\s+/g, " ")).digest("hex").slice(0, 16)}`;

/** Pod's ID for the member's building, from whatever Bilt told us. Null if the name alone could mean several. */
export async function propertyFor(a: Adapters, lease: Lease, current?: string): Promise<string | null> {
  const ref = (key: string) => buildingHash(a.cfg.BUILDING_HASH_PEPPER!, key);
  const name = `name:${lease.building_name}`;
  const clues = {
    ...(lease.property_id && { bilt_ref: ref(`id:${lease.property_id}`) }),
    ...(lease.place && { place_ref: ref(`place:${lease.place}`) }),
  };
  const new_id = ref(lease.property_id ? `id:${lease.property_id}` : lease.place ? `${name}|${lease.place}` : name);
  for (let tries = 0; ; tries++) {
    const { known, version } = await a.store.getProperties(ref(name));
    const match = matchProperty(known, clues, new_id, current);
    if (!match || JSON.stringify(match.known) === JSON.stringify(known)) return match?.property_id ?? null;
    try {
      await a.store.putProperties(ref(name), { known: match.known, version });
      return match.property_id;
    } catch (e) {
      if (!(e instanceof ConflictError) || tries >= 5) throw e; // a neighbor signed in at the same moment
    }
  }
}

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
/** A signed "user|session|expiry" cookie, or null if it's missing, edited or too old. */
function pass(a: Adapters, header: string | null | undefined, name: string) {
  const [user, session, exp] = unsign(a.cfg.SESSION_SECRET!, name, cookieOf(header, name))?.split("|") ?? [];
  return user && session && Number(exp) > Date.now() ? { user, session } : null;
}

/** Without Bilt sign-in, the public site gives each visitor their own new account. Local mocks keep one resident. */
const hasGuests = (a: Adapters) => a.cfg.BILT_MODE !== "live" && a.cfg.DATA_MODE === "live";
/** Two people who can share carts without Bilt: `npm run dev:two`. Unlike guests, they keep their saved card and orders. */
const hasResidents = (a: Adapters) => a.cfg.BILT_MODE !== "live" && a.cfg.SAMPLE_RESIDENTS === "on";
const RESIDENT = "pod_resident";
const RESIDENTS: Record<string, { name: string; unit: string }> = {
  "1": { name: "Sample User 1", unit: "Apt 12F" },
  "2": { name: "Sample User 2", unit: "Apt 4B" },
};
const RESIDENTS_BUILDING = { hash: "bldg_two_residents", name: DEMO_BUILDING.name };
const choosePage = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Choose a sample resident</title>
<style>body{font:17px -apple-system,system-ui,sans-serif;max-width:360px;margin:0 auto;padding:48px 24px;color:#111}
h1{font-size:30px;margin:0 0 8px}p{color:#666;margin:0 0 28px}
a{display:block;background:#ffd60a;color:#111;text-decoration:none;font-weight:600;padding:18px;border-radius:12px;margin:0 0 12px}
small{display:block;font-weight:400;font-size:15px}</style></head><body><h1>Who are you?</h1>
<p>Both are sample residents of ${RESIDENTS_BUILDING.name}, so they can share carts.</p>
${Object.entries(RESIDENTS)
  .map(([n, r]) => `<a href="/api/auth/bilt/start?as=${n}">User ${n}<small>${r.unit}</small></a>`)
  .join("\n")}</body></html>`;
const guestId = (key: string) => `guest-${createHash("sha256").update(key).digest("hex").slice(0, 24)}`;

/**
 * The caller and whether Pod is locked for them. Locked: signed in with Bilt and has a passcode, but hasn't entered
 * it in this browser session. Without Bilt sign-in nobody is locked, and leftover Bilt cookies are ignored.
 */
export async function whoIs(
  a: Adapters,
  header: string | null | undefined,
): Promise<{ user: string; locked: boolean; member: Member | null }> {
  if (hasResidents(a)) {
    const user = unsign(a.cfg.SESSION_SECRET!, RESIDENT, cookieOf(header, RESIDENT));
    const member = user ? await a.store.getMember(user) : null;
    return { user: member?.user_id ?? "", locked: false, member };
  }
  if (hasGuests(a)) {
    const key = cookieOf(header, GUEST);
    const member = key ? await a.store.getMember(guestId(key)) : null;
    return { user: member?.user_id ?? "", locked: false, member };
  }
  if (a.cfg.BILT_MODE !== "live") return { user: DEMO_USER_ID, locked: false, member: null };
  const signedIn = pass(a, header, SESSION);
  const m = signedIn && (await a.store.getMember(signedIn.user));
  // Signing out or too many wrong passcodes changes session_id, so copies of old cookies stop working.
  if (!m || m.session_id !== signedIn.session) return { user: "", locked: false, member: null };
  const open = pass(a, header, UNLOCK);
  const unlocked = open?.user === m.user_id && open.session === m.session_id;
  return { user: m.user_id, locked: Boolean(m.passcode_hash) && !unlocked, member: m };
}

const secure = (c: Context) => (c.req.header("x-forwarded-proto") ?? new URL(c.req.url).protocol).startsWith("https");

export function authRoutes(app: Hono<any>, deps: () => Promise<{ a: Adapters; closer: PodCloser }>) {
  const setUnlock = (c: Context, a: Adapters, user: string, session: string) =>
    setCookie(
      c,
      UNLOCK,
      sign(a.cfg.SESSION_SECRET!, UNLOCK, `${user}|${session}|${Date.now() + UNLOCK_HOURS * 3_600_000}`),
      {
        httpOnly: true,
        sameSite: "Lax",
        secure: secure(c),
        path: "/",
      },
    );
  const signOut = (c: Context) => {
    deleteCookie(c, SESSION, { path: "/" });
    deleteCookie(c, UNLOCK, { path: "/" });
    deleteCookie(c, GUEST, { path: "/" });
    deleteCookie(c, RESIDENT, { path: "/" });
  };

  app.get("/api/auth/me", async (c) => {
    const { a } = await deps();
    const { member: m, locked } = await whoIs(a, c.req.header("cookie"));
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
    const { member: m, locked } = await whoIs(a, c.req.header("cookie"));
    if (!m) return c.json({ error: { code: "signed_out", message: "Sign in to continue.", retryable: false } }, 401);
    if (locked)
      return c.json({ error: { code: "locked", message: "Enter your passcode first.", retryable: false } }, 401);
    await a.store.putMember({ ...m, passcode_hash: hashPasscode(code), passcode_fails: 0, passcode_round: newId() });
    setUnlock(c, a, m.user_id, m.session_id!);
    return c.json({ ok: true });
  });

  /** Opens Pod with the passcode. Too many wrong tries signs out, so the next way in is Bilt sign-in. */
  app.post("/api/auth/unlock", async (c) => {
    const { a } = await deps();
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(await c.req.json());
    const { member: m } = await whoIs(a, c.req.header("cookie"));
    if (!m?.passcode_hash) {
      signOut(c);
      return c.json({ error: { code: "signed_out", message: "Sign in to continue.", retryable: false } }, 401);
    }
    // Counted before checking, in one atomic step, so many guesses sent at once still only get five.
    const allowed = await a.store.takeQuota(`unlock#${m.user_id}#${m.passcode_round}`, MAX_FAILS);
    if (allowed && checkPasscode(code, m.passcode_hash)) {
      await a.store.putMember({ ...m, passcode_fails: 0, passcode_round: newId() });
      setUnlock(c, a, m.user_id, m.session_id!);
      return c.json({ ok: true });
    }
    const fails = (m.passcode_fails ?? 0) + 1;
    if (!allowed || fails >= MAX_FAILS) {
      const { passcode_hash: _, ...rest } = m;
      await a.store.putMember({ ...rest, passcode_fails: 0, session_id: newId() });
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
    const { a, closer } = await deps();
    if (hasResidents(a)) {
      c.header("Cache-Control", "no-store");
      const n = c.req.query("as") ?? "";
      const who = Object.hasOwn(RESIDENTS, n) ? RESIDENTS[n] : undefined;
      if (!who) return c.html(choosePage);
      const user_id = `sample-resident-${n}`;
      const me: Member = (await a.store.getMember(user_id)) ?? {
        user_id,
        ...who,
        building_hash: RESIDENTS_BUILDING.hash,
        building_name: RESIDENTS_BUILDING.name,
        dropoff: "Package room, lobby",
        accepted_slots: ALL_SLOTS,
        preferred_slot: "evening",
        card: null,
        demo: true,
      };
      await a.store.putMember(me);
      // Off by default, so the only carts are the ones these two start.
      if (a.cfg.SAMPLE_NEIGHBORS === "on") await openSampleCarts(a, closer, me);
      setCookie(c, RESIDENT, sign(a.cfg.SESSION_SECRET!, RESIDENT, user_id), {
        httpOnly: true,
        sameSite: "Lax",
        secure: secure(c),
        path: "/",
        maxAge: SESSION_DAYS * 86_400,
      });
      return c.redirect("/sign-in/finding");
    }
    if (hasGuests(a)) {
      if (!(await a.store.takeQuota(`guests#${new Date().toISOString().slice(0, 10)}`, GUESTS_PER_DAY)))
        return c.redirect("/sign-in?error=busy");
      // Every sign-in starts over, as someone using Pod for the first time.
      const key = b64url(randomBytes(24));
      const user_id = guestId(key);
      const me: Member = {
        user_id,
        name: "Demo Member",
        unit: "Apt 12F",
        building_hash: `bldg_${user_id}`,
        building_name: DEMO_BUILDING.name,
        dropoff: "Package room, lobby",
        accepted_slots: ALL_SLOTS,
        preferred_slot: "evening",
        card: null,
        demo: true,
      };
      await a.store.putMember(me);
      await openSampleCarts(a, closer, me);
      setCookie(c, GUEST, key, {
        httpOnly: true,
        sameSite: "Lax",
        secure: secure(c),
        path: "/",
        maxAge: SESSION_DAYS * 86_400,
      });
      c.header("Cache-Control", "no-store");
      return c.redirect("/sign-in/finding");
    }
    if (a.bilt.mode === "mock") return c.redirect("/sign-in/finding");
    const verifier = b64url(randomBytes(32));
    const state = b64url(randomBytes(16));
    setCookie(c, FLOW, sign(a.cfg.SESSION_SECRET!, FLOW, `${state}|${verifier}|${Date.now() + 10 * 60_000}`), {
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
      scope: a.cfg.BILT_OAUTH_SCOPE,
      state,
      code_challenge: b64url(createHash("sha256").update(verifier).digest()),
      code_challenge_method: "S256",
    }).toString();
    return c.redirect(url.toString());
  });

  /** Bilt sends the member back here (in local dev through Vite's /callback on port 45454). */
  app.get("/api/auth/bilt/callback", async (c) => {
    const { a, closer } = await deps();
    const fail = (why: string) => {
      deleteCookie(c, FLOW, { path: "/" });
      return c.redirect(`/sign-in?error=${why}`);
    };
    if (a.bilt.mode === "mock") return c.redirect("/sign-in/finding");
    const { code, state, error } = c.req.query();
    if (error) return fail(error === "access_denied" ? "cancelled" : "bilt_sign_in_failed");
    const [flowState, verifier, exp] = unsign(a.cfg.SESSION_SECRET!, FLOW, getCookie(c, FLOW))?.split("|") ?? [];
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
    // The sign-in tokens may not carry the email; Bilt's standard OpenID Connect user-info endpoint may. Best effort.
    if (!who.email) {
      const info = await fetch(a.cfg.BILT_OAUTH_TOKEN_URL.replace(/\/token$/, "/userinfo"), {
        headers: { authorization: `Bearer ${tokens.access_token}` },
        signal: AbortSignal.timeout(5_000),
      })
        .then((r) => (r.ok ? (r.json() as Promise<Record<string, unknown>>) : null))
        .catch(() => null);
      if (info?.sub === who.sub && typeof info.email === "string") who.email = info.email;
    }
    let lease;
    try {
      lease = await a.bilt.readLease(tokens.access_token);
    } catch (e) {
      if (e instanceof NoHomeError) return fail("no_home");
      console.error("Bilt lease read failed:", (e as Error).message);
      return fail("bilt_sign_in_failed");
    }

    // Still no email: try the member's own Bilt profile through the MCP (read-only).
    if (!who.email && a.bilt.readEmail)
      who.email =
        (await Promise.race([
          a.bilt
            .readEmail(tokens.access_token)
            .catch((e) => (console.error("Bilt email lookup failed:", e?.message), null)),
          new Promise<null>((r) => setTimeout(() => r(null), 8_000)),
        ])) ?? undefined;

    // Stand-in until Bilt shares the email: BILT_MOCK_EMAILS matches the Bilt user ID (or name) to an address.
    if (!who.email && a.cfg.BILT_MOCK_EMAILS) {
      const biltName = (who.name ?? [who.given_name, who.family_name].filter(Boolean).join(" ")).trim().toLowerCase();
      const keys = [who.sub!.toLowerCase(), `bilt-${who.sub}`.toLowerCase(), ...(biltName ? [biltName] : [])];
      const pair = a.cfg.BILT_MOCK_EMAILS.split(";")
        .map((p) => p.split("=").map((x) => x.trim()))
        .find(([k, e]) => k && e && keys.includes(k.toLowerCase()));
      if (pair) {
        who.email = pair[1];
        console.log("Bilt sign-in: using a stand-in email from BILT_MOCK_EMAILS");
      } else console.log(`Bilt sign-in: no BILT_MOCK_EMAILS entry for this account. Add: ${who.sub}=their@email`);
    }

    const user_id = `bilt-${who.sub}`;
    const old = await a.store.getMember(user_id);
    const building_hash = await propertyFor(a, lease, old?.building_hash);
    if (!building_hash) return fail("which_building");
    const session = newId(); // signing in again ends older sessions
    const name = who.name ?? ([who.given_name, who.family_name].filter(Boolean).join(" ") || "Bilt member");
    const me: Member = {
      user_id,
      name,
      unit: lease.unit,
      building_hash,
      building_name: lease.building_name,
      dropoff: lease.dropoff,
      accepted_slots: old?.accepted_slots ?? ALL_SLOTS,
      preferred_slot: old?.preferred_slot ?? "evening",
      card: old?.card ?? null,
      ...(old?.saved_card && { saved_card: old.saved_card }),
      ...((who.email ?? old?.email) && { email: who.email ?? old?.email }),
      ...(/^\d{5}$/.test(lease.place ?? "") ? { zip: lease.place } : old?.zip ? { zip: old.zip } : {}),
      session_id: session,
      demo: false,
    };
    await a.store.putMember(me);
    console.log(
      `Bilt sign-in: email ${me.email ? "shared" : "NOT shared"} by Bilt; order emails ${me.email ? "go to it" : "have no address"}`,
    );
    await openSampleCarts(a, closer, me).catch((e) => console.error("sample carts failed:", (e as Error).message));

    deleteCookie(c, FLOW, { path: "/" });
    setUnlock(c, a, user_id, session);
    setCookie(
      c,
      SESSION,
      sign(a.cfg.SESSION_SECRET!, SESSION, `${user_id}|${session}|${Date.now() + SESSION_DAYS * 86_400_000}`),
      {
        httpOnly: true,
        sameSite: "Lax",
        secure: secure(c),
        path: "/",
        maxAge: SESSION_DAYS * 86_400,
      },
    );
    return c.redirect("/sign-in/finding");
  });

  app.post("/api/auth/logout", async (c) => {
    const { a } = await deps();
    const { member: m } = await whoIs(a, c.req.header("cookie"));
    if (m) await a.store.putMember({ ...m, session_id: newId() });
    signOut(c);
    return c.json({ ok: true });
  });
}
