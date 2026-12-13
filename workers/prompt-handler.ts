import { z } from "zod";
import { LiveString } from "../packages/adapters/src/string/live.ts";
import { setup } from "./env.ts";
import { runPrompt } from "./prompt.ts";

const Event = z.object({ Records: z.array(z.object({ body: z.string() })) });
const Body = z.object({ user_id: z.string(), prompt_id: z.string() });
export async function handler(event: unknown) {
  const { config, adapters } = await setup();
  const a = { ...adapters, string: new LiveString(config.STRING_API_KEY) };
  for (const { body } of Event.parse(event).Records) {
    const { user_id, prompt_id } = Body.parse(JSON.parse(body));
    const job = await a.store.getPrompt(user_id, prompt_id);
    // SQS can deliver twice. A finished job stays finished.
    if (!job || job.stage === "done") continue;
    const done = await runPrompt(a, job);
    console.log(JSON.stringify({ prompt_id, stage: done.stage, added: done.added.length }));
  }
}
