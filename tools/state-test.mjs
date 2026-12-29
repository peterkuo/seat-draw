import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const SeatCore = createRequire(import.meta.url)('../seat-core.js');
const next = SeatCore.createCryptoPrng();

// Invariant 1: Bijection conservation (seated + unseated === roster.length, zero lost or duplicated people)
const names = Array.from({ length: 17 }, (_, i) => `Student_${i + 1}`);
const blocked = new Set(['0,2', '1,2', '2,2']); // center aisle column in 4x5 classroom = 17 active seats
const pinned = new Map([['0,0', 'student_1#1'], ['3,4', 'student_17#1']]);

const v = SeatCore.validateSeatSpec({
  rows: 4,
  cols: 5,
  rosterText: names.join('\n'),
  exclusionText: 'Student_2, Student_3\nStudent_4, Student_5\nStudent_6, Student_7',
  blockedSeats: blocked,
  pinnedSeats: pinned,
  fillFrontFirst: true
});
assert.equal(v.ok, true);

for (let round = 0; round < 50; round++) {
  const res = SeatCore.assignSeats(v.spec, next);
  const seen = new Set();
  for (let r = 0; r < res.rows; r++) {
    for (let c = 0; c < res.cols; c++) {
      const cell = res.grid[r][c];
      if (blocked.has(`${r},${c}`)) {
        assert.equal(cell.blocked, true);
        assert.equal(cell.person, null);
      } else if (cell.person) {
        assert.equal(seen.has(cell.person.key), false, 'No duplicate person assignment');
        seen.add(cell.person.key);
      }
    }
  }
  for (const u of res.unseated) {
    assert.equal(seen.has(u.key), false);
    seen.add(u.key);
  }
  assert.equal(seen.size, names.length, '100% participant conservation');
  assert.equal(res.grid[0][0].person.name, 'Student_1');
  assert.equal(res.grid[3][4].person.name, 'Student_17');
  assert.equal(res.conflicts.length, 0);
}

console.log('PASS state-test: 50 classroom seating bijection, aisle/pin & keep-apart invariants green');
