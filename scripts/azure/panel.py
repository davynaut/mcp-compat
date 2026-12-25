"""Live Ubuntu test display. FFmpeg captures this dedicated X11 screen while checks run."""
import os
import subprocess
import time
import tkinter as tk
from tkinter import font

INK = '#0a101b'
CARD = '#111d2c'
RULE = '#29394f'
WHITE = '#f1f6ff'
MUTED = '#a1b3c9'
MINT = '#58e4bd'
BLUE = '#91bbff'
CORAL = '#ff9388'
GOLD = '#ffcf80'


class Panel:
    def __init__(self, output, summary, versions):
        self.output, self.summary = output, summary
        self.rows = [{'id': version} for version in versions]
        self.index, self.lines, self.fonts = -1, [], {}
        self.window = tk.Tk()
        self.window.overrideredirect(True)
        self.window.geometry('1920x1080+0+0')
        self.canvas = tk.Canvas(self.window, width=1920, height=1080,
                                highlightthickness=0, bg=INK, cursor='none')
        self.canvas.pack()
        self.render('host')
        self.screen = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
                       '-f', 'x11grab', '-draw_mouse', '0', '-video_size', '1920x1080',
                       '-framerate', '24', '-i', os.environ['DISPLAY']]
        self.capture = subprocess.Popen(self.screen + [
            '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '3',
            '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
            str(output / 'azure-linux.mp4')], stdin=subprocess.PIPE)

    def text(self, x, y, text, size=28, color=WHITE, bold=False, mono=False, right=False):
        key = ('DejaVu Sans Mono' if mono else 'Lato', size, 'bold' if bold else 'normal')
        if key not in self.fonts:
            self.fonts[key] = font.Font(family=key[0], size=-size, weight=key[2])
        self.canvas.create_text(x, y, text=text, font=self.fonts[key], anchor='e' if right else 'w', fill=color)

    def box(self, x, y, w, h, fill, radius=18, border=''):
        r = radius
        points = [x+r,y, x+w-r,y, x+w,y, x+w,y+r, x+w,y+h-r, x+w,y+h,
                  x+w-r,y+h, x+r,y+h, x,y+h, x,y+h-r, x,y+r, x,y]
        self.canvas.create_polygon(points, smooth=True, splinesteps=24, fill=fill, outline=border, width=2)

    def mark(self, x, y, passed):
        color = MINT if passed else CORAL
        self.canvas.create_oval(x-16,y-16,x+16,y+16,fill='#163f3c' if passed else '#472930', outline='')
        if passed:
            self.canvas.create_line(x-7,y,x-2,y+5,x+8,y-6,fill=color,width=3,capstyle=tk.ROUND)
        else:
            for j in (-1, 1):
                self.canvas.create_line(x-6,y+j*6,x+6,y-j*6,fill=color,width=3,capstyle=tk.ROUND)

    def render(self, stage):
        c, t = self.canvas, self.text
        c.delete('all')
        c.create_rectangle(0,0,1920,1080,fill=INK,outline='')
        self.box(82,42,54,54,MINT,14)
        c.create_line(94,58,106,69,94,80,fill=INK,width=5,capstyle=tk.ROUND)
        c.create_line(111,80,123,80,fill=INK,width=5,capstyle=tk.ROUND)
        t(153,68,'MCP Compat',36,WHITE,True)
        t(397,70,'v'+self.summary['mcpCompat'],24,MUTED,mono=True)
        t(1565,69,self.summary['os']+'   /   '+self.summary['architecture'],25,MUTED,mono=True,right=True)
        done = stage == 'done'
        self.box(1602,43,235,52,'#143530' if done else '#14283f',26)
        c.create_oval(1628,63,1640,75,fill=MINT if done else BLUE,outline='')
        t(1656,68,'COMPLETE' if done else 'LIVE TEST',23,MINT if done else BLUE,True,True)
        t(80,173,'Azure MCP on Linux',72,WHITE,True)
        passed = all(r.get('original',{}).get('errno') == 13 and r.get('changed',{}).get('launched')
                     and r.get('runtime',{}).get('exit') == 0 for r in self.rows)
        words = {
            'host':'Can the launcher start when its archive is unpacked on Ubuntu?',
            'download':'Download the original Linux x64 bundle from Microsoft’s GitHub release.',
            'verified':'The download matches the pinned SHA-256. Inspect the archived file permissions.',
            'static':'Check the archive before running the server.',
            'finding':'MCP Compat flagged a missing execute bit. Test the launch command independently.',
            'unpacked':'The official MCPB unpacker preserved the file mode. Now try the launcher.',
            'launch':'Run the exact command declared in the bundle manifest.',
            'before':'The launch attempt finished. Compare it with a single permission change.',
            'change':'Give the file owner permission to execute the launcher.',
            'mode':'Only the file mode changed. The launcher’s SHA-256 stayed the same.',
            'retry':'Retry the same command on the same machine.',
            'after':'Check the negotiated protocol and list the tools without calling them.',
            'check':'Run MCP Compat against the unpacked copy to verify tool discovery.',
            'runtime':'Compare the direct launch with MCP Compat’s independent runtime check.',
            'done':'Both servers started after one permission change. The binaries stayed identical.'
                   if passed else 'The two launch tests are complete. See the results below.',
        }
        if stage == 'before' and self.rows[self.index]['original'].get('errno') == 13:
            words[stage] = 'Linux blocked the launch before the server could initialize.'
        t(84,251,words[stage],33,MUTED)
        self.box(82,308,1756,256,CARD,24,RULE)
        for x, name in [(130,'AZURE MCP'),(515,'FILE MODE'),(860,'AS SHIPPED'),(1330,'AFTER  u+x'),(1654,'TOOLS')]:
            t(x,350,name,23,MUTED,True,True)
        for i,row in enumerate(self.rows):
            y = 427 + i*88
            c.create_line(114,y-44,1806,y-44,fill=RULE,width=1)
            if self.index == i and not done:
                self.box(83,y-26,5,52,BLUE,2)
            t(130,y,row['id'],32,WHITE,True,True)
            if 'mode' in row:
                t(515,y,f"{row['mode']:04o}",32,WHITE,True,True)
                if 'new_mode' in row:
                    c.create_line(615,y,660,y,fill=MUTED,width=2,arrow=tk.LAST,arrowshape=(10,12,5))
                    t(685,y,f"{row['new_mode']:04o}",32,MINT,True,True)
            else:
                t(515,y,'—',28,MUTED)
            for x,kind in [(860,'original'),(1330,'changed')]:
                if kind in row:
                    ok = row[kind]['launched']
                    self.mark(x+15,y,ok)
                    t(x+46,y,'Started' if ok else row[kind].get('error','Failed'),30,MINT if ok else CORAL,True)
                else:
                    t(x,y,'—',28,MUTED)
            n = row.get('runtime',{}).get('toolCount')
            t(1654,y,str(n) if n is not None else '—',32,MINT if n is not None else MUTED,True,True)
        self.box(82,595,1756,390,'#080e17',24,RULE)
        t(125,639,'TERMINAL',22,BLUE,True,True)
        title = 'Azure MCP '+self.rows[self.index]['id'] if self.index >= 0 else 'Preparing test'
        t(1793,639,title,23,MUTED,mono=True,right=True)
        c.create_line(115,678,1805,678,fill=RULE)
        for idx,(prefix,body,color) in enumerate(self.lines[-7:]):
            y = 712 + idx*39
            t(125,y,prefix,26,MINT,True,True)
            t(161,y,body,26,color,mono=True)
        t(85,1031,'github.com/flaterth/mcp-compat',24,MUTED,mono=True)
        t(1834,1031,'MCPB '+self.summary['mcpb']+'   /   Node '+self.summary['node']+'   /   No tool calls',23,MUTED,mono=True,right=True)
        self.window.update()

    def event(self, stage, text, command, data):
        if stage == 'download':
            self.index += 1
            self.lines.clear()
        if self.index >= 0:
            row = self.rows[self.index]
            if stage in ('verified','unpacked','mode'):
                row['new_mode' if stage == 'mode' else 'mode'] = data['mode']
            if stage in ('before','after','runtime'):
                row[{'before':'original','after':'changed','runtime':'runtime'}[stage]] = data['result']
        if stage == 'finding' and not text.startswith('linux '):
            return
        color = WHITE if command else MUTED
        if stage == 'finding':
            color = GOLD
        if stage == 'before':
            color = MINT if data['result']['launched'] else CORAL
        if stage in ('mode','after','runtime'):
            color = MINT
        if stage != 'done':
            self.lines.append(('$' if command else '', text, color))
        self.render(stage)
        if (stage == 'before' and self.index == 0) or stage == 'done':
            filename = 'azure-results.png' if stage == 'done' else 'azure-failure.png'
            subprocess.run(self.screen + ['-frames:v','1','-threads','1',str(self.output / filename)], check=True)
        # Hold actual states for reading; no simulated output or performance timings.
        dwell = {'host':2.5, 'download':0.3, 'verified':1, 'static':0.5, 'finding':1.5,
                 'unpacked':1.1, 'launch':0.7, 'before':3.0, 'change':1.8, 'mode':1.2,
                 'retry':0.5, 'after':1.2, 'check':0.6, 'runtime':2.1, 'done':5}
        time.sleep(dwell[stage])

    def close(self):
        self.capture.communicate(input=b'q\n', timeout=30)
        self.window.destroy()
        if self.capture.returncode:
            raise RuntimeError('Screen recording failed')
