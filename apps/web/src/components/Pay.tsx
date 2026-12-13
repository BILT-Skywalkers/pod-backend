import { loadWhop } from "@whop/elements";
import { BrandingElement, CardElement, Payments, WhopElements, usePayments, useWhop } from "@whop/elements-react";
import { useState, type ReactNode } from "react";
import { api, type PaymentConfig, type Placed } from "../lib/api.ts";
import { useNavigate } from "react-router-dom";
import { usd } from "../lib/format.ts";
import { ChevronLeft } from "./Icon.tsx";
import { Notice } from "./Status.tsx";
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
    void navigate(`/orders/${o.pod.pod_id}`, { state: { placed: true } });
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
  const sheet: ReactNode = step && (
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
  const amount = usd(request.amount_cents);
  const live = config.mode === "live" && config.account_id ? { ...config, account_id: config.account_id } : null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pay-title" className="scrim scrim--sheet">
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
          <PayHead name="Pay by card" note="Powered by Whop" on={way === "card"} pick={() => setWay("card")} />
          {way === "card" && (
            <div className="pay-option__body">
              <p className="sub">
                Held now. {request.charged ?? "You're only charged when the cart closes, and never if it doesn't fill."}
              </p>
              {live ? (
                <WhopElements elements={whop()} environment={live.environment}>
                  <Payments accountId={live.account_id} currency="usd" amount={request.amount_cents}>
                    <CardForm {...props} config={live} />
                  </Payments>
                </WhopElements>
              ) : (
                <Button variant="yellow" disabled={busy} onClick={onCard}>
                  {busy ? "Placing your hold…" : `Hold ${amount}`}
                </Button>
              )}
            </div>
          )}
        </section>
        {config.bilt && (
          <section className={`pay-option ${way === "bilt" ? "is-selected" : ""}`}>
            <PayHead name="Pay with Bilt" note="On your Bilt account" on={way === "bilt"} pick={() => setWay("bilt")} />
            {way === "bilt" && (
              <div className="pay-option__body">
                <p className="sub">
                  Charged now on Bilt's page. Refunded if the order doesn't go ahead.
                  {config.bilt === "mock" && " Practice mode: Bilt's page is skipped and nothing is charged."}
                </p>
                <Button variant="yellow" disabled={busy} onClick={onBilt}>
                  {busy ? "One moment…" : `Pay ${amount} with Bilt`}
                </Button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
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

function CardForm({ request, config, onPlaced }: SheetProps & { config: LiveConfig }) {
  const payments = usePayments();
  const sdk = useWhop();
  const [email, setEmail] = useState("");
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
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
      });
      if (order.action_secret)
        await sdk.payments.handleNextAction({ clientSecret: order.action_secret }).catch(() => null);
      onPlaced(order); // the order screen shows whatever the server then confirms
    } catch (e) {
      setProblem(e instanceof Error && e.message ? e.message : "We couldn't read that card. Check it and try again.");
      setBusy(false);
    }
  };
  return (
    <div className="sheet__form">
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
      <BrandingElement />
      {problem && <Notice>{problem}</Notice>}
      <Button
        variant="yellow"
        disabled={!complete || !/^\S+@\S+\.\S+$/.test(email.trim()) || busy || !payments}
        onClick={() => void submit()}
      >
        {busy ? "Placing your hold…" : `Hold ${usd(request.amount_cents)}`}
      </Button>
    </div>
  );
}
