// 어휘 놀이터 · 공통 유틸리티
// DOM 생성, 토스트, 모달, 확인 창, 파일 읽기·축소, 다운로드 등

import { IMAGE_LIMITS } from './config.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function uid(prefix = 'id') {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${t}${r}`;
}

export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// HTML 문자열로 요소 만들기
export function html(strings, ...values) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String.raw({ raw: strings }, ...values).trim();
  return tpl.content.firstElementChild;
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'value') node.value = v;
    else node.setAttribute(k, v);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function toast(message, type = 'ok', ms = 2600) {
  let host = $('#toast');
  if (!host) {
    host = el('div', { id: 'toast' });
    document.body.append(host);
  }
  // 톡톡 누르는 화면에서 안내가 쌓여 무대를 가리지 않게 최근 3개만 남긴다.
  while (host.children.length >= 3) host.firstElementChild.remove();
  const item = el('div', { class: `toast-item ${type}` }, [message]);
  host.append(item);
  requestAnimationFrame(() => item.classList.add('show'));
  setTimeout(() => {
    item.classList.remove('show');
    setTimeout(() => item.remove(), 300);
  }, ms);
}

/* ------------------------------------------------------------------ */
/* 모달                                                                */
/* ------------------------------------------------------------------ */

let modalStack = [];

export function openModal({ title, subtitle = '', body, footer, size = 'md', onClose, dismissible = true, beforeClose = null }) {
  const root = $('#modal-root');
  const overlay = el('div', { class: 'modal-overlay' });
  const modal = el('div', { class: `modal modal-${size}`, role: 'dialog', 'aria-modal': 'true' });
  const head = el('div', { class: 'modal-head' }, [
    el('div', { class: 'modal-title-wrap' }, [
      el('h3', { class: 'modal-title', html: title }),
      subtitle ? el('p', { class: 'modal-subtitle', html: subtitle }) : null,
    ]),
    dismissible
      ? el('button', { class: 'icon-btn modal-close', type: 'button', 'aria-label': '닫기', html: '✕', onclick: () => close() })
      : null,
  ]);
  const bodyWrap = el('div', { class: 'modal-body' });
  if (typeof body === 'string') bodyWrap.innerHTML = body;
  else if (body) bodyWrap.append(body);

  modal.append(head, bodyWrap);
  if (footer) {
    const foot = el('div', { class: 'modal-foot' });
    if (typeof footer === 'string') foot.innerHTML = footer;
    else foot.append(footer);
    modal.append(foot);
  }
  overlay.append(modal);
  root.append(overlay);

  function close(force = false) {
    if (!force && beforeClose) {
      Promise.resolve(beforeClose()).then((ok) => { if (ok) close(true); });
      return;
    }
    overlay.classList.add('closing');
    modalStack = modalStack.filter((m) => m.overlay !== overlay);
    if (!modalStack.length) document.body.classList.remove('modal-open');
    setTimeout(() => {
      overlay.remove();
      if (onClose) onClose();
    }, 160);
  }

  const api = { overlay, modal, body: bodyWrap, close };
  modalStack.push(api);

  if (dismissible) {
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) close();
    });
  }
  document.body.classList.add('modal-open');
  const focusable = modal.querySelector('input, select, textarea, button');
  if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 60);
  return api;
}

export function closeTopModal() {
  const top = modalStack[modalStack.length - 1];
  if (top) top.close();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalStack.length) closeTopModal();
});

document.addEventListener('DOMContentLoaded', () => {
  const root = $('#modal-root') || document.body;
  const observer = new MutationObserver(() => {
    if (!document.querySelector('.modal-overlay')) document.body.classList.remove('modal-open');
  });
  observer.observe(root, { childList: true });
});

// 확인 창 (Promise<boolean>)
export function confirmDialog({ title, message, confirmText = '확인', cancelText = '취소', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const footer = el('div', { class: 'modal-actions' }, [
      el('button', { class: 'btn ghost', type: 'button', onclick: () => { done(false); ref.close(); } }, [cancelText]),
      el('button', {
        class: `btn ${danger ? 'danger' : 'primary'}`,
        type: 'button',
        onclick: () => { done(true); ref.close(); },
      }, [confirmText]),
    ]);
    const ref = openModal({
      title,
      body: `<p class="confirm-message">${esc(message)}</p>`,
      footer,
      size: 'sm',
      onClose: () => done(false),
    });
    footer.querySelector('.btn.primary, .btn.danger').focus();
  });
}

// 문구를 직접 입력해야 실행되는 확인 창 (초기화 등 실수 방지)
export function typedConfirm({ title, message, keyword, confirmText = '실행', danger = true }) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const input = el('input', { class: 'input', type: 'text', placeholder: keyword, autocomplete: 'off' });
    const okBtn = el('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', disabled: 'disabled' }, [confirmText]);
    input.addEventListener('input', () => {
      okBtn.disabled = input.value.trim() !== keyword;
    });
    okBtn.addEventListener('click', () => { done(true); ref.close(); });
    const footer = el('div', { class: 'modal-actions' }, [
      el('button', { class: 'btn ghost', type: 'button', onclick: () => { done(false); ref.close(); } }, ['취소']),
      okBtn,
    ]);
    const ref = openModal({
      title,
      body: el('div', { class: 'typed-confirm' }, [
        el('p', { class: 'confirm-message', html: message }),
        el('label', { class: 'field-label', html: `확인을 위해 <b>${esc(keyword)}</b> 를 입력해 주세요` }),
        input,
      ]),
      footer,
      size: 'sm',
      onClose: () => done(false),
    });
    setTimeout(() => input.focus(), 80);
  });
}

/* ------------------------------------------------------------------ */
/* 날짜·텍스트                                                          */
/* ------------------------------------------------------------------ */

export function formatDate(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '-';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function splitList(text) {
  return String(text || '')
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function joinList(arr) {
  return Array.isArray(arr) ? arr.join(', ') : '';
}

export function normalizeWord(text) {
  return String(text || '').replace(/\s+/g, '').trim();
}

/* ------------------------------------------------------------------ */
/* 파일·이미지                                                          */
/* ------------------------------------------------------------------ */

export function isImageFile(file) {
  return /^image\//.test(file.type) || /\.(png|jpe?g|webp|svg|gif)$/i.test(file.name);
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// 업로드 이미지를 저장용으로 축소 (SVG는 그대로 유지)
export async function prepareImage(file) {
  if (file.size > IMAGE_LIMITS.maxUploadBytes) {
    throw new Error(`${file.name}: 파일이 너무 큽니다 (최대 ${Math.round(IMAGE_LIMITS.maxUploadBytes / 1024 / 1024)}MB)`);
  }
  const dataUrl = await readFileAsDataUrl(file);
  const isSvg = /svg/i.test(file.type) || /\.svg$/i.test(file.name);
  if (isSvg) {
    return { dataUrl, mime: 'image/svg+xml', width: 0, height: 0, name: file.name, size: file.size };
  }
  try {
    const img = await loadImage(dataUrl);
    const max = IMAGE_LIMITS.maxStoredPx;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    if (scale >= 1 && file.size < 900 * 1024) {
      return { dataUrl, mime: file.type || 'image/png', width: img.naturalWidth, height: img.naturalHeight, name: file.name, size: file.size };
    }
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const mime = file.type === 'image/jpeg' || file.type === 'image/webp' ? file.type : 'image/png';
    const out = canvas.toDataURL(mime, 0.92);
    return { dataUrl: out, mime, width: w, height: h, name: file.name, size: Math.round(out.length * 0.75) };
  } catch (err) {
    return { dataUrl, mime: file.type || 'application/octet-stream', width: 0, height: 0, name: file.name, size: file.size };
  }
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 읽을 수 없습니다'));
    img.src = src;
  });
}

export function downloadJson(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function debounce(fn, wait = 180) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

/* ------------------------------------------------------------------ */
/* 드래그 & 드롭 / 파일 선택 영역                                        */
/* ------------------------------------------------------------------ */

export function fileDropZone({ accept = 'image/*', multiple = true, onFiles, hint }) {
  const input = el('input', { type: 'file', accept, multiple: multiple ? 'multiple' : null, class: 'sr-only' });
  const zone = el('div', { class: 'dropzone', tabindex: '0', role: 'button' }, [
    el('div', { class: 'dropzone-icon', html: '🖼️' }),
    el('div', { class: 'dropzone-text', html: hint || 'PNG·SVG·WebP 파일을 끌어다 놓거나 눌러서 선택하세요' }),
    el('div', { class: 'dropzone-sub', html: '투명 배경 PNG를 권장합니다 · 여러 장 한 번에 가능' }),
    input,
  ]);
  const pick = () => input.click();
  zone.addEventListener('click', pick);
  zone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
  });
  input.addEventListener('change', () => {
    if (input.files?.length) onFiles(Array.from(input.files));
    input.value = '';
  });
  ['dragenter', 'dragover'].forEach((ev) =>
    zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach((ev) =>
    zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('dragover'); }));
  zone.addEventListener('drop', (e) => {
    const files = Array.from(e.dataTransfer?.files || []).filter(isImageFile);
    if (files.length) onFiles(files);
    else if (e.dataTransfer?.files?.length) toast('이미지 파일만 등록할 수 있어요', 'warn');
  });
  return zone;
}

// 체크무늬(투명 배경) 미리보기 토글 버튼
export function checkerToggle(targetEl, label = '투명 배경 확인') {
  const btn = el('button', { class: 'btn tiny ghost', type: 'button', 'aria-pressed': 'false' }, [
    el('span', { class: 'checker-dot' }),
    label,
  ]);
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    targetEl.classList.toggle('checker', on);
  });
  return btn;
}
