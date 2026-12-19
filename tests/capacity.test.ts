import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from '../server/game/room.ts';
import { DEFAULT_SETTINGS, MAX_PLAYERS } from '../shared/modes.ts';

test('a room takes 65 players and turns the 66th away', () => {
  assert.equal(MAX_PLAYERS, 65);
  const deps = { toHost() {}, toPlayer() {}, toMany() {}, kick() {}, onFinish() {}, timeScale: 1 };
  const q = { id: 1, quizId: 1, position: 1, type: 'truefalse', text: { cs: 'x', en: 'x' }, data: { truth: true }, explanation: { cs: '', en: '' }, difficulty: 'easy', grade: 6, topicId: 1, timeLimit: 20 } as any;
  const room = new Room({ pin: '1', mode: 'homiquiz', settings: DEFAULT_SETTINGS, quiz: { id: 1, title: { cs: '', en: '' }, grade: 6 }, questions: [q] }, deps);
  for (let i = 1; i <= 65; i++) assert.ok(room.join(`P${i}`, {}, `s${i}`, `ip`).ok, `player ${i}`);
  assert.equal((room.join('P66', {}, 's66', 'ip') as { error?: string }).error, 'room_full');
  room.close('test');
});
