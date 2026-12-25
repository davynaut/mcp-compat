# MCP Compat guide

[CLI](#try-the-cli) · [GitHub Action](#github-action) · [Options](#checks-and-options) · [Limits](#limits) · [Development](#development)

## Try the CLI

Use Node.js 22 or newer and npm. The `mcp-bundle-checker` package installs the `mcp-compat` command.

~~~sh
npm install -g mcp-bundle-checker
mcp-compat check ./server.mcpb
~~~

For a one-time check, run `npx mcp-bundle-checker check ./server.mcpb`.

For an offline install, download [mcp-compat-0.2.0.tgz](https://github.com/flaterth/mcp-compat/releases/download/v0.2.0/mcp-compat-0.2.0.tgz) from GitHub Releases and run `npm install -g ./mcp-compat-0.2.0.tgz` from the download folder.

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
      - uses: flaterth/mcp-compat@v0.2.0
        id: compat
        with:
          bundle: dist/server.mcpb
          run: 'true'
          require-tools: search
          timeout: '10000'
~~~

Each job writes a table of checks with UTC timestamps and expandable diagnostics and exposes `result` (`pass` or `fail`), `protocol` and `tool-count`. Skipped values are empty. Runtime results describe only that runner. A three-OS matrix supplies three independent results.

## Checks and options

| CLI | Action input | Behavior |
| --- | --- | --- |
| `check PATH` | `bundle` | Read a packed MCPB archive or a staged folder containing `manifest.json`. |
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

### Reading a failure

A Windows packer can lose the Unix executable bit on a launcher. This [reported portability problem](https://github.com/modelcontextprotocol/mcpb/issues/235) inspired a regression test.

~~~text
FAIL   files    linux   bin/server  0644 -> 0744  missing owner execute bit
~~~

The arrow shows the observed mode and a suggested change. The CLI leaves the bundle untouched. If a packer omitted mode metadata, the CLI reports the missing execute bit without guessing a mode. Platform names on static findings come from manifest declarations. Only the current host can run the server.

Inspect the **packed archive** even if the source tree works. For a direct binary, preserve its Unix file mode when building the ZIP. For a script, configure an interpreter and pass the script as an argument. Recheck the corrected archive on the target systems.

To reproduce this case, follow the development steps below. The [example packer](../scripts/pack-example.js) uses the official MCPB library to build a bundle with a non-executable launcher. It checks that the CLI flags the problem, then writes a corrected `hello.mcpb` that starts through `sh` on Unix and Node on Windows. The workflow tests this exact file on all three systems.

## Limits

This release checks local stdio bundles. It does not emulate a particular desktop client, install dependencies, verify signatures, test HTTP transports or exercise individual tools. Runtime tests use a limited inherited environment and manifest variables. Server stderr is discarded. File paths, failed field names and tool names can appear in reports, so use synthetic test values.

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
