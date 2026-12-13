// CI-only packaging check. Only listed resources are read, sequentially.
// This verifies file integrity, never legal approval or artistic quality.
import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {stickers} from '../../src/lib/video/stickers.js';
import {musicBeds,accents} from '../../src/lib/video/audio-library.js';
import {filmTemplates,filmImage,templateDirection} from '../../src/lib/video/film-templates.js';

const utf8=name=>readFile(new URL(`../../public/video/${name}`,import.meta.url),'utf8');
const sums=new Map();
for (const line of (await utf8('SHA256SUMS')).trim().split(/\r?\n/)) {
  const match=/^([a-f0-9]{64})  ((?:music|soundkit|fluent)\/[A-Za-z0-9_-]+\.(?:mp3|png))$/.exec(line);
  assert.ok(match && !sums.has(match[2]),`Invalid or duplicate file manifest row: ${line}`);
  sums.set(match[2],match[1]);
}
for (const license of ['fluent/LICENSE.txt','soundkit/LICENSE-AUDIO.txt']) assert.ok((await utf8(license)).trim().length>100);
const sources={};
for (const kind of ['fluent','music','soundkit']) sources[kind]=(await utf8(`${kind}/SOURCES.txt`)).toLowerCase();
assert.match(sources.fluent,/microsoft.*fluent/);assert.match(sources.fluent,/mit/);
for (const asset of [...stickers,...musicBeds,...accents]) {
  const name=asset.src.slice('/video/'.length);
  assert.ok(sums.has(name),`Unlisted or duplicate asset: ${name}`);
  const bytes=await readFile(new URL(`../../public${asset.src}`,import.meta.url));
  assert.equal(bytes.length,asset.bytes,name);
  const hash=createHash('sha256').update(bytes).digest('hex');
  assert.equal(sums.get(name),hash,name);
  const [group,file]=name.split('/');
  if (group!=='fluent') {
    assert.match(sources[group],/cc0/);
    assert.ok(sources[group].split(/\r?\n/).some(row=>row.startsWith(file+' ') && row.includes(hash)),`Missing source receipt: ${name}`);
  }
  sums.delete(name);
}
assert.equal(sums.size,0,'Unreferenced files in the release manifest');
assert.ok(filmTemplates.length>=24 && stickers.length>=13 && accents.length>=12 && musicBeds.length>=3);
assert.equal(new Set(filmTemplates.map(item=>item.id)).size,filmTemplates.length);
for (const item of filmTemplates) {
  assert.ok(templateDirection(item));
  for (const path of [filmImage(item.id,'art'),filmImage(item.id,'art',true),filmImage(item.id,'icon')]) {
    if (!path) continue;
    const info=await stat(new URL(`../../public${path}`,import.meta.url));
    assert.ok(info.isFile() && info.size>0,`${item.id}: ${path}`);
  }
}
console.log(`Video package checked: ${filmTemplates.length} recipes and ${stickers.length+musicBeds.length+accents.length} licensed files.`);
