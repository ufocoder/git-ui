import assert from 'node:assert/strict';
import test from 'node:test';
import { createStashDetailsCache, stashPresentation } from '../src/features/stash/stash-details.ts';

test('stash titles retain custom messages while extracting branch context', () => {
 assert.deepEqual(stashPresentation('On feature/sidebar: Adjust spacing'),{title:'Adjust spacing',branch:'feature/sidebar'});
 assert.deepEqual(stashPresentation('WIP on main: abc1234 Initial commit'),{title:'Initial commit',branch:'main'});
 assert.deepEqual(stashPresentation('On main: abc1234 is part of my message'),{title:'abc1234 is part of my message',branch:'main'});
 assert.deepEqual(stashPresentation('Custom message'),{title:'Custom message'});
});
test('stash metadata and preview share requests with bounded concurrency', async () => {
 const waiting=[];let active=0,maximum=0,calls=0;
 const load=createStashDetailsCache(id=>{calls++;active++;maximum=Math.max(maximum,active);return new Promise(resolve=>waiting.push(()=>{active--;resolve(id)}))});
 const first=load('one');assert.equal(load('one'),first);
 const second=load('two'),third=load('three');
 await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,2);
 waiting.shift()();await first;await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,3);
 waiting.shift()();waiting.shift()();
 assert.deepEqual(await Promise.all([first,second,third]),['one','two','three']);
 assert.equal(maximum,2);assert.equal(await load('one'),'one');assert.equal(calls,3);
});
test('failed metadata can be retried', async()=>{
 let calls=0;const load=createStashDetailsCache(async()=>{if(++calls===1)throw new Error('retry');return 2});
 await assert.rejects(load('one'),/retry/);assert.equal(await load('one'),2);
});

test('leaving the workspace cancels queued metadata before it can read another project', async()=>{
 let calls=0;const finish=[];
 const load=createStashDetailsCache(()=>{calls++;return new Promise(resolve=>finish.push(resolve))});
 const pending=[load('one'),load('two'),load('three')];
 const results=Promise.allSettled(pending);
 await new Promise(resolve=>setImmediate(resolve));load.dispose();
 finish.forEach(resolve=>resolve('done'));const settled=await results;
 assert.equal(calls,2);assert.equal(settled[2].status,'rejected');
 await assert.rejects(load('four'),/disposed/);assert.equal(calls,2);
});
