import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { createAdapters, loadConfig } from "../packages/adapters/src/index.ts";

/** Lambda settings: plain values from the environment, keys from Secrets Manager. SECRETS maps a setting to a secret. */
async function load() {
  const sm = new SecretsManagerClient({});
  const wanted = Object.entries(JSON.parse(process.env.SECRETS ?? "{}") as Record<string, string>);
  const keys = await Promise.all(
    wanted.map(async ([name, id]) => {
      const { SecretString } = await sm.send(new GetSecretValueCommand({ SecretId: id }));
      return [name, SecretString] as const;
    }),
  );
  const config = loadConfig({ ...process.env, ...Object.fromEntries(keys) });
  return { config, adapters: await createAdapters(config) };
}
let ready: ReturnType<typeof load> | undefined;
export const setup = () =>
  (ready ??= load().catch((e) => {
    ready = undefined;
    throw e;
  }));
export const adapters = async () => (await setup()).adapters;
