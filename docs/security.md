# Security

An agent connected to this gateway can do anything the Moodle token allows. Treat the token, and the gateway key that unlocks it, like an administrator password.

## Checklist

- **Dedicated Moodle user.** Never a site administrator: administrators bypass all capability checks, and the agent's actions would be logged under a person's name. See [Moodle setup](moodle-setup.md#3-create-a-dedicated-user).
- **Least privilege.** The external service's function list is the hard limit of what the agent can call. Start small and add functions when a task needs them.
- **Token restrictions.** Set an IP restriction (the gateway's address or Docker subnet) and an expiry date on the token.
- **Two separate secrets (remote mode).** The Moodle token stays on the gateway. Clients only hold the gateway API key, which you can rotate without touching Moodle.
- **Local mode stores the token on the client machine**, in the MCP client's configuration file. Keep that file out of repositories and shared folders, and restrict the token by IP to that machine.
- **Secrets in files.** Use `MOODLE_TOKEN_FILE` and `GATEWAY_API_KEY_FILE` (Docker secrets) rather than plain environment variables, and never commit them.
- **HTTPS.** Put the gateway behind a TLS-terminating proxy whenever traffic leaves a trusted network: the gateway key travels in a header.
- **Host check.** Set `ALLOWED_HOSTS` to the public hostname.
- **Approve writes.** In your MCP client, auto-approve `moodle_read` at most. Keep `moodle_write` on "ask".

## Prompt injection

Moodle content is written by users: forum posts, assignment submissions, course descriptions. An agent that reads such content can be manipulated by instructions hidden in it. The read/write split limits the damage: content read through `moodle_read` cannot cause a write without passing through `moodle_write`, which your client should make you approve. For unattended agents, consider a second gateway instance with a read-only service and token.

## What the gateway does

- Compares the client key in constant time, and answers `401` before any MCP processing on a wrong key.
- Never logs tokens, keys or call arguments.
- Redacts credential fields in Moodle's results before they reach the model (`userprivateaccesskey`, `privatetoken`, `token`, `wstoken`, `password`, `sitesecret`). For example, `core_webservice_get_site_info` returns the user's private access key for calendar and RSS feed URLs.
- Refuses write-classified functions on `moodle_read` before contacting Moodle.
- Runs as the unprivileged `node` user in the Docker image.

## What it does not do

- No per-user identity: every client acts as the single Moodle user behind the token. Moodle's logs show that user, not the person or agent behind the call.
- No rate limiting. Use the reverse proxy for that if the endpoint is exposed.
- No OAuth. Clients authenticate with a static key.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository rather than a public issue.
