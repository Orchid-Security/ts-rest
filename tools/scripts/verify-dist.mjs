#!/usr/bin/env node
// Checks the built packages in dist/libs/ts-rest/{core,nest,open-api} before publishing.
// Exits 0 when every check passes; prints each failure and exits 1 otherwise.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const distRoot = join(root, 'dist/libs/ts-rest');
const packages = ['core', 'nest', 'open-api'];

const REGISTRY = 'https://npm.pkg.github.com';
const REPOSITORY = 'github.com/Orchid-Security/ts-rest';
const NEST_PEER = '^9.0.0 || ^10.0.0 || ^11.0.0 || ^12.0.0';
const ZOD_PEER = '^3.22.3 || ^4.0.0';

const failures = [];
const fail = (pkg, message) => failures.push(`[${pkg}] ${message}`);

const listFiles = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry);
    return statSync(fullPath).isDirectory() ? listFiles(fullPath) : [fullPath];
  });

const manifests = {};
for (const pkg of packages) {
  const manifestPath = join(distRoot, pkg, 'package.json');
  if (!existsSync(manifestPath)) {
    fail(pkg, `missing ${manifestPath}; build first`);
    continue;
  }
  manifests[pkg] = JSON.parse(readFileSync(manifestPath, 'utf8'));
}

const versions = new Set(Object.values(manifests).map((m) => m.version));
if (versions.size > 1) {
  failures.push(`versions differ: ${[...versions].join(', ')}`);
}

for (const [pkg, manifest] of Object.entries(manifests)) {
  const peers = manifest.peerDependencies ?? {};

  if (manifest.name !== `@orchid-security/ts-rest-${pkg}`) {
    fail(
      pkg,
      `name is ${manifest.name}, expected @orchid-security/ts-rest-${pkg}`,
    );
  }
  if (manifest.publishConfig?.registry !== REGISTRY) {
    fail(
      pkg,
      `publishConfig.registry is ${manifest.publishConfig?.registry}, expected ${REGISTRY}`,
    );
  }
  if (!manifest.repository?.url?.includes(REPOSITORY)) {
    fail(
      pkg,
      `repository.url is ${manifest.repository?.url}, expected it to contain ${REPOSITORY}`,
    );
  }

  if (pkg === 'core') {
    if ('@ts-rest/core' in peers) {
      fail(pkg, 'core must not have a @ts-rest/core peer');
    }
    continue;
  }

  const expectedCorePeer = '~' + manifest.version.replace(/\.\d+$/, '.0');
  if (peers['@ts-rest/core'] !== expectedCorePeer) {
    fail(
      pkg,
      `@ts-rest/core peer is ${peers['@ts-rest/core']}, expected ${expectedCorePeer}`,
    );
  }

  if (pkg === 'nest') {
    for (const dep of ['@nestjs/common', '@nestjs/core']) {
      if (peers[dep] !== NEST_PEER) {
        fail(pkg, `${dep} peer is ${peers[dep]}, expected ${NEST_PEER}`);
      }
    }
  }
  if (pkg === 'open-api' && peers.zod !== ZOD_PEER) {
    fail(pkg, `zod peer is ${peers.zod}, expected ${ZOD_PEER}`);
  }

  const codeFiles = listFiles(join(distRoot, pkg)).filter((file) =>
    /\.(js|mjs|cjs)$|\.d\.ts$/.test(file),
  );
  for (const file of codeFiles) {
    if (readFileSync(file, 'utf8').includes('@orchid-security/')) {
      fail(
        pkg,
        `${file} references @orchid-security/; imports must stay @ts-rest/core`,
      );
    }
  }
}

if (failures.length > 0) {
  console.error(`verify-dist: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`verify-dist: ok (${packages.join(', ')} @ ${[...versions][0]})`);
