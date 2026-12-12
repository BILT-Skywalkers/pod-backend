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
}
type LiveConfig = PaymentConfig & { account_id: string };

/** Places a hold. Opens Whop's card form when payments are live; goes straight through on the mock. */
export function usePay(onError: (message: string) => void, onPlaced?: () => void) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<{ request: Request; config: LiveConfig } | null>(null);
  const placed = (o: Placed) => {
    setForm(null);
    void navigate(`/orders/${o.pod.pod_id}`);
    onPlaced?.();
  };
  const start = async (request: Request) => {
    if (busy) return;
    setBusy(true);
    try {
      const config = await api<PaymentConfig>("/payments/config");
      if (config.mode === "live" && config.account_id) setForm({ request, config: config as LiveConfig });
      else placed(await api<Placed>(request.path, "POST", request.body));
    } catch (e) {
      onError((e as Error).message);
    }
    setBusy(false);
  };
  const sheet: ReactNode = form && <CardSheet {...form} onClose={() => setForm(null)} onPlaced={placed} />;
  return { start, busy, sheet };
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
            You're only charged when the cart locks.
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
      const order = await api<Placed>(request.path, "POST", { ...request.body, confirmation_token: confirmationToken });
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
