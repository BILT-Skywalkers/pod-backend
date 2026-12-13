import { loadWhop } from "@whop/elements";
import type { PaymentRequestResource, WalletAvailability } from "@whop/elements/payments";
import { BrandingElement, CardElement, Payments, WhopElements, usePayments, useWhop } from "@whop/elements-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api, type Cart, type Home, type PaymentConfig, type Placed } from "../lib/api.ts";
import { useNavigate } from "react-router-dom";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";
import { Card, ChevronLeft, Phone, Plus, Wallet } from "./Icon.tsx";
import { Notice } from "./Status.tsx";
import { Success } from "./Success.tsx";
import { LiquidLoading } from "./LiquidLoading.tsx";
import { Button } from "./ui.tsx";

interface Request {
  path: string;
  body: object;
  amount_cents: number;
  /** What's being paid for, as the payment sheet shows it. */
  title: string;
  detail?: string;
  /** The price without sharing, struck through. */
  was_cents?: number;
  /** When the hold becomes a charge, if not at the building cart's closing. */
  charged?: string;
}
type LiveConfig = PaymentConfig & { account_id: string };

/** Pays for an order: by card through Whop (held until the cart locks), or on the member's own Bilt account. */
export function usePay(onError: (message: string) => void, onPlaced?: () => void) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<{ request: Request; config: PaymentConfig } | null>(null);
  const placed = (o: Placed) => {
    setStep(null);
    // Replaces the payment page, so Back never returns to it.
    void navigate(`/orders/${o.pod.pod_id}`, { replace: true, state: { step: "paid" } });
    onPlaced?.();
  };
  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await job();
    } catch (e) {
      setStep(null);
      onError((e as Error).message);
    }
    setBusy(false);
  };
  const byCard = async (request: Request) =>
    placed(await api<Placed>(request.path, "POST", { ...request.body, method: "card" }));
  const byBilt = async (request: Request) => {
    const o = await api<Placed>(request.path, "POST", { ...request.body, method: "bilt" });
    // A full page load: the server sends the browser on to Bilt.
    window.location.assign(`/api/orders/${encodeURIComponent(o.pod.pod_id)}/pay-bilt`);
  };
  const start = (request: Request) =>
    run(async () => setStep({ request, config: await api<PaymentConfig>("/payments/config") }));
  const sheet: ReactNode = !step ? (
    // Getting the payment settings before the sheet opens.
    busy && <LiquidLoading portal caption="One moment" />
  ) : (
    <PaySheet
      request={step.request}
      config={step.config}
      busy={busy}
      onCard={() => void run(() => byCard(step.request))}
      onBilt={() => void run(() => byBilt(step.request))}
      onClose={() => setStep(null)}
      onPlaced={placed}
    />
  );
  return { start, busy, sheet };
}

interface SheetProps {
  request: Request;
  config: PaymentConfig;
  onClose: () => void;
  onPlaced: (o: Placed) => void;
}
function PaySheet({
  busy,
  onCard,
  onBilt,
  ...props
}: SheetProps & { busy: boolean; onCard: () => void; onBilt: () => void }) {
  const { request, config, onClose } = props;
  const [way, setWay] = useState<"card" | "bilt">("card");
  const navigate = useNavigate();
  const [previewed, setPreviewed] = useState(false);
  const [emptying, setEmptying] = useState(false);
  const preview = async () => {
    setEmptying(true);
    // A full page load: the server sends the browser on to Bilt's test checkout, which comes back to BiltBalance.
    if (config.balance_page) {
      const store = storeOf(request.path);
      return window.location.assign(
        `/api/bilt-balance/start?${new URLSearchParams({ amount: String(request.amount_cents), ...(store ? { store } : joins(request)) })}`,
      );
    }
    await emptyAfter(request.path).catch(() => {});
    setPreviewed(true);
  };
  /** Groceries paid at Bilt's test checkout go into the building cart. A brand's bag stays a preview. */
  /** Adding to a cart you already hold a card for swaps that hold, which only a card can do. */
  const cardOnly = request.path === "/cart/add-to-mine";
  const orders = config.balance_page && !storeOf(request.path);
  // The pay button sits at the bottom of the page, but the card form has to own it.
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  const amount = usd(request.amount_cents);
  const live = config.mode === "live" && config.account_id ? { ...config, account_id: config.account_id } : null;
  if (previewed)
    return (
      <div className="scrim scrim--full">
        <AddedToBalance amount={amount} onDone={() => void navigate("/shop", { replace: true })} />
      </div>
    );
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pay-title" className="scrim scrim--sheet">
      {(busy || emptying) && (
        <LiquidLoading
          portal
          caption={
            way === "bilt" ? (config.bilt || config.balance_page ? "Opening Bilt" : "One moment") : "Placing your hold"
          }
        />
      )}
      <div className="sheet sheet--pay">
        <div className="pay__bar">
          <button type="button" className="icon-btn" aria-label="Back" disabled={busy} onClick={onClose}>
            <ChevronLeft />
          </button>
          <h2 id="pay-title">Payment</h2>
        </div>
        <div className="order-summary">
          <span>
            {request.detail && <span className="order-summary__when">{request.detail}</span>}
            <strong>{request.title}</strong>
          </span>
          <span className="order-summary__amount">
            {amount}
            {request.was_cents && request.was_cents > request.amount_cents && <s>{usd(request.was_cents)}</s>}
          </span>
        </div>
        <h3 className="pay__title">How do you want to pay?</h3>
        <section className={`pay-option ${way === "card" ? "is-selected" : ""}`}>
          <PayHead name="Pay now" note="Powered by Whop" on={way === "card"} pick={() => setWay("card")} />
          {way === "card" &&
            (live ? (
              footer && (
                <WhopElements elements={whop()} environment={live.environment}>
                  <LiveWays {...props} config={live} footer={footer} />
                </WhopElements>
              )
            ) : (
              <Ways way="card" pick={() => {}} />
            ))}
        </section>
        {cardOnly ? null : config.bilt ? (
          <section className={`pay-option ${way === "bilt" ? "is-selected" : ""}`}>
            <PayHead name="Pay with Bilt" note="On your Bilt account" on={way === "bilt"} pick={() => setWay("bilt")} />
            {way === "bilt" && (
              <p className="pay-option__note">
                Charged now on Bilt's page.
                {config.bilt === "mock" && " Practice mode: Bilt's page is skipped and nothing is charged."}
              </p>
            )}
          </section>
        ) : (
          <section className={`pay-option ${way === "bilt" ? "is-selected" : ""}`}>
            <PayHead
              name="Add to Bilt balance"
              note="Pay with your next rent (preview)"
              on={way === "bilt"}
              pick={() => setWay("bilt")}
            />
            {way === "bilt" && (
              <p className="pay-option__note">
                {amount} would be added to your next rent payment on <strong>{nextRent()}</strong>. This is a preview:
                Bilt doesn't offer it yet{orders ? "" : ", so no order is placed"}.
                {config.balance_page && " Next you'll see Bilt's own checkout, in test mode."}
              </p>
            )}
          </section>
        )}
        <div className="pay__footer">
          {way === "card" && <p className="sub">Held now. {request.charged ?? "Charged only if the cart fills."}</p>}
          <div ref={setFooter} />
          {way === "card" && !live && (
            <Button variant="yellow" disabled={busy} onClick={onCard}>
              {busy ? "Placing your hold…" : `Pay ${amount}`}
            </Button>
          )}
          {way === "bilt" && (
            <Button variant="yellow" disabled={busy || emptying} onClick={config.bilt ? onBilt : () => void preview()}>
              {busy || emptying
                ? "One moment…"
                : config.bilt
                  ? `Pay ${amount} with Bilt`
                  : config.balance_page
                    ? "Continue to Bilt"
                    : `Add ${amount} to Bilt balance`}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
/** The end of the "Add to Bilt balance" preview, whether or not it went through Bilt's test checkout. */
export function AddedToBalance({
  amount,
  tested,
  ordered,
  onDone,
}: {
  amount: string;
  tested?: boolean;
  /** Groceries: the order went ahead, paid with Bilt's test payment. */
  ordered?: boolean;
  onDone: () => void;
}) {
  return (
    <Success
      title="Added to your Bilt balance"
      name="Pod order"
      amount={amount}
      badge={`Preview. ${tested ? "That was Bilt's test checkout. " : ""}Nothing was added to your rent${ordered ? "" : ", and no order was placed"}.`}
      onDone={onDone}
    >
      <div className="sub">
        {ordered && "Your groceries are in. "}Settles with your {nextRent()} rent payment. Nothing to pay today.
      </div>
    </Success>
  );
}
const storeOf = (path: string) => path.match(/^\/brands\/([^/]+)\//)?.[1];
/** Which cart the groceries go into once Bilt's page is paid. */
function joins({ path, body }: Request): Record<string, string> {
  const b = body as { pod_id?: string; window?: string };
  if (b.pod_id) return { pod: b.pod_id };
  if (b.window) return { window: b.window };
  return path === "/cart/checkout-alone" ? { alone: "1" } : {};
}
/** The preview ends like a real checkout: what was "bought" leaves the cart, or that brand's bag. */
async function emptyAfter(path: string) {
  const store = storeOf(path);
  const cart = await api<Cart>("/cart");
  const bought = store ? cart.brand_lines.filter((l) => l.store === store) : cart.lines;
  await Promise.all(bought.map((l) => api(`/cart/items/${encodeURIComponent(l.product_id)}`, "DELETE")));
}
/** Rent is due on the first. */
function nextRent(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth() + 1, 1).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}
type Way = "apple_pay" | "google_pay" | "saved" | "card";
/** The ways to pay now. A wallet can be picked once Whop says this device, page and account can use it. */
function Ways({
  way,
  pick,
  wallets,
  saved,
}: {
  way: Way;
  pick: (w: Way) => void;
  wallets?: WalletAvailability | null;
  saved?: string | null;
}) {
  const off = "Not in Whop's test mode";
  const ways: { id: Way; icon: ReactNode; name: string; note?: string; on: boolean }[] = [
    { id: "apple_pay", icon: <Phone />, name: "Apple Pay", on: Boolean(wallets?.applePay), note: off },
    { id: "google_pay", icon: <Wallet />, name: "Google Pay", on: Boolean(wallets?.googlePay), note: off },
    {
      id: "saved",
      icon: <Card />,
      name: saved ?? "Saved card",
      on: Boolean(saved),
      note: saved ? "Saved card" : "None yet",
    },
    { id: "card", icon: <Plus size={18} />, name: "Add a new card", on: true, note: "Debit or credit" },
  ];
  return (
    <div className="pay-ways" role="radiogroup" aria-label="Pay now with">
      {ways.map((w) => (
        <button
          key={w.id}
          type="button"
          role="radio"
          aria-checked={way === w.id}
          disabled={!w.on}
          className="pay-way"
          onClick={() => pick(w.id)}
        >
          <span className="pay-way__icon">{w.icon}</span>
          <span>
            {w.name}
            {(w.id === "card" || w.id === "saved" || !w.on) && <span className="sub">{w.note}</span>}
          </span>
          <span className="radio" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

type LiveProps = SheetProps & { config: LiveConfig; footer: HTMLElement };
function LiveWays(props: LiveProps) {
  const { request, config, footer, onPlaced } = props;
  const sdk = useWhop();
  const [way, setWay] = useState<Way>(config.saved_card ? "saved" : "card");
  const [busy, setBusy] = useState(false);
  /** The bank's own check is on screen, so the loading screen must not cover it. */
  const [atBank, setAtBank] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sheet = useRef<PaymentRequestResource | null>(null);
  const [wallets, setWallets] = useState<WalletAvailability | null>(null);
  useEffect(() => {
    // Wallets don't exist in Whop's sandbox, so there's nothing to ask for there.
    if (!sdk || config.environment === "sandbox") return;
    sheet.current = sdk.payments.paymentRequest.create({
      accountId: config.account_id,
      currency: "usd",
      amount: request.amount_cents,
    });
    sheet.current.canMakePayment().then(setWallets, () => setWallets(null));
  }, [sdk, config.environment, config.account_id, request.amount_cents]);
  const payBySaved = () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    api<Placed>(request.path, "POST", { ...request.body, method: "saved" }).then(onPlaced, (e: Error) => {
      setBusy(false);
      setProblem(e.message);
    });
  };
  /** The wallet's sheet has to open right in the tap, before anything else is awaited. */
  const payByWallet = (w: "apple_pay" | "google_pay") => {
    if (!sheet.current || !sdk || busy) return;
    setBusy(true);
    setProblem(null);
    sheet.current
      .show(w)
      .then(async (r) => {
        const order = await api<Placed>(request.path, "POST", {
          ...request.body,
          confirmation_token: r.ctok,
          receipt_email: r.payer.email,
        });
        if (order.action_secret) {
          setAtBank(true);
          await sdk.payments.handleNextAction({ clientSecret: order.action_secret }).catch(() => null);
        }
        onPlaced(order);
      })
      .catch((e: Error & { code?: string }) => {
        setBusy(false);
        if (e.code !== "payment_request_cancelled") setProblem(e.message || "That didn't go through. Try again.");
      });
  };
  return (
    <>
      {busy && !atBank && <LiquidLoading portal caption="Placing your hold" />}
      <Ways way={way} pick={setWay} wallets={wallets} saved={config.saved_card} />
      {way === "card" ? (
        <Payments
          accountId={config.account_id}
          currency="usd"
          amount={request.amount_cents}
          setupFutureUsage="off_session"
        >
          <CardForm {...props} />
        </Payments>
      ) : (
        <>
          {problem && <Notice>{problem}</Notice>}
          {createPortal(
            <Button
              variant="yellow"
              disabled={busy}
              onClick={() => (way === "saved" ? payBySaved() : payByWallet(way))}
            >
              {busy ? "Placing your hold…" : `Pay ${usd(request.amount_cents)}`}
            </Button>,
            footer,
          )}
        </>
      )}
    </>
  );
}
function PayHead({ name, note, on, pick }: { name: string; note: string; on: boolean; pick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} className="pay-option__head" onClick={pick}>
      <span className="radio" aria-hidden="true" />
      <span>
        <strong>{name}</strong>
        <span className="sub">{note}</span>
      </span>
    </button>
  );
}

const whop = loadWhopOnce();
function loadWhopOnce() {
  let p: ReturnType<typeof loadWhop> | undefined;
  return () => (p ??= loadWhop());
}

function CardForm({ request, config, onPlaced, footer }: LiveProps) {
  const payments = usePayments();
  const sdk = useWhop();
  const { data: home } = useApi<Home>("/home");
  const [typed, setEmail] = useState<string | null>(null);
  const email = typed ?? home?.email ?? "";
  const [complete, setComplete] = useState(false);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  /** The bank's own check is on screen, so the loading screen must not cover it. */
  const [atBank, setAtBank] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    if (!payments || !sdk || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { confirmationToken } = await payments.createConfirmationToken({
        billingDetails: { ...config.billing, email: email.trim() },
      });
      const order = await api<Placed>(request.path, "POST", {
        ...request.body,
        confirmation_token: confirmationToken,
        receipt_email: email.trim(),
        save_card: keep,
      });
      if (order.action_secret) {
        setAtBank(true);
        await sdk.payments.handleNextAction({ clientSecret: order.action_secret }).catch(() => null);
      }
      onPlaced(order); // the order screen shows whatever the server then confirms
    } catch (e) {
      setProblem(e instanceof Error && e.message ? e.message : "We couldn't read that card. Check it and try again.");
      setBusy(false);
    }
  };
  return (
    <div className="sheet__form">
      {busy && !atBank && <LiquidLoading portal caption="Placing your hold" />}
      {/* Not Whop's email field: that one asks returning buyers for a sign-in code in the middle of paying. */}
      <label className="field" style={{ marginTop: 0 }}>
        <span className="field__label">Email for your receipt</span>
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="sheet__input"
        />
      </label>
      <CardElement onChange={(e) => setComplete(e.complete)} />
      {/* Whop refuses to pay while its notice is off screen, so nothing may push it down. */}
      <BrandingElement />
      {createPortal(
        <>
          <label className="keep-card">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            Save card, so the AI shopper can order for me
          </label>
          {problem && <Notice>{problem}</Notice>}
          <Button
            variant="yellow"
            disabled={!complete || !/^\S+@\S+\.\S+$/.test(email.trim()) || busy || !payments}
            onClick={() => void submit()}
          >
            {busy ? "Placing your hold…" : `Pay ${usd(request.amount_cents)}`}
          </Button>
        </>,
        footer,
      )}
    </div>
  );
}
