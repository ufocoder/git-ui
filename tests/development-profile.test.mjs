import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { developmentArguments, developmentIdentifier, developmentProfilePath, prepareDevelopmentProfile, usesDevelopmentProfile } from '../scripts/development-profile.mjs';

test('dev and live mode use a separate app identifier; build and native tests do not', () => {
 for (const args of [['dev'], ['dev','--live'], ['dev','--config','custom.json']]) {
  assert.equal(usesDevelopmentProfile(args),true);
  const forwarded=developmentArguments(args);
  assert.equal(JSON.parse(forwarded.at(-1)).identifier,developmentIdentifier);
  assert.ok(!forwarded.includes('--live'));
 }
 const withCargo = developmentArguments(['dev','--','--features','example']);
 assert.equal(withCargo.indexOf('--config') < withCargo.indexOf('--'), true);
 for (const args of [['build'],['dev','--help'],['build','--config','tests/native/tauri.conf.json']]) {
  assert.equal(usesDevelopmentProfile(args),false);
  assert.deepEqual(developmentArguments(args),args);
 }
});
test('profile paths use platform data directories', () => {
 assert.equal(developmentProfilePath('darwin',{},'/home/test'),path.join('/home/test','Library','Application Support',developmentIdentifier));
 assert.equal(developmentProfilePath('win32',{APPDATA:'/appdata'},'/unused'),path.join('/appdata',developmentIdentifier));
 assert.equal(developmentProfilePath('linux',{XDG_DATA_HOME:'/xdg'},'/unused'),path.join('/xdg',developmentIdentifier));
 assert.throws(()=>developmentProfilePath('win32',{},'/unused'),/APPDATA/);
});
test('profile preparation preserves saved dev Git settings without copying personal data', async t => {
 const root=await mkdtemp(path.join(tmpdir(),'git-ui-profile-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const env=await prepareDevelopmentProfile(root);
 assert.deepEqual(await readdir(root),[]);
 await writeFile(env.GIT_CONFIG_GLOBAL,'[user]\nname = Dev User\n');
 assert.deepEqual(await prepareDevelopmentProfile(root),env);
 assert.match(await readFile(env.GIT_CONFIG_GLOBAL,'utf8'),/Dev User/);
});
