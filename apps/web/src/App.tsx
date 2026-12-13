import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { api } from "./lib/api.ts";
import type { Me } from "./screens/SignIn.tsx";
import { SignIn } from "./screens/SignIn.tsx";
import { Splash } from "./screens/Splash.tsx";
import { LiquidLoading } from "./components/LiquidLoading.tsx";
import { BuildingConfirmed } from "./screens/BuildingConfirmed.tsx";
import { Passcode } from "./screens/Passcode.tsx";
import { Notices } from "./components/Notices.tsx";
import { Shop } from "./screens/Shop.tsx";
import { Cart } from "./screens/Cart.tsx";
import { MakeAWhole } from "./screens/MakeAWhole.tsx";
import { Carts } from "./screens/Carts.tsx";
import { BrowseCarts } from "./screens/BrowseCarts.tsx";
import { Order } from "./screens/Order.tsx";
import { Orders } from "./screens/Orders.tsx";
import { Savings } from "./screens/Savings.tsx";
import { Brands } from "./screens/Brands.tsx";
import { Brand } from "./screens/Brand.tsx";
import { BrandBag } from "./screens/BrandBag.tsx";
import { BiltBalance } from "./screens/BiltBalance.tsx";
import { ShopStore, Shops } from "./screens/Shops.tsx";

const TITLES: Record<string, string> = {
  "/sign-in": "Sign in",
  "/sign-in/bilt": "Sign in with Bilt",
  "/sign-in/finding": "Finding your building",
  "/sign-in/building": "Building confirmed",
  "/sign-in/passcode": "Set a passcode",
  "/sign-in/unlock": "Enter your passcode",
  "/shop": "Shop",
  "/cart": "Cart",
  "/cart/whole": "Make a whole",
  "/cart/browse": "Browse carts",
  "/carts": "Carts in your building",
  "/orders": "Orders",
  "/savings": "Savings",
  "/shops": "Shops",
  "/brands": "Brands",
};

function useDocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    const t = TITLES[pathname] ?? (pathname.startsWith("/orders/") ? "Your order" : undefined);
    document.title = t ? `${t} · Pod` : "Pod";
  }, [pathname]);
}

/** Opening Pod: a returning member with a passcode only needs the passcode; everyone else starts at sign-in. */
function Start() {
  const navigate = useNavigate();
  useEffect(() => {
    api<Me>("/auth/me").then(
      (me) =>
        navigate(
          !me.signed_in ? "/sign-in" : me.locked ? "/sign-in/unlock" : me.has_passcode ? "/shop" : "/sign-in/passcode",
          { replace: true },
        ),
      () => navigate("/sign-in", { replace: true }),
    );
  }, [navigate]);
  return <LiquidLoading />;
}

export default function App() {
  useDocumentTitle();

  return (
    <div className="device">
      <div className="device__screen">
        <Routes>
          <Route path="/" element={<Start />} />

          {/* Sign in with Bilt */}
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/sign-in/bilt" element={<SignIn handoff />} />
          <Route path="/sign-in/finding" element={<Splash />} />
          <Route path="/sign-in/building" element={<BuildingConfirmed />} />
          <Route path="/sign-in/passcode" element={<Passcode />} />
          <Route path="/sign-in/unlock" element={<Passcode unlock />} />

          {/* Shop, then make a whole */}
          <Route path="/shop" element={<Shop />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/cart/whole" element={<MakeAWhole />} />
          <Route path="/cart/browse" element={<BrowseCarts />} />
          <Route path="/carts" element={<Carts />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/orders/:podId" element={<Order />} />
          <Route path="/savings" element={<Savings />} />

          <Route path="/bilt-balance/:id" element={<BiltBalance />} />

          {/* Brand deals */}
          <Route path="/shops" element={<Shops />} />
          <Route path="/shops/:id" element={<ShopStore />} />
          <Route path="/brands" element={<Brands />} />
          <Route path="/brands/:id/bag" element={<BrandBag />} />
          <Route path="/brands/:id" element={<Brand />} />

          <Route path="*" element={<Navigate to="/shop" replace />} />
        </Routes>
        <Notices />
      </div>
    </div>
  );
}
