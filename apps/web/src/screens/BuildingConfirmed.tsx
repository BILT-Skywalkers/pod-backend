/* 0c Building confirmed */
import { Building, Check, Cross } from "../components/Icon.tsx";
import { ButtonLink, Screen } from "../components/ui.tsx";
import { Loading } from "../components/Status.tsx";
import type { Home } from "../lib/api.ts";
import { useApi } from "../lib/useApi.ts";

const CAN_SEE = ["Your building and unit", "Your name"];
const NEVER_SEES = ["Your rent amount or payment history", "Your Bilt password", "Who your neighbors are"];

const Yes = () => (
  <span className="yes-dot">
    <Check size={12} color="#111111" strokeWidth={3.4} />
  </span>
);

export function BuildingConfirmed() {
  const { data: home, error, load } = useApi<Home>("/home");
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
      <div className="welcome__go">
        <ButtonLink to="/sign-in/passcode" variant="yellow">
          Continue
        </ButtonLink>
      </div>
    </Screen>
  );
}
