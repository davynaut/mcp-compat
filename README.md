# MCP Compat

[![Compatibility](https://github.com/flaterth/mcp-compat/actions/workflows/compatibility.yml/badge.svg)](https://github.com/flaterth/mcp-compat/actions/workflows/compatibility.yml) · [CLI download](https://github.com/flaterth/mcp-compat/releases/latest) · [MIT](LICENSE)

**Will the MCP bundle you built on Windows start on your users’ machines?**

MCP Compat checks the files in an MCP bundle, then optionally starts its stdio server and verifies the tools it advertises. Run it locally or test the same release archive across Windows, Linux and macOS using GitHub Actions. It never invokes a tool.

## A real failure caught before launch

MCP Compat flagged a missing execute bit in Microsoft’s **Azure MCP 3.0.3** and **4.0.0-beta.14** Linux x64 bundles. On two clean Ubuntu runners, the official MCPB unpacker preserved mode `0644`. Launching either server directly returned `Permission denied`.

Giving the owner permission to run the launcher (`chmod u+x`, mode `0744`) let both servers start. The binary hashes stayed identical. The stable release listed **69 tools** and the beta listed **74**. No tools were called.

[![Azure MCP on Ubuntu. Both launchers failed as shipped and started after chmod u+x.](docs/field-tests/2026-12-25/azure-results.png)](https://github.com/flaterth/mcp-compat/raw/refs/heads/main/docs/field-tests/2026-12-25/azure-linux.mp4)

**[Download the 55-second demo](https://github.com/flaterth/mcp-compat/raw/refs/heads/main/docs/field-tests/2026-12-25/azure-linux.mp4)** · [Transcript](docs/field-tests/2026-12-25/transcript.txt) · [Ubuntu run](https://github.com/flaterth/mcp-compat/actions/runs/51799523778) · [All findings and raw data](docs/field-tests/2026-12-25/)

The [Windows survey](docs/field-tests/2026-12-25/#original-windows-survey) checked 19 publisher archives from 16 projects. Five raised findings, including a Kubernetes manifest error and two warnings that need context. All seven additional npm servers passed automatic discovery. Playwright and Chrome DevTools needed the fallback to legacy initialization.

## Try the CLI

With Node.js 22 or newer and npm, install the self-contained package from [GitHub Releases](https://github.com/flaterth/mcp-compat/releases/tag/v0.1.0).

~~~sh
npm install --global https://github.com/flaterth/mcp-compat/releases/download/v0.1.0/mcp-compat-0.1.0.tgz
mcp-compat check ./server.mcpb
mcp-compat check ./server.mcpb --run --require-tool search --json
~~~

For a working offline example, clone the repository and run the committed CLI. No dependency installation is needed.

~~~sh
git clone https://github.com/flaterth/mcp-compat.git
cd mcp-compat
node dist/cli.cjs check examples/hello --run --require-tool hello
~~~

**Only use `--run` on a trusted bundle.** It starts a real process with your OS permissions. The server can read files, use the network or launch other programs. Use a disposable runner with no secrets. For unreviewed code, use the default static check. A pass does not certify safety.

## GitHub Action

This workflow checks a trusted archive committed at `dist/server.mcpb`. Change the path and tool name to match your project. For generated bundles, upload your release candidate once and download that artifact in each job, as shown in [our workflow](.github/workflows/compatibility.yml).

~~~yaml
name: Check MCP bundle
on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  compat:
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, windows-latest, macos-latest]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: flaterth/mcp-compat@v0.1.0
        id: compat
        with:
          bundle: dist/server.mcpb
          run: 'true'
          require-tools: search
          timeout: '10000'
~~~

Each job writes a summary and exposes `result` (`pass` or `fail`), `protocol` and `tool-count`. Skipped values are empty. Runtime results describe only that runner. A three-OS matrix supplies three independent results.

## Checks and options

| CLI | Action input | Behavior |
| --- | --- | --- |
| `check PATH` | `bundle` | Read a packed MCPB archive or a staged folder containing `manifest.json`. |
| `--run` | `run` | Start the server on the current OS. Off by default. |
| `--require-tool NAME` | `require-tools` | Expect additional tools. Repeat the flag or use commas or newlines in the Action. |
| `--protocol MODE` | `protocol` | `auto`, `modern` or `legacy`. |
| `--timeout MS` | `timeout` | Shared runtime budget of 100–120000 ms. Defaults to 10000. |
| `--config FILE` | `config` | JSON object of test values keyed by the manifest’s `user_config` names. |
| `--json` | — | Print a JSON report with checks, OS, architecture, protocol, tools and duration. |

Exit codes are `0` for success, `1` for failed checks and `2` for invalid arguments. Warnings and skipped checks are visible in the report.

### What the checks cover

- **Packaging.** Validate MCPB manifests 0.1–0.4 against the [official schemas](https://github.com/modelcontextprotocol/mcpb). Check entry points, literal bundled launch paths, host overrides, filename case and Unix executable bits for directly launched files. A script passed to an interpreter need not be executable.
- **Startup.** Expand `${__dirname}`, `${pathSeparator}`, `${/}`, `${HOME}` and `${user_config.key}`. Run the selected command directly, with no shell. Install the target runtime on the runner first.
- **Negotiation.** Auto mode tries [modern discovery](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning) first. If the server rejects discovery with a legacy error or stays silent, try [legacy initialization](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle). Force a protocol mode to test one path explicitly.
- **Discovery.** Read paginated `tools/list` responses. Check names, basic input schema shape, duplicates, manifest tool names and any extra requirements. Servers without a tools capability skip discovery unless a tool is required.

### Reading a failure

A Windows packer can lose the Unix executable bit on a launcher. This [reported portability problem](https://github.com/modelcontextprotocol/mcpb/issues/235) inspired a regression test.

~~~text
  FAIL  files     linux command: "bin/server" lacks the Unix owner execute bit. Pack with executable permissions.
~~~

Inspect the **packed archive** even if the source tree works. For a direct binary, preserve its Unix file mode when building the ZIP. For a script, configure an interpreter and pass the script as an argument. Recheck the corrected archive on the target systems.

To reproduce this case, follow the development steps below. The [example packer](scripts/pack-example.js) uses the official MCPB library to build a bundle with a non-executable launcher. It checks that the CLI flags the problem, then writes a corrected `hello.mcpb` that starts through `sh` on Unix and Node on Windows. The workflow tests this exact file on all three systems.

## Limits

This release checks local stdio bundles. It does not emulate a particular desktop client, install dependencies, verify signatures, test HTTP transports or exercise individual tools. Runtime tests use a limited inherited environment and manifest variables. Server stderr is discarded. File paths, failed field names and tool names can appear in reports, so use synthetic test values.

Static checks unpack archives into a temporary directory and reject links, nonportable paths, duplicate names and malformed archives. Limits are 30,000 entries, 512 MiB expanded, a 1 MiB manifest and 100 tool pages. Point the CLI at a staged bundle directory, not an entire development workspace.

## Development

~~~sh
npm ci --ignore-scripts
npm run build
npm test
node scripts/pack-example.js
node dist/cli.cjs check hello.mcpb --run
npm pack
~~~

The Action and the npm CLI share `dist/cli.cjs`. Commit the rebuilt file and `THIRD_PARTY.md` together after changing code or dependencies. See [contributing](CONTRIBUTING.md) and [third-party licenses](THIRD_PARTY.md).

MCP Compat is an independent community project. It is unaffiliated with Anthropic or the Model Context Protocol maintainers.
