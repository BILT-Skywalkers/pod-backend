import { useEffect, useRef, useState } from "react";
import type { LiveMessage } from "../../../../netlify/server/live.ts";
import { api, type Prompt } from "./api.ts";

type Listener = (m: LiveMessage) => void;
const listeners = new Set<Listener>();
const pods = new Map<string, number>();
let prompt: string | null = null;
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;

/** One socket for the page. Screens also poll, so losing it only makes totals a few seconds slower. */
function connect() {
  if (socket || !(pods.size || prompt)) return;
  const s = (socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`));
  s.onopen = subscribe;
  s.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as LiveMessage;
    for (const l of listeners) l(m);
  };
  s.onclose = (e) => {
    socket = null;
    clearTimeout(retry);
    retry = setTimeout(connect, e.code === 1012 ? 200 : 3_000);
  };
}
function subscribe() {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ pods: [...pods.keys()], prompt }));
  else connect();
}

/** Calls `changed` when a cart's total or status moves. */
export function useLivePods(ids: string[], changed: () => unknown) {
  const call = useRef(changed);
  call.current = changed;
  const key = ids.join(",");
  useEffect(() => {
    const mine = key ? key.split(",") : [];
    const first = new Set(mine); // the first message only repeats what the screen just loaded
    const on: Listener = (m) => {
      if (m.type === "pod" && mine.includes(m.pod.pod_id) && !first.delete(m.pod.pod_id)) call.current();
    };
    listeners.add(on);
    for (const id of mine) pods.set(id, (pods.get(id) ?? 0) + 1);
    subscribe();
    return () => {
      listeners.delete(on);
      for (const id of mine)
        if (pods.get(id) === 1) pods.delete(id);
        else pods.set(id, pods.get(id)! - 1);
    };
  }, [key]);
}

/** Follows one prompt to the end, over the socket and by polling. */
export function usePrompt(finished: (p: Prompt) => void) {
  const [current, setCurrent] = useState<Prompt | null>(null);
  const done = useRef(finished);
  done.current = finished;
  const id = current?.prompt_id;
  const over = !current || current.stage === "done" || current.stage === "failed";
  useEffect(() => {
    if (!id || over) return;
    let stop = false;
    const take = (p: Prompt) => {
      if (stop || p.prompt_id !== id) return;
      if (p.stage === "done" || p.stage === "failed") {
        stop = true;
        done.current(p);
      }
      setCurrent(p);
    };
    const on: Listener = (m) => m.type === "prompt" && take(m.prompt);
    listeners.add(on);
    prompt = id;
    subscribe();
    const t = setInterval(() => void api<Prompt>(`/prompts/${id}`).then(take, () => {}), 1_000);
    return () => {
      stop = true;
      listeners.delete(on);
      clearInterval(t);
      prompt = null;
    };
  }, [id, over]);
  return { current, setCurrent, busy: !over };
}
