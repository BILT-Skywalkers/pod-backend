import type { ReactNode } from "react";
import { Button } from "./ui.tsx";
import { LiquidLoading } from "./LiquidLoading.tsx";

export const Notice = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="notice">
    {children}
  </p>
);
export function Loading({ error, retry }: { error: string | null; retry: () => void }) {
  if (!error) return <LiquidLoading />;
  return (
    <div style={{ padding: 16, display: "grid", gap: 12 }}>
      <Notice>{error}</Notice>
      <Button variant="outline" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
