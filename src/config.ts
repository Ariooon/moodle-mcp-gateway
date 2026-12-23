import { readFileSync } from 'node:fs';

/**
 * All settings come from environment variables. Any secret can instead be read
 * from a file by setting NAME_FILE (Docker secrets: /run/secrets/...).
 */
export interface Config {
  /** Full URL of the webservice_mcp endpoint, e.g. https://lms.example.com/webservice/mcp/server.php */
  moodleUrl: string;
  /** Moodle web service token (sent as a Bearer header, never in the URL). */
  moodleToken: string;
  /** 'http' (Streamable HTTP, default) or 'stdio'. */
  transport: 'http' | 'stdio';
  host: string;
  port: number;
  /** Key MCP clients must send as "Authorization: Bearer <key>". Required for HTTP. */
  gatewayApiKey: string | undefined;
  /** Allowed Host header names (DNS rebinding protection). Empty = no check. */
  allowedHosts: string[];
  /** How long the function catalogue is cached before it is fetched again. */
  catalogueTtlMs: number;
  /** Timeout for one call to Moodle. */
  moodleTimeoutMs: number;
  /** Maximum characters of a function result returned to the agent. */
  maxResultChars: number;
}

function secret(name: string): string | undefined {
  const file = process.env[`${name}_FILE`];
  if (file) {
    return readFileSync(file, 'utf8').trim();
  }
  const value = process.env[name];
  return value ? value.trim() : undefined;
}

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing setting: ${name} (or ${name}_FILE)`);
  }
  return value;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a non-negative integer`);
  return n;
}

export function loadConfig(): Config {
  const transport = (process.env.MCP_TRANSPORT ?? 'http').toLowerCase();
  if (transport !== 'http' && transport !== 'stdio') {
    throw new Error('MCP_TRANSPORT must be "http" or "stdio"');
  }

  const config: Config = {
    moodleUrl: required('MOODLE_MCP_URL', process.env.MOODLE_MCP_URL),
    moodleToken: required('MOODLE_TOKEN', secret('MOODLE_TOKEN')),
    transport,
    host: process.env.HOST ?? '0.0.0.0',
    port: int('PORT', 3000),
    gatewayApiKey: secret('GATEWAY_API_KEY'),
    allowedHosts: (process.env.ALLOWED_HOSTS ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
    catalogueTtlMs: int('CATALOGUE_TTL_SECONDS', 600) * 1000,
    moodleTimeoutMs: int('MOODLE_TIMEOUT_SECONDS', 120) * 1000,
    maxResultChars: int('MAX_RESULT_CHARS', 100_000),
  };

  if (config.transport === 'http' && !config.gatewayApiKey) {
    throw new Error('GATEWAY_API_KEY (or GATEWAY_API_KEY_FILE) is required for the HTTP transport');
  }
  return config;
}
