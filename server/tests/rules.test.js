import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLevel,
  computeUnitAccess,
  shouldTriggerAutoReinforcement,
} from '../store.js';
import { computeLessonTarget } from '../geminiService.js';

function makeUnit(statuses) {
  return {
    id: 'u1',
    lessons: statuses.map(([id, type, completed, isDetour = false]) => ({
      id,
      type,
      completed,
      isDetour,
    })),
  };
}

test('computeUnitAccess enforces strictly one step at a time, Boss allowed with 100% essay when skipping', () => {
  const unit = makeUnit([
    ['l1', 'lesson', false],
    ['l2', 'lesson', false],
    ['l3', 'review', false],
    ['boss', 'boss', false],
  ]);

  const access = computeUnitAccess(unit);
  assert.equal(access[0].unlocked, true);
  assert.equal(access[0].forcedFullDissertative, false);
  assert.equal(access[1].unlocked, false);
  assert.equal(access[2].unlocked, false);
  // Boss is unlocked even when skipping, BUT MUST be 100% dissertative!
  assert.equal(access[3].unlocked, true);
  assert.equal(access[3].forcedFullDissertative, true);
});

test('computeUnitAccess unlocks next step after completion and removes forced essay on Boss when all prior done', () => {
  const unit = makeUnit([
    ['l1', 'lesson', true],
    ['l2', 'lesson', true],
    ['l3', 'review', true],
    ['boss', 'boss', false],
  ]);

  const access = computeUnitAccess(unit);
  assert.equal(access[3].unlocked, true);
  assert.equal(access[3].forcedFullDissertative, false);
});

test('computeUnitAccess blocks ALL remaining steps INCLUDING Boss when reinforcement detour is incomplete', () => {
  const unit = makeUnit([
    ['l1', 'lesson', true],
    ['det1', 'reinforcement', false, true],
    ['l2', 'lesson', false],
    ['boss', 'boss', false],
  ]);

  const access = computeUnitAccess(unit);
  assert.equal(access[0].unlocked, true); // completed review ok
  assert.equal(access[1].unlocked, true); // active reinforcement unlocked
  assert.equal(access[2].unlocked, false);
  assert.equal(access[2].blockedByDetour, true);
  // Boss MUST be blocked by incomplete reinforcement!
  assert.equal(access[3].unlocked, false);
  assert.equal(access[3].blockedByDetour, true);
});

test('shouldTriggerAutoReinforcement triggers on low score or low dissertative, never inside detour', () => {
  assert.equal(shouldTriggerAutoReinforcement({ scorePct: 50, hadLowDissertative: false, isDetour: false }), true);
  assert.equal(shouldTriggerAutoReinforcement({ scorePct: 80, hadLowDissertative: true, isDetour: false }), true);
  assert.equal(shouldTriggerAutoReinforcement({ scorePct: 80, hadLowDissertative: false, isDetour: false }), false);
  assert.equal(shouldTriggerAutoReinforcement({ scorePct: 20, hadLowDissertative: true, isDetour: true }), false);
});

test('computeLessonTarget scales from 2+1 minimum up to 9+1 for dense chapters', () => {
  assert.equal(computeLessonTarget({ density: 'curta' }).totalCount, 3);
  assert.equal(computeLessonTarget({ density: 'media' }).totalCount, 6);
  assert.equal(computeLessonTarget({ density: 'completa' }).totalCount, 10);
  assert.equal(computeLessonTarget({ pageStart: 1, pageEnd: 12, density: 'auto' }).totalCount, 10);
  assert.equal(computeLessonTarget({ pageStart: 1, pageEnd: 2, charCount: 1500, density: 'auto' }).totalCount, 3);
});

test('computeLevel scales XP progressively', () => {
  assert.deepEqual(computeLevel(0), { level: 1, xpIntoLevel: 0, xpForNextLevel: 150 });
  assert.deepEqual(computeLevel(150), { level: 2, xpIntoLevel: 0, xpForNextLevel: 300 });
  assert.deepEqual(computeLevel(460), { level: 3, xpIntoLevel: 10, xpForNextLevel: 450 });
});
