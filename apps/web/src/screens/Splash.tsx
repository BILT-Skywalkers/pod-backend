/* Loading splash: the liquid loading screen while Pod confirms your building. */
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api, RequestError } from "../lib/api.ts";
import { LiquidLoading } from "../components/LiquidLoading.tsx";

/** One full rise and fall of the liquid. */
const HOLD_MS = 4400;

export function Splash({
  next = "/sign-in/building",
  caption = "Finding your building",
}: {
  next?: string;
  caption?: string;
}) {
  const navigate = useNavigate();

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Wait for both the animation and the building. Signed out (Bilt sign-in failed or expired) goes back.
    let gone = false;
    const shown = new Promise((r) => window.setTimeout(r, reduce ? 1200 : HOLD_MS));
    const home = api("/home").then(
      () => next,
      (e) => (e instanceof RequestError && e.code === "signed_out" ? "/sign-in?error=signed_out" : next),
    );
    void Promise.all([home, shown]).then(([to]) => !gone && navigate(to, { replace: true }));
    return () => {
      gone = true;
    };
  }, [navigate, next]);

  return <LiquidLoading caption={caption} />;
}
