# Azure MCP on Linux and the Windows field tests

25 December 2026 · [MCP Compat v0.1.0](https://github.com/flaterth/mcp-compat/releases/tag/v0.1.0)

**Both Microsoft Azure MCP Linux x64 bundles failed to launch as unpacked.** After adding only the owner's execute bit, the same files started and responded to MCP discovery. We reproduced this twice on clean Ubuntu runners.

[Download the silent 1080p demo](https://github.com/flaterth/mcp-compat/raw/refs/heads/main/docs/field-tests/2026-12-25/azure-linux.mp4) · [English captions](azure-linux.en.srt) · [Transcript](transcript.txt) · [Terminal recording](terminal.cast) · [Failure screenshot](azure-failure.png)

![Ubuntu shows permission denied for both Azure MCP versions, then successful startup and discovery of 69 and 74 tools](azure-results.png)

## Linux reproduction

| Microsoft release | Archived and unpacked | Direct launch | After `chmod u+x` | Tools listed |
| --- | --- | --- | --- | ---: |
| [3.0.3](https://github.com/microsoft/mcp/releases/tag/Azure.Mcp.Server-3.0.3) | `0644` | `EACCES` (13) | `0744`, started | 69 |
| [4.0.0-beta.14](https://github.com/microsoft/mcp/releases/tag/Azure.Mcp.Server-4.0.0-beta.14) | `0644` | `EACCES` (13) | `0744`, started | 74 |

Both runs used the official `@anthropic-ai/mcpb` 2.1.2 unpacker. The recorded run used Ubuntu 24.04.5 LTS on x86_64 with Node v24.22.3. The [first run](https://github.com/flaterth/mcp-compat/actions/runs/51799233731) and [recorded repeat](https://github.com/flaterth/mcp-compat/actions/runs/51799523778) have identical test results. Compare the [first JSON](linux-first-run.json) and the [recorded JSON](linux.json) for archive digests, launcher hashes, file modes, server versions and tool counts.

1. Download each release from Microsoft, verify its SHA-256, and inspect the ZIP entry for `server/azmcp`. MCP Compat flags the missing Unix execute bit before launch.
2. Unpack with the official CLI and launch `./server/azmcp server start` directly, outside MCP Compat. Linux returns `Permission denied` before the server can initialize.
3. Apply `chmod u+x server/azmcp` only to the unpacked copy. The SHA-256 of the binary stays identical. Repeat the direct command and request `initialize` and `tools/list` using MCP 2025-11-25.
4. Run MCP Compat with `--run` on the corrected directory. Its modern 2026-07-28 discovery path returns the same tool counts as the independent legacy client.

**Scope.** This reproduces a packaging problem in these two Linux x64 artifacts with this unpacker. A client that restores execute permissions itself may behave differently. No Azure account, subscription operation or tool invocation was involved. We did not test other Azure releases or launch its macOS or Windows binaries.

### Repeat the check

Use the [Azure MCP on Linux workflow](https://github.com/flaterth/mcp-compat/actions/workflows/azure-linux.yml) or a disposable Ubuntu x64 environment with Python 3.11+, Node 24, curl and npm. The [test script](../../../scripts/azure/check.py) downloads and executes the two pinned Microsoft binaries. Review the [workflow](../../../.github/workflows/azure-linux.yml) and the script before running them without credentials.

~~~sh
npm ci --ignore-scripts
python3 scripts/azure/check.py reports/azure
~~~

The unrecorded command writes JSON, a terminal transcript and an asciinema v2 event stream. The workflow also records the live [test display](../../../scripts/azure/panel.py) with FFmpeg on a dedicated X11 screen. Commands are shown in readable shorthand. The display pauses between steps so the recording is readable. Video duration is not a benchmark.

## Original Windows survey

The [Windows data](windows.json) preserves the earlier observations, recorded before the Linux follow-up. Its scope statement applies to that survey only. We verified SHA-256 digests for **19 publisher archives from 16 repositories**. Fourteen passed the static checks and five raised findings.

| Project and release | Artifact | Static result | Observation |
| --- | --- | --- | --- |
| [apify-mcp-server v0.25.3](https://github.com/apify/apify-mcp-server/releases/tag/v0.25.3) | `apify-mcp-server.mcpb` | Pass | Static only |
| [Azure MCP 4.0.0-beta.14](https://github.com/microsoft/mcp/releases/tag/Azure.Mcp.Server-4.0.0-beta.14) | `Azure.Mcp.Server-linux-x64.mcpb` | Flagged | Linux failure confirmed above |
| [Azure MCP 4.0.0-beta.14](https://github.com/microsoft/mcp/releases/tag/Azure.Mcp.Server-4.0.0-beta.14) | `Azure.Mcp.Server-win-x64.mcpb` | Flagged | Windows platform declaration needs review |
| [codebase-memory-mcp v0.13.0](https://github.com/DeusData/codebase-memory-mcp/releases/tag/v0.13.0) | `codebase-memory-mcp-linux-amd64-portable.mcpb` | Pass | Linux x64 |
| [codebase-memory-mcp v0.13.0](https://github.com/DeusData/codebase-memory-mcp/releases/tag/v0.13.0) | `codebase-memory-mcp-windows-amd64.mcpb` | Pass | Windows x64 |
| [dbt-mcp v2.10.4](https://github.com/dbt-labs/dbt-mcp/releases/tag/v2.10.4) | `dbt-mcp.mcpb` | Pass | Static only |
| [DesktopCommanderMCP v0.3.9](https://github.com/wonderwhy-er/DesktopCommanderMCP/releases/tag/v0.3.9) | `desktop-commander-0.3.9.mcpb` | Pass | Static only |
| [excalidraw-mcp v0.3.2](https://github.com/excalidraw/excalidraw-mcp/releases/tag/v0.3.2) | `excalidraw-mcp-app.mcpb` | Pass | Windows discovery passed, 5 tools |
| [excel-mcp-server v2.5.8](https://github.com/haris-musa/excel-mcp-server/releases/tag/v2.5.8) | `excel-mcp-server-2.5.8.mcpb` | Pass | Static only |
| [gitlab-mcp v3.5.1](https://github.com/zereight/gitlab-mcp/releases/tag/v3.5.1) | `gitlab-mcp.mcpb` | Pass | Static only |
| [jcodemunch-mcp v1.108.562](https://github.com/jgravelle/jcodemunch-mcp/releases/tag/v1.108.562) | `jcodemunch-mcp-1.108.562.mcpb` | Pass | Static only |
| [matlab-mcp-server v0.18.0](https://github.com/matlab/matlab-mcp-server/releases/tag/v0.18.0) | `matlab-mcp-server.mcpb` | Pass | Static only |
| [mcp-gsc v0.6.0](https://github.com/AminForou/mcp-gsc/releases/tag/v0.6.0) | `mcp-search-console-0.6.0.mcpb` | Pass | Static only |
| [mcp-server-airbnb v0.4.0](https://github.com/openbnb-org/mcp-server-airbnb/releases/tag/v0.4.0) | `mcp-server-airbnb.mcpb` | Pass | Windows discovery passed, 2 tools |
| [mcp-server-kubernetes v4.2.5](https://github.com/Flux159/mcp-server-kubernetes/releases/tag/v4.2.5) | `mcp-server-kubernetes.mcpb` | Flagged | Schema 0.1 rejects privacy_policies |
| [mcp-server-motherduck v1.1.1](https://github.com/motherduckdb/mcp-server-motherduck/releases/tag/v1.1.1) | `mcp-server-motherduck.mcpb` | Pass | Static only |
| [mongodb-mcp-server v3.6.0](https://github.com/mongodb-js/mongodb-mcp-server/releases/tag/v3.6.0) | `mongodb-mcp-server-3.6.0.mcpb` | Pass | Windows discovery passed, 20 tools |
| [shadcn-ui-mcp-server v3.0.0](https://github.com/Jpisnice/shadcn-ui-mcp-server/releases/tag/v3.0.0) | `shadcn-ui-mcp-server.mcpb` | Flagged | Missing entry file, uses npx |
| [Azure MCP 3.0.3](https://github.com/microsoft/mcp/releases/tag/Azure.Mcp.Server-3.0.3) | `Azure.Mcp.Server-linux-x64.mcpb` | Flagged | Linux failure confirmed above |

### Interpreting the five findings

- **Azure Linux x64, two files.** The archive flags predicted the actual Ubuntu launch failures reproduced above.
- **Azure Windows x64 beta.** The manifest also declares Linux and macOS support, which leads the checker to apply Unix permission rules to a Windows executable. This is a platform declaration warning. We have no evidence that the Windows binary fails on Windows.
- **Kubernetes MCP 4.2.5.** The official MCPB 2.1.2 validator rejected `privacy_policies` under manifest schema 0.1. Changing just the version to 0.2 in memory passed the schema check. We did not launch the server.
- **shadcn UI MCP 3.0.0.** The ZIP contains `LICENSE`, `icon.png` and `manifest.json`. Its declared `build/index.js` is absent, while its launch command uses `npx` to fetch a package. The official validator accepted the manifest. We did not test network installation or conclude that startup fails.

Of the 19 original bundles, we selected Excalidraw, Airbnb and MongoDB for live Windows discovery. All three completed legacy MCP initialization and tool listing on Windows x64 with Node 24.24.0. The remaining Windows survey checks were static.

## Published npm servers on Windows

Seven additional npm entry points were tested using local MCPB manifests. We installed pinned packages with npm lifecycle scripts disabled, compared the staged entry files with the installed files and used isolated test profiles. Filesystem had an empty test directory. The manifests, integrity strings, tool names and per-run outputs are in [windows.json](windows.json).

| npm package | Version | Automatic | Tools | Median | Modern only | Legacy only |
| --- | --- | --- | ---: | ---: | --- | --- |
| [@modelcontextprotocol/server-everything](https://www.npmjs.com/package/@modelcontextprotocol/server-everything/v/2.5.0) | 2.5.0 | 2026-07-28 | 23 | 509 ms | Pass | Pass |
| [@modelcontextprotocol/server-filesystem](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.5.0) | 2.5.0 | 2026-07-28 | 18 | 481 ms | Pass | Pass |
| [@modelcontextprotocol/server-memory](https://www.npmjs.com/package/@modelcontextprotocol/server-memory/v/2.2.4) | 2.2.4 | 2026-07-28 | 9 | 415 ms | Pass | Pass |
| [@modelcontextprotocol/server-sequential-thinking](https://www.npmjs.com/package/@modelcontextprotocol/server-sequential-thinking/v/2.2.2) | 2.2.2 | 2026-07-28 | 1 | 400 ms | Pass | Pass |
| [@playwright/mcp](https://www.npmjs.com/package/@playwright/mcp/v/0.0.88) | 0.0.88 | 2025-11-25 | 25 | 490 ms | Method not found | Pass |
| [chrome-devtools-mcp](https://www.npmjs.com/package/chrome-devtools-mcp/v/1.17.0) | 1.17.0 | 2025-11-25 | 38 | 468 ms | Method not found | Pass |
| [@upstash/context7-mcp](https://www.npmjs.com/package/@upstash/context7-mcp/v/4.9.20) | 4.9.20 | 2026-07-28 | 2 | 796 ms | Pass | Pass |

All 21 automatic runs passed. Medians include CLI startup, discovery and shutdown. These are measurements on one machine with local test settings.

Playwright and Chrome DevTools returned JSON-RPC `-32601` for `server/discover`. Direct requests confirmed both replies. The [automatic fallback](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning) to `initialize` worked for both. Everything advertised 23 tools in modern mode and 16 in legacy mode.

**The tests covered packaging, startup and discovery.** We did not invoke the tools, assess the correctness of their results or certify compatibility with every client. This sample is a dated record of the listed versions.
