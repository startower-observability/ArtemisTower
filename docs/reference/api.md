---
title: HTTP API Reference
description: REST API documentation for Artemis services
---

# API Reference

Goal: go from **CLI usage** → **full custom UI integration** as quickly as possible

The Artemis Gateway and Orchestrator expose RESTful APIs for programmatic control. All endpoints follow standard HTTP conventions and return JSON responses.

## Gateway API (`:3000`)

### `GET /health`
Returns service status and version.

### `POST /message`
Primary entry point for user interaction.
```json5
{
  "content": "Hello",
  "sessionId": "abc-123"
}
```

## Orchestrator API (`:3001`)

### `GET /sessions`
List all active and archived sessions. Requires administrative Bearer token.

## Why it matters

While the `artemis` CLI is powerful, many users want to build their own dashboards or mobile apps. Our API ensures that you can interact with your agent from any environment that supports HTTP, without sacrificing the security layers provided by the Gateway.

## FAQ

**Is there a Swagger/OpenAPI spec?**
Yes, you can find the `openapi.yaml` in the `docs/` folder or visit `http://localhost:3000/docs` when the gateway is running.

**How do I generate an API token?**
Use the CLI: `artemis auth token --create`.

## Troubleshooting (Quick)

**401 Unauthorized**
- Your `Authorization` header is missing or the token has expired.
- Fix: Generate a new token using `artemis auth token`.

**403 Forbidden**
- Your token is valid but does not have the required permissions for this endpoint.
- Fix: Check the `scopes` assigned to your token.
