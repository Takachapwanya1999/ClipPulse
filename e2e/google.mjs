// Loaded only in the test server process. Keep the app's Auth.js handlers intact.
import { subscribe } from "node:diagnostics_channel";

if (process.env.AUTH_GOOGLE_ID !== "clippulse-test") throw new Error("Test credentials required");
if (process.env.CLIPPULSE_CAPACITY === "500") {
  // The client and servers run on the same clock. Mark the time Node parsed
  // the request so connection and listener delays remain visible separately.
  subscribe("http.server.request.start", ({ request, response }) => {
    if (request.url === "/" || request.url === "/creator" || request.url === "/clipper") {
      response.setHeader("X-Test-Received", String(Date.now()));
    }
  });
}
const original = globalThis.fetch;
const issuer = "https://accounts.google.com";
const token = "https://oauth2.googleapis.com/token";
const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url");
globalThis.fetch = async (input, init) => {
  const url = String(input.url ?? input);
  if (url === issuer + "/.well-known/openid-configuration") {
    return Response.json({
      issuer, authorization_endpoint: issuer + "/o/oauth2/v2/auth",
      token_endpoint: token, userinfo_endpoint: issuer + "/userinfo", code_challenge_methods_supported: ["S256"],
    });
  }
  if (url === token) {
    const body = new URLSearchParams(init.body);
    const sub = body.get("code");
    if (!body.get("code_verifier") || !["creator", "clipper", "unverified", "owner", "worker", "other", "visitor", "returning"].includes(sub)) {
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    const iat = Math.floor(Date.now() / 1000);
    const claims = {
      sub, iss: issuer, aud: "clippulse-test", iat, exp: iat + 600,
      name: sub, email: sub + "@example.test", email_verified: sub !== "unverified",
    };
    return Response.json({
      token_type: "Bearer", access_token: "fixture",
      id_token: [encode({ alg: "RS256" }), encode(claims), "ZmFrZQ"].join("."),
    });
  }
  return original(input, init);
};
