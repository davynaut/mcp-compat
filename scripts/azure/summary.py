"""Print a compact comparison from a completed check.py report."""
import json
import sys
from pathlib import Path

data = json.loads(Path(sys.argv[1]).read_text())
print(f"{'Version':<19}{'Original':<25}{'After chmod u+x':<23}{'Tools':>6}")
print('─' * 73)
for test in data['tests']:
    before = test['original']
    after = test['ownerExecute']
    initial = before['mode'] + '  ' + before.get('error', 'Started')
    fixed = after['mode'] + '  ' + ('Started' if after['launched'] else after['error'])
    print(f"{test['version']:<19}{initial:<25}{fixed:<23}{str(test['runtime']['toolCount']):>6}")
print('─' * 73)
if all(t['ownerExecute']['sameBinary'] for t in data['tests']):
    print('\nBinary SHA-256 unchanged after chmod. No tools invoked.')
print(f"\nMCP Compat {data['mcpCompat']}   ·   MCPB {data['mcpb']}   ·   {data['utc'][:10]} UTC")
if data.get('runId'):
    print(f"github.com/flaterth/mcp-compat/actions/runs/{data['runId']}")
