import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { banner, version } from '../src/meta.js';

const read = (path) => readFileSync(path, 'utf8');
const script = read('biliHoyoFairy.user.js');
assert.ok(script.startsWith(banner()));
for (const pattern of [/==UserScript==/g, /==\/UserScript==/g, /^\/\/ @version\s+/gm])
  assert.equal(script.match(pattern)?.length, 1, '重复或缺失的脚本头 ' + pattern);
for (const path of ['LICENSE', 'THIRD-PARTY-NOTICES.txt']) assert.ok(script.includes(read(path).trim()), path);
for (const path of ['package.json', 'package-lock.json']) assert.equal(JSON.parse(read(path)).version, version);
const readme = read('README.md');
for (const [, path] of readme.matchAll(/(?:src="|\]\()((?:docs|examples|tests)\/[^")#]+|[\w.-]+\.md)/g))
  assert.ok(read(path).length, path);
console.log('Verified userscript metadata, license texts and README files', version);
