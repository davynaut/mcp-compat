"""Prepare fresh Microsoft binaries for the recorded --fix and tool call."""
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
from pathlib import Path

from check import ARCHIVES, BUNDLE, CLI, NODE, ROOT, UNPACK, digest
from record import record


def main():
    evidence, output = (Path(p).resolve() for p in sys.argv[1:])
    output.mkdir(parents=True)
    summary = {
        'run': os.environ['GITHUB_RUN_ID'],
        'commit': os.environ['GITHUB_SHA'],
        'version': json.loads((ROOT / 'package.json').read_text())['version'],
        'tests': [],
    }
    tests = summary['tests']
    for version in ARCHIVES:
        test = json.loads((evidence / (version + '.json')).read_text())
        if not (test['host'] == 'linux-x64' and test['version'] == version and
                test['originalError'] == 'EACCES' and test['before'] == '0644' and test['after'] == '0744' and
                test['originalArchiveUnchanged'] and test['extractedCopyVerified'] and test['repeatIsNoOp'] and
                test['toolsDiscovered'] > 0 and test['calls'] == 1 and test['result']['status'] == 'pass' and
                test['result']['tool'] == 'get_azure_bestpractices'):
            raise ValueError('Native verification is incomplete')
        tests.append(test)
    (output / 'verified.json').write_text(json.dumps(summary, indent=2) + '\n')
    suite = ROOT / 'examples/azure.tests.json'
    shutil.copyfile(suite, output / 'azure.tests.json')
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        for version, expected in ARCHIVES.items():
            folder = root / version
            folder.mkdir()
            url = f'https://github.com/microsoft/mcp/releases/download/Azure.Mcp.Server-{version}/{BUNDLE}'
            env = dict(PATH=os.environ['PATH'], HOME=str(folder), TMPDIR=str(folder), LANG='C.UTF-8')
            subprocess.run(['curl', '--proto', '=https', '--proto-redir', '=https', '-fsSL', '--retry', '2',
                            '--max-time', '90', url, '-o', BUNDLE], cwd=folder, env=env, check=True)
            if digest(folder / BUNDLE) != expected:
                raise ValueError('Unexpected Microsoft release digest')
            subprocess.run([NODE, str(UNPACK), 'unpack', BUNDLE, 'bundle'], cwd=folder, env=env,
                           check=True, stdout=subprocess.DEVNULL, timeout=60)
            launcher = folder / 'bundle/server/azmcp'
            fingerprint = digest(launcher)
            native = next(t for t in tests if t['version'] == version)
            if (stat.S_IMODE(launcher.stat().st_mode) != 0o644 or fingerprint != native['launcherSha256'] or
                    native['archiveSha256'] != expected):
                raise ValueError('Unexpected launcher mode or hash')
            (folder / 'launcher.sha256').write_text(fingerprint + '  bundle/server/azmcp\n')
            shutil.copyfile(suite, folder / 'azure.tests.json')
        record(root, output, CLI, list(ARCHIVES))
        for version, expected in ARCHIVES.items():
            if digest(root / version / BUNDLE) != expected:
                raise ValueError('Original bundle changed during capture')


if __name__ == '__main__':
    main()
