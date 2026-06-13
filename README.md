# AI Code Review Bot

[![npm version](https://img.shields.io/npm/v/ai-code-review-bot.svg)](https://www.npmjs.com/package/ai-code-review-bot)
[![CI](https://github.com/joonhe-dev/ai-code-review-bot/actions/workflows/test.yml/badge.svg)](https://github.com/joonhe-dev/ai-code-review-bot/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Docker](https://img.shields.io/docker/v/ghcr.io/joonhe-dev/ai-code-review-bot?label=docker)](https://github.com/joonhe-dev/ai-code-review-bot/pkgs/container/ai-code-review-bot)

Webhook-driven AI code review bot with a pluggable rule engine and multi-LLM support.

```
┌──────────────────────────────────────────────────────┐
│                   How It Works                       │
│                                                      │
│  GitHub ──webhook──▶ Bot ──▶ Rule Engine ──▶ Review │
│                         │         │                  │
│                         │    ┌────┴────┐             │
│                         │    │ Built-in │             │
│                         │    │ Custom   │             │
│                         │    └────┬────┘             │
│                         │         │                  │
│                         │    ┌────┴────┐             │
│                         └──▶ │  LLM    │             │
│                              │ OpenAI  │             │
│                              │ Ollama  │             │
│                              │ Claude  │             │
│                              └─────────┘             │
└──────────────────────────────────────────────────────┘
```

## Features

- **Webhook-driven** — Integrates seamlessly with GitHub/GitLab webhooks; reviews start automatically on PR creation or push
- **Pluggable Rule Engine** — Mix built-in rules with custom JSON rules; control severity (error / warning / info)
- **Multi-LLM Support** — Switch between OpenAI, Anthropic Claude, and local Ollama models with a single env var
- **Incremental Analysis** — Only reviews changed files in a diff, keeping feedback relevant and fast
- **Docker-first** — Multi-stage Dockerfile with health checks; one-command deploy via Docker Compose

## Quick Start

### Docker (recommended)

```bash
cp .env.example .env   # fill in your secrets
docker compose up -d
```

### Manual

```bash
git clone https://github.com/joonhe-dev/ai-code-review-bot.git
cd ai-code-review-bot
npm ci
npm run build
npm start
```

## Configuration

All configuration is done via environment variables (or a `.env` file):

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `3000` | HTTP server port |
| `WEBHOOK_SECRET` | Yes | — | Secret to verify webhook signatures |
| `GITHUB_TOKEN` | Yes | — | GitHub PAT for posting review comments |
| `LLM_PROVIDER` | No | `openai` | LLM backend: `openai`, `anthropic`, or `ollama` |
| `LLM_MODEL` | No | `gpt-4o` | Model name (provider-specific) |
| `LLM_API_KEY` | Yes* | — | API key for OpenAI / Anthropic |
| `OLLAMA_BASE_URL` | No | `http://localhost:11434` | Ollama server URL |
| `RULES_PATH` | No | — | Path to custom rules JSON file |
| `LOG_LEVEL` | No | `info` | Logging verbosity: `debug`, `info`, `warn`, `error` |

\* Not required when using `ollama` as the provider.

## Built-in Rules

| Rule ID | Severity | Description |
|---|---|---|
| `no-console-log` | warning | Detect leftover `console.log` statements |
| `no-debugger` | error | Flag `debugger` statements |
| `no-todo-comment` | info | Highlight `TODO` / `FIXME` comments |
| `max-file-length` | error | Flag files over 500 lines (configurable) |
| `no-any-type` | warning | Discourage TypeScript `any` usage |
| `prefer-named-export` | info | Suggest named exports over default exports |

## Custom Rules

Create a JSON file and point `RULES_PATH` to it:

```bash
RULES_PATH=./review-rules.json npm start
```

Each rule object supports these fields:

```json
{
  "id": "my-rule",
  "severity": "error|warning|info",
  "description": "What this rule checks",
  "pattern": "regex pattern (for regex checks)",
  "check": "regex|fileLength",
  "threshold": 500,
  "message": "Feedback shown to the developer"
}
```

See [`review-rules.example.json`](review-rules.example.json) for complete examples.

## Architecture

```
┌────────────┐     ┌──────────────────────────────────────────┐
│  GitHub /  │     │              AI Code Review Bot           │
│  GitLab    │     │                                          │
│            │     │  ┌─────────┐   ┌──────────┐   ┌───────┐ │
│  webhook ──┼────▶│  │ Webhook │──▶│  Rule    │──▶│ LLM   │ │
│            │     │  │ Handler │   │  Engine  │   │ Client │ │
│            │     │  └─────────┘   └────┬─────┘   └───┬───┘ │
│            │     │                     │              │     │
│  review ◀──┼─────│  ┌─────────┐   ┌───┴────┐   ┌────┴───┐ │
│  comments  │     │  │ GitHub  │◀──│ Review │◀──│ Prompt │ │
│            │     │  │ Client  │   │ Builder│   │ Builder│ │
│            │     │  └─────────┘   └────────┘   └────────┘ │
└────────────┘     └──────────────────────────────────────────┘
```

1. **Webhook Handler** — Validates signature, parses the event payload
2. **Rule Engine** — Runs built-in + custom rules against the diff
3. **LLM Client** — Sends enriched prompts to the configured LLM
4. **Review Builder** — Merges rule findings with LLM suggestions
5. **GitHub Client** — Posts inline review comments back to the PR

## API Reference

### `POST /webhook`

Receives GitHub/GitLab webhook events.

```bash
curl -X POST http://localhost:3000/webhook \
  -H "X-GitHub-Event: pull_request" \
  -H "X-Hub-Signature-256: sha256=..." \
  -H "Content-Type: application/json" \
  -d '{"action":"opened","pull_request":{...}}'
```

Returns `200` with `{ "status": "accepted" }` on success.

### `GET /health`

Health check endpoint.

```bash
curl http://localhost:3000/health
```

Returns `200` with:

```json
{ "status": "ok", "uptime": 3600, "version": "1.0.0" }
```

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/my-feature`)
3. Commit your changes (`git commit -m 'feat: add my feature'`)
4. Push to the branch (`git push origin feat/my-feature`)
5. Open a Pull Request

Please ensure tests pass (`npm test`) and types check (`npm run typecheck`) before submitting.

## License

[MIT](LICENSE) &copy; 2026 Joonhe
