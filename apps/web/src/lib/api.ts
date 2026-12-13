import type { Service } from "../../../../netlify/server/service.ts";
type Out<K extends keyof Service> = Awaited<ReturnType<Service[K]>>;
export type Home = Out<"home">;
export type Cart = Out<"cart">;
export type Matches = Out<"matches">;
export type Order = Out<"order">;
export type PaymentConfig = Out<"paymentConfig">;
export type Placed = Out<"makeWhole">;
export type Savings = Out<"savings">;
export type MyPods = Out<"myPods">;
export type Prompt = Out<"prompt">;
export type Visit = Out<"brandVisit">;
export type Brand = ReturnType<Service["brands"]>[number];
export type Product = Home["buy_again"][number];

export class RequestError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method,
      ...(body !== undefined && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    });
  } catch {
    throw new RequestError("offline", "Can't reach Pod. Check your connection and try again.");
  }
  const data = await r.json().catch(() => null);
  if (!r.ok || !data)
    throw new RequestError(
      data?.error?.code ?? "unknown",
      data?.error?.message ?? "Something went wrong. Please try again.",
    );
  return data as T;
}
