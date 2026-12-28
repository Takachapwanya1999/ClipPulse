// Local h2c only. The deployed edge terminates HTTPS separately.
import { createServer } from "node:http2";
import next from "next";
import "./google.mjs";

const port = Number(process.argv[2]);
const hostname = "127.0.0.1";
if (process.env.CLIPPULSE_CAPACITY !== "500" ||
    new URL(process.env.DATABASE_URL).host !== "127.0.0.1:55437" ||
    !Number.isInteger(port) || port < 3219 || port > 3226) {
  throw new Error("Local capacity test only");
}
const app = next({ dev: false, hostname, port });
await app.prepare();
const handle = app.getRequestHandler();
createServer((req, res) => {
  // Translate HTTP/2 pseudoheaders for Next's HTTP/1 request adapter.
  const headers = { ...req.headers, host: req.authority };
  for (const key of Object.keys(headers)) {
    if (key.startsWith(":")) delete headers[key];
  }
  Object.defineProperty(req, "headers", { value: headers, writable: true });
  res.setHeader("X-Test-Received", String(Date.now()));
  void handle(req, res).catch(error => {
    console.error(error.message);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
}).listen(port, hostname);
