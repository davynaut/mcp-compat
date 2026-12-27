# <img src="https://raw.githubusercontent.com/davynaut/mcp-compat/v0.5.0/docs/mark.svg" width="28" alt=""> MCP Compat

Check MCP bundles before release. Catch startup failures, validate tool schemas and detect breaking changes.

[Watch the Azure MCP repair (24s, MP4)](https://github.com/davynaut/mcp-compat/raw/refs/tags/v0.4.0/docs/compatibility/repair/demo/demo.mp4) · [Screenshots and results](https://github.com/davynaut/mcp-compat/tree/v0.4.0/docs/compatibility/repair/demo)

## CLI

Requires Node.js 22 or later.

~~~sh
npm install -g mcp-bundle-checker
mcp-compat check server.mcpb
~~~

Checks are static by default. For a trusted bundle, add `--run --validate-schemas` to start the server and check its tool schemas without calling tools. Use `--tool-tests tests.json` to run a reviewed suite or `--fix` to repair Unix launcher permissions.

## GitHub Action

~~~yaml
- uses: davynaut/mcp-compat@v0.5.0
  with:
    bundle: server.mcpb
    run: 'true' # Trusted bundles only
    validate-schemas: 'true'
~~~

[Guide](https://github.com/davynaut/mcp-compat/blob/v0.5.0/docs/guide.md) · [Changelog](https://github.com/davynaut/mcp-compat/blob/v0.5.0/CHANGELOG.md) · [Test results](https://github.com/davynaut/mcp-compat/tree/v0.5.0/docs/compatibility) · [Contribute](https://github.com/davynaut/mcp-compat/blob/main/CONTRIBUTING.md) · [npm](https://www.npmjs.com/package/mcp-bundle-checker) · [MIT](https://github.com/davynaut/mcp-compat/blob/v0.5.0/LICENSE)
