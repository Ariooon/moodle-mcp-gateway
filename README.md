# moodle-mcp-gateway

An [MCP](https://modelcontextprotocol.io) server that gives AI agents (Claude Code, Claude Desktop and any other MCP client) access to **every Moodle web service function** through **four tools** instead of hundreds.

```
MCP client ──MCP──> moodle-mcp-gateway ──JSON-RPC + token──> Moodle (webservice_mcp plugin) ──> Moodle functions
```

## Why a gateway?

The [webservice_mcp](https://moodle.org/plugins/webservice_mcp) plugin already turns each Moodle web service function into an MCP tool. That works well for a handful of functions, but an MCP client sends the model the schema of **every** tool on every turn. Enable a few hundred Moodle functions and most of the context window is gone before the agent does anything.

This gateway keeps the full function catalogue in memory and exposes only:

| Tool | What it does |
| --- | --- |
| `moodle_search_functions` | Keyword search over the functions the token can call (name, read/write, one-line summary). |
| `moodle_describe_function` | Full description and JSON schema of one function's parameters (and optionally its result). |
| `moodle_read` | Calls a function classified as **read-only**. Refuses anything else. |
| `moodle_write` | Calls any function, including ones that create, update or delete data. |

The agent searches, describes, then calls. Only the schema it actually needs enters the conversation.

Splitting `moodle_read` and `moodle_write` lets you set the read tool to "always allow" in your MCP client and keep the write tool on "ask".

## Requirements

- Moodle 4.5 or later with the **webservice_mcp** plugin installed and the MCP protocol enabled.
- An external service containing the functions you want to allow, and a token for a dedicated user on that service.
- Node.js 22+ or Docker.

## Configuration

All settings are environment variables. Every secret can also be read from a file with the `_FILE` suffix (Docker secrets).

| Variable | Required | Default | Meaning |
| --- | --- | --- | --- |
| `MOODLE_MCP_URL` | yes | | Plugin endpoint, e.g. `https://lms.example.com/webservice/mcp/server.php` |
| `MOODLE_TOKEN` / `MOODLE_TOKEN_FILE` | yes | | Moodle web service token (sent as a Bearer header) |
| `GATEWAY_API_KEY` / `GATEWAY_API_KEY_FILE` | for HTTP | | Key clients must send as `Authorization: Bearer <key>` |
| `MCP_TRANSPORT` | no | `http` | `http` (Streamable HTTP on `/mcp`) or `stdio` |
| `HOST` / `PORT` | no | `0.0.0.0` / `3000` | HTTP listen address |
| `ALLOWED_HOSTS` | no | | Comma-separated Host header names to accept (DNS-rebinding protection) |
| `CATALOGUE_TTL_SECONDS` | no | `600` | How often the function list is refreshed from Moodle |
| `MOODLE_TIMEOUT_SECONDS` | no | `120` | Timeout of one Moodle call |
| `MAX_RESULT_CHARS` | no | `100000` | Results longer than this are truncated with a hint |

The gateway loads the catalogue at startup and exits if Moodle, the plugin or the token is wrong, so a misconfiguration shows up immediately.

## Run it

### Docker

```bash
docker build -t moodle-mcp-gateway .
docker run -d -p 3000:3000 \
  -e MOODLE_MCP_URL=https://lms.example.com/webservice/mcp/server.php \
  -e MOODLE_TOKEN_FILE=/run/secrets/moodle_token \
  -e GATEWAY_API_KEY_FILE=/run/secrets/gateway_api_key \
  -v $PWD/secrets:/run/secrets:ro \
  moodle-mcp-gateway
```

`GET /healthz` returns `{"status":"ok","functions":<count>}`.

### Docker Compose, next to a Moodle stack

See [examples/compose.yml](examples/compose.yml) and [examples/nginx-location.conf](examples/nginx-location.conf).

### Node

```bash
npm ci && npm run build
MOODLE_MCP_URL=... MOODLE_TOKEN=... GATEWAY_API_KEY=... npm start
```

With `MCP_TRANSPORT=stdio` the gateway runs as a local stdio server, and `GATEWAY_API_KEY` is not needed.

## Connect a client

**Claude Code**

```bash
claude mcp add --transport http moodle --scope user https://lms.example.com/mcp \
  --header "Authorization: Bearer <gateway key>"
```

**Claude Desktop** (local config; custom connectors need a public HTTPS URL). See [examples/claude_desktop_config.json](examples/claude_desktop_config.json). It uses [`mcp-remote`](https://www.npmjs.com/package/mcp-remote) as a stdio-to-HTTP bridge. Keep `Authorization:${AUTH_HEADER}` without spaces: Claude Desktop on Windows does not escape spaces in `args`. For plain `http://` on a trusted private network, add `"--allow-http"`.

## Read/write classification

The webservice_mcp plugin does not pass on Moodle's own `read`/`write` type, so the gateway classifies each function in **[`src/classification.ts`](src/classification.ts)**:

1. `WRITE_FUNCTIONS`: explicit list, always write.
2. `READ_FUNCTIONS`: explicit list, always read.
3. A verb heuristic on the function name (`get`, `search`, `list` mean read; `create`, `update`, `delete`, `enrol`, `view` mean write).
4. Anything else is treated as a **write**.

If a function is classified wrongly, add it to one of the two lists. Pull requests that add Moodle's documented type for more functions are welcome.

## Security notes

- Use a dedicated Moodle user and service for the token, with only the capabilities and functions you need. Restrict the token by IP to the gateway's address.
- The Moodle token never leaves the gateway. Clients only hold the gateway key, which you can rotate without touching Moodle.
- `moodle_write` is annotated as destructive, so clients that honour annotations ask before running it.
- Put the gateway behind HTTPS when it is reachable beyond a trusted network.

## Development

```bash
npm install
npm test        # builds, then runs end-to-end tests against a mock Moodle endpoint
```

## License

MIT
