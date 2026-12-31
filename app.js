'use strict';

(() => {
  const el = id => document.getElementById(id);
  const langStorageKey = 'seat-draw.language';
  const prefsStorageKey = 'seat-draw.prefs';

  const languageSelect = el('language');
  const helpDialog = el('helpDialog');
  const toast = el('toast');

  const podiumViewGroup = el('podiumViewGroup');
  const viewStudentBtn = el('viewStudentBtn');
  const viewTeacherBtn = el('viewTeacherBtn');
  const seatSummary = el('seatSummary');
  const resetPinsBtn = el('resetPinsBtn');
  const conflictNotice = el('conflictNotice');
  const seatChartSection = el('seatChartSection');
  const podiumTopBar = el('podiumTopBar');
  const podiumBottomBar = el('podiumBottomBar');
  const seatGrid = el('seatGrid');
  const unseatedBar = el('unseatedBar');
  const manualCopyBox = el('manualCopyBox');
  const manualCopyArea = el('manualCopyArea');
  const validationMsg = el('validationMsg');

  const drawSeatsBtn = el('drawSeatsBtn');
  const copyChartBtn = el('copyChartBtn');
  const exportCsvBtn = el('exportCsvBtn');
  const printChartBtn = el('printChartBtn');

  const settingsPanel = el('settingsPanel');
  const rowsInput = el('rowsInput');
  const rowsDec = el('rowsDec');
  const rowsInc = el('rowsInc');
  const colsInput = el('colsInput');
  const colsDec = el('colsDec');
  const colsInc = el('colsInc');
  const fillFrontToggle = el('fillFrontToggle');
  const rosterInput = el('rosterInput');
  const rosterCountBadge = el('rosterCountBadge');
  const loadSampleBtn = el('loadSampleBtn');
  const clearRosterBtn = el('clearRosterBtn');
  const undoRosterBtn = el('undoRosterBtn');
  const exclusionInput = el('exclusionInput');

  let toastTimer = 0;
  function showToast(message, durationMs = 1800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message ?? '');
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  let choice = '';
  try { choice = matchLanguage(new URLSearchParams(location.search).get('lang')) || ''; } catch {}
  if (!choice) {
    try { choice = matchLanguage(localStorage.getItem(langStorageKey)) || ''; } catch {}
  }

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function T() {
    return messages[currentLang()] || messages.en;
  }

  function fmt(template, vars = {}) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  }

  el('version').textContent = typeof RELEASE === 'string' ? RELEASE : 'v001';
  languageSelect.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    languageSelect.add(new Option(text.name, code));
  }

  let sharedCryptoNext = null;
  function getCryptoNext() {
    if (!sharedCryptoNext) sharedCryptoNext = SeatCore.createCryptoPrng(globalThis.crypto);
    return sharedCryptoNext;
  }

  let perspective = 'top'; // 'top' | 'bottom'
  let blockedSeats = new Set(); // "r,c"
  let pinnedSeats = new Map(); // "r,c" -> personKey
  let currentResult = null;
  let isValidState = true;
  let isUsingSample = true;
  let rosterBackup = null;
  let hasUserInteracted = false;

  globalThis.webAppCanReload = () => !hasUserInteracted && isUsingSample && blockedSeats.size === 0 && pinnedSeats.size === 0;

  function setPerspectiveUI(nextView) {
    perspective = nextView === 'bottom' ? 'bottom' : 'top';
    viewStudentBtn.setAttribute('aria-checked', perspective === 'top' ? 'true' : 'false');
    viewTeacherBtn.setAttribute('aria-checked', perspective === 'bottom' ? 'true' : 'false');
    podiumTopBar.hidden = perspective !== 'top';
    podiumBottomBar.hidden = perspective !== 'bottom';
  }

  function loadSafePrefs() {
    try {
      const raw = localStorage.getItem(prefsStorageKey);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (typeof p.rows === 'number' && p.rows >= 1 && p.rows <= SeatCore.MAX_DIM) rowsInput.value = String(p.rows);
          if (typeof p.cols === 'number' && p.cols >= 1 && p.cols <= SeatCore.MAX_DIM) colsInput.value = String(p.cols);
          if (typeof p.fillFront === 'boolean') fillFrontToggle.checked = p.fillFront;
          if (p.perspective === 'top' || p.perspective === 'bottom') setPerspectiveUI(p.perspective);
        }
      }
    } catch {}
    rosterInput.value = T().sampleRoster;
    isUsingSample = true;
  }

  function saveSafePrefs() {
    const r = Number(SeatCore.normalizeDigits(rowsInput.value));
    const c = Number(SeatCore.normalizeDigits(colsInput.value));
    try {
      localStorage.setItem(prefsStorageKey, JSON.stringify({
        schemaVersion: 1,
        rows: Number.isInteger(r) && r >= 1 && r <= SeatCore.MAX_DIM ? r : 3,
        cols: Number.isInteger(c) && c >= 1 && c <= SeatCore.MAX_DIM ? c : 4,
        fillFront: fillFrontToggle.checked,
        perspective
      }));
    } catch {}
  }

  function syncStepperButtons() {
    const rStr = SeatCore.normalizeDigits(rowsInput.value);
    const cStr = SeatCore.normalizeDigits(colsInput.value);
    const rVal = /^\d+$/.test(rStr) ? Number(rStr) : NaN;
    const cVal = /^\d+$/.test(cStr) ? Number(cStr) : NaN;
    rowsDec.disabled = Number.isInteger(rVal) && rVal <= 1;
    rowsInc.disabled = Number.isInteger(rVal) && rVal >= SeatCore.MAX_DIM;
    colsDec.disabled = Number.isInteger(cVal) && cVal <= 1;
    colsInc.disabled = Number.isInteger(cVal) && cVal >= SeatCore.MAX_DIM;
  }

  function updateRosterBadge() {
    const items = SeatCore.parseRoster(rosterInput.value);
    rosterCountBadge.textContent = fmt(T().peopleBadge, { n: items.length });
    clearRosterBtn.disabled = !rosterInput.value.trim();
  }

  function describeValidationError(res) {
    const t = T();
    switch (res.code) {
      case 'ERR_BAD_ROWS':
      case 'ERR_BAD_COLS':
        return fmt(t.errBadDim, { max: res.max });
      case 'ERR_EMPTY_ROSTER':
        return t.errEmptyRoster;
      case 'ERR_TOO_MANY_PEOPLE':
        return fmt(t.errTooManyPeople, { max: res.max });
      case 'ERR_TOO_MANY_RULES':
        return fmt(t.errTooManyRules, { max: res.max });
      case 'ERR_NO_ACTIVE_SEATS':
      default:
        return t.errNoActiveSeats;
    }
  }

  function onSeatCellClick(cell) {
    if (!isValidState || !currentResult) return;
    const t = T();
    hasUserInteracted = true;
    const sk = cell.key;
    const totalCells = currentResult.rows * currentResult.cols;

    if (cell.blocked) {
      // Aisle -> Normal seat (auto-seat first waitlisted person if any)
      blockedSeats.delete(sk);
      pinnedSeats.delete(sk);
      cell.blocked = false;
      cell.pinned = false;
      cell.person = null;
      currentResult.activeSeatCount++;
      currentResult.blockedCount--;
      if (currentResult.unseated && currentResult.unseated.length > 0) {
        cell.person = currentResult.unseated.shift();
        currentResult.seatedCount++;
      }
      currentResult.conflicts = SeatCore.computeGridConflicts(
        currentResult.grid,
        currentResult.rows,
        currentResult.cols,
        exclusionInput.value
      );
      renderSeatingChart();
      return;
    }

    if (cell.person && !cell.pinned) {
      // Occupied unlocked -> Pin person here
      pinnedSeats.set(sk, cell.person.key);
      cell.pinned = true;
      currentResult.pinnedCount = pinnedSeats.size;
      renderSeatingChart();
      return;
    }

    // Either pinned occupied OR empty normal desk -> try marking as Aisle (unless last active seat)
    const activeRemaining = totalCells - blockedSeats.size;
    if (activeRemaining <= 1) {
      if (cell.pinned) {
        pinnedSeats.delete(sk);
        cell.pinned = false;
        currentResult.pinnedCount = pinnedSeats.size;
        renderSeatingChart();
      } else {
        showToast(t.errMinOneSeatToast);
      }
      return;
    }

    // If marking an occupied seat as aisle, relocate person to the lowest-conflict empty active desk (or waitlist)
    const displacedPerson = cell.person;
    pinnedSeats.delete(sk);
    blockedSeats.add(sk);
    cell.blocked = true;
    cell.pinned = false;
    cell.person = null;
    currentResult.pinnedCount = pinnedSeats.size;
    currentResult.blockedCount = blockedSeats.size;
    currentResult.activeSeatCount = totalCells - blockedSeats.size;

    if (displacedPerson) {
      let bestTarget = null;
      let bestScore = Infinity;
      for (let r = 0; r < currentResult.rows; r++) {
        for (let c = 0; c < currentResult.cols; c++) {
          const target = currentResult.grid[r][c];
          if (!target.blocked && !target.person) {
            const sc = SeatCore.scoreCandidateSeat(
              currentResult.grid,
              currentResult.rows,
              currentResult.cols,
              r,
              c,
              displacedPerson,
              exclusionInput.value
            );
            if (sc < bestScore) {
              bestScore = sc;
              bestTarget = target;
              if (sc === 0) break;
            }
          }
        }
        if (bestScore === 0) break;
      }
      if (bestTarget) {
        bestTarget.person = displacedPerson;
      } else {
        currentResult.unseated.push(displacedPerson);
        currentResult.seatedCount = Math.max(0, currentResult.seatedCount - 1);
      }
    }

    currentResult.conflicts = SeatCore.computeGridConflicts(
      currentResult.grid,
      currentResult.rows,
      currentResult.cols,
      exclusionInput.value
    );
    renderSeatingChart();
  }

  function renderSeatingChart() {
    const t = T();
    seatGrid.replaceChildren();

    const hasCustomMasks = blockedSeats.size > 0 || pinnedSeats.size > 0;
    resetPinsBtn.hidden = !hasCustomMasks;
    seatChartSection.classList.toggle('is-dimmed', !isValidState);

    if (!isValidState || !currentResult) {
      seatSummary.textContent = '—';
      conflictNotice.hidden = true;
      unseatedBar.hidden = true;
      drawSeatsBtn.disabled = true;
      copyChartBtn.disabled = true;
      exportCsvBtn.disabled = true;
      printChartBtn.disabled = true;
      return;
    }

    drawSeatsBtn.disabled = false;
    copyChartBtn.disabled = false;
    exportCsvBtn.disabled = false;
    printChartBtn.disabled = false;

    seatSummary.textContent = fmt(t.summarySeats, {
      seated: currentResult.seatedCount,
      seats: currentResult.activeSeatCount
    });

    if (currentResult.conflicts && currentResult.conflicts.length > 0) {
      conflictNotice.textContent = fmt(t.unresolvedConflictsNote, { n: currentResult.conflicts.length });
      conflictNotice.hidden = false;
    } else {
      conflictNotice.hidden = true;
    }

    if (currentResult.unseated && currentResult.unseated.length > 0) {
      unseatedBar.textContent = fmt(t.unseatedNote, {
        n: currentResult.unseated.length,
        names: currentResult.unseated.map(p => p.name).join(', ')
      });
      unseatedBar.hidden = false;
    } else {
      unseatedBar.hidden = true;
    }

    seatGrid.style.gridTemplateColumns = `repeat(${currentResult.cols}, minmax(68px, 1fr))`;

    const matrix = SeatCore.getOrientedMatrix(currentResult, perspective, {
      aisle: t.aisleLabel,
      empty: t.emptyLabel
    });

    const frag = document.createDocumentFragment();
    for (let vr = 0; vr < matrix.length; vr++) {
      for (let vc = 0; vc < matrix[vr].length; vc++) {
        const cellMeta = matrix[vr][vc];
        const origCell = currentResult.grid[cellMeta.r][cellMeta.c];

        const btn = document.createElement('button');
        btn.type = 'button';
        let cls = 'seat-cell';
        if (origCell.blocked) cls += ' is-aisle';
        else if (origCell.pinned) cls += ' is-pinned';
        else if (!origCell.person) cls += ' is-empty-desk';
        btn.className = cls;

        const coord = document.createElement('span');
        coord.className = 'seat-coord';
        coord.dir = 'ltr';
        const coordStr = `${cellMeta.displayRow}-${cellMeta.displayCol}`;
        coord.textContent = origCell.pinned ? `◆ ${coordStr}` : coordStr;

        const label = document.createElement('span');
        label.className = 'seat-person';
        label.textContent = origCell.blocked
          ? t.aisleLabel
          : (origCell.person ? origCell.person.name : t.emptyLabel);

        btn.setAttribute('aria-label', `${coordStr}: ${label.textContent}`);
        btn.onclick = () => onSeatCellClick(origCell);

        btn.append(coord, label);
        frag.append(btn);
      }
    }
    seatGrid.append(frag);
  }

  function runDraw(recordInteraction = true) {
    manualCopyBox.hidden = true;
    syncStepperButtons();
    updateRosterBadge();

    rowsInput.removeAttribute('aria-invalid');
    colsInput.removeAttribute('aria-invalid');
    rosterInput.removeAttribute('aria-invalid');
    exclusionInput.removeAttribute('aria-invalid');

    const v = SeatCore.validateSeatSpec({
      rows: rowsInput.value,
      cols: colsInput.value,
      rosterText: rosterInput.value,
      exclusionText: exclusionInput.value,
      blockedSeats,
      pinnedSeats,
      fillFrontFirst: fillFrontToggle.checked
    });

    if (!v.ok) {
      isValidState = false;
      currentResult = null;
      if (v.field === 'rows') rowsInput.setAttribute('aria-invalid', 'true');
      if (v.field === 'cols') colsInput.setAttribute('aria-invalid', 'true');
      if (v.field === 'roster') rosterInput.setAttribute('aria-invalid', 'true');
      if (v.field === 'rules') exclusionInput.setAttribute('aria-invalid', 'true');
      validationMsg.textContent = describeValidationError(v);
      validationMsg.hidden = false;
      renderSeatingChart();
      return;
    }

    // Keep pruned sets synchronized with current grid & roster
    blockedSeats = v.spec.blockedSet;
    pinnedSeats = v.spec.pinnedMap;

    if (recordInteraction) hasUserInteracted = true;

    let res;
    try {
      res = SeatCore.assignSeats(v.spec, getCryptoNext());
    } catch (err) {
      if (err && err.code === 'ERR_NO_WEB_CRYPTO') {
        isValidState = false;
        currentResult = null;
        validationMsg.textContent = T().errNoCrypto;
        validationMsg.hidden = false;
        renderSeatingChart();
      }
      return;
    }

    isValidState = true;
    currentResult = res;
    validationMsg.hidden = true;
    validationMsg.textContent = '';
    saveSafePrefs();
    renderSeatingChart();
  }

  // R151 / R189 / R259: Three-tier honest copy
  let activeCopySeq = 0;
  async function copyTextHonest(textToCopy, successMsg) {
    const t = T();
    const str = String(textToCopy ?? '');
    if (!str) return false;
    const mySeq = ++activeCopySeq;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        if (mySeq !== activeCopySeq) return false;
        manualCopyBox.hidden = true;
        showToast(successMsg || t.copiedToast);
        return true;
      } catch {
        if (mySeq !== activeCopySeq) return false;
      }
    }

    const prevFocus = document.activeElement;
    let execOk = false;
    try {
      const area = document.createElement('textarea');
      area.value = str;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '0';
      area.style.opacity = '0';
      document.body.append(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, area.value.length);
      execOk = document.execCommand('copy') === true;
      area.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch {}
      }
    } catch {
      execOk = false;
    }

    if (mySeq !== activeCopySeq) return false;
    if (execOk) {
      manualCopyBox.hidden = true;
      showToast(successMsg || t.copiedToast);
      return true;
    }

    manualCopyArea.value = str;
    manualCopyBox.hidden = false;
    try {
      manualCopyArea.focus();
      manualCopyArea.select();
    } catch {}
    showToast(t.copyFailedToast, 2600);
    return false;
  }

  function translate() {
    const code = currentLang();
    const t = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appName;

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', t.shortName || t.appName);

    const manifestLink = el('manifestLink');
    if (manifestLink && location.protocol !== 'file:') {
      manifestLink.setAttribute('href', code === 'en' ? './manifest.webmanifest' : `./manifest-${code}.webmanifest`);
    }

    languageSelect.options[0].textContent = t.auto;
    languageSelect.value = choice || 'auto';

    el('language').setAttribute('aria-label', t.language);
    el('help').setAttribute('aria-label', t.help);
    el('close').setAttribute('aria-label', t.close);
    el('share').setAttribute('aria-label', t.share);
    rowsDec.setAttribute('aria-label', t.decRowsAria);
    rowsInc.setAttribute('aria-label', t.incRowsAria);
    colsDec.setAttribute('aria-label', t.decColsAria);
    colsInc.setAttribute('aria-label', t.incColsAria);
    if (settingsPanel && t.settingsAria) settingsPanel.setAttribute('aria-label', t.settingsAria);
    if (podiumViewGroup && t.perspectiveAria) podiumViewGroup.setAttribute('aria-label', t.perspectiveAria);
    exclusionInput.setAttribute('placeholder', t.exclusionPlaceholder || '');

    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key]) node.textContent = t[key];
    }

    if (isUsingSample && pinnedSeats.size === 0) {
      rosterInput.value = t.sampleRoster;
      updateRosterBadge();
      runDraw(false);
    } else if (!currentResult) {
      runDraw(false);
    } else {
      updateRosterBadge();
      if (!isValidState) {
        const v = SeatCore.validateSeatSpec({
          rows: rowsInput.value,
          cols: colsInput.value,
          rosterText: rosterInput.value,
          exclusionText: exclusionInput.value,
          blockedSeats,
          pinnedSeats,
          fillFrontFirst: fillFrontToggle.checked
        });
        if (!v.ok) validationMsg.textContent = describeValidationError(v);
      }
      renderSeatingChart();
    }

    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb && location.protocol !== 'file:') {
      const ver = typeof RELEASE === 'string' ? RELEASE : '';
      const params = new URLSearchParams({ app: 'seat-draw', v: ver, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
  }

  languageSelect.onchange = () => {
    choice = matchLanguage(languageSelect.value) || '';
    try {
      if (choice) localStorage.setItem(langStorageKey, choice);
      else localStorage.removeItem(langStorageKey);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };

  window.addEventListener('languagechange', () => {
    if (!choice) translate();
  });

  el('help').onclick = () => helpDialog.showModal();

  // R053 / R242: Share clean URL only (never leak classroom roster)
  el('share').onclick = async () => {
    const t = T();
    const url = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
    const text = t.appName;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(url ? { title: t.appName, text, url } : { title: t.appName, text });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyTextHonest(url ? `${text}\n${url}` : text, t.shareCopied);
  };

  for (const btn of [viewStudentBtn, viewTeacherBtn]) {
    btn.onclick = () => {
      if (btn.dataset.view === perspective) return;
      hasUserInteracted = true;
      setPerspectiveUI(btn.dataset.view);
      saveSafePrefs();
      renderSeatingChart();
    };
  }

  resetPinsBtn.onclick = () => {
    blockedSeats.clear();
    pinnedSeats.clear();
    hasUserInteracted = true;
    runDraw(true);
  };

  drawSeatsBtn.onclick = () => runDraw(true);

  copyChartBtn.onclick = () => {
    if (!isValidState || !currentResult) return;
    const t = T();
    const plain = SeatCore.formatSeatingPlainText(currentResult, perspective, {
      podium: t.podiumLabel,
      aisle: t.aisleLabel,
      empty: t.emptyLabel,
      unseatedPrefix: t.unseatedPrefix
    });
    copyTextHonest(plain);
  };

  exportCsvBtn.onclick = () => {
    if (!isValidState || !currentResult) return;
    const t = T();
    const csv = SeatCore.formatSeatingCsv(currentResult, perspective, {
      rowPrefix: t.csvRow,
      colPrefix: t.csvCol,
      aisle: t.aisleLabel,
      unseatedPrefix: t.unseatedPrefix
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `seating-chart-${currentResult.rows}x${currentResult.cols}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(t.exportedCsvToast);
  };

  printChartBtn.onclick = () => {
    if (!isValidState || !currentResult) return;
    if (typeof window.print === 'function') window.print();
  };

  function adjustDim(inputEl, delta) {
    const norm = SeatCore.normalizeDigits(inputEl.value);
    const cur = /^\d+$/.test(norm) ? Number(norm) : 3;
    const next = Math.min(SeatCore.MAX_DIM, Math.max(1, cur + delta));
    inputEl.value = String(next);
    runDraw(true);
  }

  rowsDec.onclick = () => adjustDim(rowsInput, -1);
  rowsInc.onclick = () => adjustDim(rowsInput, 1);
  colsDec.onclick = () => adjustDim(colsInput, -1);
  colsInc.onclick = () => adjustDim(colsInput, 1);

  rowsInput.addEventListener('input', () => runDraw(true));
  colsInput.addEventListener('input', () => runDraw(true));
  fillFrontToggle.onchange = () => runDraw(true);

  rosterInput.addEventListener('input', () => {
    hasUserInteracted = true;
    isUsingSample = false;
    rosterBackup = null;
    undoRosterBtn.hidden = true;
    runDraw(true);
  });

  exclusionInput.addEventListener('input', () => {
    hasUserInteracted = true;
    runDraw(true);
  });

  loadSampleBtn.onclick = () => {
    hasUserInteracted = true;
    if (!isUsingSample && rosterInput.value.trim()) {
      rosterBackup = {
        roster: rosterInput.value,
        exclusions: exclusionInput.value,
        blocked: [...blockedSeats],
        pinned: [...pinnedSeats.entries()],
        wasSample: false
      };
      undoRosterBtn.hidden = false;
    } else if (!(rosterBackup && !rosterBackup.wasSample)) {
      rosterBackup = null;
      undoRosterBtn.hidden = true;
    }
    blockedSeats.clear();
    pinnedSeats.clear();
    rosterInput.value = T().sampleRoster;
    exclusionInput.value = '';
    isUsingSample = true;
    runDraw(true);
  };

  clearRosterBtn.onclick = () => {
    if (!rosterInput.value.trim()) return;
    hasUserInteracted = true;
    rosterBackup = {
      roster: rosterInput.value,
      exclusions: exclusionInput.value,
      blocked: [...blockedSeats],
      pinned: [...pinnedSeats.entries()],
      wasSample: isUsingSample
    };
    pinnedSeats.clear();
    rosterInput.value = '';
    isUsingSample = false;
    undoRosterBtn.hidden = false;
    runDraw(true);
  };

  undoRosterBtn.onclick = () => {
    if (!rosterBackup) return;
    rosterInput.value = rosterBackup.roster;
    exclusionInput.value = rosterBackup.exclusions || '';
    blockedSeats = new Set(rosterBackup.blocked || []);
    pinnedSeats = new Map(rosterBackup.pinned || []);
    isUsingSample = rosterBackup.wasSample;
    rosterBackup = null;
    undoRosterBtn.hidden = true;
    runDraw(true);
  };

  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat) return;
    if (helpDialog.open) return;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SUMMARY', 'A'].includes(tag)) return;
    if (!drawSeatsBtn.disabled) {
      e.preventDefault();
      runDraw(true);
    }
  });

  loadSafePrefs();
  translate();
})();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
