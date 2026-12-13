import { z } from "zod";
import { LiveString } from "../packages/adapters/src/string/live.ts";
import { setup } from "./env.ts";
import { runBrandVisit } from "./brands.ts";

const Event = z.object({ Records: z.array(z.object({ body: z.string() })) });
const Body = z.object({ user_id: z.string(), visit_id: z.string() });
export async function handler(event: unknown) {
  const { config, adapters } = await setup();
  const a = { ...adapters, string: new LiveString(config.STRING_API_KEY) };
  for (const { body } of Event.parse(event).Records) {
    const { user_id, visit_id } = Body.parse(JSON.parse(body));
    const job = await a.store.getVisit(user_id, visit_id);
    if (job?.stage !== "queued") continue;
    const done = await runBrandVisit(a, job);
    console.log(JSON.stringify({ visit_id, stage: done.stage, products: done.products.length }));
  }
}
