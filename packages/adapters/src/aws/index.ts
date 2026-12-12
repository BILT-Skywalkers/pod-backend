import type { Pod } from "../../../core/src/index.ts";

type PodKey = Pick<Pod, "building_hash" | "pod_id">;
/** What the lifecycle workflow is started with. Only identifiers: it reads everything else itself. */
export interface CloseInput extends PodKey {
  /** Close before the deadline: an order on its own has nobody to wait for. */
  force?: boolean;
  /** Rehearsal only. Ignored unless Bilt Checkout is the mock. */
  drill?: "order_fails";
}
/** Starts the lifecycle workflow. The web server can start it, but never moves money itself. */
export interface PodCloser {
  schedule(p: PodKey, real_time: Date): Promise<void>;
  closeNow(i: CloseInput): Promise<void>;
}

/** Hands a job to a worker. */
export interface Queue {
  send(job: Record<string, string>): Promise<void>;
}

/** Private files: packing lists and raw pages. */
export interface Files {
  putJson(key: string, value: unknown): Promise<void>;
}
export class MemoryFiles implements Files {
  readonly files = new Map<string, unknown>();
  putJson = async (key: string, value: unknown) => void this.files.set(key, structuredClone(value));
}
