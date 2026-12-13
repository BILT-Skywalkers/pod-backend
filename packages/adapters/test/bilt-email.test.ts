import http from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emailIn, fieldNames, LiveBiltMember } from "../src/index.ts";

const called: string[] = [];
let server: http.Server;
let url = "";
beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    const s = new McpServer({ name: "fake-bilt", version: "1" });
    const tool = (name: string, text: string) =>
      s.tool(name, async () => (called.push(name), { content: [{ type: "text" as const, text }] }));
    tool("list_my_leases", JSON.stringify({ leases: [] }));
    tool("freeze_bilt_card", "frozen"); // must never be called
    tool("get_user_credit_score", JSON.stringify({ score: 800, email: "x@y.co" })); // private: must never be called
    tool("get_bilt_card_account_summary", JSON.stringify({ email: "x@y.co" })); // private: must never be called
    tool("get_authorized_users", JSON.stringify({ users: [{ email: "x@y.co" }] })); // other people: never
    tool("get_points_balance", JSON.stringify({ points: 120 }));
    tool("get_member_profile", JSON.stringify({ data: { firstName: "Rhea", contact: { email: "rhea@example.com" } } }));
    const t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await s.connect(t);
    let body = "";
    for await (const c of req) body += c;
    await t.handleRequest(req, res, body ? JSON.parse(body) : undefined);
  });
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/mcp`;
});
afterAll(() => server.close());

describe("member email from the Bilt MCP", () => {
  it("reads it from a profile tool, and never calls a tool that changes anything", async () => {
    expect(await new LiveBiltMember(url).readEmail("token")).toBe("rhea@example.com");
    expect(called).toContain("get_member_profile");
    expect(called).toEqual(["get_member_profile"]);
  });
  it("finds an email under the usual keys, in JSON or text", () => {
    expect(emailIn(JSON.stringify({ user: { emailAddress: "a@b.co" } }))).toBe("a@b.co");
    expect(emailIn(JSON.stringify({ email: "not an email" }))).toBeNull();
    expect(emailIn("Name: Rhea\nEmail: r@x.io")).toBe("r@x.io");
    expect(emailIn(JSON.stringify({ points: 3 }))).toBeNull();
  });

  it("lists field names without values", () => {
    const names = fieldNames(JSON.stringify({ data: { firstName: "Rhea", programs: [{ name: "Hyatt", id: "9" }] } }));
    expect(names).toBe("data, data.firstName, data.programs, data.programs[].name, data.programs[].id");
    expect(names).not.toContain("Rhea");
    expect(names).not.toContain("Hyatt");
  });
});
