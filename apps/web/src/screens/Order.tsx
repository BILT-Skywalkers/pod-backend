/* 4 Whole: your order, from card hold to confirmed */
import { useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { usePay } from "../components/Pay.tsx";
import { AnimatedLogo } from "../components/PodLogo.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Tracker } from "../components/Tracker.tsx";
import { ActionStack, BackLink, Button, ButtonLink, Screen } from "../components/ui.tsx";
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
  const navigate = useNavigate();
  // Set by the payment sheet, so the celebration plays once, right after paying.
  const placed = (useLocation().state as { placed?: boolean } | null)?.placed === true;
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
      title: brand ? `Your ${brand.name} order` : "Your groceries",
      detail: pod.window,
    });
  const ended = pod.status === "CANCELED" || pod.status === "CONFIRMED";
  if (share.state === "RETRY" || (share.state === "DROPPED" && !ended)) {
    return shell(
      <>
        <div className="joined__hero">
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
  const going = live && !waiting && !canceled;
  if (placed && going)
    return (
      <Screen label="Your order is in" className="success">
        <div className="success__bg" aria-hidden="true" />
        <div className="success__logo">
          <AnimatedLogo />
        </div>
        <div className="success__content">
          <h1 className="success__title enter enter--1">
            {alone ? (brand ? `Your ${brand.name} order is in` : "Your order is in") : "You're in the cart"}
          </h1>
          <div className="success__card enter enter--2">
            <div className="success__row">
              <span>{brand ? `${brand.name} order` : pod.window}</span>
              <strong>{usd(share.pay_cents)}</strong>
            </div>
            <div className="sub">
              {bilt
                ? "Paid with Bilt. Refunded if the order doesn't go ahead."
                : charged
                  ? `Charged${card}.`
                  : alone
                    ? `Held${card || " on your card"}. Charged when your order is placed.`
                    : `Held${card || " on your card"}. Charged at ${timeOf(pod.closes_at, o.closes_in_s)}, when the cart closes.`}
            </div>
            {share.saved_cents > 0 && <div className="saved">You saved {usd(share.saved_cents)}</div>}
          </div>
        </div>
        <Button
          variant="dark"
          className="success__done enter enter--3"
          onClick={() => void navigate(`/orders/${podId}`, { replace: true, state: null })}
        >
          See your order
        </Button>
      </Screen>
    );
  return (
    <Screen label="Your order" className="track" overlay={sheet}>
      <header className="track__head">
        <BackLink to="/orders" label="Back to orders" />
        <h1>{title}</h1>
        {going && !brand && <div className="track__window">{pod.window}</div>}
        <p aria-live="polite">{lead}</p>
      </header>
      {going && <Tracker order={o} />}
      <section className="receipt">
        <div className="receipt__head">
          <strong>Your items</strong>
          {live && !brand && <span className="sub">To the {o.dropoff.toLowerCase()}</span>}
        </div>
        {share.lines.map((l) => (
          <div key={l.product_id} className="receipt__row">
            <span>
              {l.qty > 1 && `${l.qty} × `}
              {l.name}
            </span>
            <span>{usd(l.qty * l.unit_price_cents)}</span>
          </div>
        ))}
        {share.fee_cents > 0 && (
          <div className="receipt__row muted">
            <span>{alone ? "Store fees" : "Share fee"}</span>
            <span>{usd(share.fee_cents)}</span>
          </div>
        )}
        {share.tax_cents > 0 && (
          <div className="receipt__row muted">
            <span>Sales tax</span>
            <span>{usd(share.tax_cents)}</span>
          </div>
        )}
        <div className="receipt__total">
          <strong>
            {!live ? "Total" : waiting ? "To pay" : bilt ? "Paid with Bilt" : charged ? "You paid" : "Held"}
            {going && card}
          </strong>
          <strong>{usd(share.pay_cents)}</strong>
        </div>
        {live && (
          <div className="receipt__extra">
            <span className="sub">+{o.bilt_points_estimate} Bilt points (would be earned)</span>
            {!waiting && share.saved_cents > 0 && <span className="saved">Saved {usd(share.saved_cents)}</span>}
          </div>
        )}
      </section>
      {share.state === "HELD" && !alone && pod.status === "OPEN" && pod.needed_cents > 0 && (
        <p className="track__note">
          If the cart doesn't fill by {timeOf(pod.closes_at, o.closes_in_s)},{" "}
          {bilt ? "we refund you through Bilt" : "your hold is released"} automatically.
        </p>
      )}
      {((biltDown && waiting) || problem) && (
        <div className="track__note">
          <Notice>{problem ?? "We couldn't reach Bilt just now. Try again, or pay by card."}</Notice>
        </div>
      )}
      <ActionStack style={{ padding: "18px 16px 28px" }}>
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
    </Screen>
  );
}
