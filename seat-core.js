'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SeatCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const MAX_DIM = 10;
  const MAX_ROSTER = 200;
  const MAX_RULES = 150;

  function createCryptoPrng(cryptoObj) {
    const c = cryptoObj || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!c || typeof c.getRandomValues !== 'function') {
      const err = new Error('Web Crypto API unavailable');
      err.code = 'ERR_NO_WEB_CRYPTO';
      throw err;
    }
    const buf = new Uint32Array(256);
    let idx = buf.length;
    return function nextUint32() {
      if (idx >= buf.length) {
        c.getRandomValues(buf);
        idx = 0;
      }
      return buf[idx++] >>> 0;
    };
  }

  function randomIntBelow(maxExclusive, nextU32) {
    const m = Math.floor(maxExclusive);
    if (!(m > 1)) return 0;
    const limit = Math.floor(0x100000000 / m) * m;
    let r = nextU32() >>> 0;
    while (r >= limit) {
      r = nextU32() >>> 0;
    }
    return r % m;
  }

  function shuffleInPlace(arr, nextU32) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randomIntBelow(i + 1, nextU32);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function normalizeDigits(str) {
    return String(str ?? '')
      .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .trim();
  }

  function stripLeadingNumbering(line) {
    const s = String(line || '').trim();
    if (!s) return '';
    // Guard 4-digit years (e.g. "1998. Class"), decimals ("3.14", "3．14"), or ranges ("1-3 Group")
    if (/^\d{4}[.．)\s]/.test(s)) return s;
    if (/^\d+[.．]\d/.test(s)) return s;
    if (/^\d+\s*[-–—~]\s*\d+/.test(s)) return s;
    const stripped = s.replace(/^(?:#\d+|\(\d+\)|\[\d+\]|\d{1,3}[.)、．:：])\s+/, '')
                      .replace(/^\d{1,3}[.)、．]\s*(?=[^\d\s.．])/, '');
    return stripped.trim() || s;
  }

  function parseRoster(rawText) {
    const lines = String(rawText ?? '').split(/\r?\n/);
    const seenCounts = new Map();
    const items = [];
    for (const rawLine of lines) {
      const cleaned = stripLeadingNumbering(rawLine);
      if (!cleaned) continue;
      const norm = cleaned.toLowerCase();
      const occ = (seenCounts.get(norm) || 0) + 1;
      seenCounts.set(norm, occ);
      items.push({
        key: `${norm}#${occ}`,
        norm,
        name: cleaned
      });
    }
    return items;
  }

  function parseExclusions(rawText) {
    const lines = String(rawText ?? '').split(/\r?\n/);
    const pairs = [];
    const seen = new Set();
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed
        .split(/[,，、/\t;|]+/)
        .map(x => stripLeadingNumbering(x).toLowerCase())
        .filter(Boolean);
      for (let i = 0; i < parts.length; i++) {
        for (let j = i + 1; j < parts.length; j++) {
          const a = parts[i];
          const b = parts[j];
          if (a === b) continue;
          const k = a < b ? `${a}\0${b}` : `${b}\0${a}`;
          if (!seen.has(k)) {
            seen.add(k);
            pairs.push([a, b]);
          }
        }
      }
    }
    return pairs;
  }

  function validateSeatSpec(input) {
    const rStr = normalizeDigits(input.rows);
    const cStr = normalizeDigits(input.cols);
    if (!/^\d+$/.test(rStr)) return { ok: false, code: 'ERR_BAD_ROWS', field: 'rows', max: MAX_DIM };
    if (!/^\d+$/.test(cStr)) return { ok: false, code: 'ERR_BAD_COLS', field: 'cols', max: MAX_DIM };
    const rows = Number(rStr);
    const cols = Number(cStr);
    if (rows < 1 || rows > MAX_DIM) return { ok: false, code: 'ERR_BAD_ROWS', field: 'rows', max: MAX_DIM };
    if (cols < 1 || cols > MAX_DIM) return { ok: false, code: 'ERR_BAD_COLS', field: 'cols', max: MAX_DIM };

    const roster = parseRoster(input.rosterText);
    if (roster.length === 0) return { ok: false, code: 'ERR_EMPTY_ROSTER', field: 'roster' };
    if (roster.length > MAX_ROSTER) return { ok: false, code: 'ERR_TOO_MANY_PEOPLE', field: 'roster', max: MAX_ROSTER };

    const exclusionPairs = parseExclusions(input.exclusionText);
    if (exclusionPairs.length > MAX_RULES) {
      return { ok: false, code: 'ERR_TOO_MANY_RULES', field: 'rules', max: MAX_RULES };
    }

    const blockedSet = new Set();
    if (input.blockedSeats) {
      for (const k of input.blockedSeats) {
        const [r, c] = String(k).split(',').map(Number);
        if (Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < rows && c >= 0 && c < cols) {
          blockedSet.add(`${r},${c}`);
        }
      }
    }

    const totalCells = rows * cols;
    if (blockedSet.size >= totalCells) {
      return { ok: false, code: 'ERR_NO_ACTIVE_SEATS', field: 'grid' };
    }

    const rosterByKey = new Map(roster.map(p => [p.key, p]));
    const pinnedMap = new Map();
    const pinnedPeopleKeys = new Set();
    if (input.pinnedSeats && typeof input.pinnedSeats.entries === 'function') {
      for (const [seatK, personKey] of input.pinnedSeats.entries()) {
        const [r, c] = String(seatK).split(',').map(Number);
        if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= rows || c < 0 || c >= cols) continue;
        const sk = `${r},${c}`;
        if (blockedSet.has(sk)) continue;
        if (rosterByKey.has(personKey) && !pinnedPeopleKeys.has(personKey)) {
          pinnedMap.set(sk, personKey);
          pinnedPeopleKeys.add(personKey);
        }
      }
    }

    return {
      ok: true,
      spec: {
        rows,
        cols,
        roster,
        exclusionPairs,
        blockedSet,
        pinnedMap,
        fillFrontFirst: input.fillFrontFirst !== false
      }
    };
  }

  function buildForbiddenSet(exclusionPairs) {
    const set = new Set();
    for (const [a, b] of exclusionPairs) {
      set.add(a < b ? `${a}\0${b}` : `${b}\0${a}`);
    }
    return set;
  }

  function isPairForbidden(personA, personB, forbiddenSet) {
    if (!personA || !personB || forbiddenSet.size === 0) return false;
    const a = personA.norm;
    const b = personB.norm;
    if (a === b) return false;
    const k = a < b ? `${a}\0${b}` : `${b}\0${a}`;
    return forbiddenSet.has(k);
  }

  function listConflicts(grid, rows, cols, forbiddenSet) {
    const conflicts = [];
    if (forbiddenSet.size === 0) return conflicts;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cur = grid[r][c].person;
        if (!cur) continue;
        if (c + 1 < cols && grid[r][c + 1].person) {
          const right = grid[r][c + 1].person;
          if (isPairForbidden(cur, right, forbiddenSet)) {
            conflicts.push({ a: cur.name, b: right.name, seatA: [r, c], seatB: [r, c + 1] });
          }
        }
        if (r + 1 < rows && grid[r + 1][c].person) {
          const down = grid[r + 1][c].person;
          if (isPairForbidden(cur, down, forbiddenSet)) {
            conflicts.push({ a: cur.name, b: down.name, seatA: [r, c], seatB: [r + 1, c] });
          }
        }
      }
    }
    return conflicts;
  }

  function seatConflictScoreAt(grid, rows, cols, r, c, candidatePerson, forbiddenSet) {
    if (!candidatePerson) return 0;
    let score = 0;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        const nb = grid[nr][nc].person;
        if (nb && isPairForbidden(candidatePerson, nb, forbiddenSet)) score++;
      }
    }
    return score;
  }

  function assignSeats(spec, nextU32) {
    const { rows, cols, roster, exclusionPairs, blockedSet, pinnedMap, fillFrontFirst } = spec;
    const forbiddenSet = buildForbiddenSet(exclusionPairs);
    const rosterByKey = new Map(roster.map(p => [p.key, p]));

    const pinnedPeopleKeys = new Set(pinnedMap.values());
    const unpinnedPeople = roster.filter(p => !pinnedPeopleKeys.has(p.key));

    const openCoords = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sk = `${r},${c}`;
        if (!blockedSet.has(sk) && !pinnedMap.has(sk)) {
          openCoords.push([r, c]);
        }
      }
    }

    const activeSeatCount = rows * cols - blockedSet.size;
    const maxAttempts = forbiddenSet.size > 0 ? 24 : 1;

    let bestGrid = null;
    let bestUnseated = [];
    let bestConflicts = null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const grid = [];
      for (let r = 0; r < rows; r++) {
        const rowArr = [];
        for (let c = 0; c < cols; c++) {
          const sk = `${r},${c}`;
          const blocked = blockedSet.has(sk);
          const pinKey = pinnedMap.get(sk);
          const pinnedPerson = pinKey ? rosterByKey.get(pinKey) || null : null;
          rowArr.push({
            r,
            c,
            key: sk,
            blocked,
            pinned: Boolean(pinnedPerson),
            person: pinnedPerson
          });
        }
        grid.push(rowArr);
      }

      const pool = unpinnedPeople.slice();
      shuffleInPlace(pool, nextU32);

      const seatedPool = pool.slice(0, openCoords.length);
      const unseated = pool.slice(openCoords.length);

      let chosenCoords;
      if (fillFrontFirst) {
        chosenCoords = openCoords.slice(0, seatedPool.length);
      } else {
        const shuffledCoords = openCoords.slice();
        shuffleInPlace(shuffledCoords, nextU32);
        chosenCoords = shuffledCoords.slice(0, seatedPool.length);
      }

      for (let i = 0; i < seatedPool.length; i++) {
        const [r, c] = chosenCoords[i];
        grid[r][c].person = seatedPool[i];
      }

      // R263: Bidirectional randomized local swap across unlocked candidate seats
      if (forbiddenSet.size > 0 && openCoords.length > 1) {
        const swapPoolCoords = fillFrontFirst ? chosenCoords.slice() : openCoords.slice();
        for (let pass = 0; pass < 6; pass++) {
          let improved = false;
          const idxOrder = swapPoolCoords.map((_, idx) => idx);
          shuffleInPlace(idxOrder, nextU32);

          for (const idxA of idxOrder) {
            const [r1, c1] = swapPoolCoords[idxA];
            const p1 = grid[r1][c1].person;
            const curA = seatConflictScoreAt(grid, rows, cols, r1, c1, p1, forbiddenSet);
            const partnerOrder = swapPoolCoords.map((_, idx) => idx);
            if (curA === 0) continue;
            shuffleInPlace(partnerOrder, nextU32);

            for (const idxB of partnerOrder) {
              if (idxA === idxB) continue;
              const [r2, c2] = swapPoolCoords[idxB];
              const p2 = grid[r2][c2].person;
              if (!p1 && !p2) continue;

              const before =
                seatConflictScoreAt(grid, rows, cols, r1, c1, p1, forbiddenSet) +
                seatConflictScoreAt(grid, rows, cols, r2, c2, p2, forbiddenSet) -
                (Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1 && isPairForbidden(p1, p2, forbiddenSet) ? 1 : 0);

              grid[r1][c1].person = p2;
              grid[r2][c2].person = p1;

              const after =
                seatConflictScoreAt(grid, rows, cols, r1, c1, p2, forbiddenSet) +
                seatConflictScoreAt(grid, rows, cols, r2, c2, p1, forbiddenSet) -
                (Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1 && isPairForbidden(p2, p1, forbiddenSet) ? 1 : 0);

              if (after < before) {
                improved = true;
                break;
              } else {
                grid[r1][c1].person = p1;
                grid[r2][c2].person = p2;
              }
            }
          }
          if (!improved) break;
        }
      }

      const conflicts = listConflicts(grid, rows, cols, forbiddenSet);
      if (!bestConflicts || conflicts.length < bestConflicts.length) {
        bestGrid = grid;
        bestUnseated = unseated;
        bestConflicts = conflicts;
        if (conflicts.length === 0) break;
      }
    }

    const seatedCount = roster.length - bestUnseated.length;
    return {
      ok: true,
      rows,
      cols,
      grid: bestGrid,
      activeSeatCount,
      blockedCount: blockedSet.size,
      pinnedCount: pinnedMap.size,
      seatedCount,
      unseated: bestUnseated,
      conflicts: bestConflicts || []
    };
  }

  // Oriented matrix according to perspective ('top' = student view facing podium at top; 'bottom' = teacher 180° rotated view)
  function getOrientedMatrix(result, perspective, labels = {}) {
    const { rows, cols, grid } = result;
    const isTeacher = perspective === 'bottom';
    const aisleLabel = labels.aisle || '—';
    const emptyLabel = labels.empty || '( )';
    const out = [];

    for (let vr = 0; vr < rows; vr++) {
      const r = isTeacher ? rows - 1 - vr : vr;
      const rowCells = [];
      for (let vc = 0; vc < cols; vc++) {
        const c = isTeacher ? cols - 1 - vc : vc;
        const cell = grid[r][c];
        rowCells.push({
          ...cell,
          displayRow: r + 1,
          displayCol: c + 1,
          text: cell.blocked ? aisleLabel : (cell.person ? cell.person.name : emptyLabel)
        });
      }
      out.push(rowCells);
    }
    return out;
  }

  function csvSafeCell(val) {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function formatSeatingPlainText(result, perspective, labels = {}) {
    const lines = [];
    const podiumLine = `[ ${labels.podium || 'PODIUM'} ]`;
    if (perspective !== 'bottom') lines.push(podiumLine);

    const matrix = getOrientedMatrix(result, perspective, labels);
    for (let vr = 0; vr < matrix.length; vr++) {
      const rNum = matrix[vr][0].displayRow;
      const rowStr = matrix[vr].map(c => c.text).join('\t');
      lines.push(`R${rNum}:\t${rowStr}`);
    }

    if (perspective === 'bottom') lines.push(podiumLine);
    if (result.unseated && result.unseated.length > 0) {
      lines.push(`${labels.unseatedPrefix || 'Unseated'}: ${result.unseated.map(p => p.name).join(', ')}`);
    }
    return lines.join('\n');
  }

  function formatSeatingCsv(result, perspective, labels = {}) {
    const isTeacher = perspective === 'bottom';
    const matrix = getOrientedMatrix(result, perspective, {
      aisle: labels.aisle || '—',
      empty: ''
    });

    const colHeaders = [''];
    for (let vc = 0; vc < result.cols; vc++) {
      const cNum = isTeacher ? result.cols - vc : vc + 1;
      colHeaders.push(`${labels.colPrefix || 'Col'} ${cNum}`);
    }

    const rows = [colHeaders.map(csvSafeCell).join(',')];
    for (let vr = 0; vr < matrix.length; vr++) {
      const rNum = matrix[vr][0].displayRow;
      const rowCells = [`${labels.rowPrefix || 'Row'} ${rNum}`, ...matrix[vr].map(cell => cell.text)];
      rows.push(rowCells.map(csvSafeCell).join(','));
    }

    if (result.unseated && result.unseated.length > 0) {
      rows.push([labels.unseatedPrefix || 'Unseated', ...result.unseated.map(p => p.name)].map(csvSafeCell).join(','));
    }

    return '\uFEFF' + rows.join('\r\n') + '\r\n';
  }

  function computeGridConflicts(grid, rows, cols, exclusionText) {
    const pairs = parseExclusions(exclusionText);
    const forbiddenSet = buildForbiddenSet(pairs);
    return listConflicts(grid, rows, cols, forbiddenSet);
  }

  function scoreCandidateSeat(grid, rows, cols, r, c, candidatePerson, exclusionText) {
    const pairs = parseExclusions(exclusionText);
    const forbiddenSet = buildForbiddenSet(pairs);
    return seatConflictScoreAt(grid, rows, cols, r, c, candidatePerson, forbiddenSet);
  }

  return {
    MAX_DIM,
    MAX_ROSTER,
    MAX_RULES,
    createCryptoPrng,
    randomIntBelow,
    normalizeDigits,
    stripLeadingNumbering,
    parseRoster,
    parseExclusions,
    validateSeatSpec,
    assignSeats,
    computeGridConflicts,
    scoreCandidateSeat,
    getOrientedMatrix,
    csvSafeCell,
    formatSeatingPlainText,
    formatSeatingCsv
  };
});
