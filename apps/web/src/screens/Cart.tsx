import { useState } from "react";
import { api, type Cart as CartData } from "../api.ts";
import { usePay } from "../pay.tsx";
import { Art, Button, Header, Loading, Logo, Notice, Stepper, go, usd, useApi } from "../ui.tsx";

export function Cart() {
  const { data: cart, setData, error, load } = useApi<CartData>("/cart");
  const [problem, setProblem] = useState<string | null>(null);
  const { start, busy, sheet } = usePay(setProblem);
  if (!cart)
    return (
      <>
        <Header title="Cart" back="/" />
        <Loading error={error} retry={load} />
      </>
    );

  const change = (id: string, qty: number) =>
    api<CartData>(`/cart/items/${id}`, "PATCH", { qty }).then(
      (c) => {
        setData(c);
        setProblem(null);
      },
      (e: Error) => setProblem(e.message),
    );
  const alone = () => start({ path: "/cart/checkout-alone", body: {}, amount_cents: cart.alone.total_cents });
  if (!cart.count)
    return (
      <>
        <Header title="Cart" back="/" />
        <div className="space-y-4 p-8 text-center">
          <p className="text-neutral-600">Your cart is empty.</p>
          <Button onClick={() => go("/")}>Shop groceries</Button>
        </div>
      </>
    );
  const a = cart.alone;
  const row = (label: string, cents: number) => (
    <div className="flex justify-between text-neutral-600">
      <dt>{label}</dt>
      <dd className="tabular-nums">{usd(cents)}</dd>
    </div>
  );
  return (
    <div className="flex min-h-dvh flex-col pb-5">
      {sheet}
      <Header title="Cart" back="/" />
      <div className="flex-1 space-y-4 px-5">
        <p className="text-sm text-neutral-500">
          {cart.count} {cart.count === 1 ? "item" : "items"} from {cart.store}
        </p>
        <ul className="divide-y divide-neutral-200">
          {cart.lines.map((l) => (
            <li key={l.product_id} className="flex items-center gap-3 py-3">
              <Art product_id={l.product_id} icon={l.icon} category={l.category} className="size-14 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="leading-tight font-medium">{l.name}</p>
                <p className="text-sm text-neutral-500">{l.size}</p>
                {l.state === "review" && (
                  <button
                    onClick={() => void change(l.product_id, l.qty)}
                    className="mt-1 rounded-full bg-sun px-3 py-1 text-xs font-semibold"
                  >
                    Tap to keep
                  </button>
                )}
              </div>
              <Stepper name={l.name} qty={l.qty} onChange={(n) => void change(l.product_id, n)} />
              <p className="w-14 text-right text-sm font-semibold tabular-nums">{usd(l.line_cents)}</p>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 border-t border-neutral-200 pt-4 text-sm">
          {row("Subtotal", a.subtotal_cents)}
          {a.small_order_fee_cents > 0 && row("Small order fee", a.small_order_fee_cents)}
          {row("Delivery fee", a.delivery_fee_cents)}
          <div className="mt-2 flex justify-between border-t border-neutral-200 pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{usd(a.total_cents)}</dd>
          </div>
        </dl>
        <div className="flex items-center gap-3 rounded-2xl bg-mist p-4 text-sm">
          <Logo className="h-7 shrink-0" />
          <p>
            <strong>Skip {usd(a.fees_cents)} in fees.</strong> Add your order to a cart your neighbors already started.
          </p>
        </div>
        {problem && <Notice>{problem}</Notice>}
        {cart.needs_review && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 p-3 text-sm">
            <p>Check the items Pod added for you.</p>
            <button
              onClick={() =>
                void api<CartData>("/cart/keep-all", "POST").then(setData, (e: Error) => setProblem(e.message))
              }
              className="min-h-11 shrink-0 rounded-full bg-sun px-4 font-semibold"
            >
              Keep all
            </button>
          </div>
        )}
      </div>
      <div className="sticky bottom-0 space-y-2 bg-white px-5 pt-4">
        <Button disabled={cart.needs_review || busy} onClick={() => go("/matches")}>
          Make a whole
        </Button>
        <Button tone="line" disabled={cart.needs_review || busy} onClick={() => void alone()}>
          {busy ? "Placing your hold…" : `Check out alone, ${usd(a.total_cents)}`}
        </Button>
      </div>
    </div>
  );
}
