/* 4 Whole: your order, from card hold to confirmed */
import { useState, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { usePay } from "../components/Pay.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { ActionStack, BackLink, Button, ButtonLink, DetailRow, Screen } from "../components/ui.tsx";
import type { Order as Data } from "../lib/api.ts";
import { time, usd } from "../lib/format.ts";
import { useLivePods } from "../lib/live.ts";
import { useApi } from "../lib/useApi.ts";

export function Order() {
  const { podId = "" } = useParams();
  const { data: o, error, load } = useApi<Data>(`/orders/${encodeURIComponent(podId)}`, 3_000);
  useLivePods([podId], load);
  const [problem, setProblem] = useState<string | null>(null);
  const [params] = useSearchParams();
  const biltDown = params.get("bilt") === "unreachable";
  const { start, busy, sheet } = usePay(setProblem, () => void load());
  const shell = (children: ReactNode) => (
    <Screen label="Your order" className="scr--pad" overlay={sheet}>
      <div className="topbar">
        <BackLink to="/orders" label="Back to orders" />
        <span />
      </div>
      {children}
    </Screen>
  );
  if (!o)
    return shell(
      <>
        <Loading error={error} retry={load} />
        {error && (
          <ActionStack style={{ paddingTop: 12 }}>
            <ButtonLink to="/shop" variant="dark">
              Back to shop
            </ButtonLink>
          </ActionStack>
        )}
      </>,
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
    return shell(
      <>
        <div className="joined__hero" style={{ marginTop: 120 }}>
          <h1 className="t1">Your card didn't go through</h1>
          <div className="joined__lede">
            {share.retry_until && !alone
              ? "Try again within 15 minutes to keep your spot."
              : "Try again to place your order."}{" "}
            You haven't been charged.
          </div>
        </div>
        {problem && <Notice>{problem}</Notice>}
        <ActionStack>
          <Button variant="yellow" disabled={busy} onClick={() => void retry()}>
            {busy ? "Trying again…" : "Try again"}
          </Button>
          <ButtonLink to="/cart" variant="outline">
            Back to cart
          </ButtonLink>
        </ActionStack>
      </>,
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
  const live = !released && !refunded;
  return shell(
    <>
      <div className="joined__hero">
        <div className="joined__badge">
          <PodLogo width={80} height={84} strokeWidth={16} />
        </div>
        <h1 className="t1">{title}</h1>
        <div className="joined__lede" aria-live="polite">
          {lead}
        </div>
      </div>
      <div style={{ marginTop: 24 }}>
        {live && <DetailRow label="Delivery">{pod.window}</DetailRow>}
        {live && <DetailRow label="Drop-off">{o.dropoff}</DetailRow>}
        {live && !waiting && (
          <DetailRow label={charged ? "Paid" : "Card hold"}>
            {usd(share.pay_cents)}
            {card}
          </DetailRow>
        )}
        {share.state === "HELD" && pod.status === "OPEN" && (
          <DetailRow label="Charged">
            {alone ? "When your order is placed" : `At ${time(pod.closes_at)}, when the cart locks`}
          </DetailRow>
        )}
        {live && !waiting && share.saved_cents > 0 && (
          <DetailRow label="You saved">
            <span style={{ color: "#14804A", fontWeight: 600 }}>{usd(share.saved_cents)}</span>
          </DetailRow>
        )}
        {live && <DetailRow label="Bilt points">+{o.bilt_points_estimate} (would be earned)</DetailRow>}
      </div>
      {share.state === "HELD" && !alone && pod.status === "OPEN" && (
        <div style={{ marginTop: 14, fontSize: 13, lineHeight: 1.45, color: "#6B6B6B" }}>
          If the cart doesn't fill by {time(pod.closes_at)}, your hold is released automatically.
        </div>
      )}
      {o.bilt_pay && biltDown && (
        <Notice>Pod couldn't reach Bilt just now. Check your connection, then tap Pay again.</Notice>
      )}
      {o.bilt_pay && (
        <div style={{ marginTop: 14, fontSize: 13, lineHeight: 1.45, color: "#6B6B6B" }}>
          One order for the whole building is waiting on Bilt Checkout. Pod pays it once for everyone; in this demo, you
          press pay. This page updates by itself when Bilt confirms.
        </div>
      )}
      <ActionStack style={{ paddingTop: 18 }}>
        {o.bilt_pay && (
          <Button
            variant="yellow"
            onClick={() => window.location.assign(`/api/orders/${encodeURIComponent(podId)}/pay-bilt`)}
          >
            Pay the building order with Bilt
          </Button>
        )}
        {!live && (
          <ButtonLink to="/cart/whole" variant="yellow">
            Find another cart
          </ButtonLink>
        )}
        <ButtonLink to="/shop" variant="dark">
          Done
        </ButtonLink>
      </ActionStack>
    </>,
  );
}
