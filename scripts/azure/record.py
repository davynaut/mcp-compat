"""Capture a real xterm on an isolated X11 display. No host desktop is recorded."""
import json
import os
import pty
import re
import subprocess
import sys
import time
from pathlib import Path

BG = '#10141a'
SIZE = '1920x1080'


def record(root, output, cli, versions):
    (root / 'mcp-compat').symlink_to(cli)
    env = {k: os.environ[k] for k in ('DISPLAY', 'XAUTHORITY', 'PATH') if k in os.environ}
    env.update(HOME=str(root), TMPDIR=str(root), LANG='C.UTF-8', CI='true',
               PATH=f"{root}:{env['PATH']}", DOTNET_CLI_TELEMETRY_OPTOUT='1',
               AZURE_MCP_COLLECT_TELEMETRY='false', AZURE_CORE_COLLECT_TELEMETRY='false')
    subprocess.run(['xsetroot', '-solid', BG], env=env, check=True)
    subprocess.run([
        'xterm', '-geometry', '108x30+84+34', '-fa', 'DejaVu Sans Mono', '-fs', '20',
        '-b', '10', '-bw', '0', '+sb', '-bg', BG, '-fg', '#e4e9ef',
        '-xrm', 'XTerm*color1: #ff8178', '-xrm', 'XTerm*color2: #69cf9c',
        '-xrm', 'XTerm*color4: #7eb1ff', '-xrm', 'XTerm*color8: #a2afc1',
        '-xrm', 'XTerm*color9: #ff8178', '-xrm', 'XTerm*color10: #69cf9c',
        '-xrm', 'XTerm*color12: #7eb1ff', '-xrm', 'XTerm*allowWindowOps: false',
        '-e', sys.executable, str(Path(__file__).resolve()), str(output), *versions,
    ], env=env, cwd=root, timeout=190, check=True)
    if not (output / 'capture.json').is_file():
        log = output / 'transcript.txt'
        if log.exists():
            print(log.read_text()[-1500:])
        raise RuntimeError('The terminal recording did not complete.')


def capture(output, versions):
    cols, rows = os.get_terminal_size()
    head = {'version': 2, 'width': cols, 'height': rows, 'title': 'Azure MCP · Linux x64'}
    lines = []
    screen = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'x11grab',
              '-draw_mouse', '0', '-video_size', SIZE, '-framerate', '24', '-i', os.environ['DISPLAY']]
    with (output / 'terminal.cast').open('w', encoding='utf-8') as cast:
        cast.write(json.dumps(head) + '\n')
        def read(fd):
            data = os.read(fd, 65536)
            if data:
                text = data.decode('utf-8', 'replace')
                lines.append(text)
                cast.write(json.dumps([round(time.monotonic() - start, 3), 'o', text]) + '\n')
            return data

        print('\033[?25l', end='', flush=True)
        start = time.monotonic()
        ff = subprocess.Popen(screen + [
            '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '3',
            '-crf', '13', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
            str(output / 'azure-linux.mp4')], stdin=subprocess.PIPE)
        try:
            script = Path(__file__).with_name('session.sh')
            status = pty.spawn(['bash', str(script), str(output), *versions], master_read=read)
        finally:
            ff.communicate(input=b'q\n', timeout=30)
            plain = re.sub(r'\x1b\[[0-9;?]*[A-Za-z]', '', ''.join(lines)).replace('\r', '')
            (output / 'transcript.txt').write_text(plain)
        results = json.loads((output / 'linux.json').read_text())
        if status or ff.returncode or plain.count('Permission denied') != len(versions):
            raise RuntimeError('Unexpected terminal or recorder result.')
        for item in results['tests']:
            if f"{item['runtime']['toolCount']} tools discovered" not in plain:
                raise RuntimeError('Tool list changed during the recording.')
        head['duration'] = round(time.monotonic() - start, 3)
        (output / 'capture.json').write_text(json.dumps(head, indent=2) + '\n')


if __name__ == '__main__':
    capture(Path(sys.argv[1]), sys.argv[2:])
