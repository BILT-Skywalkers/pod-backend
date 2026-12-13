import type { Adapters, PodCloser } from "../../packages/adapters/src/index.ts";
import { ConflictError } from "../../packages/adapters/src/index.ts";
import { neighborCarts, type Member } from "../../packages/core/src/index.ts";

/**
 * For the demo: a real Bilt building has no neighbors on Pod yet, so there would be no cart to join. The first member
 * to sign in finds sample carts there, marked as demo data. The building, unit and everything the member does are real.
 */
export async function openSampleCarts(a: Adapters, closer: PodCloser, m: Member) {
  if (a.cfg.SAMPLE_NEIGHBORS !== "on" || (await a.store.listPods(m.building_hash)).length) return;
  const offset = await a.store.getClockOffset();
  const building = { hash: m.building_hash, name: m.building_name };
  await a.store.addSampleBuilding(building);
  const { pods, shares } = neighborCarts(building);
  for (const p of pods) {
    const closes = Date.parse(p.closes_at) - offset;
    if (closes < Date.now() + 15 * 60_000) continue;
    try {
      await a.store.createPod(p);
    } catch (e) {
      if (e instanceof ConflictError) continue; // a neighbor signed in at the same moment
      throw e;
    }
    for (const s of shares) if (s.pod_id === p.pod_id) await a.store.createShare(s);
    await closer.schedule(p, new Date(closes));
  }
}
