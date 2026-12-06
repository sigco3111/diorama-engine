import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../src/core/schema.js';
const load = (f) => JSON.parse(readFileSync(new URL('../schemas/' + f, import.meta.url)));
test('valid character passes', () => {
  const e = validate(load('character.schema.json'), { id: 'apprentice', since: 0, name: 'Apprentice', stats: { hp: 40, atk: 5, def: 3, spd: 6 } });
  assert.deepEqual(e, []);
});
test('invalid character reports errors', () => {
  const e = validate(load('character.schema.json'), { id: 'Bad Id', since: 0, name: 'x', stats: { hp: 0, atk: 1, def: 1 } });
  assert.ok(e.length >= 3, e.join('\n'));
});
