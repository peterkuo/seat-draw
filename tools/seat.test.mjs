import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const SeatCore = createRequire(import.meta.url)('../seat-core.js');

test('parseRoster strips list prefixes while preserving years, decimals, and duplicate occurrences', () => {
  const roster = SeatCore.parseRoster('1. Alice\n2) Bob\n1998. Cohort\n3.14 Pi\nAlice');
  assert.deepEqual(roster.map(p => p.name), ['Alice', 'Bob', '1998. Cohort', '3.14 Pi', 'Alice']);
  assert.notEqual(roster[0].key, roster[4].key, 'Duplicate names receive distinct stable occurrence keys');
});

test('assignSeats respects pinned seats, blocked aisles, front-first filling, and overflow waitlist', () => {
  const next = SeatCore.createCryptoPrng();
  const v = SeatCore.validateSeatSpec({
    rows: 2,
    cols: 3,
    rosterText: 'P1\nP2\nP3\nP4\nP5\nP6',
    exclusionText: '',
    blockedSeats: new Set(['0,1']), // 5 active seats for 6 people -> 1 unseated
    pinnedSeats: new Map([['0,0', 'p3#1']]),
    fillFrontFirst: true
  });
  assert.equal(v.ok, true);
  const res = SeatCore.assignSeats(v.spec, next);
  assert.equal(res.activeSeatCount, 5);
  assert.equal(res.seatedCount, 5);
  assert.equal(res.unseated.length, 1);
  assert.equal(res.grid[0][0].person.name, 'P3');
  assert.equal(res.grid[0][0].pinned, true);
  assert.equal(res.grid[0][1].blocked, true);
  assert.equal(res.grid[0][1].person, null);
});

test('assignSeats R263 bidirectional swap separates adjacent keep-apart pairs and getOrientedMatrix rotates 180°', () => {
  const next = SeatCore.createCryptoPrng();
  const v = SeatCore.validateSeatSpec({
    rows: 2,
    cols: 4,
    rosterText: 'A\nB\nC\nD\nE\nF\nG\nH',
    exclusionText: 'A, B\nC, D\nE, F',
    blockedSeats: new Set(),
    pinnedSeats: new Map(),
    fillFrontFirst: true
  });
  for (let i = 0; i < 40; i++) {
    const res = SeatCore.assignSeats(v.spec, next);
    assert.equal(res.conflicts.length, 0, '2x4 grid easily separates 3 keep-apart pairs with zero adjacent conflicts');
    if (i === 0) {
      const topM = SeatCore.getOrientedMatrix(res, 'top');
      const botM = SeatCore.getOrientedMatrix(res, 'bottom');
      assert.equal(topM[0][0].person.key, botM[1][3].person.key, 'Teacher bottom view rotates 180 degrees');
    }
  }
});

test('formatSeatingCsv includes UTF-8 BOM and spreadsheet formula injection guard (R190)', () => {
  const next = SeatCore.createCryptoPrng();
  const v = SeatCore.validateSeatSpec({
    rows: 1,
    cols: 2,
    rosterText: '=CMD()\nSafeStudent'
  });
  const res = SeatCore.assignSeats(v.spec, next);
  const csv = SeatCore.formatSeatingCsv(res, 'top');
  assert.ok(csv.startsWith('\uFEFF,Col 1,Col 2\r\n'));
  assert.ok(csv.includes("'=CMD()"));
});

test('computeGridConflicts and scoreCandidateSeat maintain live keep-apart accuracy on manual desk edits (SEAT-01)', () => {
  const next = SeatCore.createCryptoPrng();
  const v = SeatCore.validateSeatSpec({
    rows: 1,
    cols: 3,
    rosterText: 'Alice\nBob',
    exclusionText: 'Alice, Bob'
  });
  const res = SeatCore.assignSeats(v.spec, next);
  // Put Alice at (0,0), empty at (0,1), Bob at (0,2) -> 0 conflicts
  res.grid[0][0].person = v.spec.roster[0];
  res.grid[0][1].person = null;
  res.grid[0][2].person = v.spec.roster[1];
  assert.equal(SeatCore.computeGridConflicts(res.grid, 1, 3, 'Alice, Bob').length, 0);
  // Moving Bob to (0,1) creates 1 conflict adjacent to Alice at (0,0)
  assert.equal(SeatCore.scoreCandidateSeat(res.grid, 1, 3, 0, 1, v.spec.roster[1], 'Alice, Bob'), 1);
  res.grid[0][1].person = v.spec.roster[1];
  res.grid[0][2].person = null;
  assert.equal(SeatCore.computeGridConflicts(res.grid, 1, 3, 'Alice, Bob').length, 1);
});
