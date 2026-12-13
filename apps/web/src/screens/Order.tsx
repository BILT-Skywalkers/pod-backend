/* 4 Whole: your order, from card hold to confirmed */
import { useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { usePay } from "../components/Pay.tsx";
import { Check } from "../components/Icon.tsx";
import { InfoSheet } from "../components/InfoSheet.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Rewards } from "../components/Rewards.tsx";
import { Success } from "../components/Success.tsx";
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
  // Right after paying: the celebration, the details, then live progress. A brand's order goes Home instead.
  const step = (useLocation().state as { step?: "paid" | "in" } | null)?.step;
  const details = () => void navigate(`/orders/${podId}`, { replace: true, state: { step: "in" } });
  const follow = () => void navigate(`/orders/${podId}`, { replace: true });
  const goHome = () => void navigate("/shop", { replace: true });
  const [info, setInfo] = useState<"help" | "add" | "leave" | null>(null);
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
        : alone
          ? "Your hold was released"
          : "This cart didn't fill in time"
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
              : "Cart locked, placing the order";
  const lead = waiting
    ? bilt
      ? "You're not in the cart until Bilt confirms your payment."
      : "This usually takes a few seconds. You're not in the cart until your card is confirmed."
    : released
      ? bilt
        ? "Your payment didn't come through in time. If Bilt did charge you, we refund it."
        : `${alone ? "" : `It needed ${usd(pod.minimum_cents)} from your building. `}You weren't charged. ${back}`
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
  const closing = timeOf(pod.closes_at, o.closes_in_s);
  if (step === "paid" && going)
    return (
      <Success
        title={alone ? (brand ? `Your ${brand.name} order is in` : "Your order is in") : "You're in the cart"}
        name={brand ? `${brand.name} order` : pod.window}
        amount={usd(share.pay_cents)}
        onDone={details}
      >
        <div className="sub">
          {bilt
            ? "Paid with Bilt."
            : charged
              ? `Charged${card} through Whop.`
              : `Held${card || " on your card"} through Whop. Charged ${alone ? "when your order is placed" : `at ${closing}, when the cart closes`}.`}
        </div>
      </Success>
    );
  if (step === "in" && going)
    return brand ? <BrandOrderIn o={o} onDone={goHome} /> : <OrderIn o={o} card={card} onDone={follow} />;
  const changeable = share.state === "HELD" && !alone && pod.status === "OPEN";
  return (
    <Screen
      label="Your order"
      className="track"
      overlay={
        <>
          {sheet}
          {info === "help" && (
            <InfoSheet title="How this order works" onClose={() => setInfo(null)}>
              <p>
                {alone
                  ? "Your card is held until your order is placed. If it can't be placed, you get your money back."
                  : "Your card is held until the cart closes. If the cart doesn't fill, the hold is released and you pay nothing. If it fills, Pod places one order for the building."}
              </p>
              <p>Neighbors see the cart's total. They never see your items or your name.</p>
              <p>Order number: {podId}</p>
            </InfoSheet>
          )}
          {info === "add" && (
            <InfoSheet
              title="Add more items"
              onClose={() => setInfo(null)}
              action={
                <ButtonLink to="/shop" variant="yellow">
                  Shop groceries
                </ButtonLink>
              }
            >
              <p>
                Your card is held for exactly {usd(share.pay_cents)}, so this order can't change. Anything you add goes
                in a new order.
              </p>
            </InfoSheet>
          )}
          {info === "leave" && (
            <InfoSheet title="Leaving isn't available yet" onClose={() => setInfo(null)}>
              <p>
                You're in this cart until it closes at {closing}. If it doesn't fill by then,{" "}
                {bilt ? "you're refunded" : "your hold is released"} and you pay nothing.
              </p>
            </InfoSheet>
          )}
        </>
      }
    >
      <header className="track__head">
        <div className="topbar">
          <BackLink to="/orders" label="Back to orders" />
          <button type="button" className="track__help" onClick={() => setInfo("help")}>
            Help
          </button>
        </div>
        {going && !brand ? (
          <>
            <span className="track__label" aria-live="polite">
              {confirmed || pod.status !== "OPEN" ? title : "Arriving"}
            </span>
            <h1>{pod.window}</h1>
            {confirmed && <p>{lead}</p>}
          </>
        ) : (
          <>
            <h1>{title}</h1>
            <p aria-live="polite">{lead}</p>
          </>
        )}
      </header>
      {going && confirmed && (
        <div className="track__rewards">
          <Rewards points={o.bilt_points_estimate} saved_cents={share.saved_cents} />
        </div>
      )}
      {going && <Tracker order={o} />}
      <section className="receipt">
        <div className="receipt__head">
          <strong>Your items</strong>
          {going && <span className="sub">{bilt ? "Paid with Bilt" : `${charged ? "Paid" : "Held"}${card}`}</span>}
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
            <span>{alone ? "Store fees" : "Your part of the fees"}</span>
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
          <strong>{!live ? "Total" : waiting ? "To pay" : bilt || charged ? "You paid" : "You'll pay"}</strong>
          <strong>
            {usd(share.pay_cents)}{" "}
            {going && share.saved_cents > 0 && <span className="saved">Saved {usd(share.saved_cents)}</span>}
          </strong>
        </div>
      </section>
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
        {changeable ? (
          <div className="action-pair">
            <Button variant="yellow" onClick={() => setInfo("add")}>
              Add items
            </Button>
            <Button variant="outline" onClick={() => setInfo("leave")}>
              Leave cart
            </Button>
          </div>
        ) : (
          <ButtonLink to="/shop" variant="dark">
            Done
          </ButtonLink>
        )}
      </ActionStack>
    </Screen>
  );
}

/** Everything about the order on one page, shown once after paying. */
function OrderIn({ o, card, onDone }: { o: Data; card: string; onDone: () => void }) {
  const { pod, share } = o;
  const alone = o.kind === "alone";
  const bilt = share.paid_with === "bilt";
  const charged = share.state !== "HELD";
  const closing = timeOf(pod.closes_at, o.closes_in_s);
  const rows: [string, string][] = [
    ["Delivery", pod.window],
    ["Drop-off", o.dropoff],
    [
      bilt ? "Paid" : charged ? "Charged" : "Card hold",
      bilt ? `${usd(share.pay_cents)} with Bilt` : `${usd(share.pay_cents)}${card}`,
    ],
  ];
  if (!bilt && !charged)
    rows.push(["Charged", alone ? "When your order is placed" : `At ${closing}, when the cart locks`]);
  return (
    <Screen label="Your order is in" className="scr--pad">
      <div className="topbar">
        <BackLink to="/orders" label="Back to orders" />
        <span />
      </div>
      <div className="order-in__hero">
        <span className="order-in__logo">
          <PodLogo width={78} height={82} strokeWidth={17} />
        </span>
        <h1 className="t1">Your order is in</h1>
        <p>
          {alone
            ? "It ships on its own, at the store's normal fees."
            : pod.needed_cents === 0
              ? `The building cart is now at ${usd(pod.total_cents)}, so no one pays the small order fee.`
              : `The building cart is at ${usd(pod.total_cents)}, with ${usd(pod.needed_cents)} to go.`}
        </p>
      </div>
      <Rewards points={o.bilt_points_estimate} saved_cents={share.saved_cents} />
      <dl className="order-in__rows">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {!alone && pod.status === "OPEN" && (
        <p className="order-in__note">
          If the cart doesn't fill by {closing}, {bilt ? "you're refunded" : "your hold is released"} automatically.
        </p>
      )}
      <ActionStack style={{ paddingTop: 20 }}>
        <Button variant="dark" onClick={onDone}>
          Done
        </Button>
      </ActionStack>
    </Screen>
  );
}

/** The same moment for a brand's bag, which is bought on its own. */
function BrandOrderIn({ o, onDone }: { o: Data; onDone: () => void }) {
  const { share } = o;
  const name = o.brand!.name;
  const next = [
    "Your card is held, then charged when Pod places the order.",
    "Neighbors never see what you bought.",
    `This is a demo, so ${name} doesn't receive the order and nothing ships.`,
  ];
  return (
    <Screen label={`Your ${name} order is in`} className="scr--pad">
      <div className="topbar">
        <BackLink to="/orders" label="Back to orders" />
        <span />
      </div>
      <div className="pushed__ok">
        <span>
          <Check color="#FFFFFF" />
        </span>
        Bought with Pod
      </div>
      <h1 className="t1">Your {name} order is in</h1>
      <p className="sub pushed__sub">{usd(share.pay_cents)} in total, tax included</p>
      <h2 className="options-title">{share.lines.length === 1 ? "Your item" : "Your items"}</h2>
      {share.lines.map((l) => (
        <div key={l.product_id} className="bag-item">
          <img src={l.brand?.image_url} alt="" />
          <span>
            {l.name}
            <span className="sub">qty {l.qty}</span>
          </span>
          <strong>{usd(l.qty * l.unit_price_cents)}</strong>
        </div>
      ))}
      <h2 className="options-title">What happens next</h2>
      <ol className="next-steps">
        {next.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
      <ActionStack style={{ paddingTop: 20 }}>
        <Button variant="dark" onClick={onDone}>
          Done
        </Button>
      </ActionStack>
    </Screen>
  );
}
