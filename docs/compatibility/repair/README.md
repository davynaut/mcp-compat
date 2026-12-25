# Azure MCP launcher repair

[Microsoft issue #4203](https://github.com/microsoft/mcp/issues/4203) · [Verification run](https://github.com/davynaut/mcp-compat/actions/runs/51822820135) · [How to repair a launcher](../../guide.md#repair-a-launcher)

MCP Compat reproduced the launch failure and restored owner execute permission on three Azure MCP bundles. Each version then started and listed tools.

| Runner | Azure MCP | Before | After | Tools discovered |
| --- | --- | --- | --- | ---: |
| macOS 26 ARM64 | [2.0.5](2.0.5.json) | 0644, permission denied | 0744, started | 61 |
| Ubuntu 24.04 x64 | [3.0.3](3.0.3.json) | 0644, permission denied | 0744, started | 69 |
| Ubuntu 24.04 x64 | [4.0.0-beta.14](4.0.0-beta.14.json) | 0644, permission denied | 0744, started | 74 |

The [original test script](https://github.com/davynaut/mcp-compat/blob/222799886ac787aba87793ae03db38b5c0d0f60e/scripts/azure/repair.js) checks each Microsoft release against a pinned SHA-256, extracts it using the MCPB CLI, and starts the manifest command directly to confirm `EACCES`. It then runs `check DIRECTORY --fix --run`, independently checks the mode and launcher hash, and verifies that a second repair makes no change. Repairing an unpacked copy from the original archive yielded the same tool list and left the archive hash unchanged.

The original tests covered startup and discovery. The [follow-up Ubuntu demo](demo/README.md) also checked the response from one tool on both Linux releases. Neither test used Claude Desktop or Azure credentials.

An extension update can restore the faulty mode. Publishers should preserve the launcher permissions before signing and test the final archive on each target OS.

Run the **Azure MCP launcher repair** workflow on a trusted ref to repeat the checks on disposable runners. The linked run used [commit 2227998](https://github.com/davynaut/mcp-compat/commit/222799886ac787aba87793ae03db38b5c0d0f60e). All 42 regression tests passed on each host.
