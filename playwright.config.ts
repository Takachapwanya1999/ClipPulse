import { defineConfig } from "@playwright/test";

if (process.env.AUTH_GOOGLE_ID !== "clippulse-test" || process.env.AUTH_URL !== "http://localhost:3219") {
  throw new Error("Use npm run test:e2e to provision an isolated database.");
}

const instances = process.env.CLIPPULSE_CAPACITY === "500" ? Number(process.env.CLIPPULSE_INSTANCES ?? 1) : 1;
if (![1, 2, 4, 6, 8].includes(instances)) throw new Error("Invalid local instance count");

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60000,
  use: { baseURL: process.env.AUTH_URL, channel: process.env.CHROME_CHANNEL || "chrome" },
  webServer: Array.from({ length: instances }, (_, i) => ({
    command: `node --import ./e2e/google.mjs node_modules/next/dist/bin/next start --keepAliveTimeout 30000 -H 127.0.0.1 -p ${3219 + i}`,
    url: `http://127.0.0.1:${3219 + i}/sign-in`,
    env: { AUTH_URL: `http://localhost:${3219 + i}` },
  })),
});
