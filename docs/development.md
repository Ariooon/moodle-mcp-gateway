# Development

```bash
npm install        # also builds (prepare script)
npm run build      # TypeScript → dist/
npm test           # build, then end-to-end tests
npm run dev        # run src/ directly with --watch (Node 22.6+ type stripping)
```

## Tests

`test/gateway.test.mjs` starts a mock of the webservice_mcp endpoint (`test/mock-moodle.mjs`), spawns the built gateway, and drives it with the official MCP client SDK over Streamable HTTP. It covers:

- classification from Moodle's declared types, then the heuristic;
- rejection of a wrong gateway key;
- exactly four tools exposed;
- search → describe → read;
- `moodle_read` refusing a write function without contacting Moodle, and `moodle_write` running it;
- Moodle errors and unknown names returned as tool errors.

A stdio run is covered by the same build: `MCP_TRANSPORT=stdio node dist/index.js`.

The mock reproduces the plugin's wire format: JSON-RPC 2.0 over `POST`, Bearer token, `tools/list` returning `{ tools }`, and `tools/call` returning `{ content, structuredContent: { result } }`.

## Dependencies

| Package | Why |
| --- | --- |
| `@modelcontextprotocol/server` | MCP server, tool registration, `createMcpHandler` (stateless HTTP), stdio |
| `@modelcontextprotocol/node` | Node `http` adapter and Host header validation |
| `zod` | Tool input schemas |

Versions are pinned in `package.json`. Calls to Moodle use Node's built-in `fetch`, as the plugin answers plain JSON.

## Contributing

- Keep the tool count at four. New behaviour should fit an existing tool or the server instructions.
- Classification overrides go in `src/classification.ts`; `src/moodle-types.ts` is generated (see [classification](classification.md#updating-for-a-new-moodle-version)).
- Add a test for every behaviour change.
