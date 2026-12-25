# Azure MCP on Ubuntu

[24-second demo](demo.mp4?raw=true) · [Full recording](full.mp4?raw=true) · [Results](results.png) · [GitHub Actions run](https://github.com/davynaut/mcp-compat/actions/runs/51841668957)

MCP Compat 0.4.0-rc.1 restored owner execute permission on the unpacked `server/azmcp` launcher (`0644` → `0744`). The launcher and archive hashes stayed unchanged.

| Azure MCP release | Before | After | Tools listed |
| --- | --- | --- | ---: |
| 3.0.3 | [Permission denied](3.0.3-before.png) | [Tool test passed](3.0.3-after.png) | 69 |
| 4.0.0-beta.14 | [Permission denied](4.0.0-beta.14-before.png) | [Tool test passed](4.0.0-beta.14-after.png) | 74 |

The short video shows 3.0.3 and the results for both releases. The full recording shows both runs on Ubuntu 24.04 x64. Each run [called one tool](../../../../examples/azure.tests.json), `get_azure_bestpractices`, and checked its response for managed identity guidance. Neither run used Azure credentials or Claude Desktop.

[Demo captions](demo.en.srt) · [Full captions](full.en.srt) · [macOS and Linux startup tests](../README.md) · [Microsoft issue #4203](https://github.com/microsoft/mcp/issues/4203)
