import { useState, type FormEvent } from "react";
import { api, type Prompt } from "./api.ts";
import { usePrompt } from "./live.ts";
import { Icon, Logo, go } from "./ui.tsx";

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
    <section className="rounded-2xl border border-neutral-200 p-3">
      <form onSubmit={send} className="flex items-center gap-2">
        <Logo className="h-6 shrink-0" />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Tell Pod what you need</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
            disabled={busy}
            placeholder="Taco night for 4"
            className="h-11 w-full bg-transparent px-1 outline-none disabled:opacity-60"
          />
        </label>
        <button
          aria-label="Add these to my cart"
          disabled={busy || !text.trim()}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-sun disabled:opacity-40"
        >
          <Icon name="next" className="size-5" />
        </button>
      </form>
      <div aria-live="polite" className="text-sm">
        {(busy || said || problem) && (
          <p className={`px-1 pt-2 ${problem || p?.stage === "failed" ? "text-red-800" : "text-neutral-600"}`}>
            {problem ?? (busy && p ? STAGES[p.stage] : said)}
          </p>
        )}
        {p?.stage === "done" && p.added.length > 0 && (
          <button onClick={() => go("/cart")} className="min-h-11 px-1 font-semibold underline">
            Review in cart
          </button>
        )}
      </div>
    </section>
  );
}
