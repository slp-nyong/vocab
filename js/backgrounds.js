// 어휘 놀이터 · 배경 관리
// 장소 배경(기본/빈 배경)을 등록·수정·삭제한다. 이미지는 3:2 가로 비율을 권장한다.

import {
  el, esc, uid, toast, openModal, confirmDialog, prepareImage, fileDropZone, formatDate,
} from './utils.js';
import { store, saveBackground, deleteBackground } from './db.js?v=15';
import { PLACES, CONTENTS } from './config.js';
import { backgroundDataUrl } from './art.js';

export function renderBackgrounds(root) {
  root.innerHTML = '';

  const head = el('div', { class: 'panel-head', style: 'align-items:flex-end; margin-bottom:16px' }, [
    el('div', {}, [
      el('div', { class: 'panel-title', html: '🏞️ 배경 관리' }),
      el('p', { class: 'panel-note', style: 'margin-top:5px', html: '장면 꾸미기·생활 속 어휘에서 쓸 장소 배경입니다. <b>기본 배경</b>은 가구가 놓인 그림, <b>빈 배경</b>은 아이가 직접 사물을 놓는 그림입니다.' }),
    ]),
    el('button', { class: 'btn primary', type: 'button', onclick: () => openBackgroundEditor(null) }, ['＋ 새 배경 등록']),
  ]);

  const grid = el('div', { class: 'bg-grid' });
  if (!store.backgrounds.length) {
    grid.append(el('div', { class: 'empty', style: 'grid-column:1/-1' }, [
      el('span', { class: 'empty-emoji', html: '🏞️' }),
      el('div', { html: '등록된 배경이 없습니다.<br><b>새 배경 등록</b>으로 주방 배경을 추가해 보세요.' }),
    ]));
  }

  store.backgrounds.forEach((bg) => {
    const card = el('div', { class: 'bg-card' }, [
      el('div', { class: 'bg-thumb' }, [
        bg.image?.dataUrl ? el('img', { src: bg.image.dataUrl, alt: bg.name, loading: 'lazy' }) : null,
      ]),
      el('div', { class: 'bg-body' }, [
        el('div', { class: 'bg-name-row' }, [
          el('div', { class: 'bg-name', html: esc(bg.name) }),
          el('span', { class: `badge ${bg.type === '빈' ? 'gray' : 'pink'}`, html: bg.type === '빈' ? '빈 배경' : '기본 배경' }),
        ]),
        el('div', { class: 'bg-meta' }, [
          el('span', { class: 'badge blue', html: `📍 ${esc(bg.place)}` }),
          el('span', { html: (bg.contents || []).map((c) => CONTENTS.find((x) => x.key === c)?.label || c).join(' · ') }),
        ]),
        bg.memo ? el('div', { class: 'panel-note', html: esc(bg.memo) }) : null,
        el('div', { class: 'bg-actions' }, [
          el('button', { class: 'btn tiny ghost', type: 'button', onclick: () => openBackgroundEditor(bg.id) }, ['✏️ 수정']),
          el('button', { class: 'btn tiny soft-danger', type: 'button', onclick: () => removeBackground(bg) }, ['삭제']),
        ]),
      ]),
    ]);
    grid.append(card);
  });

  root.append(head, grid);
}

async function removeBackground(bg) {
  const ok = await confirmDialog({
    title: '배경을 삭제할까요?',
    message: `'${bg.name}' 배경이 삭제됩니다. 장면 꾸미기에서 이 배경을 쓰던 저장 장면이 있다면 배경이 비어 보일 수 있습니다.`,
    confirmText: '삭제',
    danger: true,
  });
  if (!ok) return;
  await deleteBackground(bg.id);
  toast(`'${bg.name}' 배경을 삭제했습니다`, 'ok');
  document.dispatchEvent(new CustomEvent('vocab:data-changed'));
  renderBackgrounds(document.querySelector('#admin-panel'));
}

export function openBackgroundEditor(bgId) {
  const existing = bgId ? store.backgrounds.find((b) => b.id === bgId) : null;
  const draft = existing
    ? JSON.parse(JSON.stringify(existing))
    : {
      id: uid('bg'),
      name: '',
      place: '주방',
      type: '기본',
      contents: ['scene', 'life'],
      memo: '',
      fit: 'cover',
      scale: 100,
      offsetX: 0,
      offsetY: 0,
      image: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

  const nameInput = el('input', { class: 'input', type: 'text', value: draft.name, placeholder: '예: 주방 (기본 배경)', maxlength: '40' });
  const placeSelect = el('select', { class: 'select' });
  PLACES.forEach((p) => placeSelect.append(el('option', { value: p }, [p])));
  placeSelect.value = draft.place;

  const preview = el('div', { class: 'bg-preview' });
  const contentsWrap = el('div', { class: 'check-grid' });
  const scaleInput = el('input', { type: 'range', min: '50', max: '200', step: '5', value: String(draft.scale ?? 100) });
  const scaleLabel = el('span', { class: 'panel-note', html: `${draft.scale}%` });
  const fitSelect = el('select', { class: 'select' });
  [['cover', '채우기 (잘려도 꽉 차게)'], ['contain', '맞추기 (전체가 보이게)']].forEach(([v, l]) => fitSelect.append(el('option', { value: v }, [l])));
  fitSelect.value = draft.fit || 'cover';

  function renderPreview() {
    preview.innerHTML = '';
    preview.style.background = '#fbf3e9';
    if (draft.image?.dataUrl) {
      const img = el('img', { src: draft.image.dataUrl, alt: '배경 미리보기' });
      img.style.objectFit = fitSelect.value;
      img.style.transform = `scale(${(draft.scale || 100) / 100}) translate(${draft.offsetX || 0}px, ${draft.offsetY || 0}px)`;
      preview.append(img);
    } else {
      const fallback = backgroundDataUrl(draft.place, draft.type);
      if (fallback) preview.append(el('img', { src: fallback, alt: '기본 예시 배경', style: 'opacity:.45' }));
      preview.append(el('div', { class: 'panel-note', style: 'position:absolute; inset:0; display:grid; place-items:center', html: '이미지를 등록해 주세요' }));
    }
    scaleLabel.textContent = `${draft.scale}%`;
  }

  async function acceptFiles(files) {
    const file = files[0];
    if (!file) return;
    try {
      const prepared = await prepareImage(file);
      draft.image = {
        name: file.name,
        mime: prepared.mime,
        dataUrl: prepared.dataUrl,
        width: prepared.width,
        height: prepared.height,
        source: 'upload',
      };
      renderPreview();
      if (!nameInput.value.trim()) {
        nameInput.value = `${draft.place} (${draft.type} 배경)`;
      }
      toast('배경 그림을 불러왔습니다', 'ok');
    } catch (err) { toast(err.message, 'error'); }
  }

  function rebuildContents() {
    contentsWrap.innerHTML = '';
    CONTENTS.forEach((c) => {
      const active = draft.contents.includes(c.key);
      const chip = el('button', { class: `chip small ${active ? 'active' : ''}`, type: 'button', 'aria-pressed': String(active) }, [`${c.icon} ${c.label}`]);
      chip.addEventListener('click', () => {
        draft.contents = active ? draft.contents.filter((x) => x !== c.key) : [...draft.contents, c.key];
        rebuildContents();
      });
      contentsWrap.append(chip);
    });
  }

  const typeRadios = el('div', { class: 'radio-row' });
  [['기본', '기본 배경', '가구와 주요 시설이 놓인 배경'], ['빈', '빈 배경', '아이가 사물을 직접 놓는 빈 배경']].forEach(([value, title, desc]) => {
    const input = el('input', { type: 'radio', name: 'bgtype', value, checked: draft.type === value ? 'checked' : null });
    const label = el('label', { class: 'radio-card' }, [input, el('div', {}, [el('div', { class: 'rc-title', html: title }), el('div', { class: 'rc-desc', html: desc })])]);
    input.addEventListener('change', () => { if (input.checked) { draft.type = value; renderPreview(); } });
    typeRadios.append(label);
  });

  fitSelect.addEventListener('change', () => { draft.fit = fitSelect.value; renderPreview(); });
  scaleInput.addEventListener('input', () => { draft.scale = Number(scaleInput.value); renderPreview(); });
  placeSelect.addEventListener('change', () => { draft.place = placeSelect.value; });

  const drop = fileDropZone({
    accept: 'image/png,image/svg+xml,image/webp,image/jpeg',
    multiple: false,
    onFiles: acceptFiles,
    hint: '배경 그림을 끌어다 놓거나 눌러서 선택하세요 (3:2 가로 비율 권장)',
  });

  rebuildContents();
  renderPreview();

  const modal = openModal({
    title: existing ? '배경 수정' : '새 배경 등록',
    subtitle: `${esc(existing ? existing.name : '장소 배경을 추가합니다')}${existing ? ` · 최근 수정 ${formatDate(existing.updatedAt)}` : ''}`,
    size: 'lg',
    body: el('div', { class: 'field', style: 'gap:16px' }, [
      el('div', { class: 'field-row' }, [
        el('div', { class: 'field' }, [el('label', { class: 'field-label', html: '배경 이름 <span class="req">*</span>' }), nameInput]),
        el('div', { class: 'field' }, [el('label', { class: 'field-label', html: '관련 장소' }), placeSelect]),
      ]),
      el('div', { class: 'field' }, [el('label', { class: 'field-label', html: '배경 유형' }), typeRadios]),
      el('div', { class: 'field' }, [el('label', { class: 'field-label', html: '사용 가능한 콘텐츠' }), contentsWrap]),
      el('div', { class: 'field' }, [
        el('label', { class: 'field-label', html: '배경 그림' }),
        preview,
        drop,
      ]),
      el('div', { class: 'field-row' }, [
        el('div', { class: 'field' }, [el('label', { class: 'field-label', html: '화면 맞춤' }), fitSelect]),
        el('div', { class: 'field' }, [el('label', { class: 'field-label', html: '확대·축소' }), el('div', { class: 'slider-row' }, [scaleInput, scaleLabel])]),
      ]),
      el('div', { class: 'field' }, [
        el('label', { class: 'field-label', html: '메모' }),
        el('textarea', { class: 'textarea', placeholder: '이 배경을 쓰는 활동 메모' }),
      ]),
    ]),
    footer: el('div', { class: 'modal-actions' }, [
      el('button', { class: 'btn ghost', type: 'button', onclick: () => modal.close() }, ['취소']),
      el('button', {
        class: 'btn primary', type: 'button',
        onclick: async () => {
          const name = nameInput.value.trim();
          if (!name) { toast('배경 이름을 입력해 주세요', 'warn'); nameInput.focus(); return; }
          draft.name = name;
          draft.place = placeSelect.value;
          draft.scale = Number(scaleInput.value);
          draft.fit = fitSelect.value;
          draft.memo = modal.body.querySelector('textarea').value.trim();
          await saveBackground(draft);
          modal.close();
          toast(existing ? '배경을 수정했습니다' : '배경을 등록했습니다', 'ok');
          document.dispatchEvent(new CustomEvent('vocab:data-changed'));
          renderBackgrounds(document.querySelector('#admin-panel'));
        },
      }, ['저장']),
    ]),
  });

  setTimeout(() => nameInput.focus(), 80);
}
