import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { BiltMember, Lease } from "./index.ts";

/** One unit or lease as Bilt's MCP returns it. Every field is optional because the shapes vary by tool. */
type BiltUnit = {
  propertyId?: string | number;
  property_id?: string | number;
  propertyName?: string;
  unitName?: string;
  isCurrentlySelected?: boolean;
  address?: { street?: string; street1?: string; line1?: string; city?: string; state?: string; zip?: string };
};
const UNIT_LISTS = [
  "leases",
  "inNetworkRentals",
  "outOfNetworkRentals",
  "inNetworkMortgages",
  "outOfNetworkMortgages",
  "unclassifiedOutOfNetworkUnits",
] as const;

/** Picks the member's current home from `list_my_leases` or, failing that, `get_all_units`. */
export function leaseFrom(raw: unknown, building?: string): Lease | null {
  const data = ((raw as { data?: unknown })?.data ?? raw) as Record<string, BiltUnit[] | undefined>;
  const all = UNIT_LISTS.flatMap((k) => data?.[k] ?? []).filter(
    (x) => !building || x.propertyName?.trim() === building,
  );
  const u = all.find((x) => x.isCurrentlySelected) ?? all[0];
  if (!u) return null;
  const a = u.address ?? {};
  const street = (a.street ?? a.street1 ?? a.line1 ?? "").trim();
  const address = [street, a.city, a.state, a.zip].filter(Boolean).join(", ");
  const name = u.propertyName?.trim() || street;
  if (!name) return null;
  const id = u.propertyId ?? u.property_id;
  // Never the street: it can include the unit, and two neighbors must match.
  const place = a.zip ? a.zip.trim().slice(0, 5) : [a.city, a.state].filter(Boolean).join(", ");
  return {
    name: "",
    unit: u.unitName?.trim() || "Your unit",
    building_name: name,
    building_address: address || name,
    ...(id != null && id !== "" && { property_id: String(id) }),
    ...(place && { place }),
    dropoff: "Package room, lobby",
  };
}
const precise = (l: Lease | null) => Boolean(l?.property_id || l?.place);

/** The lease, with the same building's ID or address from the member's units when those have it. */
export function betterLease(lease: Lease | null, units: unknown): Lease | null {
  if (!lease) return leaseFrom(units);
  const same = leaseFrom(units, lease.building_name);
  return same && precise(same) ? { ...same, unit: lease.unit } : lease;
}

/** Reads the signed-in member's lease through the Bilt Member MCP. One sign-in costs one or two calls. */
export class LiveBiltMember implements BiltMember {
  readonly mode = "live" as const;
  private mcpUrl: string;
  constructor(mcpUrl: string) {
    this.mcpUrl = mcpUrl;
  }

  private async call(token: string, name: string): Promise<unknown> {
    const client = new Client({ name: "pod", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(this.mcpUrl), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    try {
      const r = (await client.callTool({ name, arguments: {} })) as { content?: { type: string; text?: string }[] };
      const text = r.content?.find((c) => c.type === "text")?.text;
      return text ? JSON.parse(text) : null;
    } finally {
      await client.close();
    }
  }

  /**
   * Bilt's sign-in doesn't share the email, so look for it in the member's own profile through the MCP: only the
   * profile tools named below, never anything financial or about other people. Logs tool names, never the email.
   */
  async readEmail(access_token: string): Promise<string | null> {
    const client = new Client({ name: "pod", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(this.mcpUrl), {
        requestInit: { headers: { Authorization: `Bearer ${access_token}` } },
      }),
    );
    try {
      const { tools } = await client.listTools();
      // Only tools that are the member's own profile, by exact name. Never credit, cards, trips, payments, rent or
      // other people: Pod promises members it doesn't read those, so a name that merely says "user" isn't enough.
      const PROFILE_TOOLS = [
        "get_member_profile",
        "get_user_profile",
        "get_my_profile",
        "get_profile",
        "get_loyalty_user",
      ];
      const candidates = PROFILE_TOOLS.flatMap((n) =>
        tools.filter((t) => t.name === n && !(t.inputSchema?.required ?? []).length),
      );
      console.log(
        `Bilt MCP: looking for the email in ${candidates.map((t) => t.name).join(", ") || "no profile tool"}`,
      );
      for (const t of candidates) {
        const r = (await client.callTool({ name: t.name, arguments: {} }).catch(() => null)) as {
          content?: { type: string; text?: string }[];
        } | null;
        const text = r?.content?.find((c) => c.type === "text")?.text;
        const found = text ? emailIn(text) : null;
        // Names only, never values, so we can see what Bilt shares without printing anyone's data.
        if (!found) console.log(`Bilt MCP: ${t.name} has no email; its fields are: ${fieldNames(text)}`);
        if (found) {
          console.log(`Bilt MCP: email found in ${t.name}`);
          return found;
        }
      }
      return null;
    } finally {
      await client.close();
    }
  }

  async readLease(access_token: string): Promise<Lease> {
    // A home added outside the Bilt Alliance may show up only as a unit, not a lease.
    const lease = leaseFrom(await this.call(access_token, "list_my_leases"));
    if (lease && precise(lease)) return lease;
    // Leases can come with only the building's name, so look for its ID or address among the member's units.
    const units = await this.call(access_token, "get_all_units").catch((e) => {
      if (!lease) throw e;
      return null;
    });
    const home = betterLease(lease, units);
    if (!home) throw new NoHomeError();
    return home;
  }
}
/** The field names in a tool's reply (nested ones as a.b), without any values. */
export function fieldNames(text: string | undefined): string {
  if (!text) return "(empty reply)";
  const walk = (v: unknown, p: string): string[] =>
    v && typeof v === "object"
      ? Object.entries(v).flatMap(([k, x]) => {
          const name = Array.isArray(v) ? `${p}[]` : `${p}${p ? "." : ""}${k}`;
          return [...(Array.isArray(v) ? [] : [name]), ...walk(x, name)];
        })
      : [];
  try {
    return [...new Set(walk(JSON.parse(text), ""))].join(", ") || "(no fields)";
  } catch {
    return "(plain text, not JSON)";
  }
}

/** The first value under an email-like key, in JSON or plain text from a tool. */
export function emailIn(text: string): string | null {
  const ok = (v: unknown) => typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
  const walk = (v: unknown): string | null => {
    if (!v || typeof v !== "object") return null;
    for (const [k, x] of Object.entries(v))
      if (/^(e-?mail|email_?address|primary_?email)$/i.test(k) && ok(x)) return (x as string).trim();
    for (const x of Object.values(v)) {
      const f = walk(x);
      if (f) return f;
    }
    return null;
  };
  try {
    return walk(JSON.parse(text));
  } catch {
    return text.match(/e-?mail[^:\n]*:\s*([^\s@,;]+@[^\s@,;]+\.[^\s@,;]+)/i)?.[1] ?? null;
  }
}

export class NoHomeError extends Error {
  constructor() {
    super("No home on this Bilt account");
  }
}
