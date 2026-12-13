import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, type Cart, type Prompt } from "../lib/api.ts";
import { usePrompt } from "../lib/live.ts";
import { Link } from "react-router-dom";
import { dictate } from "../lib/dictate.ts";
import { ChevronRight, Close, Mic } from "./Icon.tsx";
import { PodLogo, PodO } from "./PodLogo.tsx";

const AGENT: Record<Prompt["agents"][number]["id"], string> = {
  planner: "Planner",
  grocer: "Grocer",
  scout: "Brand scout",
  checker: "Checker",
};
const IDEAS = ["Taco night for 4", "Breakfast for the week", "Oat milk and a phone case"];
const list = (xs: string[]) => new Intl.ListFormat("en-US").format(xs);

/** Say what you need in plain words. Items land in the cart for review; nothing is bought from here. */
function PromptBar({ onDone, onBusy }: { onDone: () => void; onBusy: (busy: boolean) => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [listening, setListening] = useState(false);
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
  useEffect(() => onBusy(busy), [busy, onBusy]);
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
          placeholder={listening ? "Listening…" : "Try: taco night and a slim wallet"}
        />
        {dictate && (
          <button
            type="button"
            className={`prompt__mic ${listening ? "is-on" : ""}`}
            aria-label={listening ? "Listening" : "Say it instead"}
            disabled={busy || listening}
            onClick={() => {
              setProblem(null);
              setListening(true);
              dictate!()
                .then(setText, (e: Error) => setProblem(e.message))
                .finally(() => setListening(false));
            }}
          >
            <Mic />
          </button>
        )}
        <button type="submit" aria-label="Add these to my cart" disabled={busy || !text.trim()}>
          <ChevronRight size={18} color="#111111" />
        </button>
      </form>
      {!p && !text && (
        <div className="prompt__ideas">
          {IDEAS.map((t) => (
            <button key={t} type="button" className="chip" onClick={() => setText(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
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

/**
 * The floating AI shopper button and its sheet. The sheet stays mounted while closed, so the agents' progress is
 * still there when it opens again.
 */
export function AiShopper({ raised, onDone }: { raised: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    setReady(false);
    sheet.current?.querySelector("input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  // The label tucks away once the page scrolls, so it never covers the groceries.
  const [small, setSmall] = useState(false);
  useEffect(() => {
    const page = button.current?.closest(".screen")?.querySelector("main");
    const onScroll = () => setSmall(page!.scrollTop > 24);
    page?.addEventListener("scroll", onScroll, { passive: true });
    return () => page?.removeEventListener("scroll", onScroll);
  }, []);
  const status = busy ? "Shopping…" : ready ? "Ready to review" : null;
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`ai-shopper ${raised ? "is-raised" : ""} ${status ? "is-talking" : small ? "is-small" : ""}`}
        aria-label={status ? `AI shopper, ${status}` : "AI shopper"}
        onClick={() => setOpen(true)}
      >
        <PodO size={38} />
        <span className="ai-shopper__label">
          {status ?? (
            <>
              AI shopper <Mic />
            </>
          )}
        </span>
      </button>
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-title"
        className="scrim scrim--sheet"
        hidden={!open}
        onClick={(e) => e.target === e.currentTarget && close()}
      >
        <div className="sheet">
          <div className="ai-sheet__head">
            <PodO size={44} />
            <div>
              <h2 id="ai-title" className="t2" style={{ margin: 0 }}>
                AI shopper
              </h2>
              <p className="sub" style={{ margin: "2px 0 0" }}>
                Finds groceries and brand items. You review them before paying.
              </p>
            </div>
            <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
              <Close />
            </button>
          </div>
          <PromptBar
            onBusy={setBusy}
            onDone={() => {
              setReady(true);
              onDone();
            }}
          />
        </div>
      </div>
    </>
  );
}
