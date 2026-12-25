# <img src="docs/mark.svg" width="28" alt=""> MCP Compat

Check MCP bundles for packaging errors and detect breaking changes in tool inputs. Works with stdio and Streamable HTTP.

## CLI

Requires Node.js 22 or later.

~~~sh
npm install -g mcp-bundle-checker
mcp-compat check server.mcpb
~~~

By default, the CLI inspects files without starting the server. Use `--run` **only with trusted bundles** to test startup and tool discovery.

## GitHub Action

~~~yaml
- uses: davynaut/mcp-compat@v0.3.1
  with:
    bundle: server.mcpb
~~~

[Guide](https://github.com/davynaut/mcp-compat/blob/main/docs/guide.md) · [Test results](https://github.com/davynaut/mcp-compat/tree/main/docs/compatibility) · [Azure demo](https://github.com/davynaut/mcp-compat/raw/refs/heads/main/docs/compatibility/azure-linux.mp4) · [npm](https://www.npmjs.com/package/mcp-bundle-checker) · [MIT](https://github.com/davynaut/mcp-compat/blob/main/LICENSE)
