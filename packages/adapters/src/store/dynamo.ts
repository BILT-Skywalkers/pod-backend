import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type {
  BuildingRef,
  BrandVisit,
  BuildingStats,
  CartLine,
  DemoData,
  LedgerEntry,
  Member,
  Pod,
  PodOrder,
  Product,
  PromptJob,
  Share,
} from "../../../core/src/index.ts";
import { ConflictError, REPLACEABLE, type PropertyList, type Store } from "./types.ts";

type Item = Record<string, unknown>;
const key = {
  member: (u: string) => ({ PK: `USER#${u}`, SK: "PROFILE" }),
  cart: (u: string, id: string) => ({ PK: `USER#${u}`, SK: `CART#${id}` }),
  pod: (p: { building_hash: string; pod_id: string }) => ({ PK: `BLDG#${p.building_hash}`, SK: `POD#${p.pod_id}` }),
  share: (s: { pod_id: string; user_id: string }) => ({ PK: `POD#${s.pod_id}`, SK: `SHARE#${s.user_id}` }),
  ledger: (u: string, at: string) => ({ PK: `USER#${u}`, SK: `LEDGER#${at}` }),
  event: (id: string) => ({ PK: `EVT#${id}`, SK: "EVT" }),
  stats: (b: string, m: string) => ({ PK: `BLDG#${b}`, SK: `STATS#${m}` }),
  product: (id: string) => ({ PK: "CATALOG", SK: `PRODUCT#${id}` }),
  prompt: (u: string, id: string) => ({ PK: `USER#${u}`, SK: `PROMPT#${id}` }),
  visit: (u: string, id: string) => ({ PK: `USER#${u}`, SK: `VISIT#${id}` }),
  quota: (name: string) => ({ PK: `QUOTA#${name}`, SK: "QUOTA" }),
  order: (id: string) => ({ PK: `ORDER#${id}`, SK: "META" }),
  properties: (name_ref: string) => ({ PK: `PROPERTY#${name_ref}`, SK: "LIST" }),
  sample: (hash: string) => ({ PK: "SAMPLES", SK: `BLDG#${hash}` }),
  clock: { PK: "META", SK: "CLOCK" },
};
const strip = <T>(i: Item | undefined): T | null => {
  if (!i) return null;
  const { PK: _p, SK: _s, gsi_status: _g, gsi_closes: _c, ttl: _t, ...rest } = i;
  return rest as T;
};
// Deadline sweeps compare strings, so GSI1 sorts on UTC.
const podItem = (p: Pod) => ({
  ...key.pod(p),
  ...p,
  gsi_status: p.status,
  gsi_closes: new Date(p.closes_at).toISOString(),
});
const inList = (xs: string[]) => ({
  expr: xs.map((_, i) => `:f${i}`).join(", "),
  values: Object.fromEntries(xs.map((x, i) => [`:f${i}`, x])),
});

export interface DynamoOptions {
  table: string;
  region: string;
  credentials?: { accessKeyId: string; secretAccessKey: string };
  endpoint?: string;
}
export class DynamoStore implements Store {
  private db: DynamoDBDocumentClient;
  private table: string;
  constructor(o: DynamoOptions) {
    this.table = o.table;
    this.db = DynamoDBDocumentClient.from(
      new DynamoDBClient({
        region: o.region,
        ...(o.credentials && { credentials: o.credentials }),
        ...(o.endpoint && { endpoint: o.endpoint }),
      }),
      { marshallOptions: { removeUndefinedValues: true } },
    );
  }

  private async get<T>(Key: Item) {
    const r = await this.db.send(new GetCommand({ TableName: this.table, Key, ConsistentRead: true }));
    return strip<T>(r.Item);
  }
  private async rawQuery(pk: string, prefix: string): Promise<Item[]> {
    const out: Item[] = [];
    let start: Item | undefined;
    do {
      const r = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          ConsistentRead: true,
          ExclusiveStartKey: start,
          KeyConditionExpression: "PK = :p AND begins_with(SK, :s)",
          ExpressionAttributeValues: { ":p": pk, ":s": prefix },
        }),
      );
      out.push(...(r.Items ?? []));
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }
  private query = async <T>(pk: string, prefix: string) => (await this.rawQuery(pk, prefix)).map((i) => strip<T>(i)!);
  private put = async (Item: Item) => void (await this.db.send(new PutCommand({ TableName: this.table, Item })));
  private async conditional<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (e) {
      const name = (e as Error).name;
      if (name === "ConditionalCheckFailedException" || name === "TransactionCanceledException")
        throw new ConflictError((e as Error).message);
      throw e;
    }
  }

  getMember = (u: string) => this.get<Member>(key.member(u));
  putMember = (m: Member) => this.put({ ...key.member(m.user_id), ...m });
  listCart = async (u: string) =>
    (await this.query<CartLine>(`USER#${u}`, "CART#")).sort((a, b) => a.added_at.localeCompare(b.added_at));
  putCartLine = (u: string, l: CartLine) => this.put({ ...key.cart(u, l.product_id), ...l });
  async deleteCartLine(u: string, id: string) {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: key.cart(u, id) }));
  }

  listPods = (b: string) => this.query<Pod>(`BLDG#${b}`, "POD#");
  getPod = (building_hash: string, pod_id: string) => this.get<Pod>(key.pod({ building_hash, pod_id }));
  async createPod(p: Pod) {
    await this.conditional(() =>
      this.db.send(
        new PutCommand({ TableName: this.table, Item: podItem(p), ConditionExpression: "attribute_not_exists(PK)" }),
      ),
    );
  }
  async setPodStatus(
    p: Pick<Pod, "building_hash" | "pod_id">,
    from: Pod["status"][],
    to: Pod["status"],
    run_id?: string,
  ) {
    const f = inList(from);
    const claim = to === "LOCKED" && !!run_id;
    await this.conditional(() =>
      this.db.send(
        new UpdateCommand({
          TableName: this.table,
          Key: key.pod(p),
          UpdateExpression: `SET #s = :to, gsi_status = :to${claim ? ", run_id = :run" : ""}`,
          ConditionExpression: `#s IN (${f.expr})${run_id && !claim ? " AND run_id = :run" : ""}`,
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: { ":to": to, ...f.values, ...(run_id && { ":run": run_id }) },
        }),
      ),
    );
  }

  async closeSooner(p: Pick<Pod, "building_hash" | "pod_id">, closes_at: Date) {
    try {
      await this.conditional(() =>
        this.db.send(
          new UpdateCommand({
            TableName: this.table,
            Key: key.pod(p),
            UpdateExpression: "SET closes_at = :at, gsi_closes = :at",
            ConditionExpression: "#s = :open AND gsi_closes > :at",
            ExpressionAttributeNames: { "#s": "status" },
            ExpressionAttributeValues: { ":at": closes_at.toISOString(), ":open": "OPEN" },
          }),
        ),
      );
      return true;
    } catch (e) {
      if (e instanceof ConflictError) return false;
      throw e;
    }
  }

  getShare = (pod_id: string, user_id: string) => this.get<Share>(key.share({ pod_id, user_id }));
  listShares = (pod_id: string) => this.query<Share>(`POD#${pod_id}`, "SHARE#");
  async createShare(s: Share) {
    const f = inList(REPLACEABLE);
    await this.conditional(() =>
      this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { ...key.share(s), ...s },
          ConditionExpression: `attribute_not_exists(PK) OR #s IN (${f.expr})`,
          ExpressionAttributeNames: { "#s": "state" },
          ExpressionAttributeValues: f.values,
        }),
      ),
    );
  }
  async holdShare(k: Pick<Share, "share_id" | "pod_id" | "user_id" | "building_hash">, payment_id: string) {
    const s = await this.getShare(k.pod_id, k.user_id);
    if (!s) throw new ConflictError("no such share");
    await this.conditional(() =>
      this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.table,
                Key: key.share(k),
                UpdateExpression: "SET #s = :held, payment_id = :pay, retry_until = :null",
                ConditionExpression: "#s IN (:open, :retry) AND subtotal_cents = :sub AND share_id = :id",
                ExpressionAttributeNames: { "#s": "state" },
                ExpressionAttributeValues: {
                  ":held": "HELD",
                  ":pay": payment_id,
                  ":null": null,
                  ":open": "OPEN",
                  ":id": k.share_id,
                  ":retry": "RETRY",
                  ":sub": s.subtotal_cents,
                },
              },
            },
            {
              Update: {
                TableName: this.table,
                Key: key.pod(k),
                UpdateExpression: "ADD total_cents :d",
                ConditionExpression: s.retry_until ? "#s IN (:open, :locked)" : "#s = :open",
                ExpressionAttributeNames: { "#s": "status" },
                ExpressionAttributeValues: {
                  ":d": s.subtotal_cents,
                  ":open": "OPEN",
                  ...(s.retry_until && { ":locked": "LOCKED" }),
                },
              },
            },
          ],
        }),
      ),
    );
  }
  async releaseShare(k: Pick<Share, "pod_id" | "user_id" | "building_hash">, to: "RELEASED" | "DROPPED") {
    const s = await this.getShare(k.pod_id, k.user_id);
    if (!s) throw new ConflictError("no such share");
    await this.conditional(() =>
      this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.table,
                Key: key.share(k),
                UpdateExpression: "SET #s = :to",
                ConditionExpression: "#s = :held AND subtotal_cents = :sub",
                ExpressionAttributeNames: { "#s": "state" },
                ExpressionAttributeValues: { ":to": to, ":held": "HELD", ":sub": s.subtotal_cents },
              },
            },
            {
              Update: {
                TableName: this.table,
                Key: key.pod(k),
                UpdateExpression: "ADD total_cents :d",
                ConditionExpression: "attribute_exists(PK)",
                ExpressionAttributeValues: { ":d": -s.subtotal_cents },
              },
            },
          ],
        }),
      ),
    );
  }
  async setShareState(...[k, from, to, patch = {}]: Parameters<Store["setShareState"]>) {
    const f = inList(from);
    const extra = Object.entries(patch);
    await this.conditional(() =>
      this.db.send(
        new UpdateCommand({
          TableName: this.table,
          Key: key.share(k),
          UpdateExpression: `SET ${["#s = :to", ...extra.map(([n]) => `${n} = :p_${n}`)].join(", ")}`,
          ConditionExpression: `#s IN (${f.expr})`,
          ExpressionAttributeNames: { "#s": "state" },
          ExpressionAttributeValues: {
            ":to": to,
            ...f.values,
            ...Object.fromEntries(extra.map(([n, v]) => [`:p_${n}`, v])),
          },
        }),
      ),
    );
  }

  async unclaimEvent(id: string) {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: key.event(id) }));
  }
  async claimEvent(id: string) {
    try {
      const ttl = Math.floor(Date.now() / 1000) + 30 * 86_400;
      await this.conditional(() =>
        this.db.send(
          new PutCommand({
            TableName: this.table,
            Item: { ...key.event(id), ttl },
            ConditionExpression: "attribute_not_exists(PK)",
          }),
        ),
      );
      return true;
    } catch (e) {
      if (e instanceof ConflictError) return false;
      throw e;
    }
  }
  getProperties = async (name_ref: string) =>
    (await this.get<PropertyList>(key.properties(name_ref))) ?? { known: [], version: 0 };
  putProperties = async (name_ref: string, l: PropertyList) =>
    void (await this.conditional(() =>
      this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { ...key.properties(name_ref), known: l.known, version: l.version + 1 },
          ConditionExpression: l.version ? "#v = :v" : "attribute_not_exists(PK)",
          ...(l.version && {
            ExpressionAttributeNames: { "#v": "version" },
            ExpressionAttributeValues: { ":v": l.version },
          }),
        }),
      ),
    ));
  getPrompt = (u: string, id: string) => this.get<PromptJob>(key.prompt(u, id));
  putPrompt = (j: PromptJob) =>
    this.put({ ...key.prompt(j.user_id, j.prompt_id), ...j, ttl: Math.floor(Date.now() / 1000) + 86_400 });
  getVisit = (u: string, id: string) => this.get<BrandVisit>(key.visit(u, id));
  putVisit = (j: BrandVisit) =>
    this.put({ ...key.visit(j.user_id, j.visit_id), ...j, ttl: Math.floor(Date.now() / 1000) + 86_400 });
  async takeQuota(name: string, max: number) {
    try {
      await this.conditional(() =>
        this.db.send(
          new UpdateCommand({
            TableName: this.table,
            Key: key.quota(name),
            UpdateExpression: "ADD used :one SET #t = :ttl",
            ConditionExpression: "attribute_not_exists(used) OR used < :max",
            ExpressionAttributeNames: { "#t": "ttl" },
            ExpressionAttributeValues: { ":one": 1, ":max": max, ":ttl": Math.floor(Date.now() / 1000) + 2 * 86_400 },
          }),
        ),
      );
      return true;
    } catch (e) {
      if (e instanceof ConflictError) return false;
      throw e;
    }
  }
  listLedger = async (u: string) =>
    (await this.query<LedgerEntry>(`USER#${u}`, "LEDGER#")).sort((a, b) => b.at.localeCompare(a.at));
  putLedger = (e: LedgerEntry) => this.put({ ...key.ledger(e.user_id, e.at), ...e });
  async deleteLedger(u: string, at: string) {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: key.ledger(u, at) }));
  }
  getOrder = (pod_id: string) => this.get<PodOrder>(key.order(pod_id));
  putOrder = (o: PodOrder) => this.put({ ...key.order(o.pod_id), ...o });
  async addBuildingStats(building_hash: string, month: string, saved_cents: number) {
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: key.stats(building_hash, month),
        UpdateExpression:
          "SET building_hash = :b, #m = :m, demo = if_not_exists(demo, :f) ADD saved_cents :s, carts :one",
        ExpressionAttributeNames: { "#m": "month" },
        ExpressionAttributeValues: { ":b": building_hash, ":m": month, ":f": false, ":s": saved_cents, ":one": 1 },
      }),
    );
  }
  getBuildingStats = (b: string, m: string) => this.get<BuildingStats>(key.stats(b, m));
  listProducts = () => this.query<Product>("CATALOG", "PRODUCT#");
  getClockOffset = async () => (await this.get<{ offset_ms: number }>(key.clock))?.offset_ms ?? 0;

  private async batch(reqs: Item[]) {
    for (let i = 0; i < reqs.length; i += 25) {
      let pending: Item[] | undefined = reqs.slice(i, i + 25);
      for (let n = 0; pending?.length; n++) {
        if (n > 6) throw new Error("DynamoDB kept throttling the seed");
        if (n) await new Promise((r) => setTimeout(r, 100 * 2 ** n));
        const r = await this.db.send(new BatchWriteCommand({ RequestItems: { [this.table]: pending as never } }));
        pending = r.UnprocessedItems?.[this.table] as Item[] | undefined;
      }
    }
  }
  addRealBuilding = (b: BuildingRef) => this.put({ ...key.sample(b.hash), ...b });
  realBuildings = () => this.query<BuildingRef>("SAMPLES", "BLDG#");
  /** Back to the starting carts. Also empties the cart and savings of members who had joined one there. */
  async resetBuilding(hash: string, d: Pick<DemoData, "pods" | "shares">) {
    const pods = await this.rawQuery(`BLDG#${hash}`, "POD#");
    const shares = (await Promise.all(pods.map((p) => this.rawQuery(`POD#${p.pod_id}`, "SHARE#")))).flat();
    const users = [...new Set(shares.filter((s) => !s.demo).map((s) => s.user_id as string))];
    const rest = await Promise.all([
      ...pods.map((p) => this.rawQuery(`ORDER#${p.pod_id}`, "META")),
      ...users.flatMap((u) => [this.rawQuery(`USER#${u}`, "CART#"), this.rawQuery(`USER#${u}`, "LEDGER#")]),
    ]);
    await this.batch(
      [...pods, ...shares, ...rest.flat()].map(({ PK, SK }) => ({ DeleteRequest: { Key: { PK, SK } } })),
    );
    await this.batch(
      [...d.pods.map(podItem), ...d.shares.map((s) => ({ ...key.share(s), ...s }))].map((Item) => ({
        PutRequest: { Item },
      })),
    );
  }
  async seed(d: DemoData, offset_ms: number) {
    // Every cart in the demo building goes, including ones opened while demoing.
    const pods = await this.rawQuery(`BLDG#${d.stats.building_hash}`, "POD#");
    const ids = new Set([...pods, ...d.pods].map((p) => p.pod_id as string));
    const stale = (
      await Promise.all([
        ...d.members.flatMap((m) => [
          this.rawQuery(`USER#${m.user_id}`, "CART#"),
          this.rawQuery(`USER#${m.user_id}`, "LEDGER#"),
          this.rawQuery(`USER#${m.user_id}`, "VISIT#"),
        ]),
        ...[...ids].flatMap((id) => [this.rawQuery(`POD#${id}`, "SHARE#"), this.rawQuery(`ORDER#${id}`, "META")]),
      ])
    ).flat();
    await this.batch([...pods, ...stale].map(({ PK, SK }) => ({ DeleteRequest: { Key: { PK, SK } } })));
    const items: Item[] = [
      ...d.members.map((m) => ({ ...key.member(m.user_id), ...m })),
      ...d.pods.map(podItem),
      ...d.shares.map((s) => ({ ...key.share(s), ...s })),
      ...d.cart.map((l) => ({ ...key.cart(d.members[0]!.user_id, l.product_id), ...l })),
      ...d.ledger.map((e) => ({ ...key.ledger(e.user_id, e.at), ...e })),
      ...d.catalog.map((p) => ({ ...key.product(p.product_id), ...p })),
      { ...key.stats(d.stats.building_hash, d.stats.month), ...d.stats },
      { ...key.clock, offset_ms },
    ];
    await this.batch(items.map((Item) => ({ PutRequest: { Item } })));
  }
}
