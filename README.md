# <img src="docs/mark.svg" width="28" alt=""> MCP Compat

Check an MCP server bundle for packaging errors before release. Run it locally or in GitHub Actions on Linux, macOS and Windows.

## Quick start

With Node.js 22 or later, [download the CLI](https://github.com/flaterth/mcp-compat/releases/download/v0.2.0/mcp-compat-0.2.0.tgz) and run these commands from the download folder.

~~~sh
npm install -g ./mcp-compat-0.2.0.tgz
mcp-compat check server.mcpb
~~~

The default check only inspects files. For a **trusted bundle**, add `--run` to start the server and list its tools.

~~~sh
mcp-compat check server.mcpb --run --interactive
mcp-compat check server.mcpb --report checks.html
~~~

## GitHub Action

After checkout, add this step to your workflow.

~~~yaml
- uses: flaterth/mcp-compat@v0.2.0
  with:
    bundle: server.mcpb
~~~

## Field tests

MCP Compat caught a missing execute bit in two Azure MCP Linux bundles. Both failed to start on Ubuntu until we restored that permission.

[Terminal demo](https://github.com/flaterth/mcp-compat/raw/refs/heads/main/docs/field-tests/azure-linux/azure-linux.mp4) · [Linux results](docs/field-tests/azure-linux/) · [Windows survey](docs/field-tests/2026-12-25/#original-windows-survey)

[Guide](docs/guide.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
