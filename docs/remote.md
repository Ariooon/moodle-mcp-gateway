# Remote usage

In remote mode the gateway runs once, on a server, as an HTTP service, and every MCP client connects to it over the network.

```
 Your PC                                Server
┌───────────────────┐   HTTPS + key   ┌──────────────────────────────────────────────┐
│ Claude Code       │ ──────────────> │ reverse proxy (nginx, TLS)                   │
│ Claude Desktop    │                 │   /mcp ──> moodle-mcp-gateway :3000          │
│ other MCP clients │                 │              │ Moodle token (file)           │
└───────────────────┘                 │              └──> /webservice/mcp/server.php │
                                      └──────────────────────────────────────────────┘
```

## When to choose remote over local

| | Local (stdio) | Remote (HTTP) |
| --- | --- | --- |
| Install on each client machine | Node.js + the repository | Nothing (Claude Code), or Node.js for the Desktop bridge |
| Where the Moodle token lives | In each client's config file | Only on the server |
| What clients hold | The Moodle token | A gateway API key, rotatable without touching Moodle |
| Several people or machines | One token copy per machine | One gateway, one key per client if you run several gateways |
| Moodle token IP restriction | Each client machine's address | The server's address only |
| Something to host | No | Yes |

Choose remote when more than one machine uses the gateway, when the Moodle token should not sit on laptops, or when clients cannot reach Moodle directly.

## 1. Prepare Moodle

As in [Moodle setup](moodle-setup.md). For the token's **IP restriction**, use the address Moodle sees the gateway connect from:

- gateway on the Moodle server itself, through nginx: the server's own address, or the Docker network subnet if it runs in Compose;
- gateway on another server: that server's address.

## 2. Create the secrets

On the server:

```bash
sudo mkdir -p /etc/moodle-mcp-gateway
sudo sh -c 'printf "%s" "<moodle token>" > /etc/moodle-mcp-gateway/moodle_token'
sudo sh -c 'openssl rand -hex 32 > /etc/moodle-mcp-gateway/gateway_key'
sudo cat /etc/moodle-mcp-gateway/gateway_key      # give this to the clients
```

Clients only ever get the **gateway key**. The Moodle token never leaves the server.

## 3. Run the gateway

Pick one.

### Option A: Node.js as a systemd service (Linux)

```bash
# Node.js 22+ must be installed
sudo useradd --system --no-create-home --shell /usr/sbin/nologin moodle-mcp
sudo git clone https://github.com/Ariooon/moodle-mcp-gateway.git /opt/moodle-mcp-gateway
cd /opt/moodle-mcp-gateway && sudo npm ci

sudo cp examples/systemd/env.example /etc/moodle-mcp-gateway/env
sudo nano /etc/moodle-mcp-gateway/env            # set MOODLE_MCP_URL and ALLOWED_HOSTS
sudo chown -R root:moodle-mcp /etc/moodle-mcp-gateway
sudo chmod 750 /etc/moodle-mcp-gateway && sudo chmod 640 /etc/moodle-mcp-gateway/*

sudo cp examples/systemd/moodle-mcp-gateway.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now moodle-mcp-gateway
journalctl -u moodle-mcp-gateway -n 20          # expect "Loaded N Moodle functions"
```

The example binds to `127.0.0.1:3000`, so only the reverse proxy on the same machine can reach it.

Update later:

```bash
cd /opt/moodle-mcp-gateway && sudo git pull && sudo npm ci && sudo systemctl restart moodle-mcp-gateway
```

### Option B: Docker

```bash
docker build -t moodle-mcp-gateway https://github.com/Ariooon/moodle-mcp-gateway.git#main
docker run -d --name moodle-mcp-gateway --restart unless-stopped -p 127.0.0.1:3000:3000 \
  -e MOODLE_MCP_URL=https://lms.example.com/webservice/mcp/server.php \
  -e MOODLE_TOKEN_FILE=/run/secrets/moodle_token \
  -e GATEWAY_API_KEY_FILE=/run/secrets/gateway_key \
  -e ALLOWED_HOSTS=lms.example.com \
  -v /etc/moodle-mcp-gateway:/run/secrets:ro \
  moodle-mcp-gateway
docker logs moodle-mcp-gateway
```

The image runs as the unprivileged `node` user (uid 1000): make the two secret files readable by it (`sudo chown 1000 /etc/moodle-mcp-gateway/*`).

### Option C: Docker Compose, inside an existing Moodle stack

Add the service from [`examples/compose.yml`](../examples/compose.yml) next to Moodle. Details in [deployment](deployment.md#docker-compose-next-to-a-moodle-stack-behind-nginx). nginx already fronts Moodle, so step 4 is the `/mcp` location in that same nginx.

## 4. Publish it behind the reverse proxy

Add a `/mcp` location to the nginx `server {}` that serves your Moodle hostname (Moodle has no `/mcp` path):

```nginx
location = /mcp {
    proxy_pass http://127.0.0.1:3000;     # Compose: see examples/nginx-location.conf
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;                  # let streamed responses through
    proxy_read_timeout 300s;
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

**Use HTTPS** as soon as the endpoint is reachable beyond a network you fully trust: the gateway key travels in a header. On a private LAN without TLS yet, `http://` works, but treat the key as exposed to anyone on that network.

## 5. Check it from your PC

```bash
# On the server: health, no key needed
curl -s http://127.0.0.1:3000/healthz            # {"status":"ok","functions":N}

# From your PC, through the proxy, with the key: lists the 4 tools
curl -s https://lms.example.com/mcp \
  -H "Authorization: Bearer <gateway key>" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "MCP-Protocol-Version: 2025-06-18" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

A `401` means the key is wrong; a `502` from nginx means the gateway is not running or not on that port.

## 6. Connect the clients

### Claude Code

```bash
claude mcp add --transport http moodle --scope user https://lms.example.com/mcp \
  --header "Authorization: Bearer <gateway key>"
```

### Claude Desktop

Through the `mcp-remote` bridge (works for private and public URLs). In `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "moodle": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote@0.19.0",
        "https://lms.example.com/mcp",
        "--header", "Authorization:${AUTH_HEADER}",
        "--no-oauth", "--transport", "http-only"
      ],
      "env": { "AUTH_HEADER": "Bearer <gateway key>" }
    }
  }
}
```

- No spaces in `Authorization:${AUTH_HEADER}` (Windows argument escaping).
- Plain `http://` on a LAN: add `"--allow-http"`.
- Quit Claude Desktop from the system tray and restart it.

Once the gateway has a **public HTTPS** URL, you can instead add it in Claude as a *custom connector* (sign-in method "API key", header `Authorization: Bearer <gateway key>`). Custom connectors are called from Anthropic's cloud, so they cannot reach private or `http://` addresses.

More client options: [Connecting clients](clients.md#remote-mode).

## 7. Operate it

- **Rotate the gateway key:** write a new value to `gateway_key`, restart the gateway (`systemctl restart moodle-mcp-gateway` or `docker restart moodle-mcp-gateway`), update each client.
- **Rotate the Moodle token:** create a new token in Moodle, write it to `moodle_token`, restart, delete the old token in Moodle. Clients are unaffected.
- **Add or remove Moodle functions:** change the Moodle service; the gateway reloads the list within `CATALOGUE_TTL_SECONDS` (10 minutes), or restart it.
- **Logs:** `journalctl -u moodle-mcp-gateway` or `docker logs moodle-mcp-gateway`. Tokens, keys and call arguments are never logged.
- **Separate access levels:** run a second instance with a read-only Moodle service and token on another port and path (for example `/mcp-read`), and give unattended agents only that one.
