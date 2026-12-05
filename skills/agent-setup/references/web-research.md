# Web research for a researcher agent

When a service or task reads outside web pages, a [researcher](team-patterns.md) needs a way
to search and read. This file is the procedure for offering and setting that up. The kit
installs nothing itself: the agent adds the entries for the user, and only after a yes.

## Contents

- When to offer it
- The question first
- Crawl4AI and Serper
- Adding the servers
- Real browser control
- Checked and not checked

## When to offer it

The work reads external pages in bulk or searches the web (price lists, authority pages,
competitor sites, documentation without an API). One offer per project, in the plan, as
a line the user may strike. No such work: no offer.

## The question first

Ask: "This work reads outside web pages. May I set up a page reader (Crawl4AI) and a search
service (Serper) for it? Both have free ways to start; prices and quotas are the providers'
to state, please check them there. I recommend yes." Only a yes sets anything up. A key is
the user's own: the user creates it and puts it into an environment variable; you never
ask for the key in chat, never write it into a file of the repository, an example, a card or
a commit, and never print it. A missing variable: tell the user which one and stop there.

## Crawl4AI and Serper

- **Crawl4AI** reads and crawls pages: renders them in a browser, so JavaScript pages work,
  and returns Markdown. Open source (Apache-2.0), self-hosted, so no per-page fee. It runs
  as a Docker image with an MCP endpoint. Docs: https://docs.crawl4ai.com/core/docker-deployment/
  (read 2026-12-05).
- **Serper** is a Google search API. Its site offers "2,500 free queries" without a credit
  card (https://serper.dev, read 2026-12-05); anything beyond that: "check prices and quota
  with the provider". It has an API key and no first-party MCP server was found
  (2026-12-05); MCP servers for it come from third parties, so name the one you pick and
  its source, and let the user confirm it.

## Adding the servers

Placeholders below are decoration: `CRAWL_TOKEN`, `SERPER_KEY_VAR`, `<server-package>`.
Never put a real key, address or account in a file you write.

Crawl4AI server (Docker; since 0.9.0 it needs a token, which the user sets in their shell):

```sh
export CRAWL4AI_API_TOKEN="$(openssl rand -hex 32)"
docker run -d -p 11235:11235 --name crawl4ai --shm-size=1g \
  -e CRAWL4AI_API_TOKEN="$CRAWL4AI_API_TOKEN" unclecode/crawl4ai:latest
```

MCP endpoint: `http://localhost:11235/mcp/sse` (SSE; the page also lists a WebSocket one).

| Host | Where the entry belongs | Example |
|---|---|---|
| Claude Code, user scope (default proposal) | `claude mcp add --scope user`: stored in the user's `~/.claude.json`, available in every project | `claude mcp add --scope user --transport sse c4ai http://localhost:11235/mcp/sse --header "Authorization: Bearer $CRAWL4AI_API_TOKEN"` |
| Claude Code, project file (only if the user wants it per project) | `claude mcp add --scope project` writes `.mcp.json` in the project, shared through git; `${VAR}` expands from the environment, so the file holds no secret | `{"mcpServers":{"search":{"command":"npx","args":["-y","<server-package>"],"env":{"SERPER_API_KEY":"${SERPER_KEY_VAR}"}}}}` |
| Codex | `codex mcp add`, which keeps the entry in `~/.codex/config.toml` (the user's own file, all projects); the same table can sit in `.codex/config.toml` of a trusted project; `env_vars` forwards variables, `bearer_token_env_var` names the variable of a bearer token (streamable HTTP) | `codex mcp add search -- npx -y <server-package>` with `env_vars = ["SERPER_API_KEY"]` in its table |
| Hermes Agent | `mcp_servers:` in `~/.hermes/config.yaml`; `${VAR}` in `command`, `args`, `url`, `headers` resolves from the environment or `~/.hermes/.env`; `/reload mcp` applies it | `mcp_servers: {search: {command: "npx", args: ["-y", "<server-package>"], env: {SERPER_API_KEY: "${SERPER_KEY_VAR}"}}}` |

Default proposal: the user's own scope (above), so every session of the user has the servers at its next start and nothing is set up per project. Say so, and say the cost: the server and its tools load in every project (context, startup). To limit it to one project: Claude Code, add it with the project scope or `local` instead, or turn the server off in `/mcp` in the projects that should not have it; Codex and Hermes, `enabled = false` / `enabled: false` in the entry. A key goes into an environment variable (Hermes:
`~/.hermes/.env`), never into the entry, and a project file holds only entries without one. Crawl4AI's SSE endpoint takes the token as a header; a
Codex entry for it needs a streamable-HTTP or SSE-capable setup the Codex docs name, so check
`codex mcp add --help` first. After adding: `claude mcp list`, `codex mcp list`, or `/reload mcp`;
a project server asks the user to approve it the first time in Claude Code. In the `--header` example the shell expands the token into the user's own
`~/.claude.json`, outside any repository; a key a server reads from its environment stays in the variable. Say what you
added and where, and that the key stays the user's.

## Real browser control

A crawler reads pages in bulk. Where a task needs a login, a form or an interactive page, real
browser control fits instead of or beside it:

- **Claude in Chrome**: an extension; Claude Code (`claude --chrome`, `/chrome`) uses the
  user's own browser with their sign-ins. It pauses at a login page or CAPTCHA and asks the
  user. Needs a direct Anthropic plan and `/login`; not on Bedrock-type providers, not in WSL.
- **The built-in browser of the Claude desktop app** and **computer use**: the latter controls
  apps on the screen (CLI: macOS only; the desktop app: macOS and Windows), the broadest and
  slowest tool, used only where nothing more precise reaches the thing.

Weigh: a crawler for reading much; browser control for signed-in or interactive work, in
small steps. Care with sign-ins and payments: the user does the login, nothing is bought,
paid or sent for them, and what a signed-in page shows is not copied into findings, cards or
commits unasked.

## Checked and not checked

Read at the providers' documentation on 2026-12-05: `claude mcp add`, scopes, `.mcp.json`
and `${VAR}` ([Claude Code MCP](https://code.claude.com/docs/en/mcp)); Codex
`mcp add` and `config.toml` tables (OpenAI Codex MCP page); Hermes `mcp_servers`
(Hermes docs, user guide MCP page); Crawl4AI Docker, token and MCP endpoint; Serper's free
queries; Claude in Chrome and computer use ([Chrome](https://code.claude.com/docs/en/chrome),
[computer use](https://code.claude.com/docs/en/computer-use)). Not checked: the built-in
desktop browser, turning one server off per project in `/mcp` (the docs show it for the built-in
computer-use server only), the `enabled` keys in a project-level Codex file, Serper's paid prices, and which third-party Serper MCP server is best; a
changed page wins over this file.
