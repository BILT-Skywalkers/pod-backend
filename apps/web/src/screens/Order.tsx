import { useState } from "react";
import type { Order as Data } from "../api.ts";
import { usePay } from "../pay.tsx";
import { useLivePods } from "../live.ts";
import { Button, Header, Loading, Logo, Notice, go, usd, useApi } from "../ui.tsx";
import { time } from "./Matches.tsx";

export function Order({ podId }: { podId: string }) {
  const { data: o, error, load } = useApi<Data>(`/orders/${podId}`, 3_000);
  useLivePods([podId], load);
  const [problem, setProblem] = useState<string | null>(null);
  const { start, busy, sheet } = usePay(setProblem, () => void load());
  if (!o)
    return (
      <>
        <Header title="Your order" back="/" />
        <Loading error={error} retry={load} />
      </>
    );
  const { pod, share } = o;
  const alone = o.kind === "alone";

  const ended = pod.status === "CANCELED" || pod.status === "CONFIRMED";
  if (share.state === "RETRY" || (share.state === "DROPPED" && !ended)) {
    const retry = () =>
      start({
        path: alone ? "/cart/checkout-alone" : "/cart/make-whole",
        body: alone ? {} : { pod_id: podId },
        amount_cents: share.pay_cents,
      });
    return (
      <div className="flex min-h-dvh flex-col justify-center gap-4 p-6 text-center">
        {sheet}
        <h1 className="text-2xl font-bold">Your card didn't go through</h1>
        <p className="text-neutral-600">
          {share.retry_until && !alone
            ? "Try again within 15 minutes to keep your spot."
            : "Try again to place your order."}{" "}
          You haven't been charged.
        </p>
        {problem && <Notice>{problem}</Notice>}
        <Button disabled={busy} onClick={() => void retry()}>
          {busy ? "Trying again…" : "Try again"}
        </Button>
        <Button tone="line" onClick={() => go("/cart")}>
          Back to cart
        </Button>
      </div>
    );
  }
  const released = ["RELEASED", "RELEASE_DUE", "DROPPED"].includes(share.state);
  const canceled = pod.status === "CANCELED";
  const confirmed = pod.status === "CONFIRMED";
  const charged = share.state === "CHARGED" || share.state === "PARTLY_REFUNDED";
  const refunded = share.state === "REFUNDED";
  const waiting = share.state === "OPEN";
  const title = waiting
    ? "Checking your card"
    : released
      ? "Your hold was released"
      : refunded
        ? "You've been refunded"
        : canceled
          ? "Returning your money"
          : confirmed
            ? "Your groceries are ordered"
            : pod.status === "OPEN"
              ? "Your order is in"
              : "Placing the order";
  const lead = waiting
    ? "This usually takes a few seconds. You're not in the cart until your card is confirmed."
    : released
      ? "You weren't charged. Your groceries are back in your cart, so you can join another one."
      : refunded
        ? `The order couldn't be placed, so we returned ${usd(share.refunded_cents)} to your card. Your groceries are back in your cart.`
        : canceled
          ? "This cart didn't go ahead. We're releasing your hold or refunding your card now."
          : confirmed
            ? `Look for bag ${share.bag_no ?? ""} at the ${o.dropoff.toLowerCase()}.`
            : pod.status !== "OPEN"
              ? "The cart has closed. We're charging your card and placing one order for the building."
              : alone
                ? "It ships on its own, at the store's normal fees."
                : pod.needed_cents === 0
                  ? `The building cart is now at ${usd(pod.total_cents)}, so no one pays the small order fee.`
                  : `The building cart is at ${usd(pod.total_cents)}, with ${usd(pod.needed_cents)} to go.`;
  const card = o.card ? ` on ${o.card.brand[0]!.toUpperCase()}${o.card.brand.slice(1)} ${o.card.last4}` : "";
  const row = (k: string, v: string, green = false) => (
    <div className="flex justify-between gap-4 border-b border-neutral-200 py-3">
      <dt className="text-neutral-500">{k}</dt>
      <dd className={`text-right font-medium ${green ? "text-leaf" : ""}`}>{v}</dd>
    </div>
  );
  return (
    <div className="flex min-h-dvh flex-col px-5 pt-12 pb-5">
      <div className="mx-auto grid size-36 place-items-center rounded-full bg-sun">
        <Logo className="h-20" accent="#fff" />
      </div>
      <h1 className="mt-5 text-center text-2xl font-bold">{title}</h1>
      <p className="mx-auto mt-3 max-w-xs text-center text-neutral-600" aria-live="polite">
        {lead}
      </p>
      <dl className="mt-8 text-sm">
        {!released && !refunded && row("Delivery", pod.window)}
        {!released && !refunded && row("Drop-off", o.dropoff)}
        {!waiting && !released && !refunded && row(charged ? "Paid" : "Card hold", `${usd(share.pay_cents)}${card}`)}
        {share.state === "HELD" &&
          pod.status === "OPEN" &&
          row("Charged", alone ? "When your order is placed" : `At ${time(pod.closes_at)}, when the cart locks`)}
        {!waiting && !released && !refunded && share.saved_cents > 0 && row("You saved", usd(share.saved_cents), true)}
        {!released && !refunded && row("Bilt points", `+${o.bilt_points_estimate} (would be earned)`)}
      </dl>
      {share.state === "HELD" && !alone && pod.status === "OPEN" && (
        <p className="mt-4 text-xs text-neutral-500">
          If the cart doesn't fill by {time(pod.closes_at)}, your hold is released automatically.
        </p>
      )}
      <div className="flex-1" />
      {(released || refunded) && (
        <Button className="mt-8" onClick={() => go("/matches")}>
          Find another cart
        </Button>
      )}
      <Button tone="ink" className={released || refunded ? "mt-2" : "mt-8"} onClick={() => go("/")}>
        Done
      </Button>
    </div>
  );
}
