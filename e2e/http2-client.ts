import { connect, type ClientHttp2Session } from "node:http2";
import { Readable } from "node:stream";

// One independent connection per user, shared only by that user's live
// events and dashboard. Never pool credentials or retry failed requests.
export class LocalConnections {
  private readonly clients = new Map<number, ClientHttp2Session>();

  get(index: number, origin: string, path: string, cookie: string, signal: AbortSignal) {
    if (!/^http:\/\/127\.0\.0\.1:32(?:19|2[0-6])$/.test(origin)) throw new Error("Expected loopback");
    let client = this.clients.get(index);
    if (!client) {
      client = connect(origin);
      client.on("error", error => console.error("HTTP/2 connection failed", error.message));
      this.clients.set(index, client);
    }
    const stream = client.request({ ":path": path, cookie }, { signal });
    return new Promise<Response>((resolve, reject) => {
      stream.once("error", reject);
      stream.once("response", fields => {
        const headers = new Headers();
        for (const [name, value] of Object.entries(fields)) {
          if (!name.startsWith(":") && typeof value === "string") headers.set(name, value);
        }
        resolve(new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
          status: Number(fields[":status"]), headers,
        }));
      });
    });
  }

  close() {
    for (const client of this.clients.values()) client.destroy();
  }
}
