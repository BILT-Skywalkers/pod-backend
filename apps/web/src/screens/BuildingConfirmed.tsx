/* 0c Building confirmed */
import { Building, Check, Cross } from "../components/Icon.tsx";
import { ButtonLink, Screen } from "../components/ui.tsx";
import { Loading } from "../components/Status.tsx";
import type { Home } from "../lib/api.ts";
import { useApi } from "../lib/useApi.ts";

const CAN_SEE = ["Your building and unit", "Your Bilt points balance"];
const NEVER_SEES = ["Your rent amount or payment history", "Your Bilt password", "Who your neighbors are"];

export function BuildingConfirmed() {
  const { data: home, error, load } = useApi<Home>("/home");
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

      <ButtonLink to="/sign-in/passcode" variant="dark" style={{ marginTop: "auto" }}>
        Continue
      </ButtonLink>
    </Screen>
  );
}
