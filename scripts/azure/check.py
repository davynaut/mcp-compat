"""Reproduce the Azure MCP launcher test. Runs pinned Microsoft code on a disposable Linux host."""
import argparse
import hashlib
import json
import os
import platform
import queue
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BUNDLE = "Azure.Mcp.Server-linux-x64.mcpb"
ARCHIVES = {
    "3.0.3": "06728273d7783660e1421c08fa0391205df92b515a225bf5733997cfb7778ca7",
    "4.0.0-beta.14": "f7d1856a71cbdd815675a7cd702852a8862347482691b79b7f52c139d4e2f747",
}
NODE = shutil.which("node")
CLI = ROOT / "dist/cli.cjs"
UNPACK = ROOT / "node_modules/@anthropic-ai/mcpb/dist/cli/cli.js"


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def launch(root, env):
    """Start the manifest's command directly, independently of MCP Compat."""
    server = json.loads((root / 'manifest.json').read_text())['server']
    config = server['mcp_config']
    expected = {"command": "${__dirname}/server/azmcp", "args": ["server", "start"]}
    if config not in (expected, {**expected, "env": {}}):
        raise ValueError("Unexpected launch configuration")
    cmd = [config['command'].replace('${__dirname}', str(root)), *config['args']]
    try:
        process = subprocess.Popen(cmd, cwd=root, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.DEVNULL, text=True, encoding='utf-8')
    except OSError as error:
        return {"launched": False, "errno": error.errno, "error": error.strerror}

    messages = queue.Queue()

    def read_responses():
        for line in process.stdout:
            messages.put(line)
        messages.put(None)

    threading.Thread(target=read_responses, daemon=True).start()

    def send(method, params, request_id=None):
        msg = {'jsonrpc': '2.0', 'method': method, 'params': params}
        if request_id is not None:
            msg['id'] = request_id
        process.stdin.write(json.dumps(msg) + '\n')
        process.stdin.flush()
        if request_id is None:
            return
        deadline = time.monotonic() + 40
        while True:
            line = messages.get(timeout=max(0, deadline - time.monotonic()))
            if line is None:
                raise ValueError('server closed stdout')
            data = json.loads(line)
            if data.get('id') == request_id and not data.get('method'):
                if 'error' in data:
                    raise ValueError(f"{method} returned {data['error']['code']}")
                return data['result']

    result = {"launched": True}
    try:
        init = send("initialize", {
            "protocolVersion": "2025-11-25", "capabilities": {},
            "clientInfo": {"name": "mcp-compat-field-test", "version": "1.0.0"},
        }, 1)
        result.update(protocol=init['protocolVersion'], server=init['serverInfo']['name'],
                      version=init['serverInfo']['version'])
        send("notifications/initialized", {})
        tools = send("tools/list", {}, 2)
        result['firstPageTools'] = len(tools['tools'])
        result['hasMore'] = bool(tools.get('nextCursor'))
    except (KeyError, OSError, ValueError, queue.Empty) as error:
        result['discoveryError'] = type(error).__name__
    finally:
        try:
            process.stdin.close()
            process.wait(timeout=2)
        except (OSError, subprocess.TimeoutExpired):
            process.kill()
            process.wait()
    return result


def check(path, env, run=False):
    cmd = [NODE, str(CLI), 'check', str(path), '--json']
    if run:
        cmd.extend(['--run', '--timeout', '45000'])
    proc = subprocess.run(cmd, env=env, text=True, stdout=subprocess.PIPE, timeout=75)
    data = json.loads(proc.stdout)
    return {'exit': proc.returncode, 'protocol': data['protocol'],
            'toolCount': len(data['tools']) if data['tools'] is not None else None,
            'findings': [c['message'] for c in data['checks'] if c['status'] == 'fail']}


def test(version, sha, tmp, env, emit):
    url = f'https://github.com/microsoft/mcp/releases/download/Azure.Mcp.Server-{version}/{BUNDLE}'
    archive = tmp / BUNDLE
    target = tmp / 'unpacked'
    emit('download', f'Azure MCP {version}    /    Linux x64')
    subprocess.run(['curl', '--proto', '=https', '--proto-redir', '=https', '-fsSL', '--retry', '2',
                    '--max-time', '90', url, '-o', archive], check=True, env=env)
    if digest(archive) != sha:
        raise ValueError('Release digest mismatch. Refusing to unpack.')
    with zipfile.ZipFile(archive) as bundle:
        mode = (bundle.getinfo('server/azmcp').external_attr >> 16) & 0o777
    emit('verified', f'SHA-256 verified    /    ZIP mode {mode:04o}', mode=mode)
    emit('static', 'mcp-compat check Azure.Mcp.Server-linux-x64.mcpb', command=True)
    detect = check(archive, env)
    for finding in detect['findings']:
        emit('finding', finding)
    subprocess.run([NODE, str(UNPACK), 'unpack', str(archive), str(target)], env=env,
                   check=True, stdout=subprocess.DEVNULL, timeout=60)
    binary = target / 'server/azmcp'
    before = stat.S_IMODE(binary.stat().st_mode)
    original_hash = digest(binary)
    emit('unpacked', f'MCPB unpack    /    {stat.filemode(binary.stat().st_mode)}    {before:04o}    server/azmcp',
         mode=before)
    emit('launch', './server/azmcp server start', command=True)
    original = launch(target, env)
    emit('before', f"Linux errno {original['errno']}    /    {original['error']}" if not original['launched']
         else 'Process started', result=original)

    emit('change', 'chmod u+x server/azmcp', command=True)
    binary.chmod(before | stat.S_IXUSR)
    after = stat.S_IMODE(binary.stat().st_mode)
    if digest(binary) != original_hash:
        raise ValueError('Binary content changed.')
    emit('mode', f'{stat.filemode(binary.stat().st_mode)}    {after:04o}    server/azmcp    /    Binary SHA-256 unchanged', mode=after)
    emit('retry', './server/azmcp server start', command=True)
    changed = launch(target, env)
    emit('after', f"initialize    /    MCP {changed.get('protocol', 'unconfirmed')}    /    "
         f"tools/list    {changed.get('firstPageTools', 'unconfirmed')} on first page", result=changed)
    emit('check', 'mcp-compat check unpacked --run --timeout 45000', command=True)
    runtime = check(target, env, True)
    emit('runtime', f"Exit {runtime['exit']}    /    MCP {runtime['protocol']}    /    "
         f"{runtime['toolCount']} tools discovered", result=runtime)
    return {'version': version, 'url': url, 'sha256': sha, 'zipMode': f'{mode:04o}',
            'static': detect, 'launcherSha256': original_hash, 'command': './server/azmcp server start',
            'original': {'mode': f'{before:04o}', **original},
            'ownerExecute': {'mode': f'{after:04o}', 'sameBinary': digest(binary) == original_hash, **changed},
            'runtime': runtime}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--record', action='store_true', help='Capture a live test panel on a dedicated X11 display')
    args = parser.parse_args()
    if sys.platform != 'linux' or platform.machine() != 'x86_64' or not NODE or not UNPACK.exists():
        sys.exit('Use an isolated Linux x64 runner with Node 24 and npm ci --ignore-scripts.')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    summary = {
        'utc': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'os': platform.freedesktop_os_release()['PRETTY_NAME'], 'kernel': platform.release(),
        'architecture': platform.machine(), 'node': subprocess.check_output([NODE, '-v'], text=True).strip(),
        'mcpCompat': json.loads((ROOT / 'package.json').read_text())['version'],
        'mcpb': json.loads((UNPACK.parents[2] / 'package.json').read_text())['version'],
        'commit': os.getenv('GITHUB_SHA'), 'runId': os.getenv('GITHUB_RUN_ID'), 'tests': [],
    }
    panel = None
    if args.record:
        from panel import Panel
        panel = Panel(output, summary, list(ARCHIVES))
    with (output / 'transcript.txt').open('w', encoding='utf-8') as log, \
         (output / 'terminal.cast').open('w', encoding='utf-8') as cast:
        cast.write(json.dumps({'version': 2, 'width': 112, 'height': 38,
                               'title': 'MCP Compat | Azure MCP on Linux'}) + '\n')
        def emit(stage, text, command=False, **data):
            line = ('$ ' if command else '  ') + text
            print(line, flush=True)
            log.write(line + '\n')
            cast.write(json.dumps([round(time.monotonic() - started, 3), 'o', line + '\r\n']) + '\n')
            if panel:
                panel.event(stage, text, command, data)

        try:
            emit('host', f"{summary['os']}    /    {summary['architecture']}    /    MCPB {summary['mcpb']}")
            for version, sha in ARCHIVES.items():
                with tempfile.TemporaryDirectory() as folder:
                    tmp = Path(folder)
                    env = {'PATH': os.environ['PATH'], 'HOME': folder, 'TMPDIR': folder,
                           'LANG': 'C.UTF-8', 'DOTNET_CLI_TELEMETRY_OPTOUT': '1',
                           'AZURE_MCP_COLLECT_TELEMETRY': 'false', 'AZURE_CORE_COLLECT_TELEMETRY': 'false'}
                    summary['tests'].append(test(version, sha, tmp, env, emit))
                    (output / 'linux.json').write_text(json.dumps(summary, indent=2) + '\n')
            emit('done', 'Both tests finished. No Azure tools were invoked.')
        finally:
            if panel:
                panel.close()
    for item in summary['tests']:
        if (item['original'].get('errno') != 13 or item['static']['exit'] != 1 or
                item['runtime']['exit'] != 0 or not item['ownerExecute']['sameBinary'] or
                not item['ownerExecute'].get('firstPageTools') or not item['runtime']['toolCount']):
            sys.exit('The results differ from the reference run. Review linux.json.')


if __name__ == '__main__':
    main()
