# <img src="https://raw.githubusercontent.com/davynaut/mcp-compat/v0.4.0/docs/mark.svg" width="28" alt=""> MCP Compat

Check MCP bundles before release. Catch startup failures, test tool responses and detect breaking changes.

[Watch the Azure MCP repair (24s, MP4)](https://github.com/davynaut/mcp-compat/raw/refs/tags/v0.4.0/docs/compatibility/repair/demo/demo.mp4) · [Screenshots and results](https://github.com/davynaut/mcp-compat/tree/v0.4.0/docs/compatibility/repair/demo)

## CLI

Requires Node.js 22 or later.

~~~sh
npm install -g mcp-bundle-checker
mcp-compat check server.mcpb
~~~

Checks are static by default. For trusted bundles, use `--run` to start the server, `--tool-tests tests.json` to verify responses and `--fix` to restore missing Unix launcher permissions.

## GitHub Action

~~~yaml
- uses: davynaut/mcp-compat@v0.4.0
  with:
    bundle: server.mcpb
~~~

[Guide](https://github.com/davynaut/mcp-compat/blob/v0.4.0/docs/guide.md) · [Test results](https://github.com/davynaut/mcp-compat/tree/v0.4.0/docs/compatibility) · [npm](https://www.npmjs.com/package/mcp-bundle-checker) · [MIT](https://github.com/davynaut/mcp-compat/blob/v0.4.0/LICENSE)
