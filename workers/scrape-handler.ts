import { z } from "zod";
import { LiveString } from "../packages/adapters/src/string/live.ts";
import { setup } from "./env.ts";
import { runPriceCheck } from "./price-check.ts";

const Event = z.object({ Records: z.array(z.object({ body: z.string() })) });
const Body = z.object({ user_id: z.string(), check_id: z.string() });
export async function handler(event: unknown) {
  const { config, adapters } = await setup();
  const a = { ...adapters, string: new LiveString(config.STRING_API_KEY) };
  for (const { body } of Event.parse(event).Records) {
    const { user_id, check_id } = Body.parse(JSON.parse(body));
    const job = await a.store.getPriceCheck(user_id);
    if (job?.check_id !== check_id || job.stage !== "queued") continue;
    const done = await runPriceCheck(a, job);
    console.log(JSON.stringify({ check_id, stage: done.stage, total_cents: done.total_cents }));
  }
}
