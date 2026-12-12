import { z } from "zod";
import { adapters } from "./env.ts";
import { createLifecycle } from "./lifecycle.ts";

const Input = z.object({
  step: z.enum(["lock", "charge", "order", "confirm", "unwind", "release"]),
  building_hash: z.string(),
  pod_id: z.string(),
  force: z.boolean(),
  drill: z.enum(["none", "order_fails"]),
  run_id: z.string(),
  started_at: z.string(),
});
/** One step of the PodLifecycle state machine. Returns the name of the next one. */
export async function handler(event: unknown) {
  const { step, ...i } = Input.parse(event);
  const next = await createLifecycle(await adapters())[step](i);
  console.log(JSON.stringify({ pod_id: i.pod_id, run_id: i.run_id, step, next }));
  return next;
}
