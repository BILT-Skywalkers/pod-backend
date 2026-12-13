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
export class NoHomeError extends Error {
  constructor() {
    super("No home on this Bilt account");
  }
}
