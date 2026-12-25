# Compatibility dashboard

## 0.4.0

- [Azure MCP repair](repair/README.md) restored startup on macOS ARM64 and Ubuntu x64 while preserving the original archives.
- [Ubuntu demo and screenshots](repair/demo/README.md) show Azure MCP 3.0.3 and 4.0.0-beta.14 returning the expected guidance from `get_azure_bestpractices` after repair.
- [Tool test results](tool-tests.json) show 12 passing calls across four tools on Windows. Everything 2.5.0 returned the expected sum and Unicode text over stdio and HTTP. Filesystem 2.5.0 listed and read a synthetic file over stdio. Each case ran under two protocol revisions. Two additional comparisons detected breaking changes and correctly skipped all calls.

## Earlier survey

[MCP Compat](../../README.md) · v0.3.0 · 25 December 2026 UTC · [Raw results](windows/results.json) · [Reproduce](#reproduce)

| Publisher archives | Stdio checks | Streamable HTTP | Release comparisons |
| --- | --- | --- | --- |
| **8 of 12** passed | **11 of 11** started | **2 of 2** discovered tools | **2 of 2** flagged input changes |

The archive survey and runtime checks below ran on Windows x64 with Node 24.24.0. Counts cover tested releases and transports, including repeats of the same project. Discovery lists tools without calling them.

## Cross-platform results

The [x64](https://github.com/davynaut/mcp-compat/actions/runs/51812120775) and [Apple Silicon](https://github.com/davynaut/mcp-compat/actions/runs/51811566056) jobs repeated eight npm launches, two fixed-protocol reference launches, two HTTP probes and both release comparisons. All four input snapshots matched byte for byte across the four hosts. Badges show the [separate example bundle check](https://github.com/davynaut/mcp-compat/actions/runs/51812116520).

| Runner | Discovery | Expected changes detected | Example bundle |
| --- | ---: | ---: | --- |
| [Ubuntu x64](ubuntu-runner.json) | 12/12 | 2/2 | ![Linux result](ubuntu.svg) |
| [Windows x64](windows-runner.json) | 12/12 | 2/2 | ![Windows result](windows.svg) |
| [macOS x64](macos-runner.json) | 12/12 | 2/2 | ![macOS result](macos.svg) |
| [macOS ARM64](macos-arm64-runner.json) | 12/12 | 2/2 | [Apple Silicon CI](https://github.com/davynaut/mcp-compat/actions/runs/51811561940/job/160177737117) |

### Azure on Ubuntu

Both Linux x64 archives failed to start with `Permission denied`. Changing `0644` to `0744` on the extracted copies left their binary hashes unchanged. Versions 3.0.3 and 4.0.0-beta.14 then listed 69 and 74 tools respectively.

[Watch the 39-second recording](https://github.com/davynaut/mcp-compat/raw/refs/heads/main/docs/compatibility/azure-linux.mp4) · [Transcript](azure-transcript.txt) · [Measurements](azure-linux.json) · [Ubuntu run](https://github.com/davynaut/mcp-compat/actions/runs/51811685497)

## What changed between releases

Both sides used MCP 2025-11-25 over stdio. These are changes to advertised inputs. Some reflect intentional migrations.

| Server | Earlier snapshot | Later snapshot | What an existing client might encounter |
| --- | --- | --- | --- |
| Everything | [2025.12.18](windows/everything-old.json) · 11 tools | [2.5.0](windows/everything-new.json) · 16 tools | Ten previous names disappeared. Clients looking for `add` will find `get-sum` in the newer list. |
| Filesystem | [2025.12.18](windows/fs-old.json) · 14 tools | [2.5.0](windows/fs-new.json) · 18 tools | `head` and `tail` on `read_file` and `read_text_file` changed from numbers to bounded, nonnegative integers. |

## Discovery

Three published MCPB bundles and eight npm entry points launched over stdio. For npm releases we supplied a local manifest and used the package's original executable. This tests the executable independently of publisher packaging.

| Project | Version | Source | MCP revision | Tools |
| --- | --- | --- | --- | ---: |
| [MongoDB](https://github.com/mongodb-js/mongodb-mcp-server/releases/tag/v3.6.0) | 3.6.0 | MCPB | 2026-07-28 | 20 |
| [Excalidraw](https://github.com/excalidraw/excalidraw-mcp/releases/tag/v0.3.2) | 0.3.2 | MCPB | 2025-11-25 | 5 |
| [Airbnb](https://github.com/openbnb-org/mcp-server-airbnb/releases/tag/v0.4.0) | 0.4.0 | MCPB | 2025-11-25 | 2 |
| [Playwright](https://github.com/microsoft/playwright-mcp) | 0.0.88 | npm | 2025-11-25 | 25 |
| [Context7](https://github.com/upstash/context7) | 4.9.20 | npm | 2026-07-28 | 2 |
| [Everything](https://github.com/modelcontextprotocol/servers/tree/main/src/everything) | 2025.12.18 → 2.5.0 | npm | 2025-11-25 → 2026-07-28 | 11 → 23 |
| [Filesystem](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem) | 2025.12.18 → 2.5.0 | npm | 2025-11-25 → 2026-07-28 | 14 → 18 |
| [Memory](https://github.com/modelcontextprotocol/servers/tree/main/src/memory) | 2.2.4 | npm | 2026-07-28 | 9 |
| [Sequential Thinking](https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking) | 2.2.2 | npm | 2026-07-28 | 1 |

**HTTP** · Everything 2.5.0 exposed 23 tools over MCP 2026-07-28 and 16 over MCP 2025-11-25 on the same loopback endpoint. This is why release comparisons above pin the same revision.

## Publisher archives

The checker read twelve SHA-256-verified archives. A packaging finding alone cannot establish whether a specific client will launch the server. Each result covers only the listed artifact.

| Release | Static result | Evidence |
| --- | --- | --- |
| Azure MCP Linux x64 · 3.0.3 and 4.0.0-beta.14 | Review × 2 | Both ELF launchers lack owner execute permission. The manifests also list Windows and macOS. [Earlier Ubuntu reproduction](../field-tests/azure-linux/) |
| Azure MCP Windows x64 · 4.0.0-beta.14 | Review | The launcher is a Windows PE executable. The manifest also declares Linux and macOS. |
| shadcn-ui · 3.0.0 | Review | `build/index.js` is absent. The configured command uses `npx`, so this may still work with a network connection. |
| Codebase Memory · 0.13.0 | Pass × 2 | ELF x64 for Linux and PE x64 for Windows |
| dbt 2.10.4 · Excel 2.5.8 · MotherDuck 1.1.1 | Pass × 3 | Static checks only |
| Excalidraw 0.3.2 · Airbnb 0.4.0 · MongoDB 3.6.0 | Pass × 3 | Windows discovery also passed |

[All release links, checksums and findings](windows/results.json) · [Previous survey](../field-tests/2026-12-25/#original-windows-survey)

## Reproduce

Use an isolated machine with Node 24, no credentials and a fresh checkout. Inspect the [runner](../../scripts/field-test.js) before executing third-party code. Run the manual [server workflow](../../.github/workflows/servers.yml) or test the locked npm packages locally.

~~~sh
npm ci --prefix scripts/servers --ignore-scripts
node scripts/field-test.js scripts/servers reports-local --servers
~~~

For the archive survey, run `node scripts/field-test.js scripts/servers unused --prepare`. Download the listed files into `scripts/servers/archives` under the indicated numeric names. The script verifies the SHA-256 digests before inspection. Run `node scripts/field-test.js scripts/servers archive-results` for static checks. Add `--run` only to start the three reviewed bundles and the npm checks. Each output folder must be new.

These results are dated observations. Refresh the tables and snapshots together after retesting. No third-party binaries or access credentials are distributed here.
