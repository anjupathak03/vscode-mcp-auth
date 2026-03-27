import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({
  name: 'keploy-auth-demo',
  version: '0.0.1',
});

// Tool 1: Verify the token was injected and optionally call GitHub API
server.tool(
  'check_auth',
  'Check whether the VS Code auth token was passed to this MCP server',
  {
    callGitHubApi: z
      .boolean()
      .optional()
      .describe('If true, call GitHub /user API to verify the token works'),
  },
  async ({ callGitHubApi }) => {
    const token = process.env.KEPLOY_TOKEN;

    if (!token) {
      return {
        content: [
          {
            type: 'text',
            text: 'ERROR: KEPLOY_TOKEN environment variable is not set. Auth injection failed.',
          },
        ],
      };
    }

    const masked = token.slice(0, 4) + '...' + token.slice(-4);
    let result = `Token received: ${masked} (${token.length} chars)`;

    if (callGitHubApi) {
      try {
        const resp = await fetch('https://api.github.com/user', {
          headers: {
            Authorization: `Bearer ${token}`,
            'User-Agent': 'keploy-mcp-auth-demo',
          },
        });

        if (!resp.ok) {
          result += `\nGitHub API returned ${resp.status}: ${resp.statusText}`;
        } else {
          const data = (await resp.json()) as { login: string; name: string };
          result += `\nGitHub user: ${data.login} (${data.name})`;
        }
      } catch (err) {
        result += `\nGitHub API call failed: ${err}`;
      }
    }

    return {
      content: [{ type: 'text', text: result }],
    };
  }
);

// Tool 2: Simulate calling app.keploy.io with the token
server.tool(
  'keploy_api_call',
  'Simulate an authenticated API call to app.keploy.io using the injected token',
  {
    endpoint: z
      .string()
      .optional()
      .describe('API endpoint path (default: /api/whoami)'),
  },
  async ({ endpoint }) => {
    const token = process.env.KEPLOY_TOKEN;

    if (!token) {
      return {
        content: [
          { type: 'text', text: 'ERROR: No KEPLOY_TOKEN available.' },
        ],
      };
    }

    const path = endpoint ?? '/api/whoami';
    const masked = token.slice(0, 4) + '...' + token.slice(-4);

    // In a real implementation, this would call app.keploy.io
    // For the POC we just show what the request would look like
    const simulatedRequest = [
      `GET ${path} HTTP/1.1`,
      `Host: app.keploy.io`,
      `Authorization: Bearer ${masked}`,
      `User-Agent: keploy-mcp-server`,
      '',
      '(simulated — not actually sent)',
    ].join('\n');

    return {
      content: [
        {
          type: 'text',
          text: `Simulated authenticated request to app.keploy.io:\n\n${simulatedRequest}`,
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Keploy MCP auth demo server started (stdio)');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
