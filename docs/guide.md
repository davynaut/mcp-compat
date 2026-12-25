# MCP Compat guide

[CLI](#try-the-cli) · [Compare releases](#compare-releases) · [HTTP](#streamable-http) · [GitHub Action](#github-action) · [Options](#checks-and-options) · [Limits](#limits) · [Development](#development)

## Try the CLI

Use Node.js 22 or newer and npm. The `mcp-bundle-checker` package installs the `mcp-compat` command.

~~~sh
npm install -g mcp-bundle-checker
mcp-compat check ./server.mcpb
~~~

For a one-time check, run `npx mcp-bundle-checker check ./server.mcpb`.

For an offline install, download [mcp-bundle-checker-0.3.0.tgz](https://github.com/flaterth/mcp-compat/releases/download/v0.3.0/mcp-bundle-checker-0.3.0.tgz) from GitHub Releases and run `npm install -g ./mcp-bundle-checker-0.3.0.tgz` from the download folder.

For a working offline example, clone the repository and run the committed CLI. No dependency installation is needed.

~~~sh
git clone https://github.com/flaterth/mcp-compat.git
cd mcp-compat
node dist/cli.cjs check examples/hello --run --require-tool hello
~~~

**Only use `--run` on a trusted bundle.** It starts a real process with your OS permissions. The server can read files, use the network or launch other programs. Use a disposable runner with no secrets. For unreviewed code, use the default static check. A pass does not certify safety.

### Inspect a result

~~~sh
mcp-compat check server.mcpb --interactive
mcp-compat check server.mcpb --json --report checks.html
mcp-compat check server.mcpb --run --require-tool search --json
~~~

Interactive mode prints a UTC timestamp as each check finishes. In a local terminal, enter `d` for the full diagnostics or `t` for all discovered tool names. Press Enter to exit. The inspector never waits for input in CI or with redirected streams. Set `NO_COLOR=1` for plain output. Use `--json` separately from `--interactive`.

The HTML report includes the host, check times, duration and expandable details. Open it in any browser, even offline. It contains no scripts or external resources. Create the parent directory first and use a new filename on each run. An existing file is never overwritten. Invalid output paths return exit code 2. When combined with `--json`, a write error includes the completed check in the `report` field.

Durations cover the check and cleanup. The interactive prompt and report writing happen afterwards. Check timestamps use UTC on the machine running the CLI.

## Compare releases

Use the same host, protocol and test configuration for both versions. Save a known working tool list, then compare a candidate against it.

~~~sh
mcp-compat check previous.mcpb --run --snapshot tools.json
mcp-compat check candidate.mcpb --run --baseline tools.json --report changes.html
~~~

Removed tools or fields, new required inputs, narrower types, restricted choices, tighter numeric or length bounds and newly closed objects can break clients. The comparison checks nested properties and array items. Optional additions pass. A removal is flagged even if the server still accepts arbitrary fields. Complex schema composition, references and patterns need manual review. This is a comparison of advertised inputs. No tool is invoked.

Only successful checks write a new snapshot. Snapshots include tool and property names, the negotiated protocol, selected constraints and hashes of enum values. Review them before sharing. Input defaults, descriptions and examples are omitted. A protocol change produces a warning because servers can expose different tools to different clients.

## Streamable HTTP

~~~sh
mcp-compat http http://127.0.0.1:3001/mcp --snapshot endpoint.json
mcp-compat http https://example.org/mcp --baseline endpoint.json
~~~

Replace the example URLs with endpoints you control or have permission to test. The HTTP command sends discovery requests immediately. It supports JSON and server-sent responses to POST, legacy session IDs and best-effort session cleanup. The client accepts HTTPS or plain HTTP on loopback, rejects credentials and query strings, and does not follow redirects. There is no authentication flow or older standalone SSE transport. The OS in the report is the client host.

## GitHub Action

This workflow checks a trusted archive committed at `dist/server.mcpb`. Change the path and tool name to match your project. For generated bundles, upload your release candidate once and download that artifact in each job, as shown in [our workflow](../.github/workflows/compatibility.yml).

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
      - uses: flaterth/mcp-compat@v0.3.0
        id: compat
        with:
          bundle: dist/server.mcpb
          run: 'true'
          require-tools: search
          badge: compatibility.svg
          timeout: '10000'
~~~

Each job writes a table of checks with UTC timestamps and expandable diagnostics and exposes `result` (`pass` or `fail`), `protocol` and `tool-count`. Skipped values are empty. Runtime results describe only that runner. A three-OS matrix supplies three independent results.

### Pull requests and badges

For pull requests, keep checks static for untrusted changes. Use `pull_request` with `contents: read`, checkout and the bundle step from the [README](../README.md). Warnings and failures appear as up to ten escaped GitHub annotations. GitHub shows file annotations inline when the relevant file is in the diff. Set `annotations: 'false'` to suppress them. The Action posts no comments and requires no write token.

Use `--badge status.svg` or the `badge` input to write a standalone SVG. It labels a static package check, an HTTP probe or the OS and CPU of a local run. A warning displays **review**, a failure **failed** and a clean check **passed**. The file reflects one run. Publish it with your release evidence and link it with `![MCP check](status.svg)`. Use separate filenames for each platform and replace stale copies when you retest. Our [workflow](../.github/workflows/compatibility.yml) saves a separate artifact per runner.

## Checks and options

| CLI | Action input | Behavior |
| --- | --- | --- |
| `check PATH` | `bundle` | Read a packed MCPB archive or a staged folder containing `manifest.json`. |
| `http URL` | `endpoint` | Probe a Streamable HTTP endpoint. Choose either a bundle or an endpoint. |
| `--arch CPU` | `arch` | Match a native binary against x64, arm64, ia32, arm or riscv64. |
| `--snapshot FILE.json` | `snapshot` | Save tool inputs after successful discovery. |
| `--baseline FILE.json` | `baseline` | Compare inputs with an existing snapshot. |
| `--badge FILE.svg` | `badge` | Save a badge for this check. Output files must be new. |
| — | `annotations` | Emit GitHub errors and warnings by default. |
| `--run` | `run` | Start the server on the current OS. Off by default. |
| `--require-tool NAME` | `require-tools` | Expect additional tools. Repeat the flag or use commas or newlines in the Action. |
| `--protocol MODE` | `protocol` | `auto`, `modern` or `legacy`. |
| `--timeout MS` | `timeout` | Shared runtime budget of 100–120000 ms. Defaults to 10000. |
| `--config FILE` | `config` | JSON object of test values keyed by the manifest’s `user_config` names. |
| `--interactive` | — | Stream results and inspect them in a terminal. |
| `--report FILE.html` | — | Create an offline HTML report, including on failed checks. |
| `--json` | — | Print a JSON report with checks, OS, architecture, protocol, tools and duration. |

Exit codes are `0` for success, `1` for failed checks and `2` for invalid arguments. Warnings and skipped checks are visible in the report.

### What the checks cover

- **Packaging.** Validate MCPB manifests 0.1–0.4 against the [official schemas](https://github.com/modelcontextprotocol/mcpb). Check entry points, literal bundled launch paths, host overrides, filename case and Unix executable bits for directly launched files. A script passed to an interpreter need not be executable.
- **Startup.** Expand `${__dirname}`, `${pathSeparator}`, `${/}`, `${HOME}` and `${user_config.key}`. Run the selected command directly, with no shell. Install the target runtime on the runner first.
- **Negotiation.** Auto mode tries [modern discovery](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning) first. If the server rejects discovery with a legacy error or stays silent, try [legacy initialization](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle). Force a protocol mode to test one path explicitly.
- **Discovery.** Read paginated `tools/list` responses. Check names, basic input schema shape, duplicates, manifest tool names and any extra requirements. Servers without a tools capability skip discovery unless a tool is required.

### Native launchers

Run `mcp-compat check server.mcpb --arch arm64` to check a release built for another CPU. The checker reads the first 64 KiB of bundled launchers and recognizes ELF, Windows PE and thin or universal Mach-O headers. Static checks compare these against declared platforms and the requested architecture. During `--run` the native CPU defaults to the runner's architecture. A different platform's binary mismatch becomes a warning so the local launcher can still be tested.

Scripts, emulation, system commands, managed runtimes, shared libraries and OS versions need separate testing. A matching header alone cannot prove a binary will run.

### Reading a failure

A Windows packer can lose the Unix executable bit on a launcher. This [reported portability problem](https://github.com/modelcontextprotocol/mcpb/issues/235) inspired a regression test.

~~~text
FAIL   files    linux   bin/server  0644 -> 0744  missing owner execute bit
~~~

The arrow shows the observed mode and a suggested change. The CLI leaves the bundle untouched. If a packer omitted mode metadata, the CLI reports the missing execute bit without guessing a mode. Platform names on static findings come from manifest declarations. Only the current host can run the server.

Inspect the **packed archive** even if the source tree works. For a direct binary, preserve its Unix file mode when building the ZIP. For a script, configure an interpreter and pass the script as an argument. Recheck the corrected archive on the target systems.

To reproduce this case, follow the development steps below. The [example packer](../scripts/pack-example.js) uses the official MCPB library to build a bundle with a non-executable launcher. It checks that the CLI flags the problem, then writes a corrected `hello.mcpb` that starts through `sh` on Unix and Node on Windows. The workflow tests this exact file on all three systems.

## Limits

The checker does not emulate a desktop client, install dependencies, verify signatures or exercise individual tools. Local runtime tests use a limited inherited environment and manifest variables. Server stderr is discarded. File paths, failed field names and tool names can appear in reports, so use synthetic test values.

Static checks unpack archives into a temporary directory and reject links, nonportable paths, duplicate names and malformed archives. Limits are 30,000 entries, 512 MiB expanded, a 1 MiB manifest and 100 tool pages. Point the CLI at a staged bundle directory.

## Development

~~~sh
npm ci --ignore-scripts
npm run build
npm test
node scripts/pack-example.js
node dist/cli.cjs check hello.mcpb --run
npm pack
~~~

The Action and the npm CLI share `dist/cli.cjs`. Commit the rebuilt file and `THIRD_PARTY.md` together after changing code or dependencies. See [contributing](../CONTRIBUTING.md) and [third-party licenses](../THIRD_PARTY.md).

MCP Compat is an independent community project. It is unaffiliated with Anthropic or the Model Context Protocol maintainers.
