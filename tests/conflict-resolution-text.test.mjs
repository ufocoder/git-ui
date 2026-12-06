import assert from 'node:assert/strict';
import test from 'node:test';
import { conflictTextBlocks, resolveTextBlock, hasConflictMarkers } from '../src/lib/conflict-resolution-text.ts';

test('resolve one block without changing another conflict or surrounding CRLF text', () => {
  const block = '<<<<<<< HEAD\r\nours\r\n=======\r\ntheirs\r\n>>>>>>> topic\r\n';
  const text = `before\r\n${block}middle\r\n${block}after`;
  const blocks = conflictTextBlocks(text);
  assert.equal(blocks.length, 2);
  assert.equal(resolveTextBlock(text, blocks[0], 'ours'), `before\r\nours\r\nmiddle\r\n${block}after`);
  assert.equal(resolveTextBlock(text, blocks[1], 'theirs'), `before\r\n${block}middle\r\ntheirs\r\nafter`);
  assert.equal(resolveTextBlock(text, blocks[0], 'both'), `before\r\nours\r\ntheirs\r\nmiddle\r\n${block}after`);
});

test('diff3 ancestor and custom marker widths are excluded from both choices', () => {
  const text = '<<<<<<<<<< ours\na\n|||||||||| base\nold\n==========\nb\n>>>>>>>>>> theirs';
  const [block] = conflictTextBlocks(text);
  assert.equal(resolveTextBlock(text, block, 'both'), 'a\nb\n');
  assert.equal(hasConflictMarkers(resolveTextBlock(text, block, 'both')), false);
});

test('empty sides represent deletion and incomplete markers still trigger warning', () => {
  const text = '<<<<<<< HEAD\n=======\nb\n>>>>>>> theirs\n';
  assert.equal(resolveTextBlock(text, conflictTextBlocks(text)[0], 'ours'), '');
  assert.equal(hasConflictMarkers('<<<<<<< HEAD\nunresolved'), true);
  assert.equal(hasConflictMarkers('=======\n'), true);
  assert.equal(conflictTextBlocks('<<<<<<< HEAD\nunresolved').length, 0);
  assert.equal(hasConflictMarkers('ordinary text with <<<<<<< inside'), false);
});
