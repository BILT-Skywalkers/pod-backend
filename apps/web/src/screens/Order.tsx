/* 4 Whole: your order, from card hold to confirmed */
import { useState, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { usePay } from "../components/Pay.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Tracker } from "../components/Tracker.tsx";
import { ActionStack, BackLink, Button, ButtonLink, DetailRow, Screen } from "../components/ui.tsx";
import type { Order as Data } from "../lib/api.ts";
import { timeOf, usd } from "../lib/format.ts";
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
  const { brand } = o;
  const bilt = share.paid_with === "bilt";
  const retry = () =>
    start({
      path: brand ? `/brands/${brand.id}/checkout` : alone ? "/cart/checkout-alone" : "/cart/make-whole",
      body: alone ? {} : { pod_id: podId },
      amount_cents: share.pay_cents,
    });
  const ended = pod.status === "CANCELED" || pod.status === "CONFIRMED";
  if (share.state === "RETRY" || (share.state === "DROPPED" && !ended)) {
    return shell(
      <>
        <div className="joined__hero" style={{ marginTop: 120 }}>
          <h1 className="t1">{bilt ? "Your Bilt payment wasn't finished" : "Your card didn't go through"}</h1>
          <div className="joined__lede">
            {share.retry_until && !alone
              ? "Try again within 15 minutes to keep your spot."
              : "Try again to place your order."}{" "}
            {bilt ? "If you did pay on Bilt's page, we'll count it or refund it." : "You haven't been charged."}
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
  const back = brand ? `Your items are back in your ${brand.name} bag.` : "Your groceries are back in your cart.";
  const title = waiting
    ? bilt
      ? "Finish paying with Bilt"
      : "Checking your card"
    : released
      ? bilt
        ? "This cart closed without you"
        : "Your hold was released"
      : refunded
        ? "You've been refunded"
        : canceled
          ? "Returning your money"
          : confirmed
            ? brand
              ? `Your ${brand.name} order is placed`
              : "Your groceries are ordered"
            : pod.status === "OPEN"
              ? "Your order is in"
              : "Placing the order";
  const lead = waiting
    ? bilt
      ? "You're not in the cart until Bilt confirms your payment."
      : "This usually takes a few seconds. You're not in the cart until your card is confirmed."
    : released
      ? bilt
        ? "Your payment didn't come through in time. If Bilt did charge you, we refund it."
        : `You weren't charged. ${back}`
      : refunded
        ? `The order couldn't be placed, so we returned ${usd(share.refunded_cents)} ${bilt ? "through Bilt" : "to your card"}. ${back}`
        : canceled
          ? "This cart didn't go ahead. We're returning your money now."
          : confirmed
            ? brand
              ? "Paid in Pod. This is a demo order, so nothing ships."
              : `Look for bag ${share.bag_no ?? ""} at the ${o.dropoff.toLowerCase()}.`
            : pod.status !== "OPEN"
              ? `${alone ? "We're" : "The cart has closed. We're"} ${bilt ? "" : "charging your card and "}placing ${alone ? "your order" : "one order for the building"}.`
              : alone
                ? brand
                  ? "We'll place it in a moment."
                  : "It ships on its own, at the store's normal fees."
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
      {live && !waiting && !canceled && <Tracker order={o} />}
      <div style={{ marginTop: 14 }}>
        {live && !brand && <DetailRow label="Drop-off">{o.dropoff}</DetailRow>}
        {live && !waiting && (
          <DetailRow label={bilt ? "Paid with Bilt" : charged ? "Paid" : "Card hold"}>
            {usd(share.pay_cents)}
            {card}
          </DetailRow>
        )}
        {live && !waiting && share.tax_cents > 0 && (
          <DetailRow label="Sales tax (included)">{usd(share.tax_cents)}</DetailRow>
        )}
        {live && !waiting && share.saved_cents > 0 && (
          <DetailRow label="You saved">
            <span style={{ color: "#14804A", fontWeight: 600 }}>{usd(share.saved_cents)}</span>
          </DetailRow>
        )}
        {live && <DetailRow label="Bilt points">+{o.bilt_points_estimate} (would be earned)</DetailRow>}
      </div>
      {share.state === "HELD" && !alone && pod.status === "OPEN" && pod.needed_cents > 0 && (
        <div style={{ marginTop: 14, fontSize: 13, lineHeight: 1.45, color: "#6B6B6B" }}>
          If the cart doesn't fill by {timeOf(pod.closes_at, o.closes_in_s)},{" "}
          {bilt ? "we refund you through Bilt" : "your hold is released"} automatically.
        </div>
      )}
      {biltDown && waiting && <Notice>We couldn't reach Bilt just now. Try again, or pay by card.</Notice>}
      {problem && <Notice>{problem}</Notice>}
      <ActionStack style={{ paddingTop: 18 }}>
        {waiting && bilt && (
          <>
            <Button
              variant="yellow"
              onClick={() => window.location.assign(`/api/orders/${encodeURIComponent(podId)}/pay-bilt`)}
            >
              Continue to Bilt
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void retry()}>
              Pay another way
            </Button>
          </>
        )}
        {!live && (
          <ButtonLink to={brand ? `/brands/${brand.id}/bag` : "/cart/whole"} variant="yellow">
            {brand ? "Back to your bag" : "Find another cart"}
          </ButtonLink>
        )}
        <ButtonLink to={brand ? `/brands/${brand.id}` : "/shop"} variant="dark">
          Done
        </ButtonLink>
      </ActionStack>
    </>,
  );
}
