import { EventEmitter } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Client } from "discord.js";
import pino from "pino";
import { afterEach, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";
import { LavalinkBackend } from "../src/audio/lavalink-backend.js";
import { parseConfig } from "../src/config/env.js";

let server: Server;
let sockets: WebSocketServer;

async function startLavalink(port: number): Promise<number> {
  server = createServer((request, response) => {
    const body = request.url?.includes("loadtracks") ? { loadType: "empty", data: {} } : {};
    response.setHeader("content-type", "application/json").end(JSON.stringify(body));
  });
  sockets = new WebSocketServer({ server });
  sockets.on("connection", (socket) => socket.send(JSON.stringify({ op: "ready", resumed: false, sessionId: "s" })));
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

async function stopLavalink(): Promise<void> {
  sockets.clients.forEach((socket) => socket.terminate());
  sockets.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

afterEach(stopLavalink);

it("connects when Lavalink starts late, and again after it restarts", async () => {
  const port = await startLavalink(0);
  await stopLavalink();

  const client = Object.assign(new EventEmitter(), { user: { id: "1" } });
  const config = parseConfig({
    DISCORD_TOKEN: "token",
    DISCORD_CLIENT_ID: "1",
    LAVALINK_HOST: "127.0.0.1",
    LAVALINK_PORT: String(port),
    LAVALINK_PASSWORD: "password"
  });
  const backend = new LavalinkBackend(client as unknown as Client, config, pino({ level: "silent" }), 0.05);
  client.emit("clientReady");
  await expect(backend.resolve("song")).rejects.toThrow("LAVALINK_UNAVAILABLE");
  await new Promise((resolve) => setTimeout(resolve, 200));

  await startLavalink(port);
  await vi.waitFor(async () => expect(await backend.resolve("song")).toEqual([]), 3000);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(await backend.resolve("song")).toEqual([]);

  await stopLavalink();
  await new Promise((resolve) => setTimeout(resolve, 200));
  await startLavalink(port);
  await vi.waitFor(async () => expect(await backend.resolve("song")).toEqual([]), 3000);
});
