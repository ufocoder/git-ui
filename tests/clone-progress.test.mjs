import assert from 'node:assert/strict';
import test from 'node:test';
import { repositoryFolderName } from '../src/lib/clone-progress.ts';

test('suggests clone folders for HTTPS SSH and local repository paths', () => {
 for (const [source, expected] of [
  ['https://github.com/owner/project.git','project'],
  [' git@github.com:owner/project.git ','project'],
  ['ssh://git@example.com:2222/owner/project.git/','project'],
  ['https://example.com/team/space%20repo.git?token=hidden#branch','space repo'],
  ['C:\\work\\project.git','project'],['/work/project.git','project'],['',''],
 ]) assert.equal(repositoryFolderName(source),expected);
});
test('decoded URL names cannot introduce path separators or invalid Windows characters', () => {
 assert.equal(repositoryFolderName('https://host/team/a%2Fb%3Ac.git'),'a-b-c');
 assert.equal(repositoryFolderName('https://host/team/%00repo.git'),'-repo');
 assert.equal(repositoryFolderName('https://host/team/bad%name.git'),'bad%name');
 assert.equal(repositoryFolderName('https://host/team/..'),'');
});
