# <img src="docs/mark.svg" width="28" alt=""> MCP Compat

Catch packaging errors and breaking tool changes before releasing an MCP server. Check `.mcpb` bundles or probe a Streamable HTTP endpoint.

## Quick start

Install [mcp-bundle-checker](https://www.npmjs.com/package/mcp-bundle-checker) with Node.js 22 or later.

~~~sh
npm install -g mcp-bundle-checker
mcp-compat check server.mcpb
~~~

The default check reads files without starting the server. Add `--run` **only for trusted bundles** to test startup and tool discovery.

## GitHub Action

Add this step after checkout.

~~~yaml
- uses: flaterth/mcp-compat@v0.3.0
  with:
    bundle: server.mcpb
~~~

[Guide](docs/guide.md) · [Compatibility dashboard](docs/compatibility/) · [Azure demo](https://github.com/flaterth/mcp-compat/raw/refs/heads/main/docs/field-tests/azure-linux/azure-linux.mp4) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)
