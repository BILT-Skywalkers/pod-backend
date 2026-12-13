import {
  paymentsFor,
  type Adapters,
  type CloseInput,
  isBiltPayment,
  orderConfirmedEmail,
  type PodCloser,
} from "../packages/adapters/src/index.ts";
import { DEMO_USER_ID, STORE, type Pod, type Share } from "../packages/core/src/index.ts";
import { createService } from "../netlify/server/service.ts";

/**
 * The only code that captures, voids or refunds. Step Functions calls one step at a time and repeats a step that
 * throws, so each step re-reads its state and can run twice without harm. Every move needs the run_id that locked the
 * pod, so a second run started for the same pod does nothing.
 */
export type Step = "lock" | "charge" | "order" | "confirm" | "unwind" | "release";
export type Next = "wait" | "charge" | "order" | "confirm" | "unwind" | "release" | "skip" | "done";
export interface StepInput extends Omit<CloseInput, "drill"> {
  run_id: string;
  drill?: CloseInput["drill"] | "none";
  /** When the run began, in real time. */
  started_at: string;
}
const GRACE_MS = 15 * 60_000;
const ORDER_PATIENCE_MS = 30 * 60_000;
const RELEASE_PATIENCE_MS = 3 * 3_600_000;

export function createLifecycle(a: Adapters): Record<Step, (i: StepInput) => Promise<Next>> {
  const { store } = a;
  const service = createService(a, null);
  const now = async () => new Date(Date.now() + (await store.getClockOffset()));
  const shares = async (pod_id: string) =>
    (await store.listShares(pod_id)).sort((x, y) => x.joined_at.localeCompare(y.joined_at));
  async function mine(i: StepInput): Promise<Pod> {
    const pod = await store.getPod(i.building_hash, i.pod_id);
    if (!pod) throw new Error(`no such pod ${i.pod_id}`);
    return pod;
  }
  /** Takes back the pending saving and puts the groceries back in the member's cart, unless they re-added them. */
  async function undo(s: Share) {
    await store.deleteLedger(s.user_id, s.joined_at);
    const [known, cart] = await Promise.all([store.listProducts(), store.listCart(s.user_id)]);
    const ids = new Set(known.map((p) => p.product_id));
    const has = new Set(cart.map((l) => l.product_id));
    await Promise.all(
      s.lines
        .filter((l) => (l.brand || ids.has(l.product_id)) && !has.has(l.product_id))
        .map(({ product_id, qty, unit_price_cents, brand }) =>
          store.putCartLine(s.user_id, {
            product_id,
            qty,
            unit_price_cents,
            state: "active",
            added_by: "member",
            added_at: s.joined_at,
            ...(brand && { brand }),
          }),
        ),
    );
  }
  /** Out before charging. A payment that may still turn into a hold is left for the release step. */
  const drop = (s: Share) => store.setShareState(s, ["OPEN", "RETRY"], s.payment_id ? "RELEASE_DUE" : "DROPPED");

  /** Refunds any Bilt page the member left open and paid later. Returns how many could still be paid. */
  async function returnStrays(s: Share) {
    const open: string[] = [];
    for (const id of s.stray_payments ?? []) {
      if (id === s.payment_id && s.state !== "DROPPED") continue;
      try {
        const pay = paymentsFor(a, id);
        const status = await pay.getStatus(id);
        if (status === "paid") await pay.refund(id, "full", `refund_${id}`);
        else if (status !== "failed" && status !== "refunded") open.push(id);
      } catch (e) {
        console.error("stray payment", id, e instanceof Error ? e.message : e);
        open.push(id);
      }
    }
    if (open.length !== (s.stray_payments ?? []).length)
      await store.setShareState(s, [s.state], s.state, { stray_payments: open });
    return open.length;
  }

  return {
    /** Closes the pod, waits out card retries, then checks the minimum. Runs again after each wait. */
    async lock(i) {
      let pod = await mine(i);
      const at = await now();
      if (pod.status === "OPEN") {
        if (!i.force && at.getTime() < Date.parse(pod.closes_at)) return "skip";
        // Anyone whose hold just went through still counts.
        for (const s of await shares(i.pod_id))
          if (s.payment_id && (s.state === "OPEN" || isBiltPayment(s.payment_id)))
            await service.paymentChanged({ ...s, payment_id: s.payment_id }).catch((e) => console.error("settle", e));
        await store.setPodStatus(pod, ["OPEN"], "LOCKED", i.run_id);
        const until = new Date(at.getTime() + GRACE_MS).toISOString();
        for (const s of await shares(i.pod_id))
          if (s.state === "OPEN") await store.setShareState(s, ["OPEN"], "OPEN", { retry_until: until });
        pod = await mine(i);
      }
      if (pod.run_id !== i.run_id) return "skip";
      if (pod.status === "CHARGING") return "charge";
      if (pod.status !== "LOCKED") return "skip";

      const undecided = (await shares(i.pod_id)).filter((s) => s.state === "OPEN" || s.state === "RETRY");
      const waiting = undecided.filter(
        (s) =>
          s.retry_until &&
          Date.parse(s.retry_until) > at.getTime() &&
          // Trying again alone starts a new order, so only a bank check is worth waiting for.
          (pod.kind === "shared" || s.state === "OPEN"),
      );
      if (waiting.length) {
        for (const s of waiting)
          if (s.payment_id && (s.state === "OPEN" || isBiltPayment(s.payment_id)))
            await service.paymentChanged({ ...s, payment_id: s.payment_id }).catch((e) => console.error("settle", e));
        return "wait";
      }
      for (const s of undecided) await drop(s);
      pod = await mine(i);
      const held = (await shares(i.pod_id)).some((s) => s.state === "HELD");
      if (!held || pod.total_cents < pod.minimum_cents) return "unwind";
      await store.setPodStatus(pod, ["LOCKED"], "CHARGING", i.run_id);
      return "charge";
    },

    async charge(i) {
      let pod = await mine(i);
      if (pod.run_id !== i.run_id) return "skip";
      if (pod.status === "CHARGED") return "order";
      if (pod.status !== "CHARGING") return "skip";
      for (const s of await shares(i.pod_id)) {
        if (s.state !== "HELD" || !s.payment_id) continue;
        const pay = paymentsFor(a, s.payment_id);
        let status;
        try {
          status = (await pay.capture(s.payment_id, `capture_${s.share_id}`)).status;
        } catch (e) {
          // The charge may have gone through anyway, so ask before deciding.
          status = await pay.getStatus(s.payment_id);
          console.error("capture failed", s.share_id, status, e instanceof Error ? e.message : e);
        }
        if (status === "paid") await store.setShareState(s, ["HELD"], "CHARGED");
        else if (status === "failed" || status === "voided") {
          await undo(s);
          await store.releaseShare(s, "DROPPED");
        } else throw new Error(`capture of ${s.share_id} is ${status}`);
      }
      pod = await mine(i);
      const charged = (await shares(i.pod_id)).some((s) => s.state === "CHARGED");
      if (!charged || pod.total_cents < pod.minimum_cents) return "unwind";
      await store.setPodStatus(pod, ["CHARGING"], "CHARGED", i.run_id);
      return "order";
    },

    /**
     * One order per pod, tried twice. Only a definite "failed" from Bilt leads to a second try or a refund. If the
     * outcome is unknown this throws, and a person has to look: refunding could give away groceries already on the way.
     */
    async order(i) {
      const pod = await mine(i);
      if (pod.run_id !== i.run_id) return "skip";
      if (pod.status === "ORDERED") return "confirm";
      if (pod.status !== "CHARGED") return "skip";
      let order = await store.getOrder(i.pod_id);
      if (order?.run_id !== i.run_id) order = null;
      if (order?.status === "pending") {
        order = { ...order, status: await a.checkout.getStatus(order.session_id) };
        await store.putOrder(order);
      }
      while (!order || (order.status === "failed" && order.attempt < 2)) {
        const attempt: number = (order?.attempt ?? 0) + 1;
        const qty = new Map<string, number>();
        for (const s of await shares(i.pod_id))
          if (s.state === "CHARGED")
            for (const l of s.lines) qty.set(l.product_id, (qty.get(l.product_id) ?? 0) + l.qty);
        const buyer = (await shares(i.pod_id)).find((s) => s.state === "CHARGED")!;
        const placed =
          i.drill === "order_fails" && a.checkout.mode === "mock"
            ? { session_id: `drill_${attempt}`, status: "failed" as const }
            : await a.checkout.placeOrder({
                pod_id: i.pod_id,
                dropoff: (await store.getMember(buyer.user_id))?.dropoff ?? "Lobby",
                lines: [...qty].map(([product_id, n]) => ({ product_id, qty: n })),
                idempotency_key: `order_${i.run_id}_${attempt}`,
              });
        order = { pod_id: i.pod_id, run_id: i.run_id, attempt, ...placed, placed_at: new Date().toISOString() };
        await store.putOrder(order);
      }
      if (order.status === "failed") return "unwind";
      if (order.status === "pending") {
        if (Date.now() - Date.parse(order.placed_at) > ORDER_PATIENCE_MS)
          throw new Error(`Bilt order ${order.session_id} is still pending`);
        return "wait";
      }
      await store.setPodStatus(pod, ["CHARGED"], "ORDERED", i.run_id);
      return "confirm";
    },

    async confirm(i) {
      const pod = await mine(i);
      if (pod.run_id !== i.run_id || pod.status !== "ORDERED") return pod.status === "CONFIRMED" ? "release" : "skip";
      const inOrder = (await shares(i.pod_id)).filter((s) => s.state === "CHARGED");
      const bags = await Promise.all(
        inOrder.map(async (s, n) => {
          await store.setShareState(s, ["CHARGED"], "CHARGED", { bag_no: n + 1 });
          const entry = (await store.listLedger(s.user_id)).find((e) => e.at === s.joined_at);
          if (entry) await store.putLedger({ ...entry, status: "saved" });
          const unit = (await store.getMember(s.user_id))?.unit ?? "";
          return { bag: n + 1, unit, items: s.lines.map((l) => ({ name: l.name, qty: l.qty })) };
        }),
      );
      await a.files.putJson(`packing/${i.pod_id}/${i.run_id}.json`, {
        pod_id: i.pod_id,
        window: pod.window_label,
        bags,
      });
      await store.setPodStatus(pod, ["ORDERED"], "CONFIRMED", i.run_id);
      if (pod.kind === "shared")
        await store.addBuildingStats(
          pod.building_hash,
          (await now()).toISOString().slice(0, 7),
          inOrder.reduce((n, s) => n + s.saved_cents, 0),
        );
      for (const s of inOrder)
        await a.notifier.send(
          s.user_id,
          pod.store === STORE ? `Your groceries are ordered: ${pod.window_label}.` : `Your ${pod.label} is placed.`,
        );
      await emailConfirmations(a, pod, inOrder);
      return "release";
    },

    /** Nothing was ordered: release every hold and refund every charge. */
    async unwind(i) {
      const pod = await mine(i);
      if (pod.run_id !== i.run_id) return "skip";
      if (pod.status !== "CANCELED")
        await store.setPodStatus(pod, ["LOCKED", "CHARGING", "CHARGED"], "CANCELED", i.run_id);
      const stuck: string[] = [];
      for (const s of await shares(i.pod_id)) {
        try {
          if (s.state === "OPEN" || s.state === "RETRY") await drop(s);
          if (!s.payment_id || (s.state !== "HELD" && s.state !== "CHARGED")) continue;
          const pay = paymentsFor(a, s.payment_id);
          // A capture that timed out can leave a HELD share that Whop has really charged.
          const taken = s.state === "CHARGED" || (await pay.getStatus(s.payment_id)) === "paid";
          if (taken) await pay.refund(s.payment_id, "full", `refund_${s.share_id}`);
          else {
            const { status } = await pay.void(s.payment_id, `void_${s.share_id}`);
            if (status !== "voided") throw new Error(`void is ${status}`);
          }
          await undo(s);
          if (s.state === "HELD" && !taken) await store.releaseShare(s, "RELEASED");
          else await store.setShareState(s, ["HELD", "CHARGED"], "REFUNDED", { refunded_cents: s.pay_cents });
          await a.notifier.send(
            s.user_id,
            taken
              ? "Your cart couldn't be ordered, so we refunded you."
              : "Your cart didn't go ahead. You weren't charged.",
          );
        } catch (e) {
          console.error("unwind failed", s.share_id, e instanceof Error ? e.message : e);
          stuck.push(s.share_id);
        }
      }
      if (stuck.length) throw new Error(`still to refund or release: ${stuck.join(", ")}`);
      return "release";
    },

    /** Cleans up holds that came through too late to count. Repeats while a bank check could still finish. */
    async release(i) {
      let left = 0;
      for (const s of await shares(i.pod_id)) {
        left += await returnStrays(s);
        if (s.state !== "RELEASE_DUE") continue;
        try {
          if (s.payment_id) {
            const pay = paymentsFor(a, s.payment_id);
            let status = await pay.getStatus(s.payment_id);
            if (status === "authorized") ({ status } = await pay.void(s.payment_id, `void_${s.share_id}`));
            if (status === "paid") {
              await pay.refund(s.payment_id, "full", `refund_${s.share_id}`);
              await store.setShareState(s, ["RELEASE_DUE"], "REFUNDED", { refunded_cents: s.pay_cents });
              continue;
            }
            if (!["voided", "failed", "refunded"].includes(status)) {
              left++;
              continue;
            }
          }
          await store.setShareState(s, ["RELEASE_DUE"], "RELEASED");
        } catch (e) {
          console.error("release failed", s.share_id, e instanceof Error ? e.message : e);
          left++;
        }
      }
      if (!left) return "done";
      if (Date.now() - Date.parse(i.started_at) < RELEASE_PATIENCE_MS) return "wait";
      console.error(
        "gave up releasing; Whop drops holds by itself within days, but check Bilt for a late payment",
        i.pod_id,
        left,
      );
      return "done";
    },
  };
}

/** The same path the Step Functions workflow takes, for mocks, dev and tests. */
export async function runLifecycle(
  a: Adapters,
  input: CloseInput,
  sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref?.()),
) {
  const steps = createLifecycle(a);
  const i: StepInput = { ...input, run_id: crypto.randomUUID(), started_at: new Date().toISOString() };
  const path: string[] = [];
  let step: Step = "lock";
  for (;;) {
    let next: Next;
    try {
      next = await steps[step](i);
    } catch (e) {
      if (step !== "lock" && step !== "charge") throw e;
      console.error(`${step} failed, unwinding`, e);
      next = "unwind";
    }
    path.push(`${step}:${next}`);
    if (next === "skip" || next === "done") return path;
    if (next === "wait") await sleep(step === "release" ? 120_000 : 15_000);
    else step = next;
  }
}

/** One email per member, sent after the pod is confirmed. A failed email is logged, never undoes the order. */
async function emailConfirmations(a: Adapters, pod: Pod, inOrder: Share[]) {
  // The email is about a grocery bag to pick up. Brand orders only show in the app.
  if (pod.store !== STORE) return;
  const ref = (await a.store.getOrder(pod.pod_id))?.session_id ?? pod.pod_id;
  for (const [n, s] of inOrder.entries()) {
    try {
      const m = await a.store.getMember(s.user_id);
      const to = m?.email ?? (s.user_id === DEMO_USER_ID ? a.cfg.EMAIL_TO_OVERRIDE : undefined);
      if (!m || !to) continue;
      await a.mailer.send(
        orderConfirmedEmail({
          to,
          name: m.name,
          window: pod.window_label,
          dropoff: m.dropoff,
          bag_no: n + 1,
          items: s.lines,
          subtotal_cents: s.subtotal_cents,
          fee_cents: s.fee_cents,
          tax_cents: s.tax_cents ?? 0,
          paid_cents: s.pay_cents,
          saved_cents: s.saved_cents,
          order_ref: ref,
          shared: pod.kind === "shared",
          paid_with: isBiltPayment(s.payment_id) ? "Bilt" : "your card",
        }),
      );
    } catch (e) {
      console.error("order email failed", s.user_id, e instanceof Error ? e.message : e);
    }
  }
}

/** Closes pods inside this process. Used when no AWS workflow is configured. */
export function localCloser(a: Adapters): PodCloser {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const run = (i: CloseInput) => void runLifecycle(a, i).catch((e) => console.error("lifecycle", i.pod_id, e));
  return {
    async schedule(p, at) {
      clearTimeout(timers.get(p.pod_id));
      const t = setTimeout(() => run(p), Math.max(0, at.getTime() - Date.now()) + 1_000);
      t.unref?.();
      timers.set(p.pod_id, t);
    },
    closeNow: async (i) => run(i),
  };
}
