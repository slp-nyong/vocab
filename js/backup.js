// 어휘 놀이터 · 백업과 복원
// 전체 DB(어휘 + 그림 + 배경 + 범주)를 JSON 한 파일로 내보내고, 병합/덮어쓰기로 복원한다.

import {
  el, esc, toast, downloadJson, formatBytes, confirmDialog, typedConfirm, formatDate,
} from './utils.js';
import {
  store, exportPayload, importPayload, validatePayload, resetToSeed, stats, storageEstimate,
} from './db.js?v=15';
import { refreshAdminCounts } from './admin.js';

export async function renderBackup(root) {
  root.innerHTML = '';
  const s = stats();
  const usage = await storageEstimate();

  const tiles = el('div', { class: 'stat-tiles' }, [
    tile('어휘', s.words, '개'),
    tile('그림', s.images, '장'),
    tile('배경', s.backgrounds, '종'),
    tile('의미 범주', s.categories, '개'),
  ]);

  // ---------------- 내보내기 ----------------
  const exportBtn = el('button', { class: 'btn primary lg', type: 'button' }, ['⬇ JSON 백업 파일 내려받기']);
  exportBtn.addEventListener('click', async () => {
    exportBtn.disabled = true;
    exportBtn.textContent = '만드는 중…';
    try {
      const payload = await exportPayload();
      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
      downloadJson(`어휘놀이터_백업_${stamp}.json`, payload);
      const size = new Blob([JSON.stringify(payload)]).size;
      toast(`백업 파일을 만들었습니다 (${formatBytes(size)})`, 'ok', 3400);
    } catch (err) {
      console.error(err);
      toast(`백업을 만들지 못했습니다: ${err.message}`, 'error');
    } finally {
      exportBtn.disabled = false;
      exportBtn.textContent = '⬇ JSON 백업 파일 내려받기';
    }
  });

  const exportCard = el('div', { class: 'panel panel-pad' }, [
    el('div', { class: 'panel-head' }, [
      el('div', { class: 'panel-title', html: '⬇ 백업 내보내기' }),
      el('span', { class: 'badge mint', html: 'JSON 1개 파일' }),
    ]),
    el('p', { class: 'page-sub', style: 'margin-bottom:14px', html: '어휘, 업로드한 그림, 배경, 범주 설정을 <b>하나의 JSON 파일</b>로 저장합니다. 이 파일만 있으면 다른 기기에서도 그대로 복원할 수 있습니다.' }),
    el('div', { style: 'display:flex; gap:6px; flex-wrap:wrap; margin-bottom:16px' }, [
      el('span', { class: 'badge pink', html: `어휘 ${s.words}개` }),
      el('span', { class: 'badge blue', html: `그림 ${s.images}장` }),
      el('span', { class: 'badge mint', html: `배경 ${s.backgrounds}종` }),
      el('span', { class: 'badge', html: `범주 ${s.categories}개` }),
    ]),
    exportBtn,
    el('p', { class: 'field-hint', style: 'margin-top:10px', html: '그림은 파일 안에 데이터로 함께 들어갑니다. 아이 사진이나 실제 그림이 많으면 파일이 커질 수 있어요.' }),
  ]);

  // ---------------- 가져오기 ----------------
  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only' });
  const fileInfo = el('div');
  let parsed = null;
  let importMode = 'merge';

  const pickBtn = el('button', { class: 'btn ghost', type: 'button' }, ['📂 백업 파일 선택']);
  pickBtn.addEventListener('click', () => fileInput.click());

  const applyImport = el('button', { class: 'btn primary', type: 'button', disabled: 'disabled' }, ['복원 실행']);
  applyImport.addEventListener('click', async () => {
    if (!parsed) return;
    const problem = validatePayload(parsed);
    if (problem) { toast(problem, 'error'); return; }
    const ok = await confirmDialog({
      title: importMode === 'overwrite' ? '전체 덮어쓰기로 복원할까요?' : '기존 데이터에 병합할까요?',
      message: importMode === 'overwrite'
        ? `지금 이 기기의 데이터(${store.words.length}개 어휘)를 모두 지우고 백업 파일(${parsed.words.length}개 어휘)로 바꿉니다. 되돌릴 수 없으니 먼저 현재 데이터를 내보내 두세요.`
        : `지금 데이터는 그대로 두고, 백업 파일에만 있는 어휘·그림·배경을 추가합니다. 같은 ID의 항목은 기존 것이 유지됩니다.`,
      confirmText: importMode === 'overwrite' ? '덮어쓰기' : '병합',
      danger: importMode === 'overwrite',
    });
    if (!ok) return;
    applyImport.disabled = true;
    applyImport.textContent = '복원 중…';
    try {
      const result = await importPayload(parsed, importMode);
      toast(`복원 완료: 어휘 ${result.words}개 · 그림 ${result.assets}장 · 배경 ${result.backgrounds}종`, 'ok', 4000);
      parsed = null;
      fileInfo.innerHTML = '';
      applyImport.textContent = '복원 실행';
      refreshAdminCounts();
      renderBackup(root);
      document.dispatchEvent(new CustomEvent('vocab:data-changed'));
    } catch (err) {
      console.error(err);
      toast(`복원하지 못했습니다: ${err.message}`, 'error');
      applyImport.disabled = false;
      applyImport.textContent = '복원 실행';
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    fileInfo.innerHTML = '';
    parsed = null;
    applyImport.disabled = true;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const problem = validatePayload(payload);
      if (problem) throw new Error(problem);
      parsed = payload;
      fileInfo.append(el('div', { class: 'import-file' }, [
        el('span', { html: '📄' }),
        el('div', {}, [
          el('b', { html: esc(file.name) }),
          el('div', { class: 'panel-note', html: `${formatBytes(file.size)} · 어휘 ${payload.words.length}개 · 그림 ${(payload.assets || []).length}장 · 배경 ${(payload.backgrounds || []).length}종${payload.exportedAt ? ` · ${formatDate(payload.exportedAt)} 백업` : ''}` }),
        ]),
      ]));
      const radios = el('div', { class: 'radio-row' }, [
        radioCard('merge', '기존 유지 병합', '지금 데이터에 백업의 새 항목만 추가합니다. 같은 ID는 기존 것을 유지합니다.'),
        radioCard('overwrite', '전체 덮어쓰기', '지금 데이터를 모두 지우고 백업 파일 상태로 되돌립니다.', true),
      ]);
      fileInfo.append(el('div', { class: 'field' }, [el('div', { class: 'field-label', html: '복원 방식' }), radios]));
      applyImport.disabled = false;

      function radioCard(value, title, desc, danger = false) {
        const input = el('input', { type: 'radio', name: 'import-mode', value, checked: value === 'merge' ? 'checked' : null });
        input.addEventListener('change', () => { if (input.checked) importMode = value; });
        return el('label', { class: 'radio-card' }, [input, el('div', {}, [
          el('div', { class: 'rc-title', html: `${danger ? '⚠️ ' : ''}${title}` }),
          el('div', { class: 'rc-desc', html: desc }),
        ])]);
      }
    } catch (err) {
      fileInfo.append(el('div', { class: 'import-file', style: 'background:#fdeae8; color:#b23f36' }, [
        el('span', { html: '⚠️' }),
        el('div', { html: `이 파일을 백업으로 읽을 수 없습니다: ${esc(err.message)}` }),
      ]));
      toast('백업 파일을 읽을 수 없습니다', 'error');
    } finally {
      fileInput.value = '';
    }
  });

  const importCard = el('div', { class: 'panel panel-pad' }, [
    el('div', { class: 'panel-head' }, [
      el('div', { class: 'panel-title', html: '⬆ 백업 가져오기 · 복원' }),
      el('span', { class: 'badge sun', html: '병합 / 덮어쓰기' }),
    ]),
    el('p', { class: 'page-sub', style: 'margin-bottom:14px', html: '다른 기기에서 내보낸 JSON 백업을 불러옵니다. 복원 전에 현재 데이터를 먼저 내보내 두면 안전합니다.' }),
    el('div', { class: 'import-box' }, [pickBtn, fileInput, fileInfo]),
    el('div', { style: 'margin-top:14px; display:flex; justify-content:flex-end' }, [applyImport]),
  ]);

  // ---------------- 초기화 ----------------
  const resetBtn = el('button', { class: 'btn danger', type: 'button' }, ['초기 시드로 되돌리기']);
  resetBtn.addEventListener('click', async () => {
    const ok = await typedConfirm({
      title: '정말 초기화할까요?',
      message: `지금 등록된 <b>어휘 ${store.words.length}개 · 그림 ${s.images}장 · 배경 ${s.backgrounds}종</b>이 모두 사라지고, 처음 배포 때의 주방 어휘 72개와 배경 2종으로 돌아갑니다. 업로드한 그림은 복구할 수 없습니다.`,
      keyword: '초기화',
      confirmText: '초기 시드로 되돌리기',
    });
    if (!ok) return;
    await resetToSeed();
    toast('초기 시드 데이터로 되돌렸습니다', 'ok', 3200);
    refreshAdminCounts();
    renderBackup(root);
    document.dispatchEvent(new CustomEvent('vocab:data-changed'));
  });

  const resetCard = el('div', { class: 'danger-zone' }, [
    el('div', { class: 'panel-title', html: '⚠️ 초기 시드로 되돌리기' }),
    el('p', { class: 'field-hint', style: 'margin:8px 0 14px', html: '실수로 지웠을 때 처음 상태로 돌아가는 기능입니다. 되돌리기 전에 꼭 백업 파일을 내려받아 두세요.' }),
    resetBtn,
  ]);

  root.append(
    el('div', { style: 'margin-bottom:16px' }, [tiles]),
    el('div', { class: 'grid-2' }, [exportCard, importCard]),
    el('div', { style: 'margin-top:18px' }, [resetCard]),
    usage ? el('p', { class: 'field-hint', style: 'margin-top:14px', html: `이 기기 저장 공간 사용량: ${formatBytes(usage.usage)} / ${formatBytes(usage.quota)}` }) : null,
  );
}

function tile(label, value, unit = '') {
  return el('div', { class: 'stat-tile' }, [
    el('span', { class: 'stat-label', html: label }),
    el('span', { class: 'stat-value', html: `${value}<small>${unit}</small>` }),
  ]);
}
