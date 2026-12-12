import type { PublicPod, PublicPrompt } from "../../packages/core/src/index.ts";
import { z } from "zod";
import type { Service } from "./service.ts";

/** Everything that can ever go down the socket: pod totals and the member's own prompt progress. */
export type LiveMessage = { type: "pod"; pod: PublicPod } | { type: "prompt"; prompt: PublicPrompt };
const Subscribe = z.object({
  pods: z.array(z.string().max(80)).max(20).default([]),
  prompt: z.string().max(80).nullish(),
});

export interface Socket {
  send(text: string): void;
}
/** One per connection. Polls what the member subscribed to and sends only what changed. */
export function createLive(s: Pick<Service, "publicPod" | "promptStatus">, user: string, socket: Socket) {
  let want: z.infer<typeof Subscribe> = { pods: [] };
  const sent = new Map<string, string>();
  let busy = false;
  const push = (key: string, m: LiveMessage) => {
    const text = JSON.stringify(m);
    if (sent.get(key) === text) return;
    sent.set(key, text);
    socket.send(text);
  };
  return {
    receive(text: string) {
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return;
      }
      const r = Subscribe.safeParse(body);
      if (r.success) want = r.data;
    },
    async tick() {
      if (busy) return;
      busy = true;
      try {
        await Promise.all([
          ...want.pods.map(async (id) => {
            const pod = await s.publicPod(user, id);
            if (pod) push(id, { type: "pod", pod });
          }),
          want.prompt &&
            s.promptStatus(user, want.prompt).then((prompt) => {
              push(prompt.prompt_id, { type: "prompt", prompt });
              if (prompt.stage === "done" || prompt.stage === "failed") want.prompt = null;
            }),
        ]);
      } catch (e) {
        console.error("live update failed", e instanceof Error ? e.message : e);
      } finally {
        busy = false;
      }
    },
  };
}
