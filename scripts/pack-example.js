import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packExtension } from '@anthropic-ai/mcpb/cli';

// Reproduce modelcontextprotocol/mcpb#235 without changing the example's source.
const dir = await mkdtemp(join(tmpdir(), 'mcp-compat-pack-'));
try {
  const bundle = join(dir, 'bundle');
  await cp('examples/hello', bundle, { recursive: true });
  const path = join(bundle, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  const launcher = '${__dirname}/launch.sh';
  const windows = manifest.server.mcp_config;
  manifest.server = {
    type: 'binary',
    entry_point: 'launch.sh',
    mcp_config: { command: launcher, platform_overrides: { win32: windows } },
  };
  await writeFile(join(bundle, 'launch.sh'), '#!/bin/sh\nexec node server.cjs\n', { mode: 0o644 });
  async function pack(outputPath) {
    await writeFile(path, JSON.stringify(manifest, null, 2));
    assert.equal(await packExtension({ extensionPath: bundle, outputPath, silent: true }), true);
  }

  const broken = join(dir, 'broken.mcpb');
  await pack(broken);
  const result = spawnSync(process.execPath, ['dist/cli.cjs', 'check', broken], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stdout);
  for (const os of ['linux', 'darwin']) {
    assert.match(result.stdout, new RegExp(os + ' command: .*lacks the Unix owner execute bit'));
  }
  console.log('Expected failure for a direct launcher without the execute bit:');
  console.log(result.stdout);

  // Invoking a readable script via sh does not require the script itself to be executable.
  manifest.server.mcp_config.command = 'sh';
  manifest.server.mcp_config.args = [launcher];
  await pack('hello.mcpb');
  console.log('Packed hello.mcpb with a Unix interpreter and a Windows Node override.');
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 3 });
}
