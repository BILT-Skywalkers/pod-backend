export interface Notifier {
  readonly mode: "mock" | "live";
  send(user_id: string, text: string): Promise<void>;
}
export class MockNotifier implements Notifier {
  readonly mode = "mock" as const;
  sent: { user_id: string; text: string }[] = [];
  send = async (user_id: string, text: string) => void this.sent.push({ user_id, text });
}
