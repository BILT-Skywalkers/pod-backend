import { useState, type FormEvent } from "react";
import { api, type Cart, type Prompt } from "../lib/api.ts";
import { usePrompt } from "../lib/live.ts";
import { Link } from "react-router-dom";
import { ChevronRight } from "./Icon.tsx";
import { PodLogo } from "./PodLogo.tsx";

const AGENT: Record<Prompt["agents"][number]["id"], string> = {
  planner: "Planner",
  grocer: "Grocer",
  scout: "Brand scout",
  checker: "Checker",
};
const list = (xs: string[]) => new Intl.ListFormat("en-US").format(xs);

/** Say what you need in plain words. Items land in the cart for review; nothing is bought from here. */
export function PromptBar({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const bags = new Map(cart?.brand_lines.filter((l) => l.state === "review").map((l) => [l.store, l.store_name]));
  const {
    current: p,
    setCurrent,
    busy,
  } = usePrompt(() => {
    setText("");
    // Groceries wait in the cart, brand items in that brand's bag.
    void api<Cart>("/cart").then(setCart, () => {});
    onDone();
  });
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setProblem(null);
    setCurrent(null);
    setCart(null);
    api<Prompt>("/prompt", "POST", { text }).then(setCurrent, (x: Error) => setProblem(x.message));
  };
  const said =
    p?.note ??
    (p?.stage === "done"
      ? [
          p.added.length > 0 && `Added ${list(p.added)}.`,
          p.already.length > 0 && `${list(p.already)} ${p.already.length === 1 ? "is" : "are"} already in your cart.`,
          p.missing.length > 0 && `Couldn't find ${list(p.missing)}.`,
        ]
          .filter(Boolean)
          .join(" ")
      : null);
  return (
    <section className="prompt">
      <form onSubmit={send} className="prompt__form">
        <PodLogo width={24} height={25} strokeWidth={18} />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          disabled={busy}
          aria-label="Tell Pod what you need"
          placeholder="Try: taco night and a slim wallet"
        />
        <button type="submit" aria-label="Add these to my cart" disabled={busy || !text.trim()}>
          <ChevronRight size={18} color="#111111" />
        </button>
      </form>
      {p && p.agents.length > 0 && (
        <ol className="agents" aria-label="Pod's agents">
          {p.agents.map((x) => (
            <li key={x.id} className={`agent is-${x.state}`}>
              <span className="agent__dot" aria-hidden="true" />
              <strong>{AGENT[x.id]}</strong>
              <span>{x.note}</span>
            </li>
          ))}
        </ol>
      )}
      <div aria-live="polite">
        {((busy && !p?.agents.length) || said || problem) && (
          <p className={`prompt__note ${problem || p?.stage === "failed" ? "is-problem" : ""}`}>
            {problem ?? said ?? "Reading your message…"}
          </p>
        )}
        {p?.stage === "done" && p.added.length > 0 && cart && (
          <>
            {cart.needs_review && (
              <Link to="/cart" className="prompt__link">
                Review groceries
              </Link>
            )}
            {[...bags].map(([id, name]) => (
              <Link key={id} to={`/brands/${id}/bag`} className="prompt__link">
                Review {name} bag
              </Link>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
