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
    <Screen label="Building confirmed" style={{ padding: "28px 20px 28px" }}>
      <div style={{ fontSize: 13, color: "#6B6B6B" }}>{home.demo_account ? "Demo account" : "Signed in with Bilt"}</div>
      <h1 className="t1" style={{ marginTop: 6 }}>
        Welcome home
      </h1>
      <div className="card building-card">
        <div className="building-card__icon">
          <Building />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>
            {home.building}, {home.unit}
          </div>
          <div className="sub">
            {home.demo_account ? "Sample building, labeled demo data" : "Confirmed from your Bilt lease"}
          </div>
        </div>
        <Check />
      </div>
      <div className="sub" style={{ marginTop: 10, fontSize: 13 }}>
        You'll see carts from this building only. Moved? It updates when your lease does.
        {home.sample_neighbors && " The neighbors' carts are demo data."}
      </div>

      <h2 className="section-label permission-heading" style={{ marginTop: 26 }}>
        Pod can see
      </h2>
      <ul className="permission-list">
        {CAN_SEE.map((t) => (
          <li key={t}>
            <Check />
            <span>{t}</span>
          </li>
        ))}
      </ul>

      <h2 className="section-label permission-heading" style={{ marginTop: 24 }}>
        Pod never sees
      </h2>
      <ul className="permission-list">
        {NEVER_SEES.map((t) => (
          <li key={t}>
            <Cross />
            <span>{t}</span>
          </li>
        ))}
      </ul>

      <label
        htmlFor="receipt-email"
        className="section-label permission-heading"
        style={{ marginTop: 24, display: "block" }}
      >
        Email for your receipts
      </label>
      <input
        id="receipt-email"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setProblem(null);
        }}
        style={{
          marginTop: 8,
          width: "100%",
          boxSizing: "border-box",
          padding: "12px 14px",
          fontSize: 16,
          border: "1px solid #DADADA",
          borderRadius: 12,
          background: "#fff",
        }}
      />
      <div className="sub" style={{ marginTop: 6, fontSize: 13 }}>
        Bilt doesn't share your email with Pod, so we only use this one: payment and order emails, nothing else.
      </div>
      {problem && (
        <div style={{ marginTop: 8 }}>
          <Notice>{problem}</Notice>
        </div>
      )}

      <Button variant="dark" style={{ marginTop: "auto" }} disabled={busy} onClick={() => void next()}>
        {busy ? "Saving…" : "Continue"}
      </Button>
    </Screen>
  );
}
