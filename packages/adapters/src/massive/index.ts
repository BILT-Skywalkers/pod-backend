/** Optional residential-proxy fetcher. Live waits for credentials. */
export interface ProxyFetcher {
  readonly mode: "mock" | "live";
  fetchText(url: string): Promise<string>;
}
export class MockProxyFetcher implements ProxyFetcher {
  readonly mode = "mock" as const;
  fetchText = async () => "";
}
