# Contributing

For a portability bug, include your OS and architecture, the MCP Compat version, the failed check and a minimal example that can be shared publicly. Remove tokens, personal paths and real user configuration. Report which platforms you tested and whether the problem appears in the packed archive or the staging directory.

For a fix, add an offline regression case under `test/`. Include a passing example so the check also guards against false positives. Run `npm ci --ignore-scripts`, `npm run build` and `npm test`. The workflow builds one archive on Windows, then runs it on all three operating systems.

Use only trusted, self-contained fixtures for execution tests. Never add secrets to a fixture. Report sensitive problems privately through GitHub’s **Report a vulnerability** option when available.
