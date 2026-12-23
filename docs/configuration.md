# Configuration

All settings are environment variables. A variable marked *secret* can instead be read from a file by setting `<NAME>_FILE` to its path (for Docker secrets: `/run/secrets/<name>`). Surrounding whitespace in the file is ignored.

| Variable | Required | Default | Meaning |
| --- | --- | --- | --- |
| `MOODLE_MCP_URL` | yes | | URL of the webservice_mcp endpoint, e.g. `https://lms.example.com/webservice/mcp/server.php` |
| `MOODLE_TOKEN` *(secret)* | yes | | Moodle web service token. Sent as `Authorization: Bearer`, never in the URL |
| `GATEWAY_API_KEY` *(secret)* | HTTP only | | Key clients must send as `Authorization: Bearer <key>`. The gateway refuses to start in HTTP mode without it |
| `MCP_TRANSPORT` | no | `http` | `http` (Streamable HTTP at `/mcp`) or `stdio` |
| `HOST` | no | `0.0.0.0` | Listen address (HTTP) |
| `PORT` | no | `3000` | Listen port (HTTP) |
| `ALLOWED_HOSTS` | no | *(no check)* | Comma-separated Host header names accepted on `/mcp`. Set it to the public hostname to block DNS-rebinding attacks |
| `CATALOGUE_TTL_SECONDS` | no | `600` | How long the function catalogue is kept before it is fetched again from Moodle |
| `MOODLE_TIMEOUT_SECONDS` | no | `120` | Timeout for one call to Moodle |
| `MAX_RESULT_CHARS` | no | `100000` | Results longer than this are cut, and the agent is told to narrow its request |

See [`.env.example`](../.env.example) for a template. `npm run start:env` starts the HTTP mode with the settings from a `.env` file.

## HTTP endpoints

| Path | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/mcp` | `POST` | Gateway API key | MCP endpoint |
| `/mcp` | `GET`, `DELETE` | Gateway API key | `405`. The server is stateless and has no sessions or event stream |
| `/healthz` | `GET` | none | `{"status":"ok","functions":<count>}`. Used by the Docker health check |
