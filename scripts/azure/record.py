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
    demo = (output / 'verified.json').exists()
    (root / 'mcp-compat').symlink_to(cli)
    env = {k: os.environ[k] for k in ('DISPLAY', 'XAUTHORITY', 'PATH') if k in os.environ}
    env.update(HOME=str(root), TMPDIR=str(root), LANG='C.UTF-8', CI='true',
               PATH=f"{root}:{env['PATH']}", DOTNET_CLI_TELEMETRY_OPTOUT='1',
               AZURE_MCP_COLLECT_TELEMETRY='false', AZURE_CORE_COLLECT_TELEMETRY='false')
    subprocess.run([
        'xterm', '-geometry', '112x30+54+50' if demo else '108x30+84+34', '-fa', 'DejaVu Sans Mono', '-fs', '20',
        '-b', '10', '-bw', '0', '+sb', '-bg', BG, '-fg', '#e4e9ef',
        '-xrm', 'XTerm*color1: #ff8178', '-xrm', 'XTerm*color2: #69cf9c',
        '-xrm', 'XTerm*color4: #7eb1ff', '-xrm', 'XTerm*color8: #a2afc1',
        '-xrm', 'XTerm*color3: #f3be69', '-xrm', 'XTerm*color6: #77d6ed',
        '-xrm', 'XTerm*color11: #f3be69', '-xrm', 'XTerm*color14: #77d6ed',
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
    # Keep xterm connected while setting the root background, so Xvfb cannot reset it.
    subprocess.run(['xsetroot', '-solid', BG], check=True)
    cols, rows = os.get_terminal_size()
    head = {'version': 2, 'width': cols, 'height': rows, 'title': 'Azure MCP · Linux x64'}
    demo = (output / 'verified.json').exists()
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
            script = Path(__file__).with_name('demo.sh' if demo else 'session.sh')
            status = pty.spawn(['bash', str(script), str(output), *versions], master_read=read)
        finally:
            ff.communicate(input=b'q\n', timeout=30)
            plain = re.sub(r'\x1b\[[0-9;?]*[A-Za-z]', '', ''.join(lines)).replace('\r', '')
            (output / 'transcript.txt').write_text(plain)
        if status or ff.returncode:
            raise RuntimeError(f'Unexpected shell or recorder status: {status}, {ff.returncode}')
        results = json.loads((output / ('verified.json' if demo else 'linux.json')).read_text())
        # Only count actual shell errors. The final comparison repeats those errors.
        for item in results['tests']:
            if demo:
                if item['host'] != 'linux-x64':
                    continue
                section = plain.split('Azure MCP Server  ' + item['version'] + ' ', 1)[1].split('Azure MCP Server  ', 1)[0]
                if (section.count('./bundle/server/azmcp: Permission denied') != 1 or
                        'bundle/server/azmcp: OK' not in section or
                        '0644 -> 0744 · verified unchanged SHA-256' not in section or
                        f"{item['toolsDiscovered']} tools discovered" not in section or
                        'PASS   call' not in section or '1 passed · 0 failed' not in section):
                    raise RuntimeError('Recording disagrees with the native repair and tool tests.')
                continue
            section = plain.split('Azure MCP Server  ' + item['version'] + ' ', 1)[1].split('Azure MCP Server  ', 1)[0]
            if (section.count('./bundle/server/azmcp: Permission denied') != 1 or
                    'bundle/server/azmcp: OK' not in section or
                    f"{item['runtime']['toolCount']} tools discovered" not in section):
                raise RuntimeError('Terminal evidence differs from the independent probe.')
        head['duration'] = round(time.monotonic() - start, 3)
        (output / 'capture.json').write_text(json.dumps(head, indent=2) + '\n')


if __name__ == '__main__':
    capture(Path(sys.argv[1]), sys.argv[2:])
