import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { SignIn } from "./screens/SignIn.tsx";
import { Splash } from "./screens/Splash.tsx";
import { BuildingConfirmed } from "./screens/BuildingConfirmed.tsx";
import { Passcode } from "./screens/Passcode.tsx";
import { Shop } from "./screens/Shop.tsx";
import { Cart } from "./screens/Cart.tsx";
import { MakeAWhole } from "./screens/MakeAWhole.tsx";
import { Order } from "./screens/Order.tsx";
import { Orders } from "./screens/Orders.tsx";
import { Savings } from "./screens/Savings.tsx";
import { Brands } from "./screens/Brands.tsx";
import { Brand } from "./screens/Brand.tsx";
import { BrandLink } from "./screens/BrandLink.tsx";
import { ShopStore, Shops } from "./screens/Shops.tsx";

const TITLES: Record<string, string> = {
  "/sign-in": "Sign in",
  "/sign-in/bilt": "Sign in with Bilt",
  "/sign-in/finding": "Finding your building",
  "/sign-in/building": "Building confirmed",
  "/sign-in/passcode": "Set a passcode",
  "/shop": "Shop",
  "/cart": "Cart",
  "/cart/whole": "Make a whole",
  "/orders": "Orders",
  "/savings": "Savings",
  "/shops": "Shops",
  "/brands": "Brands",
  "/brands/link": "Add a link",
};

function useDocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    const t = TITLES[pathname] ?? (pathname.startsWith("/orders/") ? "Your order" : undefined);
    document.title = t ? `${t} · Pod` : "Pod";
  }, [pathname]);
}

export default function App() {
  useDocumentTitle();

  return (
    <div className="device">
      <div className="device__screen">
        <Routes>
          <Route path="/" element={<Navigate to="/sign-in" replace />} />

          {/* Sign in with Bilt */}
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/sign-in/bilt" element={<SignIn handoff />} />
          <Route path="/sign-in/finding" element={<Splash />} />
          <Route path="/sign-in/building" element={<BuildingConfirmed />} />
          <Route path="/sign-in/passcode" element={<Passcode />} />

          {/* Shop, then make a whole */}
          <Route path="/shop" element={<Shop />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/cart/whole" element={<MakeAWhole />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/orders/:podId" element={<Order />} />
          <Route path="/savings" element={<Savings />} />

          {/* Brand deals */}
          <Route path="/shops" element={<Shops />} />
          <Route path="/shops/:id" element={<ShopStore />} />
          <Route path="/brands" element={<Brands />} />
          <Route path="/brands/link" element={<BrandLink />} />
          <Route path="/brands/:id" element={<Brand />} />

          <Route path="*" element={<Navigate to="/shop" replace />} />
        </Routes>
      </div>
    </div>
  );
}
