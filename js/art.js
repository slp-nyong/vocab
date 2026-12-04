// 어휘 놀이터 · 임시 그림 리소스 ('뇽이 심플 스타일')
// 굵은 검정 외곽선 + 선명한 평면 색 + 흰색 채움. 외부 파일 없이 SVG 데이터 URI로 생성한다.
// 실제 그림이 준비되면 관리자에서 PNG로 교체하면 되고, 코드는 그림 파일에 고정되지 않는다.

const INK = '#2E2A28';
const W = 7; // 기본 외곽선 굵기

const PALETTE = {
  white: '#FFFFFF',
  cream: '#FFF8EC',
  paper: '#F7F4EE',
  pink: '#F7A8B8',
  rose: '#EF7D9B',
  red: '#E8554E',
  tomato: '#F26D5B',
  orange: '#F79B3C',
  yellow: '#FFC94D',
  green: '#6BBF59',
  leaf: '#3E8E41',
  mint: '#8FD9C8',
  blue: '#5AA9E6',
  sky: '#BFE3F5',
  navy: '#44546A',
  purple: '#9B72CF',
  lilac: '#E3CFEF',
  brown: '#B07A4E',
  wood: '#E0B07A',
  woodDark: '#C9925C',
  gray: '#D9DDE2',
  grayMid: '#9AA5AE',
  grayDark: '#4A4F55',
  skin: '#FFE0C2',
  hair: '#3A2E2A',
};

// 원형 도형 도우미 — 색상 팔레트(C.pink 등)도 함께 달아 두어 두 가지로 쓴다.
const C = (cx, cy, r, fill = PALETTE.white, sw = W) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
Object.assign(C, PALETTE);

/* ------------------------------ 기본 도형 ------------------------------ */

const P = (d, fill = C.white, sw = W, stroke = INK) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;

const R = (x, y, w, h, r, fill = C.white, sw = W) => {
  const rr = Math.min(r, w / 2, h / 2);
  return P(
    `M${x + rr} ${y} H${x + w - rr} A${rr} ${rr} 0 0 1 ${x + w} ${y + rr} V${y + h - rr} A${rr} ${rr} 0 0 1 ${x + w - rr} ${y + h} H${x + rr} A${rr} ${rr} 0 0 1 ${x} ${y + h - rr} V${y + rr} A${rr} ${rr} 0 0 1 ${x + rr} ${y} Z`,
    fill,
    sw,
  );
};

const Ci = (cx, cy, r, fill = C.white, sw = W) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;

const E = (cx, cy, rx, ry, fill = C.white, sw = W) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;

const LN = (x1, y1, x2, y2, sw = 6, stroke = INK) =>
  `<path d="M${x1} ${y1} L${x2} ${y2}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;

const ARC = (d, sw = 5, stroke = INK) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;

const POLY = (pts, fill = C.white, sw = W) =>
  P(`M${pts.map((p) => p.join(' ')).join(' L')} Z`, fill, sw);

const DOT = (cx, cy, r = 3.4, fill = INK) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;

const shine = (cx, cy, r = 10) =>
  ARC(`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx} ${cy - r}`, 4, 'rgba(255,255,255,0.9)');

const sparkle = (cx, cy, s = 10, fill = C.yellow) =>
  P(`M${cx} ${cy - s} L${cx + s * 0.32} ${cy - s * 0.32} L${cx + s} ${cy} L${cx + s * 0.32} ${cy + s * 0.32} L${cx} ${cy + s} L${cx - s * 0.32} ${cy + s * 0.32} L${cx - s} ${cy} L${cx - s * 0.32} ${cy - s * 0.32} Z`, fill, 3);

const arrowHead = (x, y, deg = 0, color = C.red, s = 11) =>
  `<g transform="translate(${x} ${y}) rotate(${deg})">${POLY([[-s, -s * 0.62], [0, 0], [-s, s * 0.62]], color, 3)}</g>`;

const steam = (x, y, color = INK, sw = 4) =>
  `${ARC(`M${x} ${y} q-8 -8 0 -16 q8 -8 0 -16`, sw, color)}${ARC(`M${x + 18} ${y} q-8 -8 0 -16 q8 -8 0 -16`, sw, color)}`;

/* ------------------------------ 인물 ------------------------------ */

function eyes(cx, cy, gap = 9, r = 3.4) {
  return `${DOT(cx - gap, cy, r)}${DOT(cx + gap, cy, r)}`;
}

function smile(cx, cy, w = 9) {
  return ARC(`M${cx - w} ${cy} Q${cx} ${cy + 7} ${cx + w} ${cy}`, 3.4);
}

function figure(o = {}) {
  const hr = o.headR ?? 24;
  const hx = o.headX ?? 100;
  const hy = o.headY ?? 58;
  const skin = o.skin ?? C.skin;
  const hair = o.hair ?? C.hair;
  const shirt = o.shirt ?? C.blue;
  const pants = o.pants ?? C.navy;
  const style = o.hairStyle ?? 'short';
  const bodyW = o.bodyW ?? 26;
  const bt = hy + hr - 4;
  const parts = [];

  // 뒤쪽 머리
  if (style === 'long') {
    parts.push(P(`M${hx - hr - 2} ${hy - 10} Q${hx - hr - 10} ${hy + hr + 16} ${hx - hr + 4} ${hy + hr + 26} L${hx + hr - 4} ${hy + hr + 26} Q${hx + hr + 10} ${hy + hr + 16} ${hx + hr + 2} ${hy - 10} Z`, hair));
  }
  if (style === 'pigtail') {
    parts.push(Ci(hx - hr - 6, hy + 6, 11, hair), Ci(hx + hr + 6, hy + 6, 11, hair));
    parts.push(Ci(hx - hr - 6, hy + 6, 4, C.rose, 0), Ci(hx + hr + 6, hy + 6, 4, C.rose, 0));
  }
  if (style === 'bun') parts.push(Ci(hx, hy - hr - 4, 12, hair));
  if (style === 'grandpa' || style === 'grandma') {
    parts.push(Ci(hx - hr + 2, hy + 2, 9, o.hairGray ?? '#CFCFCF'), Ci(hx + hr - 2, hy + 2, 9, o.hairGray ?? '#CFCFCF'));
  }

  // 다리
  const legTop = bt + 78;
  parts.push(R(hx - 18, legTop, 14, 34, 6, pants));
  parts.push(R(hx + 4, legTop, 14, 34, 6, pants));
  parts.push(E(hx - 11, legTop + 38, 11, 6, o.shoe ?? C.brown));
  parts.push(E(hx + 11, legTop + 38, 11, 6, o.shoe ?? C.brown));

  // 몸통
  if (o.dress) {
    parts.push(P(`M${hx - bodyW} ${bt + 8} Q${hx} ${bt - 4} ${hx + bodyW} ${bt + 8} L${hx + bodyW + 8} ${bt + 78} Q${hx} ${bt + 90} ${hx - bodyW - 8} ${bt + 78} Z`, shirt));
  } else {
    parts.push(P(`M${hx - bodyW} ${bt + 8} Q${hx} ${bt - 4} ${hx + bodyW} ${bt + 8} L${hx + bodyW - 2} ${bt + 78} Q${hx} ${bt + 88} ${hx - bodyW + 2} ${bt + 78} Z`, shirt));
  }

  // 팔
  const armY = bt + 16;
  parts.push(ARC(`M${hx - bodyW + 2} ${armY} Q${hx - bodyW - 14} ${armY + 26} ${hx - bodyW - 8} ${armY + 54}`, 13, shirt));
  parts.push(ARC(`M${hx + bodyW - 2} ${armY} Q${hx + bodyW + 14} ${armY + 26} ${hx + bodyW + 8} ${armY + 54}`, 13, shirt));
  parts.push(Ci(hx - bodyW - 8, armY + 58, 7, skin), Ci(hx + bodyW + 8, armY + 58, 7, skin));

  // 앞치마
  if (o.apron) {
    parts.push(P(`M${hx - 20} ${bt + 26} H${hx + 20} L${hx + 24} ${bt + 78} Q${hx} ${bt + 88} ${hx - 24} ${bt + 78} Z`, o.apronColor ?? C.pink));
  }
  // 아기 턱받이
  if (o.bib) {
    parts.push(P(`M${hx - 16} ${bt + 10} Q${hx} ${bt + 2} ${hx + 16} ${bt + 10} Q${hx + 12} ${bt + 34} ${hx} ${bt + 38} Q${hx - 12} ${bt + 34} ${hx - 16} ${bt + 10} Z`, C.sky));
  }

  // 목
  parts.push(R(hx - 8, hy + hr - 8, 16, 14, 6, skin));

  // 머리
  parts.push(Ci(hx, hy, hr, skin));

  // 앞머리
  if (style === 'short' || style === 'boy') {
    parts.push(P(`M${hx - hr} ${hy - 3} A${hr} ${hr} 0 0 1 ${hx + hr} ${hy - 3} Q${hx + hr - 4} ${hy - hr + 8} ${hx} ${hy - hr + 6} Q${hx - hr + 4} ${hy - hr + 8} ${hx - hr} ${hy - 3} Z`, hair));
  } else if (style === 'long') {
    parts.push(P(`M${hx - hr - 1} ${hy - 2} A${hr + 1} ${hr + 1} 0 0 1 ${hx + hr + 1} ${hy - 2} Q${hx + hr - 2} ${hy - hr + 4} ${hx + 6} ${hy - hr + 2} Q${hx - 6} ${hy - hr + 10} ${hx - hr - 1} ${hy - 2} Z`, hair));
  } else if (style === 'pigtail' || style === 'bun') {
    parts.push(P(`M${hx - hr} ${hy - 4} A${hr} ${hr} 0 0 1 ${hx + hr} ${hy - 4} Q${hx + 10} ${hy - hr + 2} ${hx - 2} ${hy - hr + 4} Q${hx - hr + 6} ${hy - hr + 10} ${hx - hr} ${hy - 4} Z`, hair));
  } else if (style === 'grandpa' || style === 'grandma') {
    parts.push(P(`M${hx - hr} ${hy - 5} A${hr} ${hr} 0 0 1 ${hx + hr} ${hy - 5} Q${hx} ${hy - hr + 2} ${hx - hr} ${hy - 5} Z`, o.hairGray ?? '#CFCFCF'));
  } else if (style === 'baby') {
    parts.push(P(`M${hx - hr + 3} ${hy - 8} Q${hx} ${hy - hr - 6} ${hx + hr - 3} ${hy - 8} Q${hx} ${hy - hr + 2} ${hx - hr + 3} ${hy - 8} Z`, hair));
  }

  // 얼굴
  parts.push(eyes(hx, hy + 2, hr * 0.36, 3.2));
  parts.push(smile(hx, hy + hr * 0.5, hr * 0.36));
  // 볼
  parts.push(`<circle cx="${hx - hr * 0.62}" cy="${hy + hr * 0.34}" r="4.6" fill="#F9B7C4" opacity="0.75"/>`);
  parts.push(`<circle cx="${hx + hr * 0.62}" cy="${hy + hr * 0.34}" r="4.6" fill="#F9B7C4" opacity="0.75"/>`);

  if (o.glasses) {
    parts.push(`<circle cx="${hx - 9}" cy="${hy + 2}" r="9" fill="none" stroke="${INK}" stroke-width="3"/>`);
    parts.push(`<circle cx="${hx + 9}" cy="${hy + 2}" r="9" fill="none" stroke="${INK}" stroke-width="3"/>`);
    parts.push(LN(hx - 0.5, hy + 2, hx + 0.5, hy + 2, 3));
  }
  if (o.cane) {
    parts.push(ARC(`M${hx + 40} ${bt + 58} V${bt + 104}`, 7, C.brown));
    parts.push(ARC(`M${hx + 40} ${bt + 54} q0 -10 -12 -10`, 7, C.brown));
  }
  return parts.join('');
}

/* ------------------------------ 주방 가전·가구 ------------------------------ */

const ART = {
  냉장고: () => {
    const inner = [
      R(56, 14, 88, 170, 12, '#F4F7F9'),
      LN(56, 74, 144, 74, 5),
      R(126, 30, 8, 30, 4, C.grayMid, 4),
      R(126, 88, 8, 40, 4, C.grayMid, 4),
      C(78, 44, 7, C.pink),
      C(78, 44, 2.6, C.rose, 0),
    ].join('');
    return inner;
  },

  '냉장고|열린': () => {
    const inner = [
      R(70, 14, 74, 170, 10, '#F4F7F9'),
      R(78, 24, 58, 66, 6, '#E7EDF1', 5),
      R(78, 96, 58, 76, 6, '#E7EDF1', 5),
      C(96, 52, 8, C.red),
      C(118, 122, 9, C.yellow),
      R(112, 128, 26, 12, 4, C.green, 5),
      P('M74 20 L26 34 L26 186 L74 174 Z', '#EFF4F7'),
      R(34, 44, 7, 24, 3, C.grayMid, 4),
      ARC('M118 30 Q150 22 158 54', 6, C.red),
      arrowHead(158, 54, 78, C.red),
    ].join('');
    return inner;
  },

  '냉장고|닫힌': () => {
    const inner = [
      R(56, 14, 88, 170, 12, '#F4F7F9'),
      LN(56, 74, 144, 74, 5),
      R(126, 30, 8, 30, 4, C.grayMid, 4),
      R(126, 88, 8, 40, 4, C.grayMid, 4),
      ARC('M150 40 Q178 40 178 70', 6, C.red),
      arrowHead(178, 70, 96, C.red),
    ].join('');
    return inner;
  },

  가스레인지: () =>
    [
      R(20, 54, 160, 30, 8, '#DDE5EA'),
      C(46, 69, 6, C.grayMid, 4), C(70, 69, 6, C.grayMid, 4),
      R(20, 84, 160, 82, 10, '#F1F5F7'),
      C(68, 116, 24, C.grayMid), C(68, 116, 11, C.grayDark, 4),
      C(132, 116, 24, C.grayMid), C(132, 116, 11, C.grayDark, 4),
      R(54, 146, 20, 8, 4, C.grayDark, 4), R(126, 146, 20, 8, 4, C.grayDark, 4),
      LN(20, 84, 180, 84, 5),
    ].join(''),

  인덕션: () =>
    [
      R(22, 66, 156, 76, 12, '#3E444B'),
      `<circle cx="76" cy="104" r="23" fill="none" stroke="#E8554E" stroke-width="4"/>`,
      `<circle cx="76" cy="104" r="12" fill="none" stroke="#E8554E" stroke-width="3"/>`,
      `<circle cx="130" cy="104" r="19" fill="none" stroke="#9AA5AE" stroke-width="4"/>`,
      C(48, 128, 4, '#9AA5AE', 3), C(62, 128, 4, '#9AA5AE', 3),
      R(112, 122, 18, 8, 4, '#9AA5AE', 3), R(136, 122, 12, 8, 4, '#9AA5AE', 3),
      P('M22 66 H178', 'none', 0),
    ].join(''),

  전자레인지: () =>
    [
      R(22, 56, 156, 96, 12, '#EDF1F3'),
      R(36, 70, 92, 68, 6, C.sky),
      ARC('M58 84 L48 96', 4, C.white),
      R(136, 72, 9, 64, 4, C.grayMid, 4),
      R(150, 78, 16, 10, 4, C.grayDark, 3), R(150, 96, 16, 10, 4, C.grayDark, 3),
      R(150, 120, 16, 10, 4, C.grayDark, 3),
      LN(22, 148, 178, 148, 4, C.grayMid),
    ].join(''),

  밥솥: () =>
    [
      R(50, 74, 100, 94, 30, C.white),
      P('M44 84 Q44 56 100 56 Q156 56 156 84 Z', C.pink),
      R(84, 44, 32, 12, 6, C.grayMid, 5),
      R(54, 108, 92, 16, 6, '#FBE3E9', 4),
      C(100, 146, 9, C.rose, 4),
      C(100, 42, 4, C.grayMid, 3),
    ].join(''),

  식탁: () =>
    [
      R(18, 78, 164, 24, 10, C.wood),
      LN(34, 90, 166, 90, 3, C.woodDark),
      R(38, 102, 13, 72, 5, C.woodDark),
      R(149, 102, 13, 72, 5, C.woodDark),
      R(76, 60, 48, 12, 6, C.white, 4),
      E(100, 60, 24, 8, C.white, 4),
    ].join(''),

  의자: () =>
    [
      R(42, 22, 22, 80, 9, C.wood),
      R(42, 92, 118, 20, 8, C.wood),
      R(52, 112, 13, 56, 5, C.woodDark),
      R(146, 112, 13, 56, 5, C.woodDark),
      LN(64, 84, 148, 84, 3, C.woodDark),
    ].join(''),

  싱크대: () =>
    [
      R(16, 88, 168, 22, 8, C.wood),
      R(26, 110, 148, 62, 6, '#F3EEE4'),
      LN(100, 110, 100, 172, 3, '#D9CDBA'),
      C(86, 138, 4, C.woodDark, 3), C(114, 138, 4, C.woodDark, 3),
      R(46, 74, 62, 22, 6, C.gray),
      LN(60, 74, 60, 62, 5, C.grayMid),
      ARC('M132 84 V58 Q132 44 116 44', 9, C.grayMid),
      ARC('M108 44 H124', 9, C.grayMid),
      C(150, 66, 6, C.blue, 4),
    ].join(''),

  /* ------------------------------ 주방용품 ------------------------------ */

  숟가락: () =>
    [
      `<g transform="rotate(32 100 100)">`,
      E(100, 62, 23, 31, C.gray),
      R(91, 88, 18, 86, 9, C.gray),
      `</g>`,
    ].join(''),

  젓가락: () =>
    [
      `<g transform="rotate(-10 100 100)">`,
      R(62, 24, 12, 152, 6, C.wood),
      R(84, 24, 12, 152, 6, C.wood),
      R(62, 150, 12, 26, 6, C.woodDark, 5),
      R(84, 150, 12, 26, 6, C.woodDark, 5),
      `</g>`,
    ].join(''),

  포크: () =>
    [
      P('M64 58 Q64 46 74 46 H78 V26 Q78 20 84 20 Q90 20 90 26 V46 H94 V26 Q94 20 100 20 Q106 20 106 26 V46 H110 V26 Q110 20 116 20 Q122 20 122 26 V46 H126 Q136 46 136 58 V66 Q136 78 124 78 H76 Q64 78 64 66 Z', C.gray),
      R(86, 76, 28, 96, 12, C.gray),
      ARC('M74 62 H126', 4, INK),
    ].join(''),

  컵: () =>
    [
      P('M62 58 H138 L129 166 Q128 176 118 176 H82 Q72 176 71 166 Z', C.white),
      P('M66 96 H134 L131 120 H69 Z', C.sky, 5),
      ARC('M138 84 Q168 88 166 112 Q164 136 134 136', 8),
    ].join(''),

  접시: () =>
    [
      E(100, 108, 72, 36, C.white),
      E(100, 108, 52, 24, '#F3F6F8'),
      ARC('M56 90 A56 26 0 0 1 96 82', 4, C.white),
    ].join(''),

  그릇: () =>
    [
      P('M38 78 H162 Q158 146 100 152 Q42 146 38 78 Z', C.white),
      E(100, 78, 62, 13, '#F3F6F8'),
      ARC('M52 108 Q100 122 148 108', 5, C.blue),
    ].join(''),

  냄비: () =>
    [
      P('M44 84 H156 Q152 158 100 162 Q48 158 44 84 Z', C.gray),
      E(100, 84, 56, 13, '#C9D1D8'),
      R(18, 104, 26, 12, 6, C.grayMid),
      R(156, 104, 26, 12, 6, C.grayMid),
      E(100, 66, 52, 14, '#B8C2CB'),
      C(100, 48, 9, C.grayMid),
      E(100, 66, 30, 7, '#A7B2BB', 4),
    ].join(''),

  프라이팬: () =>
    [
      R(128, 100, 60, 16, 8, C.grayDark),
      E(80, 110, 56, 46, C.grayDark),
      E(80, 108, 43, 34, '#6C7379'),
      C(80, 108, 8, '#8A9298', 4),
      shine(54, 86, 12),
    ].join(''),

  국자: () =>
    [
      P('M50 108 H98 Q104 150 74 156 Q44 150 50 108 Z', C.gray),
      E(74, 108, 24, 9, '#C9D1D8'),
      ARC('M96 104 L154 46', 13, C.grayMid),
      ARC('M150 42 q12 0 12 12', 10, C.grayMid),
    ].join(''),

  칼: () =>
    [
      `<g transform="rotate(38 100 100)">`,
      P('M76 18 L110 18 L110 116 Q96 132 76 122 Z', '#E8EDF0'),
      R(82, 118, 22, 56, 9, C.grayDark),
      LN(93, 128, 93, 164, 3, '#8A9298'),
      DOT(93, 132, 2.6, '#8A9298'), DOT(93, 146, 2.6, '#8A9298'), DOT(93, 160, 2.6, '#8A9298'),
      `</g>`,
    ].join(''),

  도마: () =>
    [
      `<g transform="rotate(-6 100 100)">`,
      R(28, 54, 144, 104, 18, C.wood),
      C(52, 76, 8, C.cream, 4),
      LN(76, 74, 152, 74, 3, C.woodDark),
      LN(76, 96, 152, 96, 3, C.woodDark),
      LN(76, 118, 136, 118, 3, C.woodDark),
      `</g>`,
    ].join(''),

  뒤집개: () =>
    [
      R(62, 24, 76, 56, 12, C.grayDark),
      LN(82, 34, 82, 66, 6, C.paper), LN(100, 34, 100, 66, 6, C.paper), LN(118, 34, 118, 66, 6, C.paper),
      R(90, 80, 20, 26, 8, C.grayDark),
      R(84, 104, 32, 68, 14, C.red),
      C(100, 118, 4, C.white, 3),
    ].join(''),

  /* ------------------------------ 음식 ------------------------------ */

  밥: () =>
    [
      P('M48 92 H152 Q148 156 100 160 Q52 156 48 92 Z', C.sky),
      P('M56 92 Q100 50 144 92 Z', C.white),
      ARC('M62 92 Q100 60 138 92', 4, '#E6E6E6'),
      steam(84, 70, C.grayMid, 4),
      steam(104, 66, C.grayMid, 4),
      ARC('M60 116 Q100 128 140 116', 4, C.white),
    ].join(''),

  빵: () =>
    [
      P('M44 98 Q44 54 76 50 Q100 36 126 50 Q156 54 156 98 V138 Q156 152 142 152 H58 Q44 152 44 138 Z', '#E8B36A'),
      P('M44 118 Q100 132 156 118 V138 Q156 152 142 152 H58 Q44 152 44 138 Z', '#D89A4C', 5),
      ARC('M74 76 q10 -12 20 0', 4, C.cream),
      ARC('M98 70 q10 -12 20 0', 4, C.cream),
      ARC('M118 78 q10 -12 20 0', 4, C.cream),
    ].join(''),

  계란: () =>
    [
      P('M100 30 Q142 30 142 92 Q142 152 100 158 Q58 152 58 92 Q58 30 100 30 Z', '#FFF4DE'),
      shine(84, 78, 16),
      ARC('M76 130 q16 12 40 4', 4, '#F1E2C6'),
    ].join(''),

  '계란|깬': () =>
    [
      P('M64 116 Q44 116 44 96 Q44 74 66 74 L74 62 L84 74 L96 60 L106 74 L118 62 L128 74 Q150 76 150 98 Q150 118 130 118 Z', '#FFF4DE'),
      C(100, 96, 16, C.yellow),
      E(84, 100, 8, 6, C.yellow, 3),
      P('M44 118 Q70 128 100 126 Q130 128 156 118', 'none', 0),
      ARC('M140 128 q10 6 6 16', 4, C.grayMid),
    ].join(''),

  김밥: () =>
    [
      Ci(100, 102, 62, '#2F6B34'),
      Ci(100, 102, 52, C.white),
      R(80, 78, 22, 16, 4, C.orange, 4),
      R(106, 76, 16, 18, 4, C.yellow, 4),
      C(88, 112, 9, C.red, 4),
      R(108, 104, 18, 14, 4, C.green, 4),
      R(98, 126, 16, 10, 3, C.brown, 4),
      ARC('M64 66 A56 56 0 0 1 136 66', 3, '#4A8A50'),
    ].join(''),

  국: () =>
    [
      P('M38 84 H162 Q158 150 100 156 Q42 150 38 84 Z', C.white),
      E(100, 84, 60, 13, '#F2C14E'),
      C(82, 84, 4, C.green, 3), C(112, 86, 4, C.red, 3), C(96, 78, 3, C.orange, 3),
      steam(86, 62, C.grayMid, 4),
      steam(106, 58, C.grayMid, 4),
      ARC('M50 112 Q100 124 150 112', 4, C.blue),
    ].join(''),

  김치: () =>
    [
      P('M54 88 q-8 -16 6 -24 q-4 -16 14 -18 q4 -14 22 -10 q12 -10 24 2 q16 -2 20 14 q12 4 12 20 q8 12 2 26 q6 16 -8 26 q-2 14 -18 18 q-8 12 -24 8 q-14 10 -26 -2 q-16 0 -18 -16 q-12 -8 -8 -22 q-8 -10 2 -22 Z', C.tomato),
      P('M70 40 q10 -22 22 -8 q12 -16 22 2 q14 -4 14 12 q-12 8 -30 4 q-18 4 -28 -10 Z', C.green, 5),
      ARC('M66 74 Q100 62 136 74', 4, '#C9503F'),
      ARC('M60 100 Q100 86 142 100', 4, '#C9503F'),
      ARC('M68 128 Q100 116 132 128', 4, '#C9503F'),
      P('M86 86 q10 8 4 18', 'none', 3, C.white),
      P('M118 84 q-8 10 -2 18', 'none', 3, C.white),
      C(92, 104, 3, C.yellow, 2), C(116, 116, 3, C.yellow, 2),
    ].join(''),

  고기: () =>
    [
      P('M38 94 Q36 62 76 58 Q106 44 136 62 Q170 74 162 110 Q156 146 118 150 Q80 160 56 138 Q34 122 38 94 Z', '#C46A4A'),
      P('M58 88 Q84 78 110 88 Q136 96 142 116 Q146 136 120 140 Q94 148 70 136 Q50 122 58 88 Z', '#D9825F', 4),
      ARC('M62 118 Q92 104 132 120', 4, '#F0C0A8'),
      ARC('M58 100 Q88 90 126 100', 4, '#F0C0A8'),
      LN(78, 70, 96, 142, 4, '#8F4A32'),
      LN(104, 66, 118, 144, 4, '#8F4A32'),
      P('M150 60 q18 -8 26 6 q-14 8 -26 -6 Z', C.green, 4),
    ].join(''),

  /* ------------------------------ 음료 ------------------------------ */

  물: () =>
    [
      P('M62 54 H138 L129 168 Q128 176 118 176 H82 Q72 176 71 168 Z', C.white),
      P('M67 96 H133 L127 166 Q126 171 120 171 H80 Q74 171 73 166 Z', '#8ED0F2', 4),
      ARC('M80 106 Q100 100 120 106', 4, C.white),
      ARC('M138 82 Q166 86 164 112 Q162 136 134 136', 8),
    ].join(''),

  우유: () =>
    [
      P('M66 58 L100 34 L134 58 V160 Q134 170 124 170 H76 Q66 170 66 160 Z', C.white),
      LN(66, 58, 134, 58, 5),
      LN(100, 34, 100, 58, 4),
      P('M100 34 L66 58 H134 Z', '#F2F7FA', 4),
      R(72, 96, 56, 52, 4, C.sky, 4),
      P('M88 132 q0 -16 12 -16 q12 0 12 16 q0 10 -12 12 q-12 -2 -12 -12 Z', C.white, 4),
    ].join(''),

  주스: () =>
    [
      P('M62 54 H138 L129 168 Q128 176 118 176 H82 Q72 176 71 168 Z', C.white),
      P('M67 88 H133 L127 166 Q126 171 120 171 H80 Q74 171 73 166 Z', C.orange, 4),
      `<g transform="rotate(14 120 70)">`,
      R(116, 20, 10, 74, 5, C.rose, 5),
      `</g>`,
      C(100, 118, 8, '#FBD08A', 3),
      ARC('M138 80 Q164 84 162 108', 7),
    ].join(''),

  /* ------------------------------ 과일·채소 ------------------------------ */

  사과: () =>
    [
      P('M100 62 Q66 44 50 80 Q36 120 64 150 Q82 168 100 156 Q118 168 136 150 Q164 120 150 80 Q134 44 100 62 Z', C.red),
      P('M100 62 Q102 40 112 32', 'none', 9, C.brown),
      P('M112 42 Q136 24 150 40 Q136 58 112 42 Z', C.green),
      shine(74, 88, 14),
    ].join(''),

  '사과|자른': () =>
    [
      P('M100 84 Q74 66 60 96 Q48 128 70 150 Q84 162 100 152 Q116 162 130 150 Q152 128 140 96 Q126 66 100 84 Z', C.red),
      P('M100 92 Q92 108 100 122 Q108 108 100 92 Z', C.cream, 4),
      C(100, 108, 5, C.brown, 3),
      C(88, 128, 4.5, C.brown, 2), C(112, 128, 4.5, C.brown, 2),
      P('M100 84 Q102 62 112 56', 'none', 8, C.brown),
      P('M112 64 Q134 48 146 62 Q132 78 112 64 Z', C.green),
    ].join(''),

  '사과|씻은': () =>
    [
      P('M100 62 Q66 44 50 80 Q36 120 64 150 Q82 168 100 156 Q118 168 136 150 Q164 120 150 80 Q134 44 100 62 Z', C.red),
      P('M100 62 Q102 40 112 32', 'none', 9, C.brown),
      P('M112 42 Q136 24 150 40 Q136 58 112 42 Z', C.green),
      `<ellipse cx="72" cy="76" rx="9" ry="13" fill="#BFE3F5" stroke="${INK}" stroke-width="3" transform="rotate(-24 72 76)"/>`,
      `<ellipse cx="128" cy="66" rx="7" ry="10" fill="#BFE3F5" stroke="${INK}" stroke-width="3" transform="rotate(18 128 66)"/>`,
      `<ellipse cx="142" cy="112" rx="6" ry="9" fill="#BFE3F5" stroke="${INK}" stroke-width="3" transform="rotate(-10 142 112)"/>`,
      shine(76, 96, 12),
    ].join(''),

  바나나: () =>
    [
      P('M46 84 Q38 148 104 166 Q142 174 158 148 Q148 156 126 150 Q82 138 72 106 Q66 90 84 72 Q60 66 46 84 Z', C.yellow),
      ARC('M60 92 Q58 136 106 152', 4, '#E8A93C'),
      P('M84 72 Q88 62 96 60 Q88 70 92 78 Z', C.brown, 4),
      P('M156 148 Q160 140 158 132 Q152 142 146 144 Z', C.brown, 4),
    ].join(''),

  포도: () =>
    [
      P('M100 52 Q104 36 118 28', 'none', 7, C.brown),
      P('M116 36 Q142 20 156 36 Q140 54 116 36 Z', C.green),
      Ci(82, 62, 14, C.purple), Ci(118, 62, 14, C.purple),
      Ci(66, 84, 14, C.purple), Ci(100, 82, 15, C.purple), Ci(134, 84, 14, C.purple),
      Ci(80, 108, 14, C.purple), Ci(120, 108, 14, C.purple),
      Ci(100, 130, 14, C.purple),
      C(96, 76, 3.4, 'rgba(255,255,255,0.75)', 0),
    ].join(''),

  딸기: () =>
    [
      P('M100 54 Q140 54 142 92 Q144 130 100 166 Q56 130 58 92 Q60 54 100 54 Z', C.red),
      P('M100 54 Q88 34 70 38 Q84 50 84 58 Z', C.green, 5),
      P('M100 54 Q112 32 132 38 Q116 48 116 58 Z', C.green, 5),
      P('M92 60 H108 V34 H92 Z', C.leaf, 5),
      DOT(84, 84, 3, C.yellow), DOT(102, 78, 3, C.yellow), DOT(120, 88, 3, C.yellow),
      DOT(76, 104, 3, C.yellow), DOT(96, 100, 3, C.yellow), DOT(116, 108, 3, C.yellow),
      DOT(88, 124, 3, C.yellow), DOT(108, 126, 3, C.yellow), DOT(100, 144, 3, C.yellow),
      shine(78, 78, 10),
    ].join(''),

  귤: () =>
    [
      Ci(100, 108, 58, C.orange),
      P('M100 50 Q104 32 118 26', 'none', 7, C.green),
      P('M116 34 Q140 18 154 34 Q138 52 116 34 Z', C.green),
      C(140, 92, 2.6, '#D97F26', 0), C(72, 132, 2.6, '#D97F26', 0), C(120, 140, 2.6, '#D97F26', 0),
      shine(76, 92, 14),
    ].join(''),

  수박: () =>
    [
      P('M30 118 A70 70 0 0 0 170 118 Z', C.leaf),
      P('M42 118 A58 58 0 0 0 158 118 Z', '#EFF7EA', 5),
      P('M50 118 A50 50 0 0 0 150 118 Z', C.tomato, 5),
      DOT(82, 138, 4, INK), DOT(104, 130, 4, INK), DOT(124, 142, 4, INK), DOT(98, 152, 4, INK), DOT(66, 152, 3.6, INK),
      ARC('M30 118 H170', 0),
    ].join(''),

  당근: () =>
    [
      P('M100 172 L64 76 Q60 56 80 56 H120 Q140 56 136 76 Z', C.orange),
      LN(84, 92, 94, 120, 3, '#D97F26'), LN(110, 88, 104, 116, 3, '#D97F26'), LN(96, 128, 92, 148, 3, '#D97F26'),
      P('M82 56 Q74 28 88 20 Q94 40 92 56 Z', C.green, 5),
      P('M100 54 Q100 24 112 18 Q116 40 108 56 Z', C.green, 5),
      P('M116 56 Q130 30 142 36 Q134 52 124 58 Z', C.green, 5),
    ].join(''),

  양파: () =>
    [
      P('M100 46 Q136 46 144 94 Q152 142 100 164 Q48 142 56 94 Q64 46 100 46 Z', C.lilac),
      ARC('M100 46 Q84 96 100 162', 4, '#C9A9DA'),
      ARC('M100 46 Q116 96 100 162', 4, '#C9A9DA'),
      ARC('M100 46 Q68 92 76 148', 4, '#C9A9DA'),
      ARC('M100 46 Q132 92 124 148', 4, '#C9A9DA'),
      P('M100 46 Q94 26 102 18', 'none', 6, C.green),
      P('M100 46 Q110 26 120 24', 'none', 5, C.green),
    ].join(''),

  감자: () =>
    [
      P('M62 76 Q78 44 114 46 Q152 48 158 88 Q164 130 128 148 Q90 166 64 138 Q40 112 62 76 Z', C.woodDark),
      `<ellipse cx="84" cy="88" rx="5" ry="3.4" fill="${INK}" transform="rotate(-20 84 88)"/>`,
      `<ellipse cx="124" cy="102" rx="5" ry="3.4" fill="${INK}" transform="rotate(16 124 102)"/>`,
      `<ellipse cx="98" cy="128" rx="4.4" ry="3" fill="${INK}" transform="rotate(-8 98 128)"/>`,
      ARC('M74 68 Q92 60 110 64', 3, '#B07A4E'),
    ].join(''),

  오이: () =>
    [
      `<g transform="rotate(-32 100 100)">`,
      R(78, 22, 44, 152, 22, C.green),
      R(78, 22, 44, 30, 22, '#4F9E43', 5),
      LN(92, 66, 88, 82, 3, '#4F9E43'), LN(106, 90, 102, 106, 3, '#4F9E43'),
      LN(92, 118, 88, 134, 3, '#4F9E43'), LN(108, 140, 104, 154, 3, '#4F9E43'),
      LN(100, 22, 100, 12, 6, '#3E8E41'),
      `</g>`,
    ].join(''),

  /* ------------------------------ 생활용품 ------------------------------ */

  수세미: () =>
    [
      R(44, 78, 112, 84, 18, C.yellow),
      R(44, 78, 112, 30, 12, C.leaf, 5),
      C(70, 124, 6, '#F6DA7A', 3), C(96, 136, 5, '#F6DA7A', 3), C(122, 120, 6, '#F6DA7A', 3), C(88, 106, 5, '#F6DA7A', 3),
      C(146, 62, 9, C.sky, 4), C(162, 84, 6, C.sky, 3), C(132, 46, 5, C.sky, 3),
      ARC('M52 150 q10 8 22 0', 4, '#D9A93C'),
    ].join(''),

  행주: () =>
    [
      R(40, 58, 120, 88, 10, C.sky),
      LN(40, 82, 160, 82, 4, C.white),
      LN(40, 108, 160, 108, 4, C.white),
      LN(40, 132, 160, 132, 4, C.white),
      ARC('M132 58 Q152 102 132 146', 4, '#8ED0F2'),
      R(40, 58, 120, 12, 6, '#8ED0F2', 4),
    ].join(''),

  주방세제: () =>
    [
      P('M72 96 H128 Q136 96 136 106 V158 Q136 170 124 170 H76 Q64 170 64 158 V106 Q64 96 72 96 Z', C.green),
      R(88, 76, 24, 22, 6, C.green, 5),
      R(96, 52, 10, 28, 5, C.leaf, 5),
      R(96, 50, 32, 12, 6, C.leaf, 5),
      R(72, 114, 56, 38, 5, C.white, 4),
      C(88, 128, 5, C.sky, 3), C(104, 138, 4, C.sky, 3),
      P('M96 138 q4 -8 8 0 q-4 8 -8 0 Z', C.sky, 2),
    ].join(''),

  /* ------------------------------ 사람 ------------------------------ */

  엄마: () =>
    figure({ headR: 25, hairStyle: 'long', shirt: C.rose, dress: true, apron: true, apronColor: C.cream, pants: C.pink, shoe: C.brown }),

  아빠: () =>
    figure({ headR: 25, hairStyle: 'short', shirt: C.blue, pants: C.navy, shoe: C.grayDark }),

  남자아이: () =>
    figure({ headR: 23, headY: 62, hairStyle: 'boy', shirt: C.green, pants: C.navy, shoe: C.blue, bodyW: 23 }),

  여자아이: () =>
    figure({ headR: 23, headY: 62, hairStyle: 'pigtail', shirt: C.pink, dress: true, pants: C.rose, shoe: C.rose, bodyW: 23 }),

  할아버지: () =>
    figure({ headR: 24, hairStyle: 'grandpa', hairGray: '#D6D6D6', shirt: C.brown, pants: C.grayDark, glasses: true, cane: true, shoe: C.grayDark }),

  할머니: () =>
    figure({ headR: 24, hairStyle: 'grandma', hairGray: '#E2E2E2', shirt: C.purple, dress: true, pants: C.lilac, glasses: true, shoe: C.brown }),

  아기: () =>
    [
      figure({ headR: 30, headY: 66, hairStyle: 'baby', shirt: C.yellow, bib: true, pants: C.yellow, bodyW: 20, shoe: C.orange }),
    ].join(''),

  /* ------------------------------ 동작어 ------------------------------ */

  먹다: () =>
    [
      figure({ headR: 24, headX: 74, headY: 54, hairStyle: 'long', shirt: C.rose, dress: true, bodyW: 22 }),
      P('M120 152 H176 Q172 178 148 180 Q124 178 120 152 Z', C.sky),
      E(148, 152, 28, 7, C.white, 4),
      ARC('M96 118 Q120 120 132 106', 10, C.skin),
      `<g transform="rotate(-28 140 92)">`,
      E(140, 70, 10, 14, C.gray, 5),
      R(134, 82, 12, 40, 6, C.gray, 5),
      `</g>`,
      C(132, 100, 5, C.yellow, 3),
      smile(74, 66, 8),
    ].join(''),

  마시다: () =>
    [
      figure({ headR: 24, headX: 76, headY: 58, hairStyle: 'boy', shirt: C.green, bodyW: 22 }),
      ARC('M96 116 Q118 112 128 100', 10, C.skin),
      P('M126 84 H166 L160 130 Q159 136 152 136 H138 Q131 136 130 130 Z', C.white, 5),
      P('M130 100 H162 L158 128 Q157 132 152 132 H140 Q135 132 134 128 Z', C.sky, 3),
      C(126, 96, 5, C.skin, 4),
    ].join(''),

  씻다: () =>
    [
      ARC('M62 44 V104 Q62 118 76 118', 12, C.grayMid),
      ARC('M40 44 H84', 10, C.grayMid),
      R(86, 96, 28, 40, 12, C.skin),
      R(118, 96, 28, 40, 12, C.skin),
      LN(92, 100, 96, 130, 4, '#F2C6A0'), LN(104, 100, 104, 130, 4, '#F2C6A0'),
      LN(124, 100, 128, 130, 4, '#F2C6A0'), LN(138, 100, 136, 132, 4, '#F2C6A0'),
      Ci(84, 130, 9, C.sky), Ci(150, 120, 7, C.sky), Ci(132, 146, 5, C.sky),
      ARC('M62 108 q-6 26 4 44', 3, C.blue),
      ARC('M70 112 q-2 22 6 34', 3, C.blue),
      C(156, 84, 8, C.sky, 4), C(168, 96, 5, C.sky, 3),
    ].join(''),

  자르다: () =>
    [
      R(36, 110, 128, 50, 10, C.wood),
      C(52, 132, 7, C.cream, 4),
      `<g transform="rotate(34 120 84)">`,
      P('M104 24 L132 24 L132 92 Q120 104 104 96 Z', '#E8EDF0', 5),
      R(109, 94, 18, 46, 8, C.grayDark, 5),
      `</g>`,
      P('M74 96 L90 66 Q98 54 108 64 Q114 74 102 84 L90 104 Z', C.orange, 5),
      E(86, 116, 14, 7, C.orange, 5),
      E(116, 120, 12, 6, C.orange, 4),
      ARC('M60 132 H148', 3, C.woodDark),
    ].join(''),

  요리하다: () =>
    [
      R(24, 140, 152, 16, 8, C.grayMid, 5),
      P('M56 84 H144 Q140 140 100 144 Q60 140 56 84 Z', C.gray),
      E(100, 84, 45, 11, '#C9D1D8'),
      ARC('M120 80 L152 44', 11, C.woodDark),
      C(122, 78, 6, C.woodDark, 4),
      C(84, 84, 5, C.green, 3), C(104, 86, 4, C.red, 3),
      steam(74, 66, C.grayMid, 4), steam(94, 62, C.grayMid, 4),
      P('M70 150 q6 14 -4 22 q-10 -8 -4 -22 Z', C.orange, 4),
      P('M86 150 q8 16 -2 26 q-12 -10 -4 -26 Z', C.red, 4),
    ].join(''),

  닦다: () =>
    [
      R(24, 116, 152, 22, 8, C.wood),
      R(40, 138, 120, 40, 8, '#F3EEE4'),
      R(96, 88, 54, 30, 10, C.sky),
      `${ARC('M104 96 H142', 3, C.white)}`,
      ARC('M96 112 Q78 118 66 108', 10, C.skin),
      C(60, 100, 12, C.skin),
      sparkle(152, 84, 9), sparkle(48, 88, 7),
      ARC('M120 60 q10 10 0 20', 4, C.blue),
    ].join(''),

  설거지하다: () =>
    [
      R(24, 120, 152, 22, 8, C.grayMid, 5),
      E(78, 112, 34, 10, C.white, 5),
      Ci(78, 100, 30, C.white, 5),
      R(120, 96, 46, 26, 10, C.yellow, 5),
      R(120, 96, 46, 10, 6, C.leaf, 3),
      Ci(104, 76, 8, C.sky, 4), Ci(130, 66, 6, C.sky, 3), Ci(156, 84, 7, C.sky, 4),
      ARC('M44 60 V96 Q44 108 56 108', 10, C.grayMid),
      ARC('M34 60 H62', 8, C.grayMid),
      ARC('M52 112 q-4 20 6 30', 3, C.blue),
    ].join(''),

  열다: () =>
    [
      R(84, 16, 74, 170, 10, '#F4F7F9'),
      R(92, 26, 58, 66, 6, '#E7EDF1', 4),
      R(92, 98, 58, 76, 6, '#E7EDF1', 4),
      C(110, 54, 8, C.red), C(132, 124, 9, C.yellow),
      P('M88 22 L40 36 L40 186 L88 172 Z', '#EFF4F7'),
      R(48, 48, 7, 26, 3, C.grayMid, 4),
      ARC('M120 40 Q150 30 160 62', 6, C.red),
      arrowHead(160, 62, 74, C.red),
    ].join(''),

  닫다: () =>
    [
      R(56, 16, 88, 170, 10, '#F4F7F9'),
      LN(56, 76, 144, 76, 4),
      R(126, 32, 8, 30, 4, C.grayMid, 4),
      R(126, 92, 8, 40, 4, C.grayMid, 4),
      ARC('M96 44 Q128 40 136 68', 6, C.red),
      arrowHead(136, 68, 82, C.red),
      ARC('M64 44 Q32 40 24 68', 6, C.red),
      arrowHead(24, 68, 98, C.red),
    ].join(''),

  넣다: () =>
    [
      R(70, 96, 100, 82, 10, '#F4F7F9'),
      R(78, 82, 84, 20, 8, C.grayMid, 5),
      R(82, 108, 76, 60, 6, '#E7EDF1', 4),
      P('M40 40 Q68 40 78 62', 11, C.skin),
      C(84, 66, 13, C.skin),
      P('M96 62 Q96 46 112 46 Q128 46 128 62 Q128 78 112 78 Q96 78 96 62 Z', C.red, 5),
      P('M112 62 Q114 52 120 48', 'none', 5, C.brown),
      ARC('M100 88 V104', 6, C.red),
      arrowHead(100, 110, 90, C.red, 9),
    ].join(''),

  꺼내다: () =>
    [
      R(70, 100, 100, 78, 10, '#F4F7F9'),
      R(78, 86, 84, 20, 8, C.grayMid, 5),
      R(82, 112, 76, 56, 6, '#E7EDF1', 4),
      P('M110 92 Q128 92 136 74', 11, C.skin),
      C(138, 68, 13, C.skin),
      P('M112 44 Q112 28 128 28 Q144 28 144 44 Q144 60 128 60 Q112 60 112 44 Z', C.orange, 5),
      P('M128 44 Q130 34 138 30', 'none', 5, C.green),
      ARC('M128 70 V54', 6, C.red),
      arrowHead(128, 48, -90, C.red, 9),
    ].join(''),

  놓다: () =>
    [
      R(24, 116, 152, 22, 8, C.wood),
      R(46, 138, 12, 40, 5, C.woodDark),
      R(142, 138, 12, 40, 5, C.woodDark),
      E(96, 106, 36, 12, C.white, 5),
      ARC('M104 44 Q120 56 120 74', 11, C.skin),
      C(120, 82, 13, C.skin),
      C(96, 92, 12, C.white, 4),
      ARC('M82 84 V100', 6, C.red),
      arrowHead(82, 106, 90, C.red, 9),
    ].join(''),

  굽다: () =>
    [
      E(88, 108, 60, 46, C.grayDark),
      E(88, 106, 46, 34, '#6C7379'),
      E(88, 104, 26, 16, C.brown, 5),
      ARC('M70 104 q10 -8 20 0', 3, '#E8A184'),
      R(140, 98, 44, 14, 7, C.grayDark),
      P('M36 150 q6 12 -4 20 q-10 -8 -4 -20 Z', C.orange, 4),
      P('M56 152 q6 14 -4 22 q-10 -8 -4 -22 Z', C.red, 4),
      ARC('M36 148 H64', 4, C.grayMid),
      steam(74, 74, C.grayMid, 4), steam(96, 70, C.grayMid, 4),
    ].join(''),

  끓이다: () =>
    [
      R(48, 100, 104, 16, 8, C.grayMid, 5),
      P('M50 84 H150 Q146 152 100 156 Q54 152 50 84 Z', C.gray),
      E(100, 84, 50, 12, '#C9D1D8'),
      C(80, 84, 6, '#EAF2F6', 3), C(104, 80, 5, '#EAF2F6', 3), C(120, 88, 4, '#EAF2F6', 3),
      steam(76, 66, C.grayMid, 4), steam(96, 62, C.grayMid, 4), steam(116, 66, C.grayMid, 4),
      P('M68 156 q6 14 -4 22 q-10 -8 -4 -22 Z', C.orange, 4),
      P('M96 158 q6 14 -4 22 q-10 -8 -4 -22 Z', C.red, 4),
      P('M124 156 q6 14 -4 22 q-10 -8 -4 -22 Z', C.orange, 4),
    ].join(''),

  /* ------------------------------ 형용사·개념어 ------------------------------ */

  크다: () =>
    [
      `<rect x="34" y="44" width="132" height="116" rx="14" fill="none" stroke="#C9BBA6" stroke-width="4" stroke-dasharray="10 8"/>`,
      C(100, 102, 46, '#F7A8B8'),
      shine(84, 88, 14),
      ARC('M100 62 V30', 6, C.red), arrowHead(100, 24, -90, C.red, 9),
      ARC('M100 142 V172', 6, C.red), arrowHead(100, 178, 90, C.red, 9),
      ARC('M56 102 H28', 6, C.red), arrowHead(22, 102, 180, C.red, 9),
      ARC('M144 102 H172', 6, C.red), arrowHead(178, 102, 0, C.red, 9),
      R(158, 158, 24, 20, 4, C.gray, 4),
    ].join(''),

  작다: () =>
    [
      `<rect x="30" y="36" width="140" height="132" rx="16" fill="none" stroke="#C9BBA6" stroke-width="4" stroke-dasharray="10 8"/>`,
      R(80, 86, 40, 40, 8, '#E7F3FB'),
      ARC('M100 78 V54', 5, C.blue), arrowHead(100, 50, -90, C.blue, 7),
      ARC('M100 132 V150', 5, C.blue), arrowHead(100, 154, 90, C.blue, 7),
      ARC('M72 106 H54', 5, C.blue), arrowHead(50, 106, 180, C.blue, 7),
      ARC('M128 106 H146', 5, C.blue), arrowHead(150, 106, 0, C.blue, 7),
      E(162, 60, 14, 9, C.gray, 4),
    ].join(''),

  깨끗하다: () =>
    [
      E(100, 112, 66, 26, C.white),
      E(100, 112, 48, 16, '#F3F6F8'),
      ARC('M54 92 A52 20 0 0 1 96 84', 4, C.white),
      sparkle(146, 62, 12), sparkle(56, 66, 8), sparkle(120, 74, 7),
      ARC('M74 150 q14 10 34 4', 4, C.blue),
      C(48, 140, 4, C.sky, 3),
    ].join(''),

  더럽다: () =>
    [
      E(100, 112, 66, 26, C.white),
      E(100, 112, 48, 16, '#F3F6F8'),
      P('M72 100 q10 -8 20 2 q12 10 22 -2 q-2 14 -12 16 q-16 4 -30 -16 Z', C.brown, 4),
      C(64, 118, 6, '#8A6A3A', 3), C(136, 106, 5, '#8A6A3A', 3),
      ARC('M120 136 q10 -6 18 2', 3, C.brown),
      ARC('M138 66 q8 -10 16 -4', 4, C.grayMid),
      ARC('M60 66 q-8 -10 -16 -4', 4, C.grayMid),
      DOT(150, 78, 3, C.grayDark), DOT(46, 84, 3, C.grayDark),
      P('M156 92 l16 -8', 'none', 0),
    ].join(''),

  위: () =>
    [
      R(52, 106, 96, 64, 12, '#F4EFE6'),
      LN(52, 122, 148, 122, 4, C.woodDark),
      C(100, 58, 20, C.red),
      ARC('M100 84 V98', 5, C.red),
      arrowHead(100, 102, 90, C.red, 8),
      DOT(140, 40, 3, C.grayMid),
    ].join(''),

  아래: () =>
    [
      R(52, 34, 96, 58, 12, '#F4EFE6'),
      R(66, 92, 12, 28, 4, C.woodDark),
      R(122, 92, 12, 28, 4, C.woodDark),
      C(100, 152, 20, C.blue),
      ARC('M100 122 V108', 5, C.blue),
      arrowHead(100, 104, -90, C.blue, 8),
    ].join(''),

  안: () =>
    [
      R(44, 66, 112, 96, 8, '#F4EFE6'),
      LN(44, 82, 156, 82, 5, C.woodDark),
      `<path d="M56 84 H144 V150 H56 Z" fill="#E7EDF1"/>`,
      C(100, 118, 22, C.orange),
      ARC('M100 118 V100', 4, C.woodDark),
      DOT(130, 100, 3, C.grayMid),
      R(160, 110, 20, 8, 4, C.woodDark, 4),
    ].join(''),

  밖: () =>
    [
      R(40, 66, 96, 96, 8, '#F4EFE6'),
      LN(40, 82, 136, 82, 5, C.woodDark),
      `<path d="M50 84 H126 V152 H50 Z" fill="#E7EDF1"/>`,
      C(166, 150, 20, C.orange),
      ARC('M160 60 Q176 72 172 92', 5, C.red),
      arrowHead(172, 96, 110, C.red, 8),
      DOT(66, 110, 3, C.grayMid),
    ].join(''),
};

/* ------------------------------ 배경 (3:2) ------------------------------ */

export const BACKGROUND_ART = {
  '주방|기본': () => `
    <rect x="0" y="0" width="600" height="400" fill="#FDF3E7"/>
    <rect x="0" y="300" width="600" height="100" fill="#E9D8C3"/>
    <rect x="0" y="296" width="600" height="10" fill="#D9C4A8"/>
    <rect x="40" y="40" width="150" height="110" rx="8" fill="#CFE8F7" stroke="#2E2A28" stroke-width="6"/>
    <path d="M115 40 V150 M40 95 H190" stroke="#2E2A28" stroke-width="5"/>
    <path d="M60 40 V150" stroke="#2E2A28" stroke-width="3" opacity="0.35"/>
    <rect x="330" y="34" width="230" height="76" rx="8" fill="#F6E3CE" stroke="#2E2A28" stroke-width="6"/>
    <path d="M445 34 V110" stroke="#2E2A28" stroke-width="4"/>
    <circle cx="356" cy="72" r="7" fill="#B07A4E" stroke="#2E2A28" stroke-width="3"/>
    <circle cx="500" cy="72" r="7" fill="#B07A4E" stroke="#2E2A28" stroke-width="3"/>
    <rect x="60" y="200" width="250" height="26" rx="8" fill="#E0B07A" stroke="#2E2A28" stroke-width="6"/>
    <rect x="60" y="226" width="250" height="74" rx="6" fill="#F3EEE4" stroke="#2E2A28" stroke-width="6"/>
    <path d="M185 226 V300" stroke="#C9BBA6" stroke-width="4"/>
    <circle cx="168" cy="262" r="4" fill="#B07A4E"/><circle cx="202" cy="262" r="4" fill="#B07A4E"/>
    <rect x="84" y="182" width="86" height="20" rx="6" fill="#D9DDE2" stroke="#2E2A28" stroke-width="5"/>
    <path d="M226 200 V166 q0 -14 -16 -14" fill="none" stroke="#9AA5AE" stroke-width="9" stroke-linecap="round"/>
    <path d="M212 152 H228" stroke="#9AA5AE" stroke-width="9" stroke-linecap="round"/>
    <ellipse cx="120" cy="182" rx="22" ry="7" fill="#fff" stroke="#2E2A28" stroke-width="4"/>
    <rect x="366" y="150" width="150" height="150" rx="10" fill="#F4F7F9" stroke="#2E2A28" stroke-width="6"/>
    <path d="M366 210 H516" stroke="#2E2A28" stroke-width="4"/>
    <rect x="498" y="168" width="7" height="26" rx="3" fill="#9AA5AE"/>
    <rect x="498" y="228" width="7" height="34" rx="3" fill="#9AA5AE"/>
    <circle cx="392" cy="182" r="6" fill="#F7A8B8" stroke="#2E2A28" stroke-width="3"/>
    <rect x="60" y="322" width="170" height="56" rx="8" fill="#E0B07A" stroke="#2E2A28" stroke-width="6"/>
    <path d="M60 340 H230 M104 322 V378 M160 322 V378" stroke="#C9925C" stroke-width="4"/>
    <ellipse cx="300" cy="330" rx="46" ry="12" fill="#fff" stroke="#2E2A28" stroke-width="5"/>
    <g stroke="#2E2A28" stroke-width="6" stroke-linecap="round">
      <path d="M430 40 v-12 M412 46 l-8 -10 M448 46 l8 -10"/>
    </g>
  `,
  '주방|빈': () => `
    <rect x="0" y="0" width="600" height="400" fill="#FDF8F0"/>
    <rect x="0" y="300" width="600" height="100" fill="#EFE2D0"/>
    <rect x="0" y="296" width="600" height="10" fill="#D9C4A8"/>
    <rect x="40" y="40" width="150" height="110" rx="8" fill="#E3F1FA" stroke="#2E2A28" stroke-width="6"/>
    <path d="M115 40 V150 M40 95 H190" stroke="#2E2A28" stroke-width="5"/>
    <rect x="56" y="192" width="258" height="108" rx="10" fill="#FBF6EE" stroke="#2E2A28" stroke-width="5" stroke-dasharray="14 10"/>
    <path d="M56 226 H314" stroke="#2E2A28" stroke-width="4" stroke-dasharray="10 8"/>
    <ellipse cx="140" cy="212" rx="34" ry="10" fill="#fff" stroke="#2E2A28" stroke-width="4" stroke-dasharray="9 7"/>
    <rect x="392" y="130" width="140" height="170" rx="12" fill="#FCFAF6" stroke="#2E2A28" stroke-width="5" stroke-dasharray="14 10"/>
    <path d="M392 204 H532" stroke="#2E2A28" stroke-width="4" stroke-dasharray="10 8"/>
    <rect x="238" y="300" width="188" height="18" rx="8" fill="#F3EADD" stroke="#2E2A28" stroke-width="4.5" stroke-dasharray="12 9"/>
    <rect x="252" y="318" width="13" height="58" rx="5" fill="none" stroke="#2E2A28" stroke-width="4" stroke-dasharray="9 7"/>
    <rect x="398" y="318" width="13" height="58" rx="5" fill="none" stroke="#2E2A28" stroke-width="4" stroke-dasharray="9 7"/>
  `,
};

/* ------------------------------ 출력 ------------------------------ */

const cache = new Map();

export function artInner(key) {
  if (ART[key]) return ART[key]();
  return null;
}

export function artSvg(inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">${inner}</svg>`;
}

export function artDataUrl(key) {
  if (!key) return null;
  if (cache.has(key)) return cache.get(key);
  const inner = artInner(key);
  if (!inner) return null;
  const svg = artSvg(inner);
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  cache.set(key, url);
  return url;
}

export function hasArt(key) {
  return Boolean(ART[key]);
}

export function backgroundDataUrl(place, type) {
  const key = `${place}|${type}`;
  const cacheKey = `bg:${key}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const fn = BACKGROUND_ART[key];
  if (!fn) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" width="900" height="600">${fn()}</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  cache.set(cacheKey, url);
  return url;
}

// 업로드 그림이 없는 어휘를 위한 자리표시자
export function placeholderArt(label = '?') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
    <rect x="24" y="24" width="152" height="152" rx="24" fill="#FBF6EF" stroke="#C9BBA6" stroke-width="6" stroke-dasharray="12 10"/>
    <circle cx="100" cy="86" r="22" fill="none" stroke="#C9BBA6" stroke-width="6"/>
    <path d="M100 108 v14" stroke="#C9BBA6" stroke-width="6" stroke-linecap="round"/>
    <text x="100" y="164" text-anchor="middle" font-family="'Apple SD Gothic Neo','Malgun Gothic',sans-serif" font-size="20" fill="#B9A78F">${escapeXml(label)}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function escapeXml(s) {
  return String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
}
