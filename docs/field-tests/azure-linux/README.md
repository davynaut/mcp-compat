# Azure MCP on Ubuntu

[Terminal recording · 38 s](https://github.com/flaterth/mcp-compat/raw/refs/heads/main/docs/field-tests/azure-linux/azure-linux.mp4) · [Captions](azure-linux.en.srt) · [Transcript](transcript.txt) · [Terminal replay](terminal.cast) · [GitHub run](https://github.com/flaterth/mcp-compat/actions/runs/51802751162)

MCP Compat 0.2.0 detected a missing owner execute bit on `server/azmcp` in two Microsoft Linux x64 bundles. Both the archive and the official MCPB unpacker gave the file mode `0644`. Ubuntu rejected both launches with `EACCES` (13). Adding `u+x` on the extracted copies changed the mode to `0744` and left both binary hashes unchanged.

| Release | Direct launch | After `chmod u+x` | Tools listed |
| --- | --- | --- | ---: |
| [3.0.3](https://github.com/microsoft/mcp/releases/tag/Azure.Mcp.Server-3.0.3) | [Permission denied](3.0.3-failure.png) | [Started](3.0.3-retry.png) | 69 |
| [4.0.0-beta.14](https://github.com/microsoft/mcp/releases/tag/Azure.Mcp.Server-4.0.0-beta.14) | [Permission denied](4.0.0-beta.14-failure.png) | [Started](4.0.0-beta.14-retry.png) | 74 |

[Comparison screenshot](azure-results.png) · [Report preview](report-preview.png) · [Raw results](linux.json) · [Earlier runs and Windows survey](../2026-12-25/)

## What ran

On 25 December 2026 a GitHub-hosted Ubuntu 24.04.5 LTS x86_64 runner used Node 24.22.3 and `@anthropic-ai/mcpb` 2.1.2. The [probe](../../../scripts/azure/check.py) checked the pinned downloads and tried the launch command independently of the CLI. After the permission change, the probe used MCP 2025-11-25 and the CLI used 2026-07-28. Both returned the same tool counts. No Azure credentials were supplied and no tools were called.

The four offline HTML reports come from that probe. Open the files locally to expand the details.

| Release | Before | After |
| --- | --- | --- |
| 3.0.3 | [Archive report](3.0.3-archive.html) | [Runtime report](3.0.3-runtime.html) |
| 4.0.0-beta.14 | [Archive report](4.0.0-beta.14-archive.html) | [Runtime report](4.0.0-beta.14-runtime.html) |

The [recorded shell session](../../../scripts/azure/session.sh) repeated the checks on fresh extractions. Commands ran in xterm with short pauses for reading. Times in the recording and the probe differ because they are separate executions. The final comparison reads the probe's JSON.

Static results mention `darwin` because the manifest declares multiple platforms. We only launched the Linux x64 artifacts. Clients that restore execute permissions may behave differently.

## Reproduce

Use the manual [Azure MCP on Linux workflow](https://github.com/flaterth/mcp-compat/actions/workflows/azure-linux.yml) for the recording. To run the probe alone, use a disposable Ubuntu x64 machine with Node 24, npm, curl and Python 3.11 or later. Review the script first. It downloads and runs Microsoft's two pinned binaries. Start from the repository root with a fresh output directory and no credentials.

~~~sh
npm ci --ignore-scripts
python3 scripts/azure/check.py reports/azure
python3 scripts/azure/summary.py reports/azure/linux.json
~~~

The workflow passes when it reproduces the packaged launch failures and verifies the corrected copies. A different outcome requires review.
