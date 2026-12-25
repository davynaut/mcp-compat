# <img src="docs/mark.svg" width="28" alt=""> MCP Compat

Catch MCP servers that fail to start, lose tools or break existing clients.

## CLI

Requires Node.js 22 or later.

~~~sh
npm install -g mcp-bundle-checker
mcp-compat check server.mcpb
~~~

Checks are static by default. Use `--run` **only with trusted bundles** to test startup and tool discovery.

## Preview

This branch adds [launcher repair](docs/guide.md#repair-a-launcher) and [tool tests](docs/guide.md#test-individual-tools). [Azure MCP results](docs/compatibility/repair/README.md) cover macOS and Linux. Run these examples from the checkout with trusted inputs.

~~~sh
node dist/cli.cjs check ./unpacked-server --fix --run
node dist/cli.cjs check examples/hello --run --tool-tests examples/hello.tests.json
~~~

## GitHub Action

~~~yaml
- uses: davynaut/mcp-compat@v0.3.1
  with:
    bundle: server.mcpb
~~~

[Guide](docs/guide.md) · [Test results](docs/compatibility) · [Azure demo](https://github.com/davynaut/mcp-compat/raw/refs/heads/main/docs/compatibility/azure-linux.mp4) · [npm](https://www.npmjs.com/package/mcp-bundle-checker) · [MIT](LICENSE)
