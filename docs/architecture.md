# Architecture

```
┌────────────────┐  MCP (Streamable HTTP or stdio)  ┌──────────────────────┐  JSON-RPC 2.0 + Bearer token  ┌─────────────────────────────┐
│  MCP client    │ ───────────────────────────────> │  moodle-mcp-gateway  │ ────────────────────────────> │  Moodle                     │
│  Claude Code,  │   4 tools, gateway API key       │  catalogue in memory │   tools/list, tools/call      │  webservice_mcp plugin      │
│  Desktop, ...  │ <─────────────────────────────── │                      │ <──────────────────────────── │  → external functions       │
└────────────────┘                                  └──────────────────────┘                               └─────────────────────────────┘
```

## The problem it solves

Moodle exposes its features as *external functions* (`core_course_get_contents`, `enrol_manual_enrol_users`, ...). The [webservice_mcp](https://moodle.org/plugins/webservice_mcp) plugin publishes the functions of one external service as MCP tools, one tool per function.

MCP clients send the model the name, description and JSON schema of **every** tool they expose. Moodle schemas are large (nested course, user and grade structures), so a service with a few hundred functions uses a large part of the model's context on every turn, slows answers and increases cost.

## What the gateway does

1. **At startup** it calls the plugin's `tools/list` once and keeps the full catalogue in memory: name, description, input schema and output schema of every function the token can call. It refreshes the catalogue every `CATALOGUE_TTL_SECONDS` (10 minutes by default), so functions added to or removed from the Moodle service appear without a restart.
2. **It classifies** each function as `read` or `write`, using the type Moodle declares for it (see [classification](classification.md)).
3. **It exposes four tools** to the agent instead of hundreds:
   - `moodle_search_functions` finds candidates by keywords.
   - `moodle_describe_function` returns one function's schema.
   - `moodle_read` runs read-only functions and refuses the rest.
   - `moodle_write` runs anything.
4. **It forwards calls** to the plugin's `tools/call` with the Moodle token, and returns the result as text (truncated past `MAX_RESULT_CHARS`, with a hint to narrow the request).

The agent's normal flow is search → describe → call. Only the schema of the function it actually uses enters the conversation.

## Why on top of the plugin, and not Moodle's REST endpoint?

Calls could go to `/webservice/rest/server.php`, but REST has no way to *discover* functions and their parameters. `core_webservice_get_site_info` lists function names only. The plugin is the piece that turns Moodle's parameter definitions into JSON Schema, and it accepts nested JSON arguments directly, where REST needs form-encoded fields (`courses[0][fullname]=...`). Using the plugin keeps the catalogue always in sync with the Moodle version and installed plugins, with no export step.

## Local and remote

The same program runs in two modes. In **local mode** (`MCP_TRANSPORT=stdio`) the MCP client starts it as a child process on the user's machine and the Moodle token lives in the client's configuration. In **remote mode** (HTTP) it runs as a shared service; clients hold only a gateway API key and the Moodle token stays on the server. See [deployment](deployment.md).

## Protocol support

Built on the official MCP TypeScript SDK v2. The HTTP endpoint serves the current protocol revision (2026-07-28, stateless) and, for older clients, the 2025 revisions through the SDK's stateless legacy fallback. `GET` and `DELETE` on `/mcp` answer `405`, as the stateless transport has no sessions or server-initiated streams.

## Source layout

| File | Role |
| --- | --- |
| `src/index.ts` | Entry point: config, then stdio (local mode) or HTTP server (`/mcp`, `/healthz`, API key check) |
| `src/config.ts` | Environment variables and `_FILE` secrets |
| `src/moodle.ts` | JSON-RPC client for the plugin endpoint |
| `src/catalogue.ts` | In-memory catalogue, search, "did you mean" |
| `src/classification.ts` | Read/write rules and your overrides, the file to edit for wrong classifications |
| `src/moodle-types.ts` | Generated: the read/write type Moodle declares for each core function |
| `scripts/extract-moodle-types.php` | Regenerates `moodle-types.ts` from a Moodle source checkout |
| `src/server.ts` | The four MCP tools and the server instructions sent to the agent |
