import { useState, type FormEvent } from "react";
import { api, type Prompt } from "../lib/api.ts";
import { usePrompt } from "../lib/live.ts";
import { Link } from "react-router-dom";
import { ChevronRight } from "./Icon.tsx";
import { PodLogo } from "./PodLogo.tsx";

const STAGES: Record<Prompt["stage"], string> = {
  queued: "Reading your message…",
  planning: "Planning your list…",
  finding: "Finding the items…",
  checking: "Checking stock and prices…",
  done: "",
  failed: "",
};
const list = (xs: string[]) => new Intl.ListFormat("en-US").format(xs);

/** Say what you need in plain words. Items land in the cart for review; nothing is bought from here. */
export function PromptBar({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const {
    current: p,
    setCurrent,
    busy,
  } = usePrompt(() => {
    setText("");
    onDone();
  });
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setProblem(null);
    setCurrent(null);
    api<Prompt>("/prompt", "POST", { text }).then(setCurrent, (x: Error) => setProblem(x.message));
  };
  const said =
    p?.note ??
    (p?.stage === "done"
      ? [
          p.added.length > 0 && `Added ${list(p.added)}.`,
          p.already.length > 0 && `${list(p.already)} ${p.already.length === 1 ? "is" : "are"} already in your cart.`,
          p.missing.length > 0 && `The store doesn't have ${list(p.missing)}.`,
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
          placeholder="Try: taco night for 4"
        />
        <button type="submit" aria-label="Add these to my cart" disabled={busy || !text.trim()}>
          <ChevronRight size={18} color="#111111" />
        </button>
      </form>
      <div aria-live="polite">
        {(busy || said || problem) && (
          <p className={`prompt__note ${problem || p?.stage === "failed" ? "is-problem" : ""}`}>
            {problem ?? (busy && p ? STAGES[p.stage] : said)}
          </p>
        )}
        {p?.stage === "done" && p.added.length > 0 && (
          <Link to="/cart" className="prompt__link">
            Review in cart
          </Link>
        )}
      </div>
    </section>
  );
}
