# Troubleshooting

Start with the gateway log: in local mode, the MCP client's server log (Claude Desktop on Windows: `%APPDATA%\Claude\logs\mcp-server-moodle.log`); in remote mode, `docker logs <container>` or the terminal. At startup it prints either `Loaded N Moodle functions from <url>` or a `Fatal:` line with the reason.

## The gateway exits at startup

| Log message | Cause | Fix |
| --- | --- | --- |
| `Missing setting: MOODLE_MCP_URL` / `MOODLE_TOKEN` | Variable not set | See [configuration](configuration.md) |
| `GATEWAY_API_KEY ... is required for the HTTP transport` | No client key | Set `GATEWAY_API_KEY_FILE`, or use `MCP_TRANSPORT=stdio` |
| `Cannot reach Moodle at ...` | DNS, network or TLS problem | In Compose, check the nginx hostname alias and that both services share a network |
| `non-JSON body (is the MCP protocol enabled?)` | Moodle answered with an HTML page or a 403 | Enable web services and the MCP protocol. Check the URL ends in `/webservice/mcp/server.php` |
| `Invalid token - token not found` | Wrong or deleted token | Create a token and update the secret |
| `Access control exception` | IP restriction, authorised users, expired token or missing `webservice/mcp:use` | Check the token's IP restriction against the gateway's address, and the service's authorised users |
| `Loaded 0 Moodle functions` | The service has no functions, or the plugin's checks filtered them all | Add functions to the service. Check the user has the service's required capability |

## The client cannot connect

- **`401` from the gateway.** The client sends a different key. In Claude Desktop, check `AUTH_HEADER` is `Bearer <key>` and the arg is `Authorization:${AUTH_HEADER}` with no spaces.
- **Local mode: `node` is not recognized / server disconnected.** Node.js is not on the PATH Claude Desktop sees. Use the full path to `node.exe` as `command` (e.g. `C:\\Program Files\\nodejs\\node.exe`). Check the `args` path points at `dist\\index.js` and that `npm ci` was run.
- **Claude Desktop shows no tools.** Quit it fully from the system tray and restart: it reads the configuration only at startup. Read `%APPDATA%\Claude\logs\mcp-server-moodle.log`.
- **`mcp-remote` refuses the URL.** Plain `http://` needs `--allow-http`.
- **`403` from the gateway.** `ALLOWED_HOSTS` does not contain the hostname the client uses.

## A tool call fails

- **`... is classified as a write ... Use moodle_write`.** Expected for data-changing functions. If the function really only reads, add it to `READ_FUNCTIONS` ([classification](classification.md)).
- **`Unknown function ... (or not enabled in this token's Moodle service)`.** Add the function to the Moodle service. The gateway picks it up within `CATALOGUE_TTL_SECONDS` (restart it to apply immediately).
- **`Moodle refused ...: Invalid parameter value detected (errorcode: invalidparameter)`.** The arguments do not match the schema. The `Details:` line names the parameter. Call `moodle_describe_function` again.
- **`required_capability_exception` / `nopermissions`.** The Moodle user lacks a capability for this function in that context. Add it to the user's role.
- **`[Truncated: result was N characters ...]`.** Ask for less (filters, paging, fewer ids), or raise `MAX_RESULT_CHARS`.

## Moodle side checks

```bash
# Is the plugin endpoint alive and the token valid? Lists the service's functions.
curl -s -X POST https://lms.example.com/webservice/mcp/server.php \
  -H "Authorization: Bearer <moodle token>" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

The SQL queries in [Moodle setup](moodle-setup.md) show how many functions each service has and which user and service each token belongs to.
