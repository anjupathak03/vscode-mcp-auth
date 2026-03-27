# VS Code MCP Auth — POC

A proof-of-concept VS Code extension that demonstrates how to pass a VS Code authentication token into an MCP server — without hardcoding any credentials.

## How it works

VS Code's built-in auth API can acquire a GitHub OAuth token on behalf of the user. The extension injects this token into the MCP server process right before it starts, using the `resolveMcpServerDefinition` hook.

```
User opens VS Code
       │
       ▼
Extension activates → registers MCP provider
       │
       ▼
VS Code calls provideMcpServerDefinitions()
  → returns server definition (no token yet)
       │
       ▼
User enables the server in Copilot Chat
       │
       ▼
VS Code calls resolveMcpServerDefinition()
  → extension calls vscode.authentication.getSession('github', ...)
  → user signs in if not already signed in
  → token injected as KEPLOY_TOKEN env var
       │
       ▼
VS Code spawns the MCP server process
  → MCP server reads process.env.KEPLOY_TOKEN
  → uses it to call app.keploy.io APIs
```

## Two transport approaches

### Stdio (local binary) — env var injection

The MCP server runs as a local child process. The token is passed via an environment variable.

```typescript
// In resolveMcpServerDefinition:
return new vscode.McpStdioServerDefinition(
  server.label,
  server.command,
  server.args,
  { ...server.env, KEPLOY_TOKEN: token }, // injected here
);
```

The MCP server reads it with `process.env.KEPLOY_TOKEN`.

### HTTP (remote server) — Authorization header injection

If the MCP server is remote, pass the token as a Bearer header instead:

```typescript
// In resolveMcpServerDefinition:
return new vscode.McpHttpServerDefinition(
  server.label,
  server.url,
  { ...server.headers, Authorization: `Bearer ${token}` },
);
```

VS Code attaches that header to every request it makes to the MCP server.

## Project structure

```
vscode-mcp-auth/
├── src/
│   └── extension.ts          # Extension entry point — auth + MCP registration
├── mcp-server/
│   └── src/
│       └── index.ts          # MCP server (stdio) — reads KEPLOY_TOKEN
├── package.json              # Extension manifest with mcpServerDefinitionProviders
├── tsconfig.json
└── .vscode/
    ├── launch.json           # F5 debug config
    └── tasks.json
```

## Key requirement

The provider ID passed to `registerMcpServerDefinitionProvider` must be declared in `package.json`:

```json
"contributes": {
  "mcpServerDefinitionProviders": [
    {
      "id": "keploy-mcp-auth",
      "label": "Keploy Auth Demo"
    }
  ]
}
```

VS Code enforces this — registration will fail at activation if the ID is missing.

## MCP tools exposed

| Tool | Description |
|------|-------------|
| `check_auth` | Confirms `KEPLOY_TOKEN` was received; optionally calls GitHub `/user` API to verify it works end-to-end |
| `keploy_api_call` | Simulates an authenticated request to `app.keploy.io` using the injected token |

## Requirements

- VS Code 1.99 or later
- GitHub Copilot Chat extension (for MCP tool invocation)
- Node.js (only needed for development — the extension uses VS Code's bundled Node at runtime)

## Setup

```bash
# Install dependencies
npm install
cd mcp-server && npm install && cd ..

# Compile both the extension and the MCP server
npm run compile
```

## Running / debugging

1. Open this folder in VS Code
2. Press `F5` (or `fn+F5` on Mac, or `Run → Start Debugging`)
3. A new **Extension Development Host** window opens
4. In that window, open Copilot Chat and click the tools icon
5. Enable **Keploy Auth Demo** — VS Code will prompt for GitHub sign-in
6. Ask Copilot to use `check_auth` or `keploy_api_call`

To see extension logs: `View → Output → Keploy MCP Auth`

## Token lifecycle

- Acquired once when the MCP server first starts
- If the user signs out of GitHub, `onDidChangeSessions` fires and the server definition is re-resolved with a fresh token on next use
- Token is never written to disk — it lives only in the child process environment

## Adapting for Keploy

Replace the `check_auth` and `keploy_api_call` tools in `mcp-server/src/index.ts` with real calls to `app.keploy.io`. The token from `process.env.KEPLOY_TOKEN` is a valid GitHub OAuth access token — your backend just needs to validate it:

```http
GET /api/whoami HTTP/1.1
Host: app.keploy.io
Authorization: Bearer <token>
```
