# Connecting clients

## Local mode

The client starts the gateway itself (see [deployment](deployment.md#local-mode-stdio)). Replace the path with where you cloned the repository, and the URL and token with yours.

### Claude Desktop

Edit `claude_desktop_config.json` (Windows: `%APPDATA%\Claude\claude_desktop_config.json`, macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "moodle": {
      "command": "node",
      "args": ["C:\\Users\\you\\Projects\\moodle-mcp-gateway\\dist\\index.js"],
      "env": {
        "MCP_TRANSPORT": "stdio",
        "MOODLE_MCP_URL": "http://moodle.example.local/webservice/mcp/server.php",
        "MOODLE_TOKEN": "<moodle token>"
      }
    }
  }
}
```

- In JSON, Windows backslashes are doubled (`\\`).
- Quit Claude Desktop completely (also from the system tray) and start it again after editing.
- Logs: `%APPDATA%\Claude\logs\mcp-server-moodle.log` on Windows. The first line should be `Loaded N Moodle functions`.

### Claude Code

```bash
claude mcp add --scope user \
  --env MCP_TRANSPORT=stdio \
  --env MOODLE_MCP_URL=http://moodle.example.local/webservice/mcp/server.php \
  --env MOODLE_TOKEN=<moodle token> \
  --transport stdio moodle \
  -- node C:/Users/you/Projects/moodle-mcp-gateway/dist/index.js
```

Keep `--transport stdio` between the last `--env` and the server name: otherwise the CLI reads the name as another `KEY=value` pair. `--scope user` stores the definition (and the token) in your `~/.claude.json`, outside any repository. Run `/mcp` inside Claude Code to check the server and its four tools.

## Remote mode

Replace `https://lms.example.com/mcp` with your gateway URL and `<gateway key>` with the gateway API key (not the Moodle token).

### Claude Code

```bash
claude mcp add --transport http moodle --scope user https://lms.example.com/mcp \
  --header "Authorization: Bearer <gateway key>"
```

To share the definition with a team without sharing the key, put it in the project's `.mcp.json` and let each person set an environment variable:

```json
{
  "mcpServers": {
    "moodle": {
      "type": "http",
      "url": "https://lms.example.com/mcp",
      "headers": { "Authorization": "Bearer ${MOODLE_GATEWAY_KEY}" }
    }
  }
}
```

### Claude Desktop

Claude Desktop *custom connectors* are reached from Anthropic's cloud, so they need a public HTTPS URL. Once the gateway has one, add it as a custom connector with the "API key" sign-in method and the gateway key.

For a gateway on a private network, use a local server entry with the [`mcp-remote`](https://www.npmjs.com/package/mcp-remote) bridge:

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
      "env": {
        "AUTH_HEADER": "Bearer <gateway key>"
      }
    }
  }
}
```

- Write `Authorization:${AUTH_HEADER}` **without spaces**. Claude Desktop on Windows does not escape spaces inside `args`.
- For a plain `http://` URL other than localhost, add `"--allow-http"`.
- `--no-oauth` makes a wrong key fail with an error instead of opening a browser sign-in.

## Approvals

Whatever the mode, set `moodle_read` to "always allow" at most, and keep `moodle_write` on "ask".

## Other MCP clients

Any client that supports stdio servers (local mode) or Streamable HTTP with custom headers (remote mode) works.
