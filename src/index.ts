#!/usr/bin/env node
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { toNodeHandler, hostHeaderValidation } from '@modelcontextprotocol/node';
import { loadConfig } from './config.js';
import { MoodleClient } from './moodle.js';
import { Catalogue } from './catalogue.js';
import { buildServer, SERVER_NAME, SERVER_VERSION } from './server.js';

const log = (...args: unknown[]) => console.error(new Date().toISOString(), ...args);

/** Constant-time comparison of the client's bearer key with the configured one. */
function keyMatches(header: string | undefined, expected: string): boolean {
  const match = /^Bearer\s+(.+)$/i.exec(header ?? '');
  if (!match?.[1]) return false;
  const a = createHash('sha256').update(match[1].trim()).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

async function main() {
  const config = loadConfig();
  const client = new MoodleClient(config.moodleUrl, config.moodleToken, config.moodleTimeoutMs);
  const catalogue = new Catalogue(client, config.catalogueTtlMs);

  // Fail fast if Moodle, the plugin or the token is wrong.
  await catalogue.ensureLoaded();
  log(`Loaded ${catalogue.size} Moodle functions from ${config.moodleUrl}`);

  const factory = () => buildServer(catalogue, client, config.maxResultChars);

  if (config.transport === 'stdio') {
    serveStdio(factory);
    log('Serving MCP over stdio');
    return;
  }

  const apiKey = config.gatewayApiKey!;
  const mcp = toNodeHandler(createMcpHandler(factory, { onerror: (e) => log('MCP error:', e.message) }), {
    onerror: (e) => log('HTTP adapter error:', e.message),
  });
  const hostGuard = config.allowedHosts.length ? hostHeaderValidation(config.allowedHosts) : undefined;

  const http = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url ?? '/').split('?')[0];

    if (path === '/healthz') {
      return sendJson(res, 200, { status: 'ok', functions: catalogue.size });
    }
    if (path !== '/mcp') {
      return sendJson(res, 404, { error: 'Not found. The MCP endpoint is /mcp' });
    }
    if (hostGuard && !hostGuard(req, res)) return;
    if (!keyMatches(req.headers.authorization, apiKey)) {
      return sendJson(res, 401, { error: 'Missing or invalid gateway API key' }, { 'WWW-Authenticate': 'Bearer' });
    }
    try {
      await mcp(req, res);
    } catch (err) {
      log('Request failed:', (err as Error).message);
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal error' });
    }
  });

  http.listen(config.port, config.host, () => {
    log(`${SERVER_NAME} ${SERVER_VERSION} listening on http://${config.host}:${config.port}/mcp`);
  });

  const shutdown = () => {
    log('Shutting down');
    http.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  log('Fatal:', (err as Error).message);
  process.exit(1);
});
