/* Back from Bilt's test checkout, after "Add to Bilt balance" */
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AddedToBalance } from "../components/Pay.tsx";
import { Notice } from "../components/Status.tsx";
import { Button, Screen } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { usd } from "../lib/format.ts";

const TRIES = 8;

export function BiltBalance() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [amount, setAmount] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(
    id === "unreachable" ? "We couldn't open Bilt's checkout. Try again, or pay by card." : null,
  );
  useEffect(() => {
    if (id === "unreachable") return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Bilt can take a few seconds to mark a payment as finished.
    const check = async (left: number) => {
      try {
        const r = await api<{ paid: boolean; left: boolean; amount_cents: number }>(
          `/bilt-balance/${encodeURIComponent(id)}/finish`,
          "POST",
        );
        if (stop) return;
        if (r.paid) setAmount(r.amount_cents);
        else if (!r.left && left > 1) timer = setTimeout(() => void check(left - 1), 1_500);
        else setProblem("You didn't finish on Bilt's page, so nothing was added. Your items are still in your cart.");
      } catch (e) {
        if (!stop) setProblem((e as Error).message);
      }
    };
    void check(TRIES);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  if (amount !== null)
    return <AddedToBalance tested amount={usd(amount)} onDone={() => void navigate("/shop", { replace: true })} />;
  return (
    <Screen label="Bilt balance" className="scr--pad">
      {problem ? (
        <div style={{ display: "grid", gap: 12, paddingTop: 16 }}>
          <Notice>{problem}</Notice>
          <Button variant="dark" onClick={() => void navigate("/cart", { replace: true })}>
            Back to cart
          </Button>
        </div>
      ) : (
        <p className="loading sub" role="status">
          Checking with Bilt…
        </p>
      )}
    </Screen>
  );
}
