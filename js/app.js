// 어휘 놀이터 · 앱 시작점
// 저장소 초기화 → 화면 이동(탭) → ① 어휘 배움터(Phase 2) · 관리자(공통 DB) · Phase 3~5 안내 화면

import { $, $$, el, esc, toast } from './utils.js';
import { initDB, store, stats, defaultImageUrl, assetsOfWord } from './db.js?v=13';
import { mountAdmin, showPanel, refreshAdminCounts } from './admin.js?v=13';
import { mountLearn, stopSpeech } from './learn.js?v=13';
import { mountScene, stopSceneSpeech } from './scene.js?v=13';
import { mountLife, stopLifeSpeech } from './life.js?v=13';
import { PHASES, APP_NAME, BRAND_NAME, CONTENTS } from './config.js';
import { placeholderArt, backgroundDataUrl } from './art.js';

let currentView = 'learn';

function centerActiveTab() {
  const active = $('#nav .tab.active');
  const nav = $('#nav');
  if (!active || !nav) return;
  const left = active.offsetLeft - nav.clientWidth / 2 + active.clientWidth / 2;
  nav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
}

function setView(name) {
  currentView = name;
  // 다른 탭으로 옮기면 배움터·장면 꾸미기의 이름·문장 음성이 계속 나지 않게 멈춘다.
  if (name !== 'learn') stopSpeech();
  if (name !== 'scene') stopSceneSpeech();
  if (name !== 'life') stopLifeSpeech();
  $$('#nav .tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.view === name));
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === `view-${name}`));
  centerActiveTab();
  if (name === 'admin') {
    refreshAdminCounts();
    return;
  }
  if (name === 'learn') {
    // 관리자에서 어휘·그림을 고치고 돌아오면 최신 DB로 다시 그린다.
    mountLearn();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (name === 'scene') {
    // 관리자에서 어휘·그림·배경을 고치고 돌아오면 최신 DB로 다시 그린다.
    mountScene();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (name === 'life') {
    // 관리자에서 어휘·그림·배경을 고치고 돌아오면 최신 DB로 다시 그린다.
    mountLife();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  renderPhase(name);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderStats() {
  const s = stats();
  const host = $('#dbStat');
  if (!host) return;
  host.innerHTML = `<span class="dot"></span> 공통 DB · 어휘 <b>${s.words}</b> · 그림 <b>${s.images}</b> · 배경 <b>${s.backgrounds}</b>`;
}

function previewImages(limit = 5) {
  const words = store.words.filter((w) => w.images?.default).slice(0, limit);
  return el('div', { style: 'display:flex; gap:8px; flex-wrap:wrap' }, words.map((w) => el('div', {
    class: 'thumb',
    style: 'width:64px; height:64px; border-radius:12px; border:1px solid var(--line); background:#fff; display:grid; place-items:center; overflow:hidden',
    title: w.word,
  }, [el('img', { src: defaultImageUrl(w), alt: w.word, style: 'width:84%; height:84%; object-fit:contain' })])));
}

function renderPhase(viewKey) {
  const phase = PHASES.find((p) => p.key === viewKey);
  const host = $(`#view-${viewKey}`);
  if (!phase || !host) return;
  host.innerHTML = '';
  const s = stats();

  const hero = el('div', { class: 'hero' }, [
    el('div', { class: 'hero-main' }, [
      el('span', { class: 'badge pink', html: `${phase.phase} · 준비 중` }),
      el('h2', { html: `${esc(phase.icon)} ${esc(phase.title)}는<br/><em>${phase.phase}</em>에서 열려요` }),
      el('p', { html: `${esc(phase.desc)}. 지금은 <b>관리자(공통 DB)</b>에서 어휘와 그림, 배경을 먼저 채워 두는 단계입니다. 여기서 등록한 자료를 그대로 이어받아 씁니다.` }),
      el('div', { class: 'hero-actions' }, [
        el('button', { class: 'btn primary', type: 'button', onclick: () => { setView('admin'); showPanel('words'); } }, ['⚙️ 관리자에서 어휘 준비하기']),
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { setView('admin'); showPanel('batch'); } }, ['🖼️ 그림 일괄 등록']),
      ]),
    ]),
    el('div', { class: 'hero-side' }, [
      el('h3', { html: '지금 준비된 공통 DB' }),
      el('div', { class: 'mini-list' }, [
        miniRow('어휘', `${s.words}개`),
        miniRow('기본 그림', `${s.withImage}개 어휘`),
        miniRow('상태별 그림', `${s.states}장`),
        miniRow('배경', `${s.backgrounds}종`),
      ]),
      el('div', { class: 'progress' }, [el('span', { style: `width:${s.words ? Math.round((s.withImage / s.words) * 100) : 0}%` })]),
      el('div', { class: 'panel-note', html: `그림이 있는 어휘 <b>${s.withImage}</b> / ${s.words} — 관리자에서 채울 수 있어요.` }),
      previewImages(5),
    ]),
  ]);

  const featurePanel = el('div', { class: 'panel panel-pad', style: 'margin-top:18px' }, [
    el('div', { class: 'panel-head' }, [
      el('div', { class: 'panel-title', html: `${esc(phase.icon)} ${esc(phase.title)}에서 할 수 있게 될 것` }),
      el('span', { class: 'badge', html: phase.phase }),
    ]),
    el('div', { class: 'check-grid' }, phase.features.map((f) => el('span', { class: 'chip small', html: `✓ ${esc(f)}` }))),
    el('p', { class: 'field-hint', style: 'margin-top:12px', html: `${esc(APP_NAME)}는 네 가지 메뉴가 <b>하나의 공통 어휘·그림 DB</b>를 함께 씁니다. 사과 그림을 한 번 등록하면 어휘 배움터·장면 꾸미기·생활 속 어휘·어휘 놀이에서 모두 같은 그림을 씁니다.` }),
  ]);

  const infoPanel = el('div', { class: 'panel panel-pad', style: 'margin-top:18px' }, [
    el('div', { class: 'panel-head' }, [
      el('div', { class: 'panel-title', html: '🗂️ 이 화면이 쓰는 자료' }),
      el('span', { class: 'panel-note', html: '관리자에서 등록한 내용이 자동으로 반영됩니다' }),
    ]),
    viewKey === 'scene' ? backgroundStrip() : viewKey === 'learn' ? wordChips() : viewKey === 'life' ? lifePreview() : playPreview(),
  ]);

  host.append(hero, featurePanel, infoPanel);
}

function miniRow(label, value) {
  return el('div', { class: 'mini-row' }, [el('span', { html: label }), el('b', { html: value })]);
}

function backgroundStrip() {
  if (!store.backgrounds.length) {
    return el('p', { class: 'field-hint', html: '아직 등록된 배경이 없습니다. 관리자 → 배경 관리에서 추가해 주세요.' });
  }
  return el('div', { style: 'display:flex; gap:12px; flex-wrap:wrap' }, store.backgrounds.slice(0, 4).map((bg) => el('div', { style: 'width:220px; max-width:100%' }, [
    el('div', { style: 'aspect-ratio:3/2; border-radius:12px; overflow:hidden; border:1px solid var(--line); background:#fbf3e9' }, [
      bg.image?.dataUrl ? el('img', { src: bg.image.dataUrl, alt: bg.name, style: 'width:100%; height:100%; object-fit:cover' }) : null,
    ]),
    el('div', { class: 'panel-note', style: 'margin-top:5px', html: esc(bg.name) }),
  ])));
}

function wordChips() {
  const words = store.words.slice(0, 24);
  if (!words.length) return el('p', { class: 'field-hint', html: '아직 등록된 어휘가 없습니다.' });
  return el('div', { style: 'display:flex; gap:8px; flex-wrap:wrap; align-items:center' }, [
    ...words.map((w) => el('span', { class: 'chip small', html: esc(w.word) })),
    el('span', { class: 'panel-note', html: `외 ${Math.max(0, store.words.length - words.length)}개` }),
  ]);
}

function lifePreview() {
  const url = store.backgrounds.find((b) => b.place === '주방')?.image?.dataUrl || backgroundDataUrl('주방', '기본');
  return el('div', { style: 'display:flex; gap:14px; flex-wrap:wrap; align-items:flex-start' }, [
    url ? el('div', { style: 'width:300px; max-width:100%; aspect-ratio:3/2; border-radius:12px; overflow:hidden; border:1px solid var(--line)' }, [
      el('img', { src: url, alt: '주방 배경', style: 'width:100%; height:100%; object-fit:cover' }),
    ]) : null,
    el('p', { class: 'field-hint', style: 'max-width:420px', html: '냉장고·싱크대·도마·가스레인지·전자레인지·식탁을 누르면 그 장면에서 쓸 수 있는 어휘가 열립니다. 관련 장소를 <b>주방</b>으로 등록한 어휘가 자동으로 모입니다.' }),
  ]);
}

function playPreview() {
  const games = ['🔍 어휘 찾기', '🃏 같은 그림 찾기', '🗂️ 범주 분류하기', '🔗 관련 사물 연결하기', '🔢 수량·개념 놀이', '🎁 어휘 뽑기'];
  return el('div', { class: 'check-grid' }, games.map((g) => el('span', { class: 'chip small', html: g })));
}

function showFatal(message) {
  const host = $('#admin-panel');
  if (host) {
    host.innerHTML = `<div class="empty"><span class="empty-emoji">⚠️</span><div><b>데이터베이스를 열 수 없습니다.</b><br>${esc(message)}<br><br>사파리/크롬의 <b>시크릿(비공개) 창</b>에서는 저장이 막힐 수 있습니다. 일반 창에서 다시 열어 주세요.</div></div>`;
  }
}

function wireNav() {
  $$('#nav .tab').forEach((tab) => {
    tab.addEventListener('click', () => setView(tab.dataset.view));
  });
  window.addEventListener('resize', () => centerActiveTab());
}

document.addEventListener('vocab:data-changed', () => {
  renderStats();
  refreshAdminCounts();
  if (currentView === 'learn') mountLearn();
  else if (currentView === 'scene') mountScene();
  else if (currentView === 'life') mountLife();
  else if (currentView !== 'admin') renderPhase(currentView);
});

async function boot() {
  wireNav();
  const panel = $('#admin-panel');
  if (panel) panel.innerHTML = '<div class="empty"><span class="empty-emoji">⏳</span><div>공통 DB를 불러오는 중입니다…</div></div>';
  try {
    await initDB();
  } catch (err) {
    console.error(err);
    showFatal(err.message || '알 수 없는 오류');
    return;
  }
  renderStats();
  mountAdmin();
  setView('learn');
  // 첫 실행 안내
  if (!localStorage.getItem('vocab-phase2-notice')) {
    localStorage.setItem('vocab-phase2-notice', '1');
    setTimeout(() => toast('Phase 2 · ① 어휘 배움터가 열렸습니다 — 그림 카드를 눌러 보세요', 'ok', 3600), 400);
  }
}

boot();
