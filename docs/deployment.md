# Deployment

The gateway is one small stateless Node.js program. It runs in one of two modes:

| Mode | Where it runs | Who starts it | Secrets on the client machine |
| --- | --- | --- | --- |
| **Local (stdio)** | Your own computer | Your MCP client (Claude Desktop, Claude Code) starts it on demand | The Moodle token |
| **Remote (HTTP)** | A server, VM or container | You, as a service | Only a gateway API key |

Start with local mode: nothing to host, nothing to expose. Move to remote mode when several people or machines share the gateway, or when you want the Moodle token off client machines.

## Install (both modes)

Requires [Node.js](https://nodejs.org) 22 or later and Git.

```bash
git clone https://github.com/Ariooon/moodle-mcp-gateway.git
cd moodle-mcp-gateway
npm ci          # installs and builds (dist/)
```

On Windows, run this in PowerShell, for example in `C:\Users\<you>\Projects`. Note the full path to `dist\index.js`; the client configuration needs it.

To update later: `git pull && npm ci`, then restart your MCP client.

## Local mode (stdio)

Nothing to start yourself. Your MCP client launches `node dist/index.js` with `MCP_TRANSPORT=stdio` and talks to it over stdin/stdout. Configuration examples for Claude Desktop and Claude Code are in [Connecting clients](clients.md#local-mode).

The machine running the client must reach Moodle's URL, and the Moodle token's IP restriction must include that machine's address.

### Without cloning: npx from GitHub

```bash
npx -y github:Ariooon/moodle-mcp-gateway
```

npm clones and builds the repository on first use. This is slower to start the first time and needs Git, so a local clone is more reliable for Claude Desktop.

## Local mode, HTTP on your own machine

Useful when one gateway on your computer should serve several clients at once. Create a `.env` file next to `package.json` (see [`.env.example`](../.env.example)):

```ini
MOODLE_MCP_URL=http://moodle.example.local/webservice/mcp/server.php
MOODLE_TOKEN=<moodle token>
GATEWAY_API_KEY=<random key>
HOST=127.0.0.1
PORT=3000
```

```bash
npm run start:env
```

The endpoint is `http://127.0.0.1:3000/mcp`. `HOST=127.0.0.1` keeps it reachable from your machine only.

## Remote mode (HTTP)

For a complete step-by-step guide (secrets, systemd or Docker, reverse proxy, client setup, key rotation), see **[Remote usage](remote.md)**. Summary below.

### Secrets

| Secret | What it is | Who holds it |
| --- | --- | --- |
| Moodle token | The web service token from [Moodle setup](moodle-setup.md#6-create-the-token) | Only the gateway |
| Gateway API key | A random string clients send as `Authorization: Bearer <key>` | The gateway and each client |

```bash
openssl rand -hex 32 > secrets/mcp_gateway_key.txt
```

### Node on a server

```bash
MOODLE_MCP_URL=https://lms.example.com/webservice/mcp/server.php \
MOODLE_TOKEN_FILE=/etc/moodle-mcp/moodle_token \
GATEWAY_API_KEY_FILE=/etc/moodle-mcp/gateway_key \
npm start
```

Run it under a service manager (systemd, pm2, NSSM on Windows) and put a TLS reverse proxy in front.

### Docker

```bash
docker build -t moodle-mcp-gateway .
docker run -d --name moodle-mcp-gateway -p 3000:3000 \
  -e MOODLE_MCP_URL=https://lms.example.com/webservice/mcp/server.php \
  -e MOODLE_TOKEN_FILE=/run/secrets/moodle_mcp_token \
  -e GATEWAY_API_KEY_FILE=/run/secrets/mcp_gateway_key \
  -v "$PWD/secrets:/run/secrets:ro" \
  moodle-mcp-gateway
```

### Docker Compose, next to a Moodle stack behind nginx

The gateway calls Moodle through nginx with Moodle's real hostname (so `$CFG->wwwroot` checks pass), and nginx publishes the gateway at `/mcp` on the same host.

1. **Service.** Add the service from [`examples/compose.yml`](../examples/compose.yml). It builds from this repository at a pinned tag, reads both secrets from files, and joins the network nginx is on.
2. **Hostname alias.** Give the nginx service an alias equal to Moodle's hostname on that network (also in the example).
3. **Route.** Add the `location = /mcp` block from [`examples/nginx-location.conf`](../examples/nginx-location.conf) inside Moodle's `server {}` block. Moodle has no `/mcp` path, so nothing collides.
4. **Start.** `docker compose up -d mcp-gateway nginx`, then `docker compose logs mcp-gateway`.
5. **Token IP restriction.** Restrict the Moodle token to the Docker network's subnet.

The endpoint is then `https://<moodle host>/mcp`.

## Checking it works

- **HTTP:** `curl -s http://127.0.0.1:3000/healthz` returns `{"status":"ok","functions":<count>}`.
- **Both modes:** the log (stderr) shows `Loaded N Moodle functions from <url>` at startup. The gateway exits with a `Fatal:` line if it cannot load the catalogue, so a wrong URL, token or plugin setup shows immediately.

## Upgrading Moodle

Nothing to do in the gateway: the function list is reloaded from Moodle every `CATALOGUE_TTL_SECONDS`. To refresh the read/write types for a new Moodle version, see [classification](classification.md#updating-for-a-new-moodle-version).
