# <img src="docs/mark.svg" width="28" alt=""> MCP Compat

Check MCP server bundles (`.mcpb`) for missing files, filename case mismatches and Unix permission errors on Windows, macOS and Linux.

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
- uses: flaterth/mcp-compat@v0.2.0
  with:
    bundle: server.mcpb
~~~

MCP Compat caught a missing execute bit in [two Azure MCP bundles](docs/field-tests/azure-linux/) that failed to start on Ubuntu. [Watch the 38-second demo](https://github.com/flaterth/mcp-compat/raw/refs/heads/main/docs/field-tests/azure-linux/azure-linux.mp4).

[Guide](docs/guide.md) · [Field tests](docs/field-tests/2026-12-25/#original-windows-survey) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
