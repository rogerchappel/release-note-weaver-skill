import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('..', import.meta.url));

test('engine boundary check validates package engine and runs on supported Node', () => {
  const result = spawnSync(process.execPath, ['scripts/check-node-engine-boundary.js'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /rejects Node 25\+/);
});

test('package check command and CI invoke boundary verifier', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const workflow = await readFile(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  assert.equal(pkg.scripts['check:engine-boundary'], 'node scripts/check-node-engine-boundary.js');
  assert.match(workflow, /node scripts\/check-node-engine-boundary\.js/);
  assert.match(workflow, /node-version == 24/);
});
