import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { createPath, NavigationType, parsePath, Router, type Navigator, type To } from "react-router-dom";
import { shown } from "./path.ts";

/**
 * Keeps the address bar at "/" on every screen. Each screen is still its own step in the browser's history, kept in
 * the history entry itself, so Back, Forward and refresh work. Opening a full address, such as the one Bilt returns
 * to, still lands on that screen.
 */
interface Entry {
  path: string;
  state: unknown;
  key: string;
}
const entry = (path: string, state: unknown = null): Entry => ({
  path,
  state,
  key: Math.random().toString(36).slice(2),
});
const saved = () => (window.history.state as { pod?: Entry } | null)?.pod;

const opened = window.location.pathname + window.location.search + window.location.hash;
let now = opened === "/" ? (saved() ?? entry("/")) : entry(opened);
window.history.replaceState({ pod: now }, "", "/");

const show = (e: Entry) => {
  now = e;
  shown.path = e.path;
  return e;
};
show(now);

export function OneAddressRouter({ children }: { children: ReactNode }) {
  const [view, setView] = useState({ at: now, action: NavigationType.Pop });
  useLayoutEffect(() => {
    const onPop = () => setView({ at: show(saved() ?? entry("/")), action: NavigationType.Pop });
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const navigator = useMemo<Navigator>(() => {
    const href = (to: To) => (typeof to === "string" ? to : createPath(to));
    const open = (how: "pushState" | "replaceState", action: NavigationType) => (to: To, state?: unknown) => {
      show(entry(href(to), state));
      window.history[how]({ pod: now }, "", "/");
      setView({ at: now, action });
    };
    return {
      createHref: href,
      go: (n) => window.history.go(n),
      push: open("pushState", NavigationType.Push),
      replace: open("replaceState", NavigationType.Replace),
    };
  }, []);
  const location = useMemo(
    () => ({ pathname: "/", search: "", hash: "", ...parsePath(view.at.path), state: view.at.state, key: view.at.key }),
    [view.at],
  );
  return (
    <Router location={location} navigationType={view.action} navigator={navigator}>
      {children}
    </Router>
  );
}
