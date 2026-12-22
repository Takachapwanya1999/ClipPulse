import { defineConfig } from "@playwright/test";

if (process.env.AUTH_GOOGLE_ID !== "clippulse-test" || process.env.AUTH_URL !== "http://localhost:3219") {
  throw new Error("Use npm run test:e2e to provision an isolated database.");
}

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60000,
  use: { baseURL: process.env.AUTH_URL, channel: process.env.CHROME_CHANNEL || "chrome" },
  webServer: {
    command: "node --import ./e2e/google.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3219",
    url: process.env.AUTH_URL + "/sign-in",
  },
});
