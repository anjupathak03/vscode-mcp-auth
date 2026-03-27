import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export function activate(context: vscode.ExtensionContext) {
  const out = vscode.window.createOutputChannel('Keploy MCP Auth');
  context.subscriptions.push(out);
  out.appendLine('Extension activating...');

  // Resolve server script path and verify it exists
  const serverScript = path.join(
    context.extensionPath, 'mcp-server', 'dist', 'index.js'
  );
  out.appendLine(`MCP server script path: ${serverScript}`);
  out.appendLine(`Script exists: ${fs.existsSync(serverScript)}`);

  const didChangeEmitter = new vscode.EventEmitter<void>();

  const provider = vscode.lm.registerMcpServerDefinitionProvider(
    'keploy-mcp-auth',
    {
      onDidChangeMcpServerDefinitions: didChangeEmitter.event,

      provideMcpServerDefinitions: async () => {
        out.appendLine('provideMcpServerDefinitions called');
        const def = new vscode.McpStdioServerDefinition(
          'Keploy Auth Demo',
          process.execPath, // use VS Code's own Node.js binary
          [serverScript],
        );
        out.appendLine(`Returning server: ${def.label}, command: ${def.command}`);
        return [def];
      },

      resolveMcpServerDefinition: async (server) => {
        out.appendLine(`resolveMcpServerDefinition called for: ${server.label}`);

        // Try with empty scopes first — matches any existing GitHub session
        // (the one VS Code already uses for Git, Copilot, etc.) without opening a browser
        let session = await vscode.authentication.getSession('github', [], {
          silent: true,
        });

        if (!session) {
          out.appendLine('No cached session found — prompting user to sign in...');
          try {
            session = await vscode.authentication.getSession('github', [], {
              createIfNone: true,
            });
          } catch (err) {
            out.appendLine(`Auth error: ${err}`);
          }
        }

        if (!session) {
          out.appendLine('Auth failed — server will not start');
          vscode.window.showErrorMessage(
            'GitHub sign-in required for Keploy MCP server.'
          );
          return undefined;
        }

        const token = session.accessToken;
        const masked = token.slice(0, 4) + '...' + token.slice(-4);
        out.appendLine(`Token acquired: ${masked}`);

        if (server instanceof vscode.McpStdioServerDefinition) {
          const resolved = new vscode.McpStdioServerDefinition(
            server.label,
            server.command,
            server.args ?? [],
            { ...server.env, KEPLOY_TOKEN: token },
          );
          out.appendLine('Returning resolved server definition with KEPLOY_TOKEN');
          return resolved;
        }

        // HTTP alternative — uncomment if using a remote MCP server:
        // if (server instanceof vscode.McpHttpServerDefinition) {
        //   server.headers = { ...server.headers, Authorization: `Bearer ${token}` };
        //   return server;
        // }

        return server;
      },
    }
  );

  const authListener = vscode.authentication.onDidChangeSessions((e) => {
    if (e.provider.id === 'github') {
      out.appendLine('GitHub session changed — re-firing MCP definitions');
      didChangeEmitter.fire();
    }
  });

  context.subscriptions.push(provider, didChangeEmitter, authListener);

  out.appendLine('Extension activated — MCP provider registered as "keploy-mcp-auth"');
  out.show(true); // show output panel so logs are visible immediately
}

export function deactivate() {}
