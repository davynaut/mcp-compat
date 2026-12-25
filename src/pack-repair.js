// Publisher-only repair for ordinary, unsigned MCPB files before signing.
// Patch the Unix mode byte in the central directory. No payload is recompressed.
import { constants, createReadStream } from 'node:fs';
import { copyFile, mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPromise } from 'yauzl';
import { checkFiles, openBundle, Problem } from './bundle.js';
import { inspectLaunchers } from './binary.js';
import { createHash } from 'node:crypto';

const ensure = (ok, message) => { if (!ok) throw new Problem(message); };
async function digest(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function patchMode(file, path, mode) {
  const zip = await openPromise(file, { autoClose: false, strictFileNames: true });
  const unsupported = 'Expected an unsigned standard ZIP with Unix modes and no extras on the launcher.';
  let offset;
  try {
    ensure(!zip.comment, 'Signed or commented archive. Repair the installed folder with --fix or use an unsigned build before signing.');
    // Track positions from the ZIP central directory, never by scanning the payload.
    let cursor = zip.readEntryCursor;
    for await (const e of zip.eachEntry()) {
      if (e.fileName === path) {
        ensure(offset === undefined && (e.versionMadeBy >>> 8) === 3 &&
          (e.externalFileAttributes >>> 16) === mode && e.fileNameRaw.equals(Buffer.from(path)) &&
          e.extraFields.every(field => field.id === 0x5455), unsupported);
        offset = cursor;
      }
      cursor += 46 + e.fileNameLength + e.extraFieldLength + e.fileCommentLength;
    }
    ensure(Number.isSafeInteger(offset) && cursor === zip.fileSize - 22, unsupported);
  } finally { zip.close(); }
  const handle = await open(file, 'r+');
  try {
    const record = Buffer.alloc(46 + Buffer.byteLength(path));
    const { bytesRead } = await handle.read(record, 0, record.length, offset);
    ensure(bytesRead === record.length && record.readUInt32LE() === 0x02014b50 &&
      record.readUInt16LE(40) === mode && record.subarray(46).equals(Buffer.from(path)), unsupported);
    const { bytesWritten } = await handle.write(Buffer.from([record[40] | 0o100]), 0, 1, offset + 40);
    ensure(bytesWritten === 1, 'Unable to store owner execute permission.');
  } finally { await handle.close(); }
}

export async function fixArchive(bundle, files, binaries, options) {
  ensure(bundle.archive, 'Use --fix-archive with a packed, unsigned .mcpb file.');
  const candidate = files.permissions.values().next().value;
  const launchers = binaries.filter(b => b.binary?.path === candidate?.path && b.binary?.os !== 'win32');
  ensure(candidate && bundle.manifest.server.type === 'binary' && launchers.some(b => b.status === 'pass' &&
    b.binary.arch.some(cpu => cpu !== 'unknown')) && binaries.every(b => b.status !== 'fail') &&
    files.errors.every(e => files.permissions.get(e)?.path === candidate.path),
    'Expected one missing owner execute permission on a recognized Unix binary with no other errors.');
  const mode = bundle.entries.get(candidate.path);
  ensure((mode & 0o7122) === 0 && (mode & 0o400), 'Refusing unsafe launcher permissions.');
  const temp = await mkdtemp(join(tmpdir(), 'mcp-pack-'));
  const stage = join(temp, 'output.mcpb');
  let verified;
  try {
    await copyFile(options.path, stage, constants.COPYFILE_EXCL);
    await patchMode(stage, candidate.path, mode);
    verified = await openBundle(stage);
    const result = checkFiles(verified);
    const headers = await inspectLaunchers(verified, result.platforms, options);
    const sha256 = await digest(join(bundle.root, candidate.path));
    ensure(!result.errors.length && headers.every(h => h.status !== 'fail') &&
      verified.entries.get(candidate.path) === (mode | 0o100) &&
      await digest(join(verified.root, candidate.path)) === sha256,
      'Rechecking the new archive failed.');
    await copyFile(stage, options.fixArchive, constants.COPYFILE_EXCL);
    return { bundle: verified, change: { path: candidate.path, before: candidate.actual,
      after: candidate.suggested, sha256, copy: true, archive: true } };
  } catch (err) {
    await verified?.dispose();
    if (err instanceof Problem) throw err;
    throw new Problem('Could not create the repaired archive. Use a new file in a writable folder.');
  } finally { await rm(temp, { recursive: true, force: true, maxRetries: 3 }); }
}
