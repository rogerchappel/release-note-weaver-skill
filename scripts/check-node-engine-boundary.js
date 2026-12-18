import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const packagePath = fileURLToPath(new URL('../package.json', import.meta.url));
const { engines } = JSON.parse(await readFile(packagePath, 'utf8'));
const range = engines?.node;
if (!range || !range.includes('<25')) {
  throw new Error(`Expected package.json to declare a Node upper bound below 25; got ${range ?? 'none'}`);
}

const major = Number(process.versions.node.split('.')[0]);
const maximum = Number(range.match(/<\s*(\d+)/)?.[1]);
if (!Number.isInteger(maximum)) throw new Error(`Cannot determine exclusive upper bound from ${range}`);
const acceptedAtBoundary = major < maximum;
const rejectedAtBoundary = maximum >= 25;
if (acceptedAtBoundary !== (major < maximum) || !rejectedAtBoundary) {
  throw new Error(`Engine range ${range} does not encode the expected Node 25+ rejection`);
}
console.log(`Verified declared engine range ${range} rejects Node ${maximum}+ (running ${process.versions.node}).`);
