import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const exact = text => `//button[normalize-space(.)=${JSON.stringify(text)}]`;

export async function runSetupScenarios(ctx) {
 const {startSession,stopSession,command,element,click,fill,until,screenshot,settings,root,repo,git,globalConfig,app}=ctx;
 const marker=join(settings,'setup-completed');
 const configBefore=await readFile(globalConfig,'utf8');
 async function restartFresh(){
  await stopSession();
  await rm(marker,{force:true});
  await rm(join(settings,'recent-projects.json'),{force:true});
  await startSession();
  await element(exact('Set up'));
 }
 async function step(number){
  await until(async()=>Number(await command(`/element/${await element('//*[@role="progressbar"]')}/attribute/aria-valuenow`))===number,`setup step ${number}`);
 }
 // Skipping setup persists across a complete application restart and never writes Git identity.
 await element(exact('Set up'));await click(exact('Skip'));
 await until(async()=>await readFile(marker,'utf8')==='1','skip persisted');
 await stopSession();await startSession();
 await element(exact('Select project'));
 assert.equal((await command('/elements',{using:'xpath',value:exact('Set up')})).length,0);
 assert.equal(await readFile(globalConfig,'utf8'),configBefore);
 await screenshot('setup-skipped-restart');
 // Actual WebView controls, actual global Git config in an isolated file.
 await restartFresh();await click(exact('Set up'));await step(1);
 await click(exact('Continue'));await step(2);
 const themes=await command('/elements',{using:'css selector',value:'input[name="setup-color-theme"]'});
 assert.ok(themes.length>1,'theme gallery must offer multiple themes');
 await click('//input[@name="setup-color-theme" and @value="dark"]/..');
 await until(async()=>await command('/execute/sync',{script:'return document.documentElement.dataset.theme === "dark" && localStorage.getItem("git-ui.theme") === "dark";',args:[]}), 'dark theme applied and persisted before restart');
 await screenshot('setup-theme-gallery');await click(exact('Continue'));await step(3);
 for(const [id,autocomplete] of [['setup-author-name','name'],['setup-author-email','email']]){
  const field=await element(`#${id}`,'css selector');
  assert.equal(await command(`/element/${field}/attribute/autocomplete`),autocomplete,'explicit autocomplete must override the shared default');
 }
 await fill('#setup-author-name','Native Wizard Author','css selector');
 await fill('#setup-author-email','wizard@example.com','css selector');
 await click(exact('Save and continue'));await step(4);
 assert.equal(git(root,'config','--global','--get','user.name'),'Native Wizard Author');
 assert.equal(git(root,'config','--global','--get','user.email'),'wizard@example.com');
 await screenshot('setup-project-choice');await click(exact('Finish without a project'));
 await until(async()=>await readFile(marker,'utf8')==='1','completion persisted');
 await stopSession();await startSession();await element(exact('Select project'));
 assert.equal((await command('/elements',{using:'xpath',value:exact('Set up')})).length,0);
 const html=await element('html','css selector');
 assert.equal(await command(`/element/${html}/attribute/data-theme`),'dark');
 assert.equal(git(root,'config','--global','--get','user.email'),'wizard@example.com');
 await screenshot('setup-completed-restart');
 // Clone a local disposable repository through the wizard and the native folder picker.
 await restartFresh();await click(exact('Set up'));
 for(const number of [1,2,3]){await step(number);await click(exact('Skip'));}
 await step(4);await click('//button[starts-with(normalize-space(.),"Clone repository")]');
 await fill('#setup-clone input[autocomplete="off"]',repo,'css selector');
 await click(exact('Choose folder'));
 await exec('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',resolve('tests/native/select-folder.ps1'),'-AppPath',app,'-Folder',root],{timeout:30000});
 await element(`//button[contains(normalize-space(.),${JSON.stringify(root.split(/[\\/]/).pop())})]`);
 const nameField='//input[ancestor::*[@id="setup-clone"] and @required][last()]';
 const value=async selector=>command(`/element/${await element(selector)}/property/value`);
 assert.equal(await value(nameField),'smoke-project','clone name is suggested from the URL');
 await fill(nameField,'manual-name');
 await fill('#setup-clone input[autocomplete="off"]',repo+'.git','css selector');
 assert.equal(await value(nameField),'manual-name','editing URL must preserve a custom folder name');
 // A silent loopback remote keeps the process alive long enough to cancel through UI.
 const server=createServer(()=>{});server.listen(0,'127.0.0.1');await once(server,'listening');
 try {
  await fill('#setup-clone input[autocomplete="off"]',`http://127.0.0.1:${server.address().port}/waiting.git`,'css selector');
  await fill(nameField,'cancelled-clone');await click(exact('Clone repository'));
  await click(exact('Cancel'));await element('//*[@role="status" and normalize-space(.)="Clone cancelled"]');
  await screenshot('setup-clone-cancelled');await click(exact('Back'));
 } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 await fill('#setup-clone input[autocomplete="off"]',repo,'css selector');
 await fill('//input[ancestor::*[@id="setup-clone"] and @required][last()]','wizard-clone');
 await click(exact('Clone repository'));
 await element('//button[@aria-label="Switch project: wizard-clone"]');
 const cloned=join(root,'wizard-clone');
 assert.equal(git(cloned,'rev-parse','HEAD'),git(repo,'rev-parse','HEAD'));
 assert.equal(await readFile(join(cloned,'file.txt'),'utf8'),'base\n');
 assert.equal(await readFile(marker,'utf8'),'1');
 await screenshot('setup-cloned-project');
 await stopSession();
 // Restore the test-global baseline before running existing smoke/risk scenarios.
 await writeFile(globalConfig,configBefore);
}
