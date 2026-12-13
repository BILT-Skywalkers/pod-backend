import { loadWhop } from "@whop/elements";
import { BrandingElement, CardElement, Payments, WhopElements, usePayments, useWhop } from "@whop/elements-react";
import { useState, type ReactNode } from "react";
import { api, type PaymentConfig, type Placed } from "../lib/api.ts";
import { useNavigate } from "react-router-dom";
import { usd } from "../lib/format.ts";
import { Notice } from "./Status.tsx";
import { Button } from "./ui.tsx";

interface Request {
  path: string;
  body: object;
  amount_cents: number;
  /** When the hold becomes a charge, if not at the building cart's closing. */
  charged?: string;
}
type LiveConfig = PaymentConfig & { account_id: string };

/** Pays for an order: by card through Whop (held until the cart locks), or on the member's own Bilt account. */
export function usePay(onError: (message: string) => void, onPlaced?: () => void) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<{ show: "choose" | "card"; request: Request; config: PaymentConfig } | null>(null);
  const placed = (o: Placed) => {
    setStep(null);
    void navigate(`/orders/${o.pod.pod_id}`);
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
  const byCard = async (request: Request, config: PaymentConfig) => {
    if (config.mode === "live" && config.account_id) setStep({ show: "card", request, config });
    else placed(await api<Placed>(request.path, "POST", { ...request.body, method: "card" }));
  };
  const byBilt = async (request: Request) => {
    const o = await api<Placed>(request.path, "POST", { ...request.body, method: "bilt" });
    // A full page load: the server sends the browser on to Bilt.
    window.location.assign(`/api/orders/${encodeURIComponent(o.pod.pod_id)}/pay-bilt`);
  };
  const start = (request: Request) =>
    run(async () => {
      const config = await api<PaymentConfig>("/payments/config");
      if (config.bilt) setStep({ show: "choose", request, config });
      else await byCard(request, config);
    });
  const close = () => setStep(null);
  const sheet: ReactNode =
    step?.show === "card" ? (
      <CardSheet request={step.request} config={step.config as LiveConfig} onClose={close} onPlaced={placed} />
    ) : step ? (
      <ChooseSheet
        amount_cents={step.request.amount_cents}
        practice={step.config.bilt === "mock"}
        busy={busy}
        onCard={() => void run(() => byCard(step.request, step.config))}
        onBilt={() => void run(() => byBilt(step.request))}
        onClose={close}
      />
    ) : null;
  return { start, busy, sheet };
}

function ChooseSheet(props: {
  amount_cents: number;
  practice: boolean;
  busy: boolean;
  onCard: () => void;
  onBilt: () => void;
  onClose: () => void;
}) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="choose-title" className="scrim scrim--sheet">
      <div className="sheet">
        <h2 id="choose-title" className="t2" style={{ margin: 0 }}>
          Pay {usd(props.amount_cents)}
        </h2>
        <button type="button" className="pay-option" disabled={props.busy} onClick={props.onCard}>
          <strong>Pay by card</strong>
          <span>Held now, charged only when the order goes ahead.</span>
        </button>
        <button type="button" className="pay-option" disabled={props.busy} onClick={props.onBilt}>
          <strong>Pay with Bilt</strong>
          <span>
            Charged now on Bilt's page. Refunded if the order doesn't go ahead.
            {props.practice && " Practice mode: Bilt's page is skipped and nothing is charged."}
          </span>
        </button>
        <Button variant="outline" disabled={props.busy} onClick={props.onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

const whop = loadWhopOnce();
function loadWhopOnce() {
  let p: ReturnType<typeof loadWhop> | undefined;
  return () => (p ??= loadWhop());
}

interface SheetProps {
  request: Request;
  config: LiveConfig;
  onClose: () => void;
  onPlaced: (o: Placed) => void;
}
function CardSheet(props: SheetProps) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pay-title" className="scrim scrim--sheet">
      <div className="sheet">
        <div>
          <h2 id="pay-title" className="t2" style={{ margin: 0 }}>
            Hold {usd(props.request.amount_cents)} on your card
          </h2>
          <p className="sub" style={{ margin: "4px 0 0", fontSize: 14 }}>
            {props.request.charged ?? "You're only charged when the cart locks."}
          </p>
        </div>
        <WhopElements elements={whop()} environment={props.config.environment}>
          <Payments accountId={props.config.account_id} currency="usd" amount={props.request.amount_cents}>
            <CardForm {...props} />
          </Payments>
        </WhopElements>
      </div>
    </div>
  );
}
function CardForm({ request, config, onClose, onPlaced }: SheetProps) {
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
      <Button variant="outline" disabled={busy} onClick={onClose}>
        Cancel
      </Button>
    </div>
  );
}
