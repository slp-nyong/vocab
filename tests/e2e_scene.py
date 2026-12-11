"""어휘 놀이터 · ② 장면 꾸미기(Phase 3) E2E 검증 (2026-12-09)

기획서 8절 '② 장면 꾸미기'가 로컬/실서버에서 그대로 동작하는지 확인한다.

1) 진입 — ② 탭에서 Phase 3 안내 화면 대신 장면 캔버스가 열림, 배경 2종(기본/빈) · 3:2 비율
2) 장면 캔버스 — 팔레트 클릭 즉시 추가, 원하는 위치 탭 배치, 마우스·터치 드래그,
   같은 어휘 여러 개 독립 배치, 선택 표시
3) 사물 조작 — 크기·좌우반전·회전·맨앞/앞/뒤/맨뒤·복제·잠금·삭제, 상태별 그림 전환
4) 실행 취소·다시 실행·전체 초기화
5) 장면 저장·불러오기·삭제 (meta 저장소), 새로고침 유지, JSON 백업에 장면·설정 포함
6) PNG 이미지 저장 (1536×1024 실제 파일 검증)
7) A4 활동지 4종 — 제목 수정, 이름/날짜 칸, 목표 어휘 선택, 질문 직접 쓰기, 오려 붙이기 크기,
   인쇄(@page 방향·한 장 PDF)
8) 치료사 설정 — 어휘명·음성(속도)·기본 크기·목표 어휘·아동 모드(조작 제한), 새로고침 유지
9) 관리자에서 어휘·그림·배경을 고치고 돌아오면 즉시 반영
10) PC(1280)·아이패드(768)·아이폰(390) 레이아웃 · 터치 조작 · 콘솔/네트워크 오류 0

실행:
  python3 tests/e2e_scene.py
  VOCAB_BASE_URL=https://slp-nyong.github.io/vocab/ python3 tests/e2e_scene.py
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import urllib.request
from pathlib import Path

os.environ.setdefault(
    "LD_LIBRARY_PATH",
    "/workspace/.cache/chrome/libs/usr/lib/x86_64-linux-gnu:/workspace/.cache/chrome/libs/lib/x86_64-linux-gnu",
)
if not os.path.isdir("/workspace/.cache/chrome/libs"):
    os.environ.pop("LD_LIBRARY_PATH", None)

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WIP = ROOT / "wip"
DOWNLOADS = Path("/workspace/downloads")
CHROME = os.environ.get("VOCAB_CHROME") or "/workspace/.cache/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
if not Path(CHROME).exists():
    CHROME = None

results = []


def check(name, condition, detail=""):
    results.append((name, bool(condition), detail))
    print(f"{'PASS' if condition else 'FAIL'} · {name}{(' — ' + detail) if detail and not condition else ''}")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


SPEECH_STUB = """
window.__spoken = [];
window.speechSynthesis.cancel = () => {};
window.speechSynthesis.speak = (u) => { window.__spoken.push({ text: u.text, rate: u.rate, lang: u.lang }); };
"""

AUDIO_STUB = """
window.__audioLog = [];
window.__lastAudio = null;
window.__audioEls = new Set();
const __mediaPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function () {
  window.__lastAudio = this;
  window.__audioEls.add(this);
  this.__playing = true;
  window.__audioLog.push({ src: this.getAttribute('src') || '', rate: this.playbackRate, at: Date.now() });
  return Promise.resolve();
};
const __mediaPause = HTMLMediaElement.prototype.pause;
HTMLMediaElement.prototype.pause = function () { this.__playing = false; return __mediaPause.call(this); };
window.print = () => { window.__printed = true; };
"""

MEDIA_STUB = SPEECH_STUB + AUDIO_STUB


def audio_log(page):
    return page.evaluate("window.__audioLog") or []


def speech_log(page):
    return page.evaluate("window.__vocabSpeech") or []


def reset_logs(page):
    page.evaluate("() => { window.__audioLog.length = 0; window.__spoken.length = 0; window.__vocabSpeech.length = 0; }")


def open_scene(page):
    page.click('#nav .tab[data-view="scene"]')
    page.wait_for_selector(".scene-stage")
    page.wait_for_timeout(500)


def obj_count(page):
    return page.locator(".scene-obj").count()


def obj_style(page, index=0):
    return page.evaluate(
        "(i) => { const el = document.querySelectorAll('.scene-obj')[i]; "
        "return el ? { left: parseFloat(el.style.left), top: parseFloat(el.style.top), width: parseFloat(el.style.width), "
        "transform: el.style.transform, z: Number(el.style.zIndex), state: el.dataset.state || '' } : null; }",
        index,
    )


def add_word(page, name):
    page.fill(".scene-search-box input", name)
    page.wait_for_timeout(320)
    before = obj_count(page)
    page.locator(".scene-card").first.click()
    page.wait_for_timeout(450)
    return obj_count(page) > before


def select_first_object(page):
    page.locator(".scene-obj").first.click()
    page.wait_for_timeout(250)


def main():
    live_url = os.environ.get("VOCAB_BASE_URL")
    httpd = None
    if live_url:
        base = live_url.rstrip("/") + "/"
        print(f"대상: 실서버 {base}")
        try:
            urllib.request.urlopen(base + "js/scene.js", timeout=20).read()
        except Exception as exc:  # noqa: BLE001
            print(f"실서버에 js/scene.js 가 없습니다: {exc}")
            sys.exit(2)
    else:
        httpd = Server(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{httpd.server_address[1]}/"
        print(f"대상: 로컬 {base}")

    DOWNLOADS.mkdir(parents=True, exist_ok=True)
    WIP.mkdir(parents=True, exist_ok=True)
    console_errors = []
    bad_responses = []

    # ------------------------------------------------------------------
    # 배포본 캐시 버스터 일관성 (모든 모듈이 같은 버전을 쓴다)
    # ------------------------------------------------------------------
    html = urllib.request.urlopen(base + "index.html", timeout=20).read().decode("utf-8")
    check("index.html 이 js/app.js?v=16 를 불러옴", "js/app.js?v=16" in html, html[html.find("app.js") - 40:html.find("app.js") + 30])
    js_sources = {}
    for name in ["app", "life", "scene", "learn", "db", "seed", "seed-assets", "admin", "backgrounds", "backup", "batch"]:
        js_sources[name] = urllib.request.urlopen(base + f"js/{name}.js", timeout=20).read().decode("utf-8")
    stale = [f"{n}.js" for n, src in js_sources.items() if any(f"?v={v}" in src for v in (12, 13, 14, 15))]
    check("모든 모듈 import 체인에 옛 캐시 버스터(?v=13·14) 없음", not stale, str(stale))
    check("주방 기본 배경 전자레인지 반영으로 SEED_VERSION·ART_VERSION = 8",
          "export const SEED_VERSION = 8" in js_sources["seed"] and "export const ART_VERSION = 8" in js_sources["seed"],
          [ln for ln in js_sources["seed"].splitlines() if "VERSION = " in ln])

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 980}, accept_downloads=True)
        page = ctx.new_page()
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("response", lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("requestfailed", lambda r: bad_responses.append(f"failed {r.url} {r.failure}"))
        page.add_init_script(MEDIA_STUB)

        page.goto(base, wait_until="networkidle")
        page.wait_for_selector(".learn-card")
        page.wait_for_timeout(800)

        # ---------------------------------------------------------------
        # 0. 의자 그림 투명화 — 등받이·시트 사이 흰 사각형
        # ---------------------------------------------------------------
        chair = page.evaluate("""async () => {
          const img = new Image();
          img.src = 'assets/art/front_chair.webp?v=7';
          await img.decode();
          const c = document.createElement('canvas');
          c.width = img.naturalWidth; c.height = img.naturalHeight;
          const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
          const alphaAt = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
          return { gap: alphaAt(300, 230), back: alphaAt(300, 150), seat: alphaAt(300, 300),
                   rail: alphaAt(218, 230), w: img.naturalWidth, h: img.naturalHeight };
        }""")
        check("의자 그림 — 등받이·시트 사이 투명 (α=0), 등받이·시트·기둥은 그대로",
              chair["gap"] == 0 and chair["back"] > 240 and chair["seat"] > 240 and chair["rail"] > 240
              and chair["w"] == 600 and chair["h"] == 600, str(chair))

        # ---------------------------------------------------------------
        # 1. 진입 · 배경 · 팔레트
        # ---------------------------------------------------------------
        open_scene(page)
        check("② 탭에서 장면 캔버스가 열림 (Phase 3 안내 화면 아님)",
              page.locator(".scene-stage").count() == 1 and "Phase 3" not in page.inner_text("#view-scene"),
              page.inner_text("#view-scene")[:120])
        check("배경 선택 칩 2종 (주방 기본·빈)", page.locator(".scene-bg-chip").count() == 2,
              f"n={page.locator('.scene-bg-chip').count()}")
        check("기본 배경 = 주방 (기본 배경)",
              "주방 (기본 배경)" in page.inner_text(".scene-bg-chip.active"),
              page.inner_text(".scene-bg-chip.active"))
        ratio = page.evaluate("() => { const r = document.querySelector('.scene-stage').getBoundingClientRect(); return r.width / r.height; }")
        check("장면 캔버스 3:2 비율", abs(ratio - 1.5) < 0.03, f"{ratio:.3f}")
        check("팔레트에 사물·인물 83개", page.locator(".scene-card").count() == 83, f"n={page.locator('.scene-card').count()}")
        check("치료사 설정 바가 접힌 채로 시작 (장면이 먼저 보임)",
              page.locator(".scene-bar.collapsed").count() == 1)

        page.click('.scene-bg-chip:nth-child(2)')
        page.wait_for_timeout(400)
        bg_src = page.get_attribute(".scene-bg-img", "src") or ""
        check("빈 배경으로 전환 (주방 (빈 배경))",
              "kitchen_empty" in bg_src and "주방 (빈 배경)" in page.inner_text(".scene-bg-chip.active"), bg_src[-40:])
        page.click('.scene-bg-chip:nth-child(1)')
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 2. 팔레트 검색·필터·목표 어휘
        # ---------------------------------------------------------------
        page.fill(".scene-search-box input", "사과")
        page.wait_for_timeout(350)
        check("검색 '사과' = 1개", page.locator(".scene-card").count() == 1)
        page.fill(".scene-search-box input", "")
        page.click('.scene-pos[data-pos="동사"]')
        page.wait_for_timeout(350)
        check("품사 '동사' = 19개", page.locator(".scene-card").count() == 19, f"n={page.locator('.scene-card').count()}")
        cats = page.evaluate("() => [...Array.from(document.querySelectorAll('.scene-cat'))[0].options].map(o => o.value)")
        check("품사 선택 시 의미 범주 연동", "요리" in cats and "과일" not in cats, str(cats))
        page.click('.scene-pos[data-pos=""]')
        page.wait_for_timeout(300)
        page.select_option(".scene-place", "주방")
        page.wait_for_timeout(350)
        kitchen = page.locator(".scene-card").count()
        check("장소 '주방' 필터", 40 <= kitchen <= 83, f"n={kitchen}")
        page.click(".scene-filter-reset")
        page.wait_for_timeout(350)
        check("필터 초기화 → 83개 복귀", page.locator(".scene-card").count() == 83)

        page.fill(".scene-search-box input", "사과")
        page.wait_for_timeout(350)
        page.click(".scene-card-star")
        page.wait_for_timeout(300)
        check("팔레트 ☆ 로 목표 어휘 지정", "목표 1개" in page.inner_text(".scene-goal-count"),
              page.inner_text(".scene-goal-count"))
        page.click(".scene-bar .learn-bar-head")
        page.wait_for_timeout(300)
        page.click(".scene-goal-only")
        page.wait_for_timeout(350)
        check("'⭐ 목표 어휘만' = 사과 1개", page.locator(".scene-card").count() == 1,
              page.inner_text(".scene-palette-count"))
        page.click(".scene-goal-only")
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 3. 사물 추가 — 클릭 즉시 추가 · 원하는 위치 탭 배치 · 음성
        # ---------------------------------------------------------------
        reset_logs(page)
        page.locator(".scene-card").first.click()
        page.wait_for_timeout(500)
        check("팔레트 클릭 즉시 사물 1개 추가", obj_count(page) == 1, f"n={obj_count(page)}")
        played = audio_log(page)
        check("사물 추가 시 이름 음성 재생(사과 자연 음성)",
              bool(played) and played[-1]["src"].endswith("w_voc_seed_73328_31.mp3"), str(played[-1:]))
        check("사물 이름 표시", page.locator(".scene-obj-name").count() == 1)

        sbox = page.locator(".scene-stage").bounding_box()
        page.locator(".scene-stage").click(position={"x": 140, "y": 250})
        page.wait_for_timeout(350)
        st = obj_style(page)
        check("캔버스 원하는 위치 탭 → 그 자리에 배치",
              abs(st["left"] - 140 / sbox["width"] * 100) < 4 and abs(st["top"] - 250 / sbox["height"] * 100) < 4, str(st))

        page.fill(".scene-search-box input", "사과")
        page.wait_for_timeout(300)
        page.locator(".scene-card").first.click()
        page.wait_for_timeout(400)
        check("같은 어휘를 여러 개 독립 배치 (2개)", obj_count(page) == 2)
        a, b = obj_style(page, 0), obj_style(page, 1)
        check("두 사과의 위치가 서로 다름", abs(a["left"] - b["left"]) > 1 or abs(a["top"] - b["top"]) > 1,
              f"{a['left']}/{a['top']} vs {b['left']}/{b['top']}")

        # ---------------------------------------------------------------
        # 4. 드래그 (마우스 · 터치) · 선택 표시
        # ---------------------------------------------------------------
        page.locator(".scene-obj").first.click()
        page.wait_for_timeout(250)
        check("사물 선택 표시 + 조작 핸들", page.locator(".scene-obj.selected").count() == 1
              and page.locator(".scene-obj.selected .scene-handle").count() == 4)

        before = obj_style(page, 0)
        box = page.locator(".scene-obj").first.bounding_box()
        stage_box = page.locator(".scene-stage").bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] / 2 + stage_box["width"] * 0.2,
                        box["y"] + box["height"] / 2 + stage_box["height"] * 0.1, steps=8)
        page.mouse.up()
        page.wait_for_timeout(300)
        after = obj_style(page, 0)
        check("마우스 드래그로 사물 이동", after["left"] - before["left"] > 15 and after["top"] - before["top"] > 5,
              f"{before['left']:.1f}→{after['left']:.1f}, {before['top']:.1f}→{after['top']:.1f}")

        touch_action = page.evaluate("() => getComputedStyle(document.querySelector('.scene-stage')).touchAction")
        check("캔버스 touch-action: none (터치 드래그 가능)", touch_action == "none", touch_action)

        touch_moved = page.evaluate("""() => {
          const stage = document.querySelector('.scene-stage');
          const el = document.querySelector('.scene-obj');
          const uid = el.dataset.uid;
          const before = parseFloat(el.style.left);
          const r = el.getBoundingClientRect();
          const opt = (x, y) => ({ bubbles: true, cancelable: true, pointerId: 21, pointerType: 'touch',
            isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1 });
          el.dispatchEvent(new PointerEvent('pointerdown', opt(r.x + r.width / 2, r.y + r.height / 2)));
          stage.dispatchEvent(new PointerEvent('pointermove', opt(r.x + r.width / 2 - 60, r.y + r.height / 2 + 30)));
          stage.dispatchEvent(new PointerEvent('pointerup', opt(r.x + r.width / 2 - 60, r.y + r.height / 2 + 30)));
          const now = document.querySelector(`.scene-obj[data-uid="${uid}"]`);
          return { before, after: now ? parseFloat(now.style.left) : null };
        }""")
        check("터치 포인터 드래그로 사물 이동", touch_moved["after"] < touch_moved["before"] - 5, str(touch_moved))

        page.locator(".scene-stage").click(position={"x": 620, "y": 40})
        page.wait_for_timeout(300)
        check("빈 곳을 누르면 선택 해제", page.locator(".scene-obj.selected").count() == 0)

        # ---------------------------------------------------------------
        # 4-b. 그림에 맞춘 선택 테두리 · 모서리 드래그 리사이즈 · 바로 삭제(×)
        # ---------------------------------------------------------------
        page.locator(".scene-obj").first.click()
        page.wait_for_timeout(450)
        info = page.evaluate("""() => {
          const o = document.querySelector('.scene-obj.selected');
          if (!o) return null;
          const f = o.querySelector('.scene-obj-frame');
          const a = o.getBoundingClientRect();
          const c = f.getBoundingClientRect();
          const corners = [...o.querySelectorAll('.scene-handle')]
            .map((h) => (h.className.match(/scene-handle-([a-z]{2})/) || [])[1]).sort().join(',');
          const del = o.querySelector('.scene-obj-del');
          const rect = (el) => { const r = el.getBoundingClientRect(); return { x0: r.x, x1: r.x + r.width, y0: r.y, y1: r.y + r.height }; };
          const overlap = del ? [...o.querySelectorAll('.scene-handle')].some((h) => {
            const p = rect(h); const q = rect(del);
            return !(p.x1 < q.x0 || q.x1 < p.x0 || p.y1 < q.y0 || q.y1 < p.y0);
          }) : false;
          return { rw: c.width / a.width, rh: c.height / a.height, box: [a.width, a.height],
                   frame: [c.width, c.height], corners, del: !!del, overlap,
                   delLabel: del ? del.getAttribute('aria-label') : '' };
        }""")
        bbox = page.evaluate("""async () => {
          const img = document.querySelector('.scene-obj.selected img');
          await img.decode().catch(() => {});
          const S = 256;
          const c = document.createElement('canvas'); c.width = S; c.height = S;
          const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, S, S);
          const d = ctx.getImageData(0, 0, S, S).data;
          let minX = S; let minY = S; let maxX = -1; let maxY = -1;
          for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) {
            if (d[(y * S + x) * 4 + 3] > 10) {
              if (x < minX) minX = x; if (x > maxX) maxX = x;
              if (y < minY) minY = y; if (y > maxY) maxY = y;
            }
          }
          return { w: (maxX - minX + 1) / S, h: (maxY - minY + 1) / S };
        }""")
        check("선택 점선·집기 영역이 그림 잉크 영역에 딱 맞음 (투명 여백 제외)",
              info and 0.3 <= info["rw"] <= 0.95
              and abs(info["rw"] - bbox["w"]) < 0.03 and abs(info["rh"] - bbox["h"]) < 0.03,
              f"frame {info['rw']:.3f}×{info['rh']:.3f} vs bbox {bbox['w']:.3f}×{bbox['h']:.3f}")
        check("모서리 리사이즈 핸들 4개 (nw·ne·sw·se)", info["corners"] == "ne,nw,se,sw", info["corners"])
        check("그림 위 × 삭제 버튼 — 핸들과 겹치지 않음", info["del"] and not info["overlap"], str(info))

        before_w = obj_style(page, 0)["width"]
        hb = page.locator(".scene-obj.selected .scene-handle-se").bounding_box()
        page.mouse.move(hb["x"] + hb["width"] / 2, hb["y"] + hb["height"] / 2)
        page.mouse.down()
        page.mouse.move(hb["x"] + hb["width"] / 2 + 55, hb["y"] + hb["height"] / 2 + 40, steps=10)
        page.mouse.up()
        page.wait_for_timeout(400)
        after_w = obj_style(page, 0)["width"]
        check("모서리 핸들 드래그로 크기 연속 조절", after_w > before_w * 1.12, f"{before_w:.1f}%→{after_w:.1f}%")
        check("크기 조절 중 조작 바 수치도 갱신", f"크기 {round(after_w)}%" in page.inner_text(".scene-obj-label"),
              page.inner_text(".scene-obj-label"))
        page.click(".scene-undo")
        page.wait_for_timeout(400)
        undo_w = obj_style(page, 0)["width"]
        check("리사이즈를 실행 취소하면 크기 복구", abs(undo_w - before_w) < 0.3, f"{after_w:.1f}→{undo_w:.1f}%")

        page.locator(".scene-obj.selected").click()
        page.wait_for_timeout(300)
        touch_resize = page.evaluate("""() => {
          const stage = document.querySelector('.scene-stage');
          const o = document.querySelector('.scene-obj.selected');
          const h = o.querySelector('.scene-handle-se');
          const uid = o.dataset.uid;
          const before = parseFloat(o.style.width);
          const r = h.getBoundingClientRect();
          const opt = (x, y) => ({ bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch',
            isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1 });
          h.dispatchEvent(new PointerEvent('pointerdown', opt(r.x + r.width / 2, r.y + r.height / 2)));
          stage.dispatchEvent(new PointerEvent('pointermove', opt(r.x + r.width / 2 + 42, r.y + r.height / 2 + 32)));
          stage.dispatchEvent(new PointerEvent('pointerup', opt(r.x + r.width / 2 + 42, r.y + r.height / 2 + 32)));
          const now = document.querySelector(`.scene-obj[data-uid="${uid}"]`);
          return { before, after: now ? parseFloat(now.style.width) : null };
        }""")
        check("터치 포인터로도 모서리 리사이즈",
              touch_resize["after"] and touch_resize["after"] > touch_resize["before"] * 1.05, str(touch_resize))
        page.click(".scene-undo")
        page.wait_for_timeout(350)

        n_before = obj_count(page)
        page.locator(".scene-obj.selected .scene-obj-del").click()
        page.wait_for_timeout(400)
        check("그림 위 × 로 바로 삭제", obj_count(page) == n_before - 1, f"{n_before}→{obj_count(page)}")
        check("× 삭제 안내 문구", "지웠어요" in page.inner_text("#toast"), page.inner_text("#toast")[:60])
        page.click(".scene-undo")
        page.wait_for_timeout(400)
        check("× 삭제도 실행 취소로 되돌림", obj_count(page) == n_before, f"n={obj_count(page)}")

        # ---------------------------------------------------------------
        # 5. 사물 조작 — 크기·반전·회전·순서·복제·잠금·삭제
        # ---------------------------------------------------------------
        page.locator(".scene-obj").first.click()
        page.wait_for_timeout(250)
        w0 = obj_style(page, 0)["width"]
        page.click(".scene-act-size-up")
        page.wait_for_timeout(250)
        w1 = obj_style(page, 0)["width"]
        page.click(".scene-act-size-down")
        page.wait_for_timeout(250)
        w2 = obj_style(page, 0)["width"]
        check("크기 키우기·줄이기", w1 > w0 and abs(w2 - w0) < 0.6, f"{w0}→{w1}→{w2}")

        page.click(".scene-act-flip")
        page.wait_for_timeout(250)
        flip = page.evaluate("() => document.querySelector('.scene-obj.selected img').style.transform")
        check("좌우 반전", "scaleX(-1)" in flip, flip)

        page.click(".scene-act-rot-right")
        page.wait_for_timeout(250)
        rot = obj_style(page, 0)["transform"]
        check("회전 (오른쪽 15°)", "rotate(15deg)" in rot, rot)

        page.click(".scene-act-front")
        page.wait_for_timeout(300)
        top_z = page.evaluate("() => { const els=[...document.querySelectorAll('.scene-obj')]; return els[els.length-1].classList.contains('selected'); }")
        check("맨 앞으로 (선택 사물이 마지막 순서)", top_z)
        page.click(".scene-act-back")
        page.wait_for_timeout(300)
        back_z = page.evaluate("() => document.querySelectorAll('.scene-obj')[0].classList.contains('selected')")
        check("맨 뒤로 (선택 사물이 첫 순서)", back_z)
        page.click(".scene-act-forward")
        page.wait_for_timeout(250)

        count_before = obj_count(page)
        page.click(".scene-act-duplicate")
        page.wait_for_timeout(350)
        check("복제 → 사물 1개 증가", obj_count(page) == count_before + 1, f"{count_before}→{obj_count(page)}")

        page.click(".scene-act-lock")
        page.wait_for_timeout(300)
        locked_before = obj_style(page, 0)["left"]
        lbox = page.locator(".scene-obj.selected").bounding_box()
        page.mouse.move(lbox["x"] + lbox["width"] / 2, lbox["y"] + lbox["height"] / 2)
        page.mouse.down()
        page.mouse.move(lbox["x"] + lbox["width"] / 2 + 90, lbox["y"] + lbox["height"] / 2, steps=5)
        page.mouse.up()
        page.wait_for_timeout(250)
        check("잠금 — 잠긴 사물은 드래그해도 움직이지 않음",
              abs(obj_style(page, 0)["left"] - locked_before) < 0.3,
              f"{locked_before} → {obj_style(page, 0)['left']}")
        check("잠금 표시(🔒)", page.locator(".scene-obj.locked .scene-obj-lock").count() >= 1)
        check("잠긴 사물 — 리사이즈 핸들·× 숨김",
              page.locator(".scene-obj.selected.locked .scene-handle").count() == 0
              and page.locator(".scene-obj.selected.locked .scene-obj-del").count() == 0)
        page.click(".scene-act-lock")
        page.wait_for_timeout(250)

        count_before = obj_count(page)
        page.click(".scene-act-delete")
        page.wait_for_timeout(300)
        check("삭제 → 사물 1개 감소", obj_count(page) == count_before - 1, f"{count_before}→{obj_count(page)}")

        # 상태별 그림 전환
        page.fill(".scene-search-box input", "냉장고")
        page.wait_for_timeout(320)
        page.locator(".scene-card").first.click()
        page.wait_for_timeout(500)
        chips = page.locator(".scene-obj-bar .scene-state").all_inner_texts()
        check("상태 그림 칩 = 기본·열린 냉장고·닫힌 냉장고",
              " ".join(chips).replace(" ", "") == "기본열린냉장고닫힌냉장고", " | ".join(chips))
        src_before = page.evaluate("() => document.querySelector('.scene-obj.selected img').getAttribute('src')")
        page.click('.scene-obj-bar .scene-state[data-state="열린"]')
        page.wait_for_timeout(400)
        st_after = page.evaluate("""() => { const el = document.querySelector('.scene-obj.selected');
          return { state: el.dataset.state, src: el.querySelector('img').getAttribute('src').slice(0, 30) }; }""")
        check("'열린 냉장고' 상태로 전환", st_after["state"] == "열린" and st_after["src"] != src_before[:30], str(st_after))

        # ---------------------------------------------------------------
        # 6. 실행 취소 · 다시 실행 · 전체 초기화
        # ---------------------------------------------------------------
        n_before = obj_count(page)
        page.click(".scene-act-duplicate")
        page.wait_for_timeout(300)
        check("복제로 사물 수 증가 (실행 취소 준비)", obj_count(page) == n_before + 1, f"{n_before}→{obj_count(page)}")
        page.click(".scene-undo")
        page.wait_for_timeout(300)
        check("실행 취소로 이전 상태 복귀", obj_count(page) == n_before, f"n={obj_count(page)}")
        page.click(".scene-redo")
        page.wait_for_timeout(300)
        check("다시 실행", obj_count(page) == n_before + 1, f"n={obj_count(page)}")
        page.click(".scene-act-delete")
        page.wait_for_timeout(250)

        saved_n = obj_count(page)
        page.click(".scene-clear")
        page.wait_for_selector(".modal .btn.danger")
        page.click(".modal .btn.danger")
        page.wait_for_timeout(500)
        check("전체 초기화 (확인 후) → 사물 0개", obj_count(page) == 0)
        page.click(".scene-undo")
        page.wait_for_timeout(400)
        check("초기화도 실행 취소로 복구", obj_count(page) == saved_n, f"n={obj_count(page)}")

        # ---------------------------------------------------------------
        # 7. 장면 저장 · 불러오기 · 삭제 + 새로고침 유지 + JSON 백업
        # ---------------------------------------------------------------
        page.click(".scene-save")
        page.wait_for_selector(".scene-save-modal")
        page.fill(".scene-save-name", "E2E 주방 장면")
        page.click(".scene-do-save")
        page.wait_for_timeout(900)
        check("장면 저장 → 목록에 표시", page.locator(".scene-saved-item").count() == 1
              and "E2E 주방 장면" in page.inner_text(".scene-saved-item"))
        preview_ok = page.evaluate("""() => { const img = document.querySelector('.scene-saved-thumb img');
          return img && img.src.startsWith('data:image/png') && img.src.length > 5000; }""")
        check("저장 목록 미리보기 그림 생성", preview_ok)
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)

        page.click(".scene-clear")
        page.wait_for_selector(".modal .btn.danger")
        page.click(".modal .btn.danger")
        page.wait_for_timeout(400)
        page.click(".scene-load")
        page.wait_for_selector(".scene-saved-item")
        page.locator(".scene-load-one").first.click()
        page.wait_for_timeout(700)
        check("저장한 장면 불러오기 → 사물 복구", obj_count(page) == saved_n, f"n={obj_count(page)}")

        page.reload(wait_until="networkidle")
        page.wait_for_selector(".learn-card")
        open_scene(page)
        page.click(".scene-load")
        page.wait_for_selector(".scene-saved-item")
        check("새로고침 후에도 저장 장면 유지", page.locator(".scene-saved-item").count() == 1)
        page.locator(".scene-load-one").first.click()
        page.wait_for_timeout(800)
        check("새로고침 뒤 저장 장면을 다시 불러옴", obj_count(page) == saved_n, f"n={obj_count(page)}")

        # 백업 JSON에 장면·설정 포함
        page.click('#nav .tab[data-view="admin"]')
        page.wait_for_selector(".word-card")
        page.click('#adminTabs .admin-tab[data-panel=backup]')
        page.wait_for_selector("text=JSON 백업 파일 내려받기")
        with page.expect_download() as dl_info:
            page.click("text=⬇ JSON 백업 파일 내려받기")
        backup_path = WIP / "scene_backup.json"
        dl_info.value.save_as(str(backup_path))
        payload = json.loads(backup_path.read_text())
        check("JSON 백업에 저장 장면(scenes) 포함",
              isinstance(payload.get("scenes"), list) and len(payload["scenes"]) >= 1
              and payload["scenes"][0]["objects"], f"scenes={len(payload.get('scenes') or [])}")
        check("JSON 백업에 장면 설정(sceneSettings) 포함",
              isinstance(payload.get("sceneSettings"), dict) and "showName" in payload["sceneSettings"],
              str(payload.get("sceneSettings"))[:80])

        open_scene(page)

        # ---------------------------------------------------------------
        # 8. PNG 이미지 저장
        # ---------------------------------------------------------------
        with page.expect_download() as png_info:
            page.click(".scene-png")
        png_path = WIP / "scene_export.png"
        png_info.value.save_as(str(png_path))
        try:
            from PIL import Image
            im = Image.open(png_path)
            size = im.size
            colors = len(im.convert("RGB").getcolors(maxcolors=200000) or [])
        except Exception as exc:  # noqa: BLE001
            size, colors = (0, 0), 0
            print("PNG 확인 실패", exc)
        check("PNG 저장 = 1536×1024 파일", size == (1536, 1024), str(size))
        check("PNG 파일에 실제 장면이 그려짐 (색 1000가지 이상)", colors > 1000, f"colors={colors}")

        # ---------------------------------------------------------------
        # 9. A4 활동지 4종 + 인쇄
        # ---------------------------------------------------------------
        page.click(".scene-sheet-open")
        page.wait_for_selector(".scene-sheet-preview .scene-sheet")
        page.wait_for_timeout(500)
        check("활동지 유형 4종 버튼", page.locator(".scene-sheet-type").count() == 4)
        check("① 완성된 장면 = A4 가로 시트", page.locator(".scene-sheet.sheet-landscape").count() == 1)
        scene_img_ok = page.evaluate("() => { const i = document.querySelector('.scene-sheet-scene'); return i && i.src.length > 5000; }")
        check("활동지에 완성 장면 그림 포함", scene_img_ok)

        page.fill(".scene-sheet-title-input", "E2E 활동지")
        page.wait_for_timeout(300)
        check("제목 수정 반영", page.inner_text(".scene-sheet-title") == "E2E 활동지",
              page.inner_text(".scene-sheet-title"))
        page.click(".scene-sheet-name-toggle")
        page.wait_for_timeout(250)
        check("이름 칸 OFF", page.locator(".scene-sheet .sheet-name").count() == 0)
        page.click(".scene-sheet-name-toggle")
        page.click(".scene-sheet-date-toggle")
        page.wait_for_timeout(250)
        check("날짜 칸 OFF", page.locator(".scene-sheet .sheet-date").count() == 0)
        page.click(".scene-sheet-date-toggle")
        page.wait_for_timeout(200)

        page.click('.scene-sheet-type[data-type="2"]')
        page.wait_for_timeout(500)
        words_n = page.locator(".scene-sheet-word").count()
        check("② 장면 + 목표 어휘 (A4 세로)", page.locator(".scene-sheet.sheet-portrait").count() == 1 and words_n >= 1,
              f"words={words_n}")
        page.locator(".scene-sheet-goals input").first.uncheck()
        page.wait_for_timeout(300)
        check("목표 어휘 선택 해제 → 실리는 어휘 감소", page.locator(".scene-sheet-word").count() == max(0, words_n - 1),
              f"{words_n}→{page.locator('.scene-sheet-word').count()}")
        page.locator(".scene-sheet-goals input").first.check()
        page.wait_for_timeout(200)

        page.click('.scene-sheet-type[data-type="3"]')
        page.wait_for_timeout(500)
        q_n = page.locator(".scene-sheet-q").count()
        check("③ 장면 + 표현 질문 (답하기 줄 포함)",
              q_n >= 3 and page.locator(".scene-sheet-q .sheet-q-lines span").count() == q_n * 2, f"q={q_n}")
        page.fill(".scene-sheet-questions-input", "사과는 어디에 있나요?\n냉장고 문은 열려 있나요?")
        page.wait_for_timeout(350)
        check("질문 직접 수정 반영",
              page.locator(".scene-sheet-q").count() == 2 and "냉장고 문은" in page.inner_text(".scene-sheet-questions"),
              page.inner_text(".scene-sheet-questions"))

        page.click('.scene-sheet-type[data-type="4"]')
        page.wait_for_timeout(500)
        cut_n = page.locator(".scene-cut-item").count()
        check("④ 배경 + 오려 붙이기 그림", cut_n >= 1 and page.locator(".scene-sheet-cut .scene-cut-item img").count() == cut_n,
              f"cut={cut_n}")
        page.click('.scene-cut-size[data-size="대"]')
        page.wait_for_timeout(350)
        check("오려 붙일 그림 크기 '대' 반영", page.locator(".scene-sheet-cut.cut-2").count() == 1)

        page.evaluate("window.__printed = false")
        page.click(".scene-do-print")
        page.wait_for_timeout(600)
        check("인쇄하기 → 인쇄 실행(window.print) + 인쇄 전용 시트 생성",
              page.evaluate("window.__printed") is True and page.locator(".scene-print-root .scene-sheet").count() == 1)
        check("@page A4 세로 (4유형)", "portrait" in page.evaluate("() => document.querySelector('#scene-print-page')?.textContent || ''"),
              page.evaluate("() => document.querySelector('#scene-print-page')?.textContent || ''"))
        page.emulate_media(media="print")
        page.wait_for_timeout(400)
        print_box = page.evaluate("""() => {
          const sheet = document.querySelector('.scene-print-root .scene-sheet');
          const r = sheet.getBoundingClientRect();
          const appbar = getComputedStyle(document.querySelector('.appbar'));
          const modal = document.querySelector('.modal-overlay');
          return {
            w: Math.round(r.width), h: Math.round(r.height),
            sheetShown: getComputedStyle(document.querySelector('.scene-print-root')).display,
            appbarShown: appbar.display,
            modalShown: modal ? Math.round(modal.getBoundingClientRect().width) : 0,
          };
        }""")
        check("인쇄 화면 — 활동지만 남고 앱바·모달은 숨김",
              print_box["sheetShown"] == "block" and print_box["appbarShown"] == "none" and print_box["modalShown"] == 0,
              str(print_box))
        check("인쇄 시트가 인쇄 영역 폭을 채움", print_box["w"] > 700 and print_box["h"] > 600, str(print_box))
        page.screenshot(path=str(WIP / "scene_print_media.png"), full_page=True)

        pdf_path = WIP / "scene_sheet_print.pdf"
        page.pdf(path=str(pdf_path), format="A4", print_background=True)
        try:
            import pymupdf
            doc = pymupdf.open(pdf_path)
            pages = doc.page_count
            box = doc[0].rect
            pdf_text = doc[0].get_text() if pages else ""
            pdf_images = len(doc[0].get_images()) if pages else 0
        except Exception as exc:  # noqa: BLE001
            pages, box, pdf_text, pdf_images = 0, None, "", 0
            print("PDF 확인 실패", exc)
        check("인쇄 PDF = A4 한 장", pages == 1 and box and abs(box.width - 595) < 3 and abs(box.height - 842) < 3,
              f"pages={pages} box={box}")
        check("인쇄 PDF 에 활동지 내용만 (앱 화면 아님)",
              "E2E 활동지" in pdf_text and "사물 · 인물" not in pdf_text and "오려 붙일 그림" in pdf_text,
              pdf_text[:80].replace("\n", " | "))
        check("인쇄 PDF 에 장면·사물 그림 포함", pdf_images >= 3, f"images={pdf_images}")
        page.emulate_media(media="screen")
        page.evaluate("() => window.dispatchEvent(new Event('afterprint'))")
        page.wait_for_timeout(300)
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)

        # ---------------------------------------------------------------
        # 10. 치료사 설정 — 어휘명 · 음성 · 기본 크기 · 아동 모드
        # ---------------------------------------------------------------
        if page.locator(".scene-bar").evaluate("b => b.classList.contains('collapsed')"):
            page.click(".scene-bar .learn-bar-head")
            page.wait_for_timeout(300)

        # 무대 위 '글자 숨기기' 버튼 — 설정 바를 접어 두어도 늘 보이고, 설정과 양방향 동기화
        page.fill(".scene-search-box input", "사과")
        page.wait_for_timeout(320)
        page.locator(".scene-card").first.click()
        page.wait_for_timeout(450)
        page.click(".scene-bar .learn-bar-head")          # 치료사 설정 바를 접는다
        page.wait_for_timeout(300)
        quick = page.locator(".scene-stage-bar .scene-name-quick")
        check("설정 바를 접어도 무대 위 글자 숨김 버튼이 보임",
              page.locator(".scene-bar.collapsed").count() == 1 and quick.is_visible()
              and page.locator(".scene-obj-name").count() > 0,
              f"names={page.locator('.scene-obj-name').count()}")
        check("글자 숨김 버튼은 무대 바로 위, 설정 바 밖에 있음",
              page.locator(".scene-bar .scene-name-quick").count() == 0
              and page.locator(".scene-stage-wrap .scene-name-quick").count() == 0
              and page.locator(".scene-left > .scene-stage-bar .scene-name-quick").count() == 1)
        check("버튼 문구·상태가 현재(글자 보임)를 보여 줌",
              "글자 숨기기" in quick.inner_text() and quick.get_attribute("aria-pressed") == "true"
              and "보여요" in page.inner_text(".scene-name-state"),
              f"{quick.inner_text()} / {page.inner_text('.scene-name-state')}")

        quick.click()
        page.wait_for_timeout(300)
        check("무대 위 버튼 클릭 → 사물 하단 글자·팔레트 이름 즉시 사라짐",
              page.locator(".scene-obj-name").count() == 0 and page.locator(".scene-card-name").count() == 0)
        check("버튼 문구·상태가 숨김으로 바뀜",
              "글자 보이기" in quick.inner_text() and quick.get_attribute("aria-pressed") == "false"
              and "숨겼어요" in page.inner_text(".scene-name-state"),
              f"{quick.inner_text()} / {page.inner_text('.scene-name-state')}")

        page.click(".scene-bar .learn-bar-head")          # 설정 바를 펼친다 (동기화 확인)
        page.wait_for_timeout(300)
        check("설정 바의 어휘명 토글도 함께 OFF 로 동기화",
              page.evaluate("() => document.querySelector('.scene-toggle-name').getAttribute('aria-pressed')") == "false")
        page.click(".scene-toggle-name")
        page.wait_for_timeout(300)
        check("설정 바에서 다시 켜면 무대 위 버튼도 '글자 숨기기'로 동기화",
              quick.get_attribute("aria-pressed") == "true" and "글자 숨기기" in quick.inner_text()
              and page.locator(".scene-obj-name").count() > 0,
              f"{quick.inner_text()}")
        quick.click()
        page.wait_for_timeout(300)
        check("무대 위 버튼으로 다시 숨기면 글자가 재차 사라짐", page.locator(".scene-obj-name").count() == 0)
        quick.click()
        page.wait_for_timeout(300)
        check("한 번 더 누르면 글자가 바로 다시 나타남",
              page.locator(".scene-obj-name").count() > 0 and "글자 숨기기" in quick.inner_text())
        page.fill(".scene-search-box input", "")
        page.wait_for_timeout(300)

        page.click(".scene-toggle-name")
        page.wait_for_timeout(350)
        check("어휘명 OFF — 사물 이름·팔레트 이름 숨김",
              page.locator(".scene-obj-name").count() == 0 and page.locator(".scene-card-name").count() == 0)
        page.click(".scene-toggle-name")
        page.wait_for_timeout(300)

        reset_logs(page)
        page.click(".scene-toggle-tts")
        page.wait_for_timeout(200)
        page.fill(".scene-search-box input", "접시")
        page.wait_for_timeout(320)
        page.locator(".scene-card").first.click()
        page.wait_for_timeout(400)
        check("음성 OFF — 사물을 놓아도 재생 없음", audio_log(page) == [] and speech_log(page) == [], str(speech_log(page)[-1:]))
        page.click(".scene-toggle-tts")
        page.wait_for_timeout(200)
        page.select_option(".scene-rate", "0.75")
        page.wait_for_timeout(200)
        reset_logs(page)
        page.fill(".scene-search-box input", "우유")
        page.wait_for_timeout(320)
        page.locator(".scene-card").first.click()
        page.wait_for_timeout(400)
        rate = page.evaluate("window.__audioLog.length && window.__audioLog[window.__audioLog.length-1].rate")
        check("음성 속도 0.75x 반영", rate is not None and abs(rate - 0.75) < 0.01, str(rate))
        page.select_option(".scene-rate", "1")
        page.wait_for_timeout(200)

        page.click('.scene-size[data-size="대"]')
        page.wait_for_timeout(250)
        page.fill(".scene-search-box input", "포크")
        page.wait_for_timeout(320)
        page.locator(".scene-card").first.click()
        page.wait_for_timeout(400)
        big = obj_style(page, obj_count(page) - 1)["width"]
        check("사물 기본 크기 '대' = 26%", abs(big - 26) < 0.8, f"{big}%")
        page.click('.scene-size[data-size="중"]')
        page.wait_for_timeout(200)

        page.click(".scene-child-toggle")
        page.wait_for_timeout(350)
        sel_w = obj_style(page, obj_count(page) - 1)["width"]
        disabled = page.evaluate("() => ({ up: document.querySelector('.scene-act-size-up').disabled, del: document.querySelector('.scene-act-delete').disabled, rot: document.querySelector('.scene-act-rot-right').disabled })")
        check("아동 모드 ON — 크기·회전·삭제 제한", disabled["up"] and disabled["del"] and disabled["rot"], str(disabled))
        check("아동 모드 — 선택해도 리사이즈 핸들·× 안 나오게",
              page.locator(".scene-obj.selected").count() == 1
              and page.locator(".scene-obj.selected .scene-handle").count() == 0
              and page.locator(".scene-obj.selected .scene-obj-del").count() == 0)
        pos_before = obj_style(page, obj_count(page) - 1)["left"]
        page.locator(".scene-obj.selected").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        tbox = page.locator(".scene-obj.selected").bounding_box()
        page.mouse.move(tbox["x"] + tbox["width"] / 2, tbox["y"] + tbox["height"] / 2)
        page.mouse.down()
        page.mouse.move(tbox["x"] + tbox["width"] / 2 - 80, tbox["y"] + tbox["height"] / 2, steps=5)
        page.mouse.up()
        page.wait_for_timeout(300)
        check("아동 모드에서도 이동은 가능", abs(obj_style(page, obj_count(page) - 1)["left"] - pos_before) > 5,
              f"{pos_before}→{obj_style(page, obj_count(page) - 1)['left']}")
        page.locator(".scene-allow-item").filter(has_text="크기").locator("input").check()
        page.wait_for_timeout(350)
        check("허용 항목(크기)을 켜면 그 조작만 열림",
              not page.evaluate("() => document.querySelector('.scene-act-size-up').disabled")
              and page.evaluate("() => document.querySelector('.scene-act-delete').disabled"))
        check("허용 항목(크기)만 켜면 핸들은 나오고 × 는 숨김",
              page.locator(".scene-obj.selected .scene-handle").count() == 4
              and page.locator(".scene-obj.selected .scene-obj-del").count() == 0)
        page.click(".scene-child-toggle")
        page.wait_for_timeout(300)

        # 설정 유지 (새로고침)
        page.click(".scene-toggle-name")
        page.click('.scene-size[data-size="대"]')
        page.wait_for_timeout(500)
        page.reload(wait_until="networkidle")
        page.wait_for_selector(".learn-card")
        open_scene(page)
        check("새로고침 후 장면 설정 유지(어휘명 OFF·기본 크기 대)",
              page.locator(".scene-card-name").count() == 0
              and page.evaluate("() => document.querySelector('.scene-size[data-size=\"대\"]').getAttribute('aria-pressed')") == "true")
        check("새로고침 후 무대 위 글자 버튼도 OFF 상태로 복원",
              page.evaluate("() => document.querySelector('.scene-name-quick').getAttribute('aria-pressed')") == "false"
              and "글자 보이기" in page.inner_text(".scene-name-quick"),
              page.inner_text(".scene-name-quick"))
        if page.locator(".scene-bar").evaluate("b => b.classList.contains('collapsed')"):
            page.click(".scene-bar .learn-bar-head")
            page.wait_for_timeout(250)
        page.click(".scene-toggle-name")
        page.click('.scene-size[data-size="중"]')
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 11. 관리자에서 어휘 추가 → 장면 팔레트 즉시 반영
        # ---------------------------------------------------------------
        page.click('#nav .tab[data-view="admin"]')
        page.wait_for_selector(".word-card")
        page.click(".toolbar .btn.primary")
        page.wait_for_selector(".modal")
        page.fill(".modal input[maxlength='24']", "장면테스트")
        page.click(".modal .modal-foot .btn.primary")
        page.wait_for_timeout(900)
        open_scene(page)
        page.fill(".scene-search-box input", "장면테스트")
        page.wait_for_timeout(400)
        check("관리자에서 등록한 어휘가 장면 팔레트에 즉시 표시", page.locator(".scene-card").count() == 1,
              f"n={page.locator('.scene-card').count()}")
        page.fill(".scene-search-box input", "")
        page.wait_for_timeout(300)

        # 다른 탭으로 나가면 재생 중인 음성 정지
        reset_logs(page)
        page.fill(".scene-search-box input", "사과")
        page.wait_for_timeout(320)
        page.locator(".scene-card").first.click()
        page.wait_for_timeout(300)
        page.click('#nav .tab[data-view="learn"]')
        page.wait_for_timeout(400)
        check("다른 탭으로 이동하면 장면 음성 정지",
              page.evaluate("() => !!window.__lastAudio && window.__lastAudio.__playing === false"))
        open_scene(page)

        # 정리 — 테스트 어휘 삭제
        page.click('#nav .tab[data-view="admin"]')
        page.wait_for_selector(".word-card")
        page.fill(".toolbar input[type=search]", "장면테스트")
        page.wait_for_timeout(400)
        page.locator(".word-card").first.click()
        page.wait_for_selector(".modal")
        page.click(".modal .modal-foot .btn.soft-danger")
        page.wait_for_selector(".modal .btn.danger")
        page.click(".modal .btn.danger")
        page.wait_for_timeout(800)
        page.fill(".toolbar input[type=search]", "")
        page.wait_for_timeout(300)

        significant = [e for e in console_errors if "favicon" not in e]
        check("PC 콘솔·페이지 오류 0건", not significant, " | ".join(significant[:4]))
        check("PC 네트워크 오류 0건", not bad_responses, " | ".join(bad_responses[:4]))

        # ---------------------------------------------------------------
        # 12. 실사용 화면 — PC(빈 배경 + 사물·인물 여러 개 + 활동지 미리보기)
        # ---------------------------------------------------------------
        open_scene(page)
        page.set_viewport_size({"width": 1280, "height": 1200})
        page.click('.scene-bg-chip:nth-child(2)')
        page.wait_for_timeout(400)
        page.click(".scene-clear")
        page.wait_for_selector(".modal .btn.danger")
        page.click(".modal .btn.danger")
        page.wait_for_timeout(400)
        def place(name, x, y, size_clicks=0):
            page.fill(".scene-search-box input", name)
            page.wait_for_timeout(300)
            page.locator(".scene-card").first.click()
            page.wait_for_timeout(450)
            for _ in range(abs(size_clicks)):
                page.click(".scene-act-size-up" if size_clicks > 0 else ".scene-act-size-down")
                page.wait_for_timeout(160)
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(250)
            sb = page.locator(".scene-stage").bounding_box()
            ob = page.locator(".scene-obj.selected").bounding_box()
            page.mouse.move(ob["x"] + ob["width"] / 2, ob["y"] + ob["height"] / 2)
            page.mouse.down()
            page.mouse.move(sb["x"] + sb["width"] * x, sb["y"] + sb["height"] * y, steps=10)
            page.mouse.up()
            page.wait_for_timeout(260)

        place("냉장고", 0.13, 0.66, 3)
        page.click('.scene-obj-bar .scene-state[data-state="열린"]')
        page.wait_for_timeout(700)
        place("식탁", 0.47, 0.8, 2)
        place("의자", 0.23, 0.83, 1)
        place("의자", 0.72, 0.83, 1)
        place("사과", 0.43, 0.71, 0)
        place("우유", 0.55, 0.7, 0)
        place("엄마", 0.87, 0.62, 1)
        place("여자아이", 0.64, 0.74, 1)
        page.locator(".scene-stage").click(position={"x": 40, "y": 40})
        page.wait_for_timeout(300)
        check("PC 시연 장면 — 빈 배경에 사물·인물 8개 배치", obj_count(page) == 8, f"n={obj_count(page)}")
        page.fill(".scene-search-box input", "")
        page.wait_for_timeout(350)
        if not page.locator(".scene-bar").evaluate("b => b.classList.contains('collapsed')"):
            page.click(".scene-bar .learn-bar-head")
            page.wait_for_timeout(300)
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(600)
        page.screenshot(path=str(DOWNLOADS / "vocab_scene_pc.png"), full_page=True)

        page.click(".scene-sheet-open")
        page.wait_for_selector(".scene-sheet-preview .scene-sheet")
        page.wait_for_timeout(900)
        page.screenshot(path=str(DOWNLOADS / "vocab_scene_pc_sheet.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)

        # ---------------------------------------------------------------
        # 13. 반응형 — 아이패드 · 아이폰
        # ---------------------------------------------------------------
        for label, w, h in [("pad", 768, 1024), ("phone", 390, 844)]:
            view = browser.new_context(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True)
            vp = view.new_page()
            vp.on("pageerror", lambda e, lbl=label: console_errors.append(f"pageerror({lbl}): {e}"))
            vp.on("console", lambda m, lbl=label: console_errors.append(f"console.{m.type}({lbl}): {m.text}") if m.type == "error" else None)
            vp.add_init_script(MEDIA_STUB)
            vp.goto(base, wait_until="networkidle")
            vp.wait_for_selector(".learn-card")
            vp.wait_for_timeout(600)
            vp.click('#nav .tab[data-view="scene"]')
            vp.wait_for_selector(".scene-stage")
            vp.wait_for_timeout(500)
            vp.click('.scene-bg-chip:nth-child(2)')
            vp.wait_for_timeout(400)
            overflow = vp.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check(f"{'아이패드 768px' if label == 'pad' else '아이폰 390px'} 가로 넘침 없음", overflow <= 1, f"overflow={overflow}")
            vp_ratio = vp.evaluate("() => { const r = document.querySelector('.scene-stage').getBoundingClientRect(); return r.width / r.height; }")
            check(f"{label} 캔버스 3:2 유지", abs(vp_ratio - 1.5) < 0.03, f"{vp_ratio:.3f}")
            stage_w = vp.evaluate("() => document.querySelector('.scene-stage').getBoundingClientRect().width")
            check(f"{label} 캔버스가 화면 폭을 채움 (좁아지지 않음)",
                  stage_w >= (w - 60) * 0.85, f"stage={stage_w:.0f}px / viewport={w}")

            targets = (["냉장고", "식탁", "사과", "엄마"] if label == "pad" else ["사과", "우유", "엄마"])
            spots = ([(0.18, 0.6), (0.5, 0.78), (0.45, 0.6), (0.8, 0.6)] if label == "pad"
                     else [(0.3, 0.62), (0.55, 0.58), (0.76, 0.62)])
            for name, (px, py) in zip(targets, spots):
                vp.fill(".scene-search-box input", name)
                vp.wait_for_timeout(320)
                vp.locator(".scene-card").first.click()
                vp.wait_for_timeout(420)
                vp.evaluate("window.scrollTo(0, 0)")
                vp.wait_for_timeout(200)
                box = vp.locator(".scene-stage").bounding_box()
                vp.touchscreen.tap(box["x"] + box["width"] * px, box["y"] + box["height"] * py)
                vp.wait_for_timeout(300)
            check(f"{label} 터치로 사물 배치", vp.locator(".scene-obj").count() >= 3,
                  f"n={vp.locator('.scene-obj').count()}")

            vp.locator(".scene-name-quick").tap()
            vp.wait_for_timeout(300)
            hidden_names = vp.locator(".scene-obj-name").count()
            vp.locator(".scene-name-quick").tap()
            vp.wait_for_timeout(300)
            check(f"{label} 무대 위 글자 버튼 터치로 숨김·다시 보임",
                  hidden_names == 0 and vp.locator(".scene-obj-name").count() >= 3,
                  f"hidden={hidden_names} back={vp.locator('.scene-obj-name').count()}")

            # 터치 포인터로 드래그
            moved = vp.evaluate("""() => {
              const stage = document.querySelector('.scene-stage');
              const el = document.querySelector('.scene-obj');
              const uid = el.dataset.uid;
              const before = parseFloat(el.style.left);
              const r = el.getBoundingClientRect();
              const opt = (x, y) => ({ bubbles: true, cancelable: true, pointerId: 33, pointerType: 'touch',
                isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1 });
              el.dispatchEvent(new PointerEvent('pointerdown', opt(r.x + r.width / 2, r.y + r.height / 2)));
              stage.dispatchEvent(new PointerEvent('pointermove', opt(r.x + r.width / 2 + 40, r.y + r.height / 2)));
              stage.dispatchEvent(new PointerEvent('pointerup', opt(r.x + r.width / 2 + 40, r.y + r.height / 2)));
              const now = document.querySelector(`.scene-obj[data-uid="${uid}"]`);
              return { before, after: now ? parseFloat(now.style.left) : null, count: document.querySelectorAll('.scene-obj').length };
            }""")
            check(f"{label} 터치 드래그 동작", moved["after"] is not None and moved["after"] > moved["before"] + 2, str(moved))

            vp.evaluate("window.scrollTo(0, 0)")
            vp.wait_for_timeout(2800)
            vp.screenshot(path=str(DOWNLOADS / f"vocab_scene_{label}.png"))
            view.close()

        significant = [e for e in console_errors if "favicon" not in e]
        check("모든 기기 콘솔 오류 0건", not significant, " | ".join(significant[:4]))
        browser.close()

    if httpd:
        httpd.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} PASS")
    if passed != len(results):
        for name, ok, detail in results:
            if not ok:
                print(f"  FAIL: {name} {detail}")
        sys.exit(1)


if __name__ == "__main__":
    main()
