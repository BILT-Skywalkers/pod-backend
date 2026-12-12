import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { Cart } from "./screens/Cart.tsx";
import { Matches } from "./screens/Matches.tsx";
import { Order } from "./screens/Order.tsx";
import { Savings } from "./screens/Savings.tsx";
import { Shop } from "./screens/Shop.tsx";
import { Account, Orders } from "./screens/Tabs.tsx";
import { Icon, go } from "./ui.tsx";

const TABS = [
  ["/", "home", "Home"],
  ["/savings", "savings", "Savings"],
  ["/orders", "orders", "Orders"],
  ["/account", "account", "Account"],
] as const;
const SCREENS: Record<string, () => React.ReactNode> = {
  "/": () => <Shop />,
  "/cart": () => <Cart />,
  "/matches": () => <Matches />,
  "/savings": () => <Savings />,
  "/orders": () => <Orders />,
  "/account": () => <Account />,
};
const current = () => location.hash.slice(1) || "/";

function App() {
  const [path, setPath] = useState(current);
  useEffect(() => {
    const on = () => {
      setPath(current());
      scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const order = /^\/order\/([\w-]+)$/.exec(path);
  const tab = TABS.some(([p]) => p === path) || (!order && !SCREENS[path]);
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-white text-ink shadow-sm">
      <main>{order ? <Order key={order[1]} podId={order[1]!} /> : (SCREENS[path] ?? SCREENS["/"]!)()}</main>
      {tab && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 mx-auto grid max-w-md grid-cols-4 border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)]"
        >
          {TABS.map(([p, icon, label]) => (
            <button
              key={p}
              aria-current={p === path ? "page" : undefined}
              onClick={() => go(p)}
              className={`grid h-16 place-content-center justify-items-center gap-1 text-[11px] ${p === path ? "font-semibold text-ink" : "text-neutral-500"}`}
            >
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
