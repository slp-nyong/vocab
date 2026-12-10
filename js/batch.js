// 어휘 놀이터 · 그림 일괄 등록
// 파일명을 어휘명과 자동 매칭하고, 등록 전 확인 테이블에서 관리자가 최종 확인한다.

import {
  $, el, esc, uid, toast, prepareImage, formatBytes, isImageFile,
} from './utils.js';
import { store, addAsset, removeAsset, saveWord, refreshStore } from './db.js?v=11';
import { POS_LIST, STATE_PRESETS, UNCATEGORIZED, CONTENTS } from './config.js';
import { placeholderArt } from './art.js';

const MAX_FILES = 80;

export function renderBatch(root) {
  root.innerHTML = '';
  const rows = [];
  let busy = false;

  const newPos = el('select', { class: 'select', 'aria-label': '신규 어휘 기본 품사' });
  POS_LIST.forEach((p) => newPos.append(el('option', { value: p }, [p])));
  const newCat = el('select', { class: 'select', 'aria-label': '신규 어휘 기본 범주' });
  const rebuildNewCats = () => {
    newCat.innerHTML = '';
    newCat.append(el('option', { value: UNCATEGORIZED }, [UNCATEGORIZED]));
    (store.categories[newPos.value] || []).forEach((c) => newCat.append(el('option', { value: c }, [c])));
  };
  newPos.addEventListener('change', rebuildNewCats);
  rebuildNewCats();

  const tableWrap = el('div');
  const summary = el('div', { class: 'batch-summary' });
  const applyBtn = el('button', { class: 'btn primary lg', type: 'button', disabled: 'disabled' }, ['선택한 그림 일괄 반영']);
  const clearBtn = el('button', { class: 'btn ghost', type: 'button' }, ['목록 비우기']);

  const input = el('input', { type: 'file', accept: 'image/png,image/svg+xml,image/webp,image/jpeg', multiple: 'multiple', class: 'sr-only' });
  const zone = el('div', { class: 'dropzone', tabindex: '0', role: 'button', 'aria-label': '그림 파일 선택' }, [
    el('div', { class: 'dropzone-icon', html: '🖼️' }),
    el('div', { class: 'dropzone-text', html: 'PNG · SVG · WebP 파일을 끌어다 놓거나 눌러서 선택하세요' }),
    el('div', { class: 'dropzone-sub', html: '파일명이 어휘명과 같으면 자동으로 연결됩니다 · 예: 사과.png, 사과_자른.png' }),
    input,
  ]);

  zone.addEventListener('click', () => input.click());
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('dragover'); }));
  zone.addEventListener('drop', (e) => handleFiles(Array.from(e.dataTransfer?.files || []).filter(isImageFile)));
  input.addEventListener('change', () => {
    handleFiles(Array.from(input.files || []));
    input.value = '';
  });

  root.append(
    el('div', { class: 'panel panel-pad', style: 'margin-bottom:18px' }, [
      el('div', { class: 'panel-head' }, [
        el('div', { class: 'panel-title', html: '🖼️ 그림 일괄 등록' }),
        el('div', { style: 'display:flex; gap:8px; align-items:center' }, [
          el('span', { class: 'panel-note', html: `한 번에 최대 ${MAX_FILES}장 · 파일은 이 기기에만 저장됩니다` }),
          el('button', { class: 'btn tiny ghost', type: 'button', style: 'display:none', onclick: () => input.click(), id: 'batch-add-more' }, ['＋ 그림 더 추가']),
        ]),
      ]),
      zone,
      input,
    ]),
    summary,
    tableWrap,
    el('div', { class: 'batch-foot' }, [
      el('div', { class: 'batch-defaults' }, [
        el('span', { html: '신규 어휘 기본값' }),
        newPos,
        newCat,
      ]),
      el('div', { style: 'display:flex; gap:8px; flex-wrap:wrap' }, [clearBtn, applyBtn]),
    ]),
  );

  clearBtn.addEventListener('click', () => {
    rows.length = 0;
    renderTable();
  });

  async function handleFiles(files) {
    if (!files.length) return;
    if (rows.length + files.length > MAX_FILES) {
      toast(`한 번에 ${MAX_FILES}장까지 등록할 수 있어요`, 'warn');
      files = files.slice(0, MAX_FILES - rows.length);
    }
    busy = true;
    applyBtn.disabled = true;
    applyBtn.textContent = '파일 읽는 중…';
    for (const file of files) {
      try {
        const prepared = await prepareImage(file);
        const parsed = parseFilename(file.name);
        rows.push({
          key: uid('row'),
          fileName: file.name,
          fileSize: prepared.size || file.size,
          dataUrl: prepared.dataUrl,
          mime: prepared.mime,
          width: prepared.width,
          height: prepared.height,
          parsedWord: parsed.word,
          parsedState: parsed.state,
          wordId: parsed.match?.id || (parsed.word ? '__new__' : ''),
          role: parsed.state ? 'state' : 'default',
          stateName: parsed.state || '',
          action: 'replace',
          status: parsed.match ? (parsed.state ? 'auto-state' : 'auto') : 'new',
        });
      } catch (err) {
        toast(`${file.name}: ${err.message}`, 'error');
      }
    }
    busy = false;
    renderTable();
  }

  function renderSummary() {
    summary.innerHTML = '';
    const matchedN = rows.filter((r) => r.wordId && r.wordId !== '__new__').length;
    const stateN = rows.filter((r) => r.role === 'state' && r.wordId && r.wordId !== '__new__').length;
    const newN = rows.filter((r) => r.wordId === '__new__').length;
    const skipN = rows.filter((r) => !r.wordId).length;
    [
      ['전체', rows.length],
      ['기존 어휘 매칭', matchedN],
      ['상태 그림', stateN],
      ['신규 등록', newN],
      ['제외', skipN],
    ].forEach(([label, value]) => {
      summary.append(el('span', { class: 'summary-pill', html: `${label} <b>${value}</b>` }));
    });
    const active = rows.filter((r) => r.wordId && !(r.role === 'default' && r.action === 'keep'));
    applyBtn.disabled = busy || !active.length;
    applyBtn.textContent = active.length ? `${active.length}장 일괄 반영` : '선택한 그림 일괄 반영';
  }

  function renderTable() {
    tableWrap.innerHTML = '';
    renderSummary();
    const hasRows = rows.length > 0;
    zone.style.display = hasRows ? 'none' : '';
    const addMore = document.getElementById('batch-add-more');
    if (addMore) addMore.style.display = hasRows ? '' : 'none';
    if (!hasRows) return;

    const table = el('table', { class: 'batch-table' });
    const thead = el('thead', {}, [
      el('tr', {}, [
        el('th', {}, ['파일']),
        el('th', {}, ['연결할 어휘']),
        el('th', {}, ['그림 종류']),
        el('th', {}, ['상태 이름']),
        el('th', {}, ['기존 그림']),
        el('th', {}, ['확인']),
      ]),
    ]);
    const tbody = el('tbody');
    table.append(thead, tbody);

    rows.forEach((row) => {
      const tr = el('tr', { class: row.status === 'no-match' ? 'row-fail' : '' });

      const fileCell = el('div', { class: 'file-cell' }, [
        el('img', { src: row.dataUrl, alt: row.fileName }),
        el('div', {}, [
          el('div', { class: 'file-name', title: row.fileName, html: esc(row.fileName) }),
          el('div', { class: 'panel-note', html: formatBytes(row.fileSize) }),
        ]),
      ]);
      tr.append(el('td', {}, [fileCell]));

      // 어휘 선택
      const wordSelect = el('select', { class: 'select', 'aria-label': `${row.fileName} 연결 어휘` });
      wordSelect.append(el('option', { value: '' }, ['— 선택 안 함 —']));
      wordSelect.append(el('option', { value: '__new__' }, [`＋ 신규 어휘 '${row.parsedWord || ''}'`]));
      store.words.forEach((w) => {
        wordSelect.append(el('option', { value: w.id }, [`${w.word} (${w.pos})`]));
      });
      wordSelect.value = row.wordId;
      wordSelect.addEventListener('change', () => {
        row.wordId = wordSelect.value;
        if (row.wordId === '__new__' && !row.parsedWord) row.parsedWord = row.fileName.replace(/\.[^.]+$/, '');
        tr.classList.toggle('row-fail', !row.wordId);
        renderSummaryBadge();
        renderSummary();
      });
      tr.append(el('td', {}, [wordSelect]));

      // 그림 종류
      const roleSelect = el('select', { class: 'select', 'aria-label': `${row.fileName} 그림 종류` });
      [['default', '기본 그림'], ['state', '상태별 그림'], ['extra', '추가 그림']].forEach(([v, l]) => roleSelect.append(el('option', { value: v }, [l])));
      roleSelect.value = row.role;
      roleSelect.addEventListener('change', () => {
        row.role = roleSelect.value;
        if (row.role !== 'state') row.stateName = '';
        stateInput.disabled = row.role !== 'state';
        stateInput.style.opacity = row.role === 'state' ? '1' : '0.45';
        refreshActionOptions();
        renderSummaryBadge();
        renderSummary();
      });
      tr.append(el('td', {}, [roleSelect]));

      // 상태 이름
      const stateInput = el('input', {
        class: 'input', type: 'text', value: row.stateName, placeholder: '예: 자른',
        list: 'batch-state-list', 'aria-label': `${row.fileName} 상태 이름`,
      });
      stateInput.disabled = row.role !== 'state';
      stateInput.addEventListener('input', () => { row.stateName = stateInput.value.trim(); renderSummaryBadge(); });
      tr.append(el('td', {}, [stateInput]));

      // 기존 그림 처리
      const actionSelect = el('select', { class: 'select', 'aria-label': `${row.fileName} 기존 그림 처리` });
      function refreshActionOptions() {
        actionSelect.innerHTML = '';
        if (row.role === 'default') {
          actionSelect.append(el('option', { value: 'replace' }, ['교체']));
          actionSelect.append(el('option', { value: 'keep' }, ['유지']));
        } else {
          actionSelect.append(el('option', { value: 'replace' }, ['등록']));
        }
        actionSelect.value = row.action === 'keep' && row.role === 'default' ? 'keep' : 'replace';
        row.action = actionSelect.value;
      }
      actionSelect.addEventListener('change', () => { row.action = actionSelect.value; renderSummary(); });
      refreshActionOptions();
      tr.append(el('td', {}, [actionSelect]));

      // 확인 배지
      const badgeCell = el('td');
      function renderSummaryBadge() {
        badgeCell.innerHTML = '';
        if (!row.wordId) {
          badgeCell.append(el('span', { class: 'badge gray', html: '제외됨' }));
        } else if (row.wordId === '__new__') {
          badgeCell.append(el('span', { class: 'badge sun', html: '신규 등록' }));
        } else if (row.role === 'state') {
          badgeCell.append(el('span', { class: 'badge mint', html: `자동: ${row.stateName || '상태'}` }));
        } else if (row.status === 'auto') {
          badgeCell.append(el('span', { class: 'badge blue', html: '자동 매칭' }));
        } else {
          badgeCell.append(el('span', { class: 'badge', html: '직접 선택' }));
        }
        if (!row.action && row.role === 'default') badgeCell.append(el('span', { class: 'badge gray', html: ' 유지' }));
      }
      renderSummaryBadge();
      tr.append(badgeCell);

      tbody.append(tr);
    });

    const datalist = el('datalist', { id: 'batch-state-list' });
    STATE_PRESETS.forEach((s) => datalist.append(el('option', { value: s })));

    tableWrap.append(
      el('div', { class: 'panel-head', style: 'margin:0 0 10px' }, [
        el('div', { class: 'panel-title', html: '등록 전 확인' }),
        el('span', { class: 'panel-note', html: '매칭 결과를 눈으로 확인하고, 필요하면 드롭다운으로 직접 바꾸세요.' }),
      ]),
      el('div', { class: 'table-wrap' }, [table]),
      datalist,
    );
  }

  applyBtn.addEventListener('click', async () => {
    if (busy) return;
    const targets = rows.filter((r) => r.wordId && !(r.role === 'default' && r.action === 'keep'));
    if (!targets.length) return;
    const invalidState = targets.find((r) => r.role === 'state' && !r.stateName);
    if (invalidState) {
      toast(`'${invalidState.fileName}'의 상태 이름을 적어 주세요`, 'warn');
      return;
    }
    applyBtn.disabled = true;
    applyBtn.textContent = '반영 중…';
    let applied = 0;
    let newWords = 0;
    try {
      for (const row of targets) {
        let word;
        if (row.wordId === '__new__') {
          const name = (row.parsedWord || row.fileName.replace(/\.[^.]+$/, '')).trim();
          word = {
            id: uid('voc'),
            word: name,
            pos: newPos.value,
            category: newCat.value || UNCATEGORIZED,
            subCategory: '',
            places: ['주방'],
            images: { default: null, extra: [], states: {} },
            relatedVerbs: [],
            relatedConcepts: [],
            relatedObjects: [],
            contents: CONTENTS.map((c) => c.key),
            defaultSize: 100,
            defaultFlip: false,
            defaultRotation: 0,
            difficulty: 1,
            speechNote: '',
            memo: '그림 일괄 등록으로 추가됨',
            sortOrder: (store.words.length ? (store.words[store.words.length - 1].sortOrder || 0) : 0) + 1,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          await saveWord(word);
          newWords += 1;
        } else {
          word = store.words.find((w) => w.id === row.wordId);
        }
        if (!word) continue;

        if (row.role === 'default' && word.images.default) {
          await removeAsset(word.images.default);
          word.images.default = null;
        }
        if (row.role === 'state') {
          const oldId = word.images.states?.[row.stateName];
          if (oldId) {
            await removeAsset(oldId);
            delete word.images.states[row.stateName];
          }
        }

        const asset = {
          id: uid('img'),
          wordId: word.id,
          role: row.role,
          state: row.role === 'state' ? row.stateName : '',
          name: row.fileName,
          mime: row.mime,
          dataUrl: row.dataUrl,
          width: row.width,
          height: row.height,
          source: 'upload',
          createdAt: Date.now(),
        };
        await addAsset(asset);

        if (row.role === 'default') word.images.default = asset.id;
        else if (row.role === 'state') {
          word.images.states = { ...(word.images.states || {}), [row.stateName]: asset.id };
        } else {
          word.images.extra = [...(word.images.extra || []), asset.id];
        }
        await saveWord(word);
        applied += 1;
      }
      await refreshStore();
      const skipped = rows.length - targets.length;
      toast(`${applied}장을 반영했습니다${newWords ? ` (신규 어휘 ${newWords}개)` : ''}${skipped ? ` · ${skipped}장 제외` : ''}`, 'ok', 3600);
      rows.length = 0;
      renderTable();
      document.dispatchEvent(new CustomEvent('vocab:data-changed'));
    } catch (err) {
      console.error(err);
      toast(`반영 중 문제가 생겼습니다: ${err.message}`, 'error');
    } finally {
      applyBtn.disabled = false;
      renderSummary();
    }
  });

  renderTable();
}

/* 파일명 → 어휘명 + 상태 추정 */
export function parseFilename(fileName) {
  const base = String(fileName).replace(/\.[^.]+$/, '').trim();
  const parts = base.split(/[_\-\s]+/).filter(Boolean);
  const first = parts[0] || base;
  const second = parts.length > 1 ? parts.slice(1).join(' ') : '';

  const normalized = (s) => s.replace(/\s+/g, '');
  const findWord = (name) => {
    const target = normalized(name);
    return store.words.find((w) => normalized(w.word) === target)
      || store.words.find((w) => target.startsWith(normalized(w.word)) && normalized(w.word).length >= 2);
  };

  let match = findWord(first);

  // '열린_냉장고', '씻은_사과'처럼 상태 이름이 앞에 오는 파일명
  const knownStates = new Set([
    ...STATE_PRESETS,
    ...store.words.flatMap((w) => Object.keys(w.images?.states || {})),
  ]);
  if (!match && second && knownStates.has(first)) {
    const prefixMatch = findWord(second);
    if (prefixMatch) {
      return {
        word: prefixMatch.word,
        state: normalized(first),
        match: prefixMatch,
      };
    }
  }

  const looksState = second && (knownStates.has(second) || second.length <= 4);
  return {
    word: match ? match.word : first,
    state: looksState ? second.replace(/\s+/g, '') : '',
    match: match || null,
  };
}
