import type { Adapters, PodCloser } from "../../packages/adapters/src/index.ts";
import { ConflictError } from "../../packages/adapters/src/index.ts";
import { neighborCarts, nextWindow, type Member } from "../../packages/core/src/index.ts";

/**
 * For the demo: a building with no carts on Pod yet would leave nothing to join. The first member there finds sample
 * carts, marked as demo data. Visitors to the public demo always get them; real Bilt buildings only when switched on.
 */
export async function openSampleCarts(a: Adapters, closer: PodCloser, m: Member) {
  const building = { hash: m.building_hash, name: m.building_name };
  if (!m.demo) await a.store.addRealBuilding(building);
  if ((!m.demo && a.cfg.SAMPLE_NEIGHBORS !== "on") || (await a.store.listPods(m.building_hash)).length) return;
  const offset = await a.store.getClockOffset();
  const at = new Date(Date.now() + offset);
  // On the fixed demo clock the carts match the design. In real time, the first one closes soon enough to watch.
  const { pods, shares } = neighborCarts(building, at, offset ? undefined : nextWindow(at, a.cfg.CART_WINDOW_MINUTES));
  await Promise.all(
    pods.map(async (p) => {
      try {
        await a.store.createPod(p);
      } catch (e) {
        if (e instanceof ConflictError) return; // a neighbor signed in at the same moment
        throw e;
      }
      await Promise.all(shares.filter((s) => s.pod_id === p.pod_id).map((s) => a.store.createShare(s)));
      await closer.schedule(p, new Date(Date.parse(p.closes_at) - offset));
    }),
  );
}
