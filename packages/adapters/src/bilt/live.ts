import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { BiltMember, Lease } from "./index.ts";

/** One unit or lease as Bilt's MCP returns it. Every field is optional because the shapes vary by tool. */
type BiltUnit = {
  propertyId?: string;
  property_id?: string;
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
export function leaseFrom(raw: unknown): Lease | null {
  const data = ((raw as { data?: unknown })?.data ?? raw) as Record<string, BiltUnit[] | undefined>;
  const all = UNIT_LISTS.flatMap((k) => data?.[k] ?? []);
  const u = all.find((x) => x.isCurrentlySelected) ?? all[0];
  if (!u) return null;
  const a = u.address ?? {};
  const street = (a.street ?? a.street1 ?? a.line1 ?? "").trim();
  const address = [street, a.city, a.state, a.zip].filter(Boolean).join(", ");
  const name = u.propertyName?.trim() || street;
  // The building, never the unit: two neighbors must land on the same key.
  const key =
    u.propertyId ??
    u.property_id ??
    (u.propertyName ? `name:${u.propertyName}` : street && `addr:${street}|${a.zip ?? ""}`);
  if (!key || !name) return null;
  return {
    name: "",
    unit: u.unitName?.trim() || "Your unit",
    building_name: name,
    building_address: address || name,
    building_key: key,
    dropoff: "Package room, lobby",
  };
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
    const lease =
      leaseFrom(await this.call(access_token, "list_my_leases")) ??
      leaseFrom(await this.call(access_token, "get_all_units"));
    if (!lease) throw new NoHomeError();
    return lease;
  }
}
export class NoHomeError extends Error {
  constructor() {
    super("No home on this Bilt account");
  }
}
