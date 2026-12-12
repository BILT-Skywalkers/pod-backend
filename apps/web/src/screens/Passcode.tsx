/* 0d Set a passcode */
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Backspace } from "../components/Icon.tsx";
import { BackLink, Screen } from "../components/ui.tsx";

const LENGTH = 6;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"] as const;

export function Passcode() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");

  const press = useCallback((k: string) => {
    setCode((c) => (k === "del" ? c.slice(0, -1) : c.length < LENGTH ? c + k : c));
  }, []);

  // Finish once all six digits are in.
  useEffect(() => {
    if (code.length !== LENGTH) return;
    const t = window.setTimeout(() => navigate("/shop"), 280);
    return () => window.clearTimeout(t);
  }, [code, navigate]);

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
    <Screen label="Set a passcode" style={{ padding: "8px 20px 24px" }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <BackLink to="/sign-in/building" />
      </div>
      <h1 className="t1" style={{ marginTop: 10 }}>
        Set a Pod passcode
      </h1>
      <div style={{ marginTop: 8, fontSize: 15, lineHeight: 1.45, color: "#6B6B6B" }}>
        Use it to open Pod. Your Bilt password stays with Bilt. In this demo, any six digits work and nothing is saved.
      </div>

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
      <Link to="/shop" className="faceid-link">
        Skip for now
      </Link>
    </Screen>
  );
}
