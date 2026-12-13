/* 0d Set a passcode  ·  0e Enter your passcode (returning member) */
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Backspace } from "../components/Icon.tsx";
import { Notice } from "../components/Status.tsx";
import { BackLink, Screen } from "../components/ui.tsx";
import { api, RequestError } from "../lib/api.ts";
import type { Me } from "./SignIn.tsx";

const LENGTH = 6;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"] as const;

export function Passcode({ unlock = false }: { unlock?: boolean }) {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [mode, setMode] = useState<Me["mode"] | null>(null);
  useEffect(() => {
    api<Me>("/auth/me").then(
      (me) => {
        setMode(me.mode);
        // Nothing to unlock: signed out goes to Bilt sign-in, an open session goes on to shop.
        if (unlock && !me.locked) navigate(me.signed_in ? "/shop" : "/sign-in", { replace: true });
      },
      () => setMode(null),
    );
  }, [navigate, unlock]);

  const press = useCallback(
    (k: string) => {
      if (busy) return;
      setProblem(null);
      setCode((c) => (k === "del" ? c.slice(0, -1) : c.length < LENGTH ? c + k : c));
    },
    [busy],
  );

  // Finish once all six digits are in.
  useEffect(() => {
    if (code.length !== LENGTH) return;
    setBusy(true);
    api(unlock ? "/auth/unlock" : "/auth/passcode", "POST", { code }).then(
      () => navigate("/shop", { replace: true }),
      (e: Error) => {
        setBusy(false);
        setCode("");
        if (e instanceof RequestError && e.code === "signed_out")
          navigate(`/sign-in?error=${unlock ? "passcode_locked" : "signed_out"}`, { replace: true });
        else setProblem(e.message);
      },
    );
  }, [code, navigate, unlock]);

  // Hardware keyboard support.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  return (
    <Screen label={unlock ? "Enter your passcode" : "Set a passcode"} style={{ padding: "8px 20px 24px" }}>
      <div style={{ display: "flex", alignItems: "center", minHeight: 24 }}>
        {!unlock && <BackLink to="/sign-in/building" />}
      </div>
      <h1 className="t1" style={{ marginTop: 10 }}>
        {unlock ? "Welcome back" : "Set a Pod passcode"}
      </h1>
      <div style={{ marginTop: 8, fontSize: 15, lineHeight: 1.45, color: "#6B6B6B" }}>
        {unlock
          ? "Enter your Pod passcode to open Pod."
          : mode === "mock"
            ? "Use it to open Pod. Your Bilt password stays with Bilt. In this demo, any six digits work and nothing is saved."
            : "Next time you open Pod, these six digits are all you need. Your Bilt password stays with Bilt."}
      </div>
      {problem && (
        <div style={{ marginTop: 12 }}>
          <Notice>{problem}</Notice>
        </div>
      )}

      <div className="passcode-dots" role="status" aria-label={`${code.length} of ${LENGTH} digits entered`}>
        {Array.from({ length: LENGTH }, (_, i) => (
          <span key={i} className={`passcode-dot ${i < code.length ? "is-filled" : ""}`} />
        ))}
      </div>

      <div className="keypad">
        {KEYS.map((k, i) =>
          k === "" ? (
            <span key="blank" />
          ) : k === "del" ? (
            <button
              key={k}
              type="button"
              aria-label="Delete"
              className="keypad__key keypad__key--del"
              onClick={() => press("del")}
            >
              <Backspace />
            </button>
          ) : (
            <button key={k} type="button" aria-label={k} className="keypad__key" onClick={() => press(k)}>
              {k}
            </button>
          ),
        )}
      </div>
      {unlock ? (
        <button
          type="button"
          className="faceid-link"
          style={{
            background: "none",
            border: 0,
            width: "100%",
            color: "inherit",
            cursor: "pointer",
            font: "inherit",
            fontWeight: 600,
          }}
          onClick={() => window.location.assign("/api/auth/bilt/start")}
        >
          Forgot it? Sign in with Bilt
        </button>
      ) : (
        <Link to="/shop" className="faceid-link">
          Skip for now
        </Link>
      )}
    </Screen>
  );
}
