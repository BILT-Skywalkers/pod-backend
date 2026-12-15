import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  betterLease,
  createAdapters,
  leaseFrom,
  loadConfig,
  NoHomeError,
  type Lease,
} from "../../packages/adapters/src/index.ts";
import { neighborCarts } from "../../packages/core/src/index.ts";
import { runLifecycle } from "../../workers/lifecycle.ts";
import { createApp } from "./app.ts";
import { buildingHash, propertyFor } from "./auth.ts";

const jwt = (c: object) => `x.${Buffer.from(JSON.stringify(c)).toString("base64url")}.sig`;
// The shape Bilt's list_my_leases returned for a real account (names changed).
const LEASE = { leases: [{ leaseId: "l1", propertyName: "Interfaces 1 Test Property", unitName: "100-A" }] };

let adapters: Awaited<ReturnType<typeof createAdapters>>;
let app: ReturnType<typeof createApp>;
let lease: () => Promise<Lease>;
beforeEach(async () => {
  adapters = await createAdapters(
    loadConfig({ BILT_MODE: "live", SESSION_SECRET: "test-secret", BUILDING_HASH_PEPPER: "test-pepper" }),
  );
  lease = async () => leaseFrom(LEASE)!;
  adapters.bilt = { mode: "live", readLease: () => lease() };
  app = createApp(async () => adapters);
});
afterEach(() => vi.unstubAllGlobals());

const cookiesOf = (r: Response) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0]!)
    .filter((c) => !c.endsWith("="))
    .join("; ");

/** Runs the whole round trip as a browser would, with Bilt's token endpoint stubbed. */
async function signIn(sub: string, name = "Rhea Shastri") {
  const start = await app.request("/api/auth/bilt/start");
  expect(start.status).toBe(302);
  const to = new URL(start.headers.get("location")!);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://www.bilt.com/realms/BILT/protocol/openid-connect/token");
      const body = new URLSearchParams(String(init.body));
      expect(body.get("code_verifier")).toBeTruthy();
      expect(body.get("redirect_uri")).toBe("http://localhost:45454/callback");
      return Response.json({ access_token: jwt({ sub }), id_token: jwt({ sub, name }) });
    }),
  );
  const back = await app.request(`/api/auth/bilt/callback?code=abc&state=${to.searchParams.get("state")}`, {
    headers: { cookie: cookiesOf(start) },
  });
  return { start: to, back, cookie: cookiesOf(back) };
}

describe("sign in with Bilt", () => {
  it("sends the member to Bilt with PKCE and the exact redirect Bilt accepts", async () => {
    const { start } = await signIn("u1");
    expect(start.origin + start.pathname).toBe("https://www.bilt.com/realms/BILT/protocol/openid-connect/auth");
    expect(Object.fromEntries(start.searchParams)).toMatchObject({
      client_id: "hackathon-connector",
      redirect_uri: "http://localhost:45454/callback",
      code_challenge_method: "S256",
      response_type: "code",
      scope: "openid",
    });
  });

  it("signs in, then shows the member's own building from the lease", async () => {
    expect((await app.request("/api/home")).status).toBe(401);
    const { back, cookie } = await signIn("u1");
    expect(back.status).toBe(302);
    expect(back.headers.get("location")).toBe("/sign-in/finding");
    expect(back.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    const home = await (await app.request("/api/home", { headers: { cookie } })).json();
    expect(home).toMatchObject({ building: "Interfaces 1 Test Property", unit: "100-A", demo_account: false });
    expect(await (await app.request("/api/auth/me", { headers: { cookie } })).json()).toEqual({
      mode: "live",
      signed_in: true,
      has_passcode: false,
      locked: false,
    });
  });

  it("puts two neighbors in the same building, and someone elsewhere in a different one", async () => {
    await signIn("u1");
    await signIn("u2", "Neighbor");
    lease = async () => leaseFrom({ leases: [{ propertyName: "Another Tower", unitName: "4B" }] })!;
    await signIn("u3", "Elsewhere");
    const [a, b, c] = await Promise.all(["u1", "u2", "u3"].map((s) => adapters.store.getMember(`bilt-${s}`)));
    expect(a!.building_hash).toBe(b!.building_hash);
    expect(a!.building_hash).not.toBe(c!.building_hash);
    expect(a!.building_hash).toBe(buildingHash("test-pepper", "name:Interfaces 1 Test Property"));
    expect(a!.unit).toBe("100-A");
    expect(JSON.stringify(a)).not.toContain("access_token");
  });

  it("rejects a callback whose state doesn't match", async () => {
    const start = await app.request("/api/auth/bilt/start");
    const r = await app.request("/api/auth/bilt/callback?code=abc&state=forged", {
      headers: { cookie: cookiesOf(start) },
    });
    expect(r.headers.get("location")).toBe("/sign-in?error=expired");
  });

  it("rejects a session cookie someone edited", async () => {
    const { cookie } = await signIn("u1");
    const forged = cookie.replace(/bilt-u1/g, "bilt-u2");
    expect((await app.request("/api/home", { headers: { cookie: forged } })).status).toBe(401);
  });

  it("sends a member with no home on Bilt back with a clear reason", async () => {
    lease = async () => {
      throw new NoHomeError();
    };
    const { back } = await signIn("u1");
    expect(back.headers.get("location")).toBe("/sign-in?error=no_home");
  });

  it("signs out", async () => {
    const { cookie } = await signIn("u1");
    const out = await app.request("/api/auth/logout", { method: "POST", headers: { cookie } });
    expect(out.headers.get("set-cookie")).toMatch(/pod_session=;/);
  });
});

describe("Pod passcode for returning members", () => {
  const post = (path: string, cookie: string, code: string) =>
    app.request(path, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
  const me = async (cookie: string) => (await app.request("/api/auth/me", { headers: { cookie } })).json();
  /** A returning visit: same Bilt session, but the browser-session unlock cookie is gone. */
  const nextVisit = (cookie: string) =>
    cookie
      .split("; ")
      .filter((c) => !c.startsWith("pod_unlock="))
      .join("; ");

  it("set once after Bilt sign-in, then the passcode alone opens Pod", async () => {
    const { cookie } = await signIn("u1");
    expect(await me(cookie)).toMatchObject({ signed_in: true, has_passcode: false, locked: false });
    expect((await post("/api/auth/passcode", cookie, "123456")).status).toBe(200);
    const stored = (await adapters.store.getMember("bilt-u1"))!.passcode_hash!;
    expect(stored).toMatch(/^scrypt\$/);
    expect(stored).not.toContain("123456");

    const later = nextVisit(cookie);
    expect(await me(later)).toMatchObject({ signed_in: true, has_passcode: true, locked: true });
    const blocked = await app.request("/api/home", { headers: { cookie: later } });
    expect(blocked.status).toBe(401);
    expect((await blocked.json()).error.code).toBe("locked");

    const ok = await post("/api/auth/unlock", later, "123456");
    expect(ok.status).toBe(200);
    const open = `${later}; ${cookiesOf(ok)}`;
    expect((await app.request("/api/home", { headers: { cookie: open } })).status).toBe(200);
  });

  it("can't set a new passcode while locked", async () => {
    const { cookie } = await signIn("u1");
    await post("/api/auth/passcode", cookie, "123456");
    expect((await post("/api/auth/passcode", nextVisit(cookie), "000000")).status).toBe(401);
  });

  it("five wrong tries sign out; Bilt sign-in then lets them set a new one", async () => {
    const { cookie } = await signIn("u1");
    await post("/api/auth/passcode", cookie, "123456");
    const later = nextVisit(cookie);
    for (let i = 4; i >= 1; i--) {
      const r = await post("/api/auth/unlock", later, "999999");
      expect((await r.json()).error).toMatchObject({
        code: "wrong_passcode",
        message: expect.stringContaining(`${i}`),
      });
    }
    const out = await post("/api/auth/unlock", later, "999999");
    expect((await out.json()).error.code).toBe("signed_out");
    expect(out.headers.get("set-cookie")).toMatch(/pod_session=;/);
    expect((await adapters.store.getMember("bilt-u1"))!.passcode_hash).toBeUndefined();
    // The right code no longer helps once signed out.
    expect((await post("/api/auth/unlock", later, "123456")).status).toBe(401);
    const again = await signIn("u1");
    expect(await me(again.cookie)).toMatchObject({ signed_in: true, has_passcode: false, locked: false });
  });

  it("a server that forgot the member (restart) reads as signed out, not locked", async () => {
    const { cookie } = await signIn("u1");
    await post("/api/auth/passcode", cookie, "123456");
    const { passcode_hash: _, ...m } = (await adapters.store.getMember("bilt-u1"))!;
    void m;
    adapters = await createAdapters(
      loadConfig({ BILT_MODE: "live", SESSION_SECRET: "test-secret", BUILDING_HASH_PEPPER: "test-pepper" }),
    );
    app = createApp(async () => adapters);
    expect(await me(nextVisit(cookie))).toMatchObject({ signed_in: false, locked: false });
  });
});

describe("ways around the passcode", () => {
  const home = async (cookie: string) => (await app.request("/api/home", { headers: { cookie } })).status;
  const post = (path: string, cookie: string, code = "123456") =>
    app.request(path, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
  const only = (cookie: string, name: string) => cookie.split("; ").find((c) => c.startsWith(`${name}=`))!;

  it("the sign-in cookie can't be passed off as the unlock cookie", async () => {
    const { cookie } = await signIn("u1");
    await post("/api/auth/passcode", cookie);
    const session = only(cookie, "pod_session");
    expect(await home(`${session}; ${session.replace("pod_session", "pod_unlock")}`)).toBe(401);
  });

  it("after too many wrong tries, a kept cookie neither opens Pod nor sets a new passcode", async () => {
    const { cookie } = await signIn("u1");
    await post("/api/auth/passcode", cookie);
    const session = only(cookie, "pod_session");
    for (let i = 0; i < 5; i++) await post("/api/auth/unlock", session, "999999");
    expect(await home(session)).toBe(401);
    expect(await home(cookie)).toBe(401);
    expect((await post("/api/auth/passcode", session, "111111")).status).toBe(401);
  });

  it("signing out, or signing in again, ends copies of older cookies", async () => {
    const { cookie } = await signIn("u1");
    expect(await home(cookie)).toBe(200);
    await app.request("/api/auth/logout", { method: "POST", headers: { cookie } });
    expect(await home(cookie)).toBe(401);
    const second = await signIn("u1");
    const third = await signIn("u1");
    expect([await home(second.cookie), await home(third.cookie)]).toEqual([401, 200]);
  });

  it("many guesses sent at once still only get five", async () => {
    const { cookie } = await signIn("u1");
    await post("/api/auth/passcode", cookie);
    const session = only(cookie, "pod_session");
    const codes = await Promise.all(
      Array.from({ length: 30 }, async (_, i) => {
        const r = await post("/api/auth/unlock", session, String(i).padStart(6, "0"));
        return (await r.json()).error.code as string;
      }),
    );
    expect(codes.filter((c) => c === "wrong_passcode").length).toBeLessThanOrEqual(5);
    expect((await post("/api/auth/unlock", session)).status).toBe(401); // the right code is too late
  });
});

describe("stand-in emails until Bilt shares them", () => {
  it("matches the Bilt name to BILT_MOCK_EMAILS, and leaves others without one", async () => {
    adapters.cfg.BILT_MOCK_EMAILS = "Rhea Shastri=rhea@example.com; Teammate Name=riddhi@example.com";
    await signIn("u1", "Rhea Shastri");
    await signIn("u2", "teammate name");
    await signIn("u3", "Someone Else");
    const [a, b, c] = await Promise.all(["u1", "u2", "u3"].map((u) => adapters.store.getMember(`bilt-${u}`)));
    expect(a!.email).toBe("rhea@example.com");
    expect(b!.email).toBe("riddhi@example.com");
    expect(c!.email).toBeUndefined();
  });
  it("matches the Bilt user ID when Bilt sends no name", async () => {
    adapters.cfg.BILT_MOCK_EMAILS = "u9=riddhi@example.com";
    await signIn("u9", "");
    expect((await adapters.store.getMember("bilt-u9"))!.email).toBe("riddhi@example.com");
  });
});

describe("mock mode is unchanged", () => {
  it("ignores a leftover Bilt cookie after switching back to mock", async () => {
    const { cookie } = await signIn("u1");
    const mock = createApp(async () =>
      createAdapters(loadConfig({ SESSION_SECRET: "test-secret", BUILDING_HASH_PEPPER: "test-pepper" })),
    );
    expect(await (await mock.request("/api/home", { headers: { cookie } })).json()).toMatchObject({
      building: "Riverside Lofts",
    });
  });

  it("skips Bilt and keeps the sample resident", async () => {
    const mock = createApp(async () => createAdapters(loadConfig({})));
    const start = await mock.request("/api/auth/bilt/start");
    expect(start.headers.get("location")).toBe("/sign-in/finding");
    expect(await (await mock.request("/api/home")).json()).toMatchObject({
      building: "Riverside Lofts",
      demo_account: true,
    });
  });
});

describe("reading the lease", () => {
  it("when the lease has only a name, uses the same building's details from the member's units", () => {
    const lease = leaseFrom(LEASE)!;
    expect(lease).not.toHaveProperty("property_id");
    const units = [{ propertyName: "Other" }, { propertyName: "Interfaces 1 Test Property", propertyId: "p9" }];
    expect(betterLease(lease, { leases: units })).toMatchObject({ property_id: "p9", unit: "100-A" });
    expect(betterLease(lease, null)).toBe(lease);
  });

  it("falls back to units when there's no lease, and to the address when there's no property", () => {
    expect(leaseFrom({ leases: [] })).toBeNull();
    expect(
      leaseFrom({ data: { outOfNetworkRentals: [{ address: { street: "1 Main St", zip: "11201" }, unitName: "2" }] } }),
    ).toMatchObject({ building_name: "1 Main St", unit: "2", place: "11201" });
  });
});

describe("Pod's own property ID", () => {
  const home = (extra: object = {}) => ({ ...leaseFrom({ leases: [{ propertyName: "The Lofts", ...extra }] })! });
  const idFor = (extra?: object, current?: string) => propertyFor(adapters, home(extra), current);
  const boston = { address: { street: "1 A St #2", city: "Boston", zip: "02101" } };
  const austin = { address: { street: "1 A St", city: "Austin", zip: "78701" } };

  it("is the same for neighbors, whichever details Bilt sends for each of them", async () => {
    const first = await idFor(); // only a name, like the real lease
    expect(first).toMatch(/^bldg_/);
    expect(await idFor({ ...boston, propertyId: "p9" })).toBe(first);
    expect(await idFor({ propertyId: "p9" })).toBe(first);
    expect(await idFor({ address: { street: "1 A St #7", zip: "02101-4455" } })).toBe(first);
    expect(await idFor()).toBe(first);
  });

  it("tells apart properties that share a name, and never guesses between them", async () => {
    const b = await idFor(boston);
    const x = await idFor(austin);
    expect(x).not.toBe(b);
    expect(await idFor()).toBeNull();
    expect(await idFor({}, x!)).toBe(x); // someone already placed there stays there
    expect(await idFor({ propertyId: "p1" })).not.toBe(await idFor({ propertyId: "p2" }));
  });

  it("gives neighbors signing in at the same moment one ID", async () => {
    const ids = await Promise.all([idFor(), idFor(boston), idFor({ propertyId: "p9" }), idFor()]);
    expect(new Set(ids).size).toBe(1);
  });

  it("stores no building name, address or Bilt ID in the clear", async () => {
    const put = vi.spyOn(adapters.store, "putProperties");
    await idFor({ ...boston, propertyId: "p9" });
    expect(JSON.stringify(put.mock.calls)).not.toMatch(/Lofts|Boston|02101|"p9"/i);
  });

  it("sends a member back with a clear reason when the building is unclear", async () => {
    await idFor(boston);
    await idFor(austin);
    lease = async () => home();
    const { back } = await signIn("u1");
    expect(back.headers.get("location")).toBe("/sign-in?error=which_building");
    expect(await adapters.store.getMember("bilt-u1")).toBeNull();
  });
});

describe("a real Bilt building in the demo", () => {
  const live = { BILT_MODE: "live", SESSION_SECRET: "test-secret", BUILDING_HASH_PEPPER: "test-pepper" };
  const start = async (env: Record<string, string>) => {
    adapters = await createAdapters(loadConfig({ ...live, ...env }));
    adapters.bilt = { mode: "live", readLease: () => lease() };
    app = createApp(async () => adapters);
  };
  it("has sample carts to join, in the member's own building, and says so", async () => {
    await start({ SAMPLE_NEIGHBORS: "on" });
    const { cookie } = await signIn("u1");
    const call = async (path: string, body?: object) =>
      (
        await app.request(path, {
          method: body ? "POST" : "GET",
          headers: { cookie, "content-type": "application/json" },
          ...(body && { body: JSON.stringify(body) }),
        })
      ).json();
    expect(await call("/api/home")).toMatchObject({
      building: "Interfaces 1 Test Property",
      unit: "100-A",
      demo_account: false,
      sample_neighbors: true,
      open_carts: 3,
      saved: { cents: 0 },
    });
    await call("/api/cart/items", { product_id: "coffee-beans", qty: 2 });
    const { best_match } = await call("/api/cart/matches");
    expect(best_match).toMatchObject({ label: "Tonight, 8 to 9 PM", total_cents: 1800 });
    const o = await call("/api/cart/make-whole", { pod_id: best_match.pod_id });
    expect(o.share.state).toBe("HELD");
    // Riverside Lofts' own cart is untouched, and the next neighbor joins this one.
    expect((await adapters.store.getPod("bldg_demo_riverside", "pod_42"))!.total_cents).toBe(1800);
    const second = await signIn("u2", "Neighbor");
    const home = await app.request("/api/home", { headers: { cookie: second.cookie } });
    expect((await home.json()).open_carts).toBe(3);
  });
  it("lets two real neighbors fill a cart together, with no sample carts", async () => {
    await start({});
    const as = async (sub: string, name: string) => {
      const { cookie } = await signIn(sub, name);
      return async (path: string, body?: object) => {
        const r = await app.request(path, {
          method: body ? "POST" : "GET",
          headers: { cookie, "content-type": "application/json" },
          ...(body && { body: JSON.stringify(body) }),
        });
        return { text: await r.clone().text(), json: await r.json() };
      };
    };
    const one = await as("u1", "First Person");
    const two = await as("u2", "Second Person");
    for (const product_id of ["coffee-beans", "greek-yogurt", "bananas"])
      await one("/api/cart/items", { product_id, qty: 1 });
    const empty = (await one("/api/cart/matches")).json;
    expect(empty).toMatchObject({ best_match: null, open_carts: [] });
    const tonight = empty.new_cart.choices[0];
    expect(tonight.label).toBe("Tonight, 8 to 9 PM");
    const opened = (await one("/api/cart/schedule", { window: tonight.id })).json;
    expect(opened.share).toMatchObject({ state: "HELD", pay_cents: 1997 });

    for (const product_id of ["oat-milk", "bananas", "large-eggs", "coffee-beans"])
      await two("/api/cart/items", { product_id, qty: 1 });
    const seen = await two("/api/cart/matches");
    expect(seen.json.best_match).toMatchObject({
      label: "Tonight, 8 to 9 PM",
      from_neighbors_cents: 1797,
      needed_after_cents: 0,
      you_pay_cents: 2446,
      saved_cents: 599,
    });
    expect(seen.text).not.toMatch(/First Person|u1|Greek Yogurt/);
    const pod_id = seen.json.best_match.pod_id;
    await two("/api/cart/make-whole", { pod_id });
    const mine = await one(`/api/orders/${pod_id}`);
    expect(mine.json.pod.total_cents).toBe(4043);
    expect(mine.text).not.toMatch(/Second Person|u2|Oat Milk/);

    const building_hash = (await adapters.store.getMember("bilt-u1"))!.building_hash;
    await runLifecycle(adapters, { building_hash, pod_id, force: true });
    for (const who of [one, two])
      expect((await who(`/api/orders/${pod_id}`)).json).toMatchObject({
        pod: { status: "CONFIRMED" },
        share: { state: "CHARGED" },
      });
  });
  it("stays empty unless that's switched on", async () => {
    await start({});
    const { cookie } = await signIn("u1");
    expect(await (await app.request("/api/home", { headers: { cookie } })).json()).toMatchObject({
      open_carts: 0,
      sample_neighbors: false,
    });
  });
});

describe("a visitor to the public demo", () => {
  const visit = async () => {
    const r = await app.request("/api/auth/bilt/start");
    expect(r.headers.get("location")).toBe("/sign-in/finding");
    const cookie = cookiesOf(r);
    return async (path: string, body?: object) => {
      const x = await app.request(path, {
        method: body ? "POST" : "GET",
        headers: { cookie, "content-type": "application/json" },
        ...(body && { body: JSON.stringify(body) }),
      });
      return x.json();
    };
  };
  beforeEach(async () => {
    adapters = await createAdapters(loadConfig({}));
    adapters.cfg = { ...adapters.cfg, DATA_MODE: "live" };
    app = createApp(async () => adapters);
  });
  it("starts new, with an empty cart, and shares nothing with other visitors", async () => {
    expect((await app.request("/api/home")).status).toBe(401);
    const [one, two] = [await visit(), await visit()];
    expect(await one("/api/home")).toMatchObject({
      is_new: true,
      open_carts: 3,
      demo_account: true,
      saved: { cents: 0, carts: 0 },
      cart: { count: 0 },
    });
    await one("/api/cart/items", { product_id: "coffee-beans", qty: 2 });
    expect((await two("/api/cart")).count).toBe(0);
    const { best_match } = await one("/api/cart/matches");
    expect(best_match).toMatchObject({ label: "Tonight, 8 to 9 PM", total_cents: 1800 });
    expect((await one("/api/cart/make-whole", { pod_id: best_match.pod_id })).share.state).toBe("HELD");
    await two("/api/cart/items", { product_id: "coffee-beans", qty: 2 });
    expect((await two("/api/cart/matches")).best_match.total_cents).toBe(1800);
    expect((await two("/api/cart/make-whole", { pod_id: best_match.pod_id })).error.code).toBe("not_found");
  });
  it("can't get in with a user ID or a made-up key", async () => {
    const r = await app.request("/api/auth/bilt/start");
    const [key] = cookiesOf(r).split("=").slice(1);
    const id = `guest-${createHash("sha256").update(key!).digest("hex").slice(0, 24)}`;
    expect(await adapters.store.getMember(id)).not.toBeNull();
    for (const cookie of [`pod_guest=${id}`, "pod_guest=x", "pod_guest=demo-12f", "pod_guest="])
      expect((await app.request("/api/home", { headers: { cookie } })).status).toBe(401);
  });
  it("still finds open carts days later", () => {
    for (const at of ["2026-12-12T18:45:00-05:00", "2026-12-13T02:00:00-05:00", "2026-12-16T15:00:00-05:00"]) {
      const { pods } = neighborCarts(undefined, new Date(at));
      for (const p of pods) expect(Date.parse(p.closes_at) - Date.parse(at), p.label).toBeGreaterThan(29 * 60_000);
      expect(pods[0]!.label).toBe(at.includes("T18:45") ? "Tomorrow, 8 to 9 PM" : "Tonight, 8 to 9 PM");
      expect(pods.map((p) => p.total_cents)).toEqual([1800, 6420, 798]);
    }
  });
});

describe("two sample residents, for testing without Bilt", () => {
  beforeEach(async () => {
    adapters = await createAdapters(loadConfig({ SAMPLE_RESIDENTS: "on", SESSION_SECRET: "test-secret" }));
    adapters.cfg = { ...adapters.cfg, DATA_MODE: "live" };
    app = createApp(async () => adapters);
  });
  const enter = async (n: string) => {
    const r = await app.request(`/api/auth/bilt/start?as=${n}`);
    expect(r.headers.get("location")).toBe("/sign-in/finding");
    const cookie = cookiesOf(r);
    return async (path: string, body?: object) => {
      const x = await app.request(path, {
        method: body ? "POST" : "GET",
        headers: { cookie, "content-type": "application/json" },
        ...(body && { body: JSON.stringify(body) }),
      });
      return x.json();
    };
  };
  it("asks who you are, and nobody is signed in until they choose", async () => {
    for (const q of ["", "?as=3", "?as=constructor"]) {
      const r = await app.request(`/api/auth/bilt/start${q}`);
      expect(r.status).toBe(200);
      expect(r.headers.get("set-cookie")).toBeNull();
      expect(await r.text()).toMatch(/User 1[\s\S]*User 2/);
    }
    for (const cookie of ["", "pod_resident=sample-resident-1", "pod_resident=sample-resident-1.x"])
      expect((await app.request("/api/home", { headers: { cookie } })).status).toBe(401);
  });
  it("puts both in one building, where one joins the other's cart", async () => {
    const [one, two] = [await enter("1"), await enter("2")];
    expect(await one("/api/home")).toMatchObject({ open_carts: 0, demo_account: true });
    await one("/api/cart/items", { product_id: "coffee-beans", qty: 2 });
    expect((await two("/api/cart")).count).toBe(0);
    const window = (await one("/api/cart/matches")).new_cart.choices[0].id;
    const { pod } = await one("/api/cart/schedule", { window });
    await two("/api/cart/items", { product_id: "coffee-beans", qty: 2 });
    expect((await two("/api/cart/matches")).best_match.pod_id).toBe(pod.pod_id);
    expect((await two("/api/cart/make-whole", { pod_id: pod.pod_id })).share.state).toBe("HELD");
    const seen = await one(`/api/orders/${pod.pod_id}`);
    expect(seen.pod.total_cents).toBe(3996);
    expect(JSON.stringify(seen)).not.toMatch(/Sample User 2|sample-resident-2|Apt 4B/);
  });
  it("keeps a resident's cart when they sign in again", async () => {
    await (
      await enter("1")
    )("/api/cart/items", { product_id: "coffee-beans", qty: 2 });
    expect((await (await enter("1"))("/api/cart")).count).toBe(2);
  });
  it("is off unless switched on", async () => {
    adapters.cfg = { ...adapters.cfg, SAMPLE_RESIDENTS: "off" };
    const r = await app.request("/api/auth/bilt/start?as=1");
    expect(r.headers.get("set-cookie")).toContain("pod_guest=");
  });
});
