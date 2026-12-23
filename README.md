# moodle-mcp-gateway

An [MCP](https://modelcontextprotocol.io) server that gives AI agents (Claude Code, Claude Desktop and any other MCP client) access to **every Moodle web service function** through **four tools** instead of hundreds.

```
MCP client ──MCP──> moodle-mcp-gateway ──JSON-RPC + token──> Moodle (webservice_mcp plugin) ──> Moodle functions
```

Run it **locally** (your MCP client starts it, nothing to host) or **remotely** (one shared HTTP service, in Docker or plain Node).

## Why a gateway?

The [webservice_mcp](https://moodle.org/plugins/webservice_mcp) plugin turns each Moodle function into an MCP tool. MCP clients send the model the schema of **every** tool on every turn, so a few hundred Moodle functions use up much of the context before the agent does anything.

The gateway keeps the full catalogue in memory and exposes only:

| Tool | What it does |
| --- | --- |
| `moodle_search_functions` | Keyword search over the functions the token can call (name, read/write, one-line summary) |
| `moodle_describe_function` | Full description and JSON schema of one function |
| `moodle_read` | Calls a function Moodle declares as **read**. Refuses anything else before contacting Moodle |
| `moodle_write` | Calls any function, including ones that create, update or delete data |

The agent searches, describes, then calls, so only the schema it needs enters the conversation. Set `moodle_read` to "always allow" in your client and keep `moodle_write` on "ask".

Read/write comes from the type **Moodle itself declares** for each function ([details](docs/classification.md)).

## Quick start (local, Claude Desktop)

1. Prepare Moodle: plugin, dedicated user, service, token ([Moodle setup](docs/moodle-setup.md)).
2. Install (Node.js 22+ and Git):
   ```bash
   git clone https://github.com/Ariooon/moodle-mcp-gateway.git
   cd moodle-mcp-gateway
   npm ci
   ```
3. Add to `claude_desktop_config.json` and restart Claude Desktop:
   ```json
   {
     "mcpServers": {
       "moodle": {
         "command": "node",
         "args": ["C:\\path\\to\\moodle-mcp-gateway\\dist\\index.js"],
         "env": {
           "MCP_TRANSPORT": "stdio",
           "MOODLE_MCP_URL": "https://lms.example.com/webservice/mcp/server.php",
           "MOODLE_TOKEN": "<moodle token>"
         }
       }
     }
   }
   ```

Claude Code and other clients: [Connecting clients](docs/clients.md).

## Quick start (remote, shared server)

Run the gateway once on a server (systemd or Docker), publish it at `/mcp` behind your reverse proxy, and connect clients with a gateway API key; the Moodle token never leaves the server. Step by step: [Remote usage](docs/remote.md).

```bash
claude mcp add --transport http moodle --scope user https://lms.example.com/mcp \
  --header "Authorization: Bearer <gateway key>"
```

## Documentation

| Guide | |
| --- | --- |
| [Architecture](docs/architecture.md) | How it works and why |
| [Moodle setup](docs/moodle-setup.md) | Plugin, user, role, service, token |
| [Remote usage](docs/remote.md) | One shared gateway on a server, step by step |
| [Deployment](docs/deployment.md) | Local (stdio), local HTTP, remote Node, Docker, Compose behind nginx |
| [Configuration](docs/configuration.md) | All settings |
| [Connecting clients](docs/clients.md) | Claude Desktop, Claude Code, others |
| [Tools reference](docs/tools.md) | Inputs and outputs of the four tools |
| [Read/write classification](docs/classification.md) | How functions are classified and how to override |
| [Security](docs/security.md) | Before giving an agent access |
| [Troubleshooting](docs/troubleshooting.md) | When something does not connect or a call fails |
| [Development](docs/development.md) | Building, testing, contributing |

## Requirements

- Moodle 4.5 or later with the **webservice_mcp** plugin and the MCP protocol enabled
- Node.js 22+ (or Docker for remote mode)

## License

MIT
