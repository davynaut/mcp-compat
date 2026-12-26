import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { launchPaths } from './bundle.js';

const cpu = { 7: 'ia32', 12: 'arm', 0x1000007: 'x64', 0x100000c: 'arm64' };
const elf = { 3: 'ia32', 40: 'arm', 62: 'x64', 183: 'arm64' };
const pe = { 0x14c: 'ia32', 0x1c4: 'arm', 0x8664: 'x64', 0xaa64: 'arm64' };
export const architectures = ['x64', 'arm64', 'ia32', 'arm', 'riscv64'];

function riscvArch(buf) {
  if (buf[4] === 2) return 'riscv64';
  // ELF32 can also target RV64. Its e_flags field is at bytes 36–39.
  if (buf[4] !== 1 || buf.length < 40) return 'unknown';
  const flags = buf[5] === 1 ? buf.readUInt32LE(36) : buf.readUInt32BE(36);
  return (flags & 0x20) ? 'riscv64' : 'riscv32'; // EF_RISCV_RV64ILP32
}

export function identify(buf) {
  if (buf.length < 20) return;
  const magic = buf.readUInt32BE();
  if (magic === 0x7f454c46 && [1, 2].includes(buf[5])) {
    const id = buf[5] === 1 ? buf.readUInt16LE(18) : buf.readUInt16BE(18);
    const arch = id === 243 ? riscvArch(buf) : elf[id];
    return { format: 'ELF', os: 'linux', arch: [arch || 'unknown'] };
  }
  if (buf.readUInt16LE() === 0x5a4d && buf.length >= 64) {
    const offset = buf.readUInt32LE(60);
    if (offset + 6 <= buf.length && buf.readUInt32LE(offset) === 0x4550) {
      return { format: 'PE', os: 'win32', arch: [pe[buf.readUInt16LE(offset + 4)] || 'unknown'] };
    }
  }
  if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(magic)) {
    const id = magic >= 0xfeedface ? buf.readUInt32BE(4) : buf.readUInt32LE(4);
    return { format: 'Mach-O', os: 'darwin', arch: [cpu[id] || 'unknown'] };
  }
  if ([0xcafebabe, 0xcafebabf, 0xbebafeca, 0xbfbafeca].includes(magic)) {
    const read = magic >= 0xcafebabe ? i => buf.readUInt32BE(i) : i => buf.readUInt32LE(i);
    const stride = [0xcafebabf, 0xbfbafeca].includes(magic) ? 32 : 20;
    const count = read(4);
    if (!count || count > 64 || 8 + stride * count > buf.length) return;
    const arch = Array.from({ length: count }, (_, i) => cpu[read(8 + i * stride)] || 'unknown');
    if (arch.some(a => a !== 'unknown')) return { format: 'Mach-O', os: 'darwin', arch: [...new Set(arch)] };
  }
}

async function readHeader(path) {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(buffer);
    return identify(buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

// Check only direct launchers inside the indexed bundle, never a command from PATH.
export async function inspectLaunchers(bundle, platforms, options) {
  const headers = new Map();
  const findings = [];
  for (const platform of platforms) {
    const command = launchPaths(bundle.manifest.server, platform).command;
    const path = command.replace(/^\$\{__dirname\}[\\/]/, '').replaceAll('\\', '/').replace(/^\.\//, '');
    if (!bundle.entries.has(path)) continue;
    if (!headers.has(path)) headers.set(path, await readHeader(join(bundle.root, path)));
    const binary = headers.get(path);
    if (!binary) {
      if (bundle.manifest.server.type === 'binary' && options.arch)
        findings.push({ status: 'warn', message: `Cannot verify architecture of "${path}". Check its build target.` });
      continue;
    }
    const target = options.arch ?? (options.run && platform === process.platform ? process.arch : null);
    const info = `${platform} launcher "${path}" is ${binary.format} ${binary.arch.join('/')}`;
    const otherPlatform = platform !== process.platform;
    let status = 'pass', message = info;
    if (platform !== binary.os) {
      // A host probe can still verify its own launcher when another target is misdeclared.
      status = (options.run || options.fix) && otherPlatform ? 'warn' : 'fail';
      message += ` for ${binary.os}. The declared OS does not match.`;
    } else if (target && !binary.arch.includes(target)) {
      status = binary.arch.includes('unknown') || (options.run && otherPlatform) ? 'warn' : 'fail';
      message += `. Expected native ${target}.`;
    }
    findings.push({ status, message, binary: { path, platform, ...binary } });
  }
  return findings;
}
