import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('packed package installs cleanly and exposes its CLI bin', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'release-note-weaver-install-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const packageDir = path.join(temp, 'package');
  const consumerDir = path.join(temp, 'consumer');
  fs.mkdirSync(packageDir);
  fs.mkdirSync(consumerDir);

  const pack = spawnSync('npm', ['pack', '--json', '--pack-destination', packageDir], {
    cwd: root, encoding: 'utf8'
  });
  assert.equal(pack.status, 0, pack.stderr);
  const [{ filename }] = JSON.parse(pack.stdout);

  fs.writeFileSync(path.join(consumerDir, 'package.json'), JSON.stringify({ name: 'fixture-consumer', private: true }));
  const install = spawnSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', path.join(packageDir, filename)], {
    cwd: consumerDir, encoding: 'utf8'
  });
  assert.equal(install.status, 0, install.stderr);

  const bin = path.join(consumerDir, 'node_modules', '.bin', 'release-note-weaver');
  assert.ok(fs.existsSync(bin), 'declared release-note-weaver bin is installed');
  const fixture = path.join(root, 'fixtures', 'sample-repo');
  const run = spawnSync(bin, [fixture, '--no-git'], { cwd: consumerDir, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Release Candidate Notes/);
});
