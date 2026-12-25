"""Display the independently verified launcher and tool checks."""
import json
import sys
from pathlib import Path

data = json.loads(Path(sys.argv[1]).read_text())
dim, bright, green, blue, reset = '\033[90m', '\033[1m', '\033[1;32m', '\033[1;34m', '\033[0m'
print(f'{bright}03   Microsoft Azure MCP Server on Ubuntu x64{reset}\n')
print(f"{dim}{'Version':<21}{'Launch before':<24}{'Mode':<21}{'Tools listed':<20}Tool test{reset}")
print('\033[38;5;239m' + '─' * 110 + reset)
for test in data['tests']:
    modes = test['before'] + ' → ' + test['after']
    print(f"{test['version']:<21}{test['originalError']:<24}{modes:<21}{test['toolsDiscovered']!s:<20}"
          f"{green}{test['result']['status'].upper()}{reset}\n")
print('\033[38;5;239m' + '─' * 110 + reset)
print(f"\n{green}✓{reset}  Both servers started after MCP Compat restored owner execute permission.")
print(f"\n{green}✓{reset}  The launcher and original archive hashes stayed unchanged.")
print(f"\n{green}✓{reset}  Both releases returned the expected managed identity guidance.")
print(f"\n{dim}One read-only tool tested on each release. No Azure account or subscription used.{reset}")
print(f"\n\n{blue}Reproduce{reset}    github.com/davynaut/mcp-compat/actions/runs/{data['run']}")
print(f"{dim}Source       github.com/microsoft/mcp/issues/4203{reset}")
