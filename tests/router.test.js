import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, currentRoute, replaceHash, routerState } from '../js/router.js';

test('parseRoute maps hashes to views', () => {
  assert.deepEqual(parseRoute(''), { key: 'home' });
  assert.deepEqual(parseRoute('#/home'), { key: 'home' });
  assert.deepEqual(parseRoute('#/dashboard'), { key: 'dashboard' });
  assert.deepEqual(parseRoute('#/processes'), { key: 'processes' });
  assert.deepEqual(parseRoute('#/processes/new'), { key: 'editor', id: 'new' });
  assert.deepEqual(parseRoute('#/processes/quick'), { key: 'wizard' });
  assert.deepEqual(parseRoute('#/processes/a%20b'), { key: 'editor', id: 'a b' });
  assert.deepEqual(parseRoute('#/settings'), { key: 'settings' });
  assert.deepEqual(parseRoute('#/nope'), { key: 'notfound' });
});

test('after the first save, re-renders open the saved process, not a new form', () => {
  routerState.hash = '#/processes/new';
  assert.deepEqual(currentRoute(), { key: 'editor', id: 'new' });
  replaceHash('#/processes/1234-abcd');
  assert.equal(routerState.hash, '#/processes/1234-abcd');
  assert.deepEqual(currentRoute(), { key: 'editor', id: '1234-abcd' });
});
