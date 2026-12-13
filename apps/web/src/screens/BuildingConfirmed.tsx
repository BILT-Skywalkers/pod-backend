/* 0c Building confirmed */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building, Check, Cross } from "../components/Icon.tsx";
import { Button, Screen } from "../components/ui.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { api, type Home } from "../lib/api.ts";
import { useApi } from "../lib/useApi.ts";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CAN_SEE = ["Your building and unit", "Your name, and your email if Bilt shares it"];
const NEVER_SEES = ["Your rent amount or payment history", "Your Bilt password", "Who your neighbors are"];

const Yes = () => (
  <span className="yes-dot">
    <Check size={12} color="#111111" strokeWidth={3.4} />
  </span>
);

export function BuildingConfirmed() {
  const { data: home, error, load } = useApi<Home>("/home");
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setEmail((e) => e || home?.email || ""), [home?.email]);
  // Bilt doesn't share members' emails, so Pod asks once. Receipts and order emails go here.
  const next = async () => {
    const typed = email.trim();
    if (typed && !EMAIL.test(typed)) return setProblem("That email doesn't look right.");
    setBusy(true);
    try {
      if (typed && typed.toLowerCase() !== home?.email) await api("/me/email", "POST", { email: typed });
      navigate("/sign-in/passcode");
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  };
  if (!home)
    return (
      <Screen label="Building confirmed">
        <Loading error={error} retry={load} />
      </Screen>
    );
  return (
    <Screen label="Building confirmed" className="welcome">
      <header className="welcome__hero">
        <span>{home.demo_account ? "Demo account" : "Signed in with Bilt"}</span>
        <h1>Welcome home</h1>
      </header>
      <div className="building-card">
        <span className="building-card__icon">
          <Building />
        </span>
        <div style={{ flex: 1 }}>
          <div className="building-card__name">
            {home.building}, {home.unit}
          </div>
          <div className="sub">
            {home.demo_account ? "Sample building, labeled demo data" : "Confirmed from your Bilt lease"}
          </div>
        </div>
        <Yes />
      </div>
      <div className="permissions">
        <h2>Pod can see</h2>
        <ul>
          {CAN_SEE.map((t) => (
            <li key={t}>
              <Yes />
              {t}
            </li>
          ))}
        </ul>
        <h2>Pod never sees</h2>
        <ul>
          {NEVER_SEES.map((t) => (
            <li key={t}>
              <span className="no-dot">
                <Cross size={11} strokeWidth={3} />
              </span>
              {t}
            </li>
          ))}
        </ul>
        <p className="sub">
          You'll see carts from this building only.
          {home.sample_neighbors && " The neighbors' carts are demo data."}
        </p>
      </div>
      <label className="field welcome__email">
        <span className="field__label">Email for your receipts</span>
        <input
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          className="sheet__input"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setProblem(null);
          }}
        />
        <span className="sub">Optional. Only for payment and order emails.</span>
        {problem && <Notice>{problem}</Notice>}
      </label>
      <div className="welcome__go">
        <Button variant="yellow" disabled={busy} onClick={() => void next()}>
          {busy ? "Saving…" : "Continue"}
        </Button>
      </div>
    </Screen>
  );
}
