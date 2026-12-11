"""어휘 놀이터 · ③ 생활 속 어휘(Phase 4) E2E 검증 (2026-12-11)

기획서 9장 '생활 속 어휘'가 로컬/실서버에서 그대로 동작하는지 확인한다.

1) 진입 — ③ 탭에서 Phase 4 안내 화면 대신 주방 메인(배경 + 6개 핫스팟 + 6개 카드)
2) 모드 전환 — 자유 조작 / 지시 수행, 지시 카드·음성(mp3)·완료 뒤 [다음 지시] 수동 넘김
3) 냉장고 — 문 열기/닫기, 닫힌 상태 조작 제한, 위·가운데·아래칸, 넣기·옮기기·꺼내기, 실행 취소·초기화
4) 싱크대 — 물 틀기/잠그기, 세제, 문지르기(거품), 헹구기(깨끗), 건조대, 대체 버튼
5) 도마 — 재료 놓기, 두 조각·네 조각 자르기, 조각 골라 담기, 남은 조각 모두 담기
6) 가스레인지 — 냄비·재료·불, 시간에 따른 익음, 젓기·뒤집기, 그릇에 담기, 안전 배너
7) 전자레인지 — 용기 안전 분류(금속 거부), 문, 시간 설정, 시작·정지, 남은 시간, 온도·어른 도움 안내
8) 식탁 — 인물별 식기·음식 배치, 먹기(수량 감소), 나누기, 빈 그릇 치우기, 행주 닦기, 새 식사
9) 끌기 조작 — 냉장고 트레이→칸, 칼 drag 자르기
10) PC(1280)·아이패드(768)·아이폰(390) 레이아웃 · 가로 넘침 없음 · 콘솔/네트워크 오류 0
11) 화면 캡처를 downloads/vocab-life-phase4/ 에 저장

실행:
  python3 tests/e2e_life.py
  VOCAB_BASE_URL=https://slp-nyong.github.io/vocab/ python3 tests/e2e_life.py
"""
import functools
import http.server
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
SHOTS = Path("/workspace/downloads/vocab-life-phase4")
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
const __mediaPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function () {
  this.__playing = true;
  window.__audioLog.push({ src: this.getAttribute('src') || '', rate: this.playbackRate, at: Date.now() });
  return Promise.resolve();
};
const __mediaPause = HTMLMediaElement.prototype.pause;
HTMLMediaElement.prototype.pause = function () { this.__playing = false; return __mediaPause.call(this); };
"""

MEDIA_STUB = SPEECH_STUB + AUDIO_STUB


def toast_text(page):
    return page.inner_text("#toast") if page.locator("#toast").count() else ""


def select_piece(page, index=0):
    node = page.locator(".life-cuttingboard .life-piece").nth(index)
    if "is-selected" not in (node.get_attribute("class") or ""):
        node.click()
        page.wait_for_timeout(180)


def select_wash(page, word):
    node = page.locator(f'.life-wash[data-word="{word}"]')
    if "is-selected" not in (node.first.get_attribute("class") or ""):
        node.first.click()
        page.wait_for_timeout(180)


def open_life(page):
    page.click('#nav .tab[data-view="life"]')
    page.wait_for_selector(".life-kitchen-stage")
    page.wait_for_timeout(400)


def open_area(page, area):
    page.click(f'.life-card[data-area="{area}"]')
    page.wait_for_selector(f'.life-area[data-area="{area}"]')
    page.wait_for_timeout(350)


def go_home(page):
    if page.locator(".life-home-inline").count():
        page.click(".life-home-inline")
    page.wait_for_selector(".life-kitchen-stage")
    page.wait_for_timeout(300)


def overflow(page):
    return page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")


def select_tray(page, word):
    node = page.locator(f'.life-tray-item[data-word="{word}"]')
    if "is-selected" not in (node.first.get_attribute("class") or ""):
        node.first.click()
        page.wait_for_timeout(180)


def stage_area(page, area):
    """캡처 전에 활동을 처음 상태로 돌린 뒤 한두 동작 진행해 화면이 비어 보이지 않게 한다."""
    try:
        if page.locator(".life-reset").count() and not page.locator(".life-reset").is_disabled():
            page.click(".life-reset")
            page.wait_for_timeout(300)
        if area == "fridge":
            page.click('.life-big-btn[data-act="door"]')
            page.wait_for_timeout(250)
            select_tray(page, "사과")
            page.click('.life-big-btn[data-act="top"]')
            page.wait_for_timeout(200)
            select_tray(page, "우유")
            page.click('.life-big-btn[data-act="mid"]')
        elif area == "sink":
            page.click('.life-big-btn[data-act="water"]')
            page.wait_for_timeout(200)
            page.click('.life-big-btn[data-act="soap"]')
            page.wait_for_timeout(200)
            select_wash(page, "접시")
            page.click('.life-big-btn[data-act="scrub"]')
        elif area == "board":
            page.click('.life-tray-item[data-word="사과"]')
            page.wait_for_timeout(200)
            page.click('.life-big-btn[data-act="cut"]')
            page.wait_for_timeout(200)
            page.click('.life-big-btn[data-act="cut"]')
        elif area == "stove":
            page.click('.life-tray-item[data-word="냄비"]')
            page.wait_for_timeout(200)
            page.click('.life-tray-item[data-word="고기"]')
            page.wait_for_timeout(150)
            page.click('.life-tray-item[data-word="당근"]')
            page.wait_for_timeout(150)
            page.click('.life-big-btn[data-act="fire-on"]')
        elif area == "microwave":
            page.click('.life-container-chip[data-container="그릇"]')
            select_tray(page, "밥")
            page.click('.life-big-btn[data-act="door"]')
            page.wait_for_timeout(200)
            page.click('.life-big-btn[data-act="insert"]')
        elif area == "table":
            select_tray(page, "접시")
            page.click('.life-mat[data-slot="mom"]')
            page.wait_for_timeout(200)
            select_tray(page, "밥")
            page.click('.life-mat[data-slot="mom"] .life-dish')
            page.wait_for_timeout(200)
            select_tray(page, "컵")
            page.click('.life-mat[data-slot="boy"]')
            page.wait_for_timeout(200)
            select_tray(page, "우유")
            page.click('.life-mat[data-slot="boy"] .life-dish')
        page.wait_for_timeout(300)
    except Exception as exc:  # noqa: BLE001
        print(f"  (캡처 준비 동작 건너뜀: {area} — {exc})")


def drag_to(page, from_selector, to_selector):
    src = page.locator(from_selector).first.bounding_box()
    dst = page.locator(to_selector).first.bounding_box()
    if not src or not dst:
        return False
    page.mouse.move(src["x"] + src["width"] / 2, src["y"] + src["height"] / 2)
    page.mouse.down()
    page.mouse.move(src["x"] + src["width"] / 2 + 12, src["y"] + src["height"] / 2 + 12, steps=4)
    page.mouse.move(dst["x"] + dst["width"] / 2, dst["y"] + dst["height"] / 2, steps=12)
    page.mouse.up()
    page.wait_for_timeout(450)
    return True


def main():
    live_url = os.environ.get("VOCAB_BASE_URL")
    httpd = None
    if live_url:
        base = live_url.rstrip("/") + "/"
        print(f"대상: 실서버 {base}")
        try:
            urllib.request.urlopen(base + "js/life.js", timeout=20).read()
        except Exception as exc:  # noqa: BLE001
            print(f"실서버에 js/life.js 가 없습니다: {exc}")
            sys.exit(2)
    else:
        httpd = Server(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{httpd.server_address[1]}/"
        print(f"대상: 로컬 {base}")

    SHOTS.mkdir(parents=True, exist_ok=True)
    console_errors = []
    bad_responses = []

    # ---------------------------------------------------------------
    # 배포본 캐시 버스터 · 기존 자료 유지
    # ---------------------------------------------------------------
    html = urllib.request.urlopen(base + "index.html", timeout=20).read().decode("utf-8")
    check("index.html 이 js/app.js?v=14 를 불러옴", "js/app.js?v=14" in html,
          html[html.find("app.js") - 40:html.find("app.js") + 30])
    check("style.css 도 ?v=14", "css/style.css?v=14" in html)
    js_sources = {}
    for name in ["app", "life", "scene", "learn", "db", "seed", "seed-assets", "admin", "backgrounds", "backup", "batch"]:
        js_sources[name] = urllib.request.urlopen(base + f"js/{name}.js", timeout=20).read().decode("utf-8")
    stale = [f"{n}.js" for n, src in js_sources.items() if "?v=13" in src]
    check("모든 모듈 import 체인에 옛 캐시 버스터(?v=13) 없음", not stale, str(stale))
    check("js/life.js 가 배포본에 있음", len(js_sources["life"]) > 20000)
    check("생활 속 어휘 지시·안내 음성 36개 매핑", js_sources["learn"].count("'l_") >= 36,
          str(js_sources["learn"].count("'l_")))
    for i in range(1, 37):
        url = base + f"assets/audio/l_{i:02d}.mp3"
        try:
            head = urllib.request.urlopen(url, timeout=20).read()
        except Exception as exc:  # noqa: BLE001
            check(f"음성 파일 l_{i:02d}.mp3", False, str(exc))
            continue
        check(f"음성 파일 l_{i:02d}.mp3 재생 가능", len(head) > 4000, f"{len(head)}B")
    check("공통 그림·시드 자료 유지 (SEED_VERSION·ART_VERSION = 8)",
          "export const SEED_VERSION = 8" in js_sources["seed"] and "export const ART_VERSION = 8" in js_sources["seed"])

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 980}, accept_downloads=True)
        page = ctx.new_page()
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e} | {getattr(e, 'stack', '')}"))
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("response", lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("requestfailed", lambda r: bad_responses.append(f"failed {r.url} {r.failure}"))
        page.add_init_script(MEDIA_STUB)

        page.goto(base, wait_until="networkidle")
        page.wait_for_selector(".learn-card")
        page.wait_for_timeout(900)

        # ---------------------------------------------------------------
        # 1. 진입 · 주방 메인
        # ---------------------------------------------------------------
        open_life(page)
        check("③ 탭에서 주방 메인이 열림 (Phase 4 안내 화면 아님)",
              page.locator(".life-kitchen-stage").count() == 1 and "Phase 4에서 열려요" not in page.inner_text("#view-life"))
        check("주방 배경 그림이 있음", page.get_attribute(".life-kitchen-bg", "src") not in (None, ""))
        check("6개 가전·가구 핫스팟", page.locator(".life-spot").count() == 6,
              f"n={page.locator('.life-spot').count()}")
        check("모바일용 6개 카드", page.locator(".life-card").count() == 6,
              f"n={page.locator('.life-card').count()}")
        names = page.evaluate("() => [...document.querySelectorAll('.life-spot')].map(b => b.dataset.area)")
        check("핫스팟 = 냉장고·싱크대·도마·가스레인지·전자레인지·식탁",
              set(names) == {"fridge", "sink", "board", "stove", "microwave", "table"}, str(names))

        # ---------------------------------------------------------------
        # 2. 모드 전환 — 자유 조작 / 지시 수행
        # ---------------------------------------------------------------
        check("처음은 자유 조작 모드", "active" in (page.get_attribute('.life-mode[data-mode="free"]', "class") or ""))
        page.click('.life-mode[data-mode="direct"]')
        page.wait_for_timeout(400)
        check("지시 수행 모드로 전환 — 지시 카드 표시", page.locator(".life-direct:not([hidden])").count() == 1)
        check("활동을 열기 전 안내 문구", "활동을 열면" in page.inner_text(".life-direct"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)
        check("자유 조작 모드로 복귀 — 지시 카드 숨김", page.locator(".life-direct[hidden]").count() == 1)

        # ---------------------------------------------------------------
        # 3. 냉장고
        # ---------------------------------------------------------------
        open_area(page, "fridge")
        check("냉장고 활동 — 위·가운데·아래칸 3개", page.locator(".life-shelf").count() == 3)
        check("냉장고에 넣을 음식 트레이 12개", page.locator(".life-tray-item").count() == 12,
              f"n={page.locator('.life-tray-item').count()}")
        check("대체 버튼 5개", page.locator(".life-big-btn").count() >= 5)
        page.click('.life-tray-item[data-word="사과"]')
        page.click('.life-big-btn[data-act="top"]')
        page.wait_for_timeout(400)
        check("문이 닫힌 상태에서는 넣기 제한",
              page.locator('.life-shelf[data-slot="top"] .life-fridge-item').count() == 0
              and "문이 닫혀" in toast_text(page), toast_text(page)[-80:])
        page.click('.life-big-btn[data-act="door"]')
        page.wait_for_timeout(500)
        check("문 열기 — 열린 상태 표시", page.locator(".life-fridge.is-open").count() == 1)
        select_tray(page, "사과")
        page.click('.life-big-btn[data-act="top"]')
        page.wait_for_timeout(450)
        check("열린 뒤 사과를 위칸에 넣음",
              page.locator('.life-shelf[data-slot="top"] .life-fridge-item[data-word="사과"]').count() == 1)
        page.click('.life-shelf[data-slot="top"] .life-fridge-item[data-word="사과"]')
        page.wait_for_timeout(300)
        page.click('.life-shelf[data-slot="mid"]')
        page.wait_for_timeout(400)
        check("칸별 사물 이동 (위칸 → 가운데칸)",
              page.locator('.life-shelf[data-slot="top"] .life-fridge-item').count() == 0
              and page.locator('.life-shelf[data-slot="mid"] .life-fridge-item[data-word="사과"]').count() == 1)
        page.click('.life-shelf[data-slot="mid"] .life-fridge-item[data-word="사과"]')
        page.click('.life-big-btn[data-act="take"]')
        page.wait_for_timeout(400)
        check("음식 꺼내기 — 꺼낸 음식 자리로", page.locator(".life-bench-item").count() == 1)
        page.click(".life-undo")
        page.wait_for_timeout(400)
        check("실행 취소 — 꺼내기 되돌림",
              page.locator(".life-bench-item").count() == 0
              and page.locator('.life-shelf[data-slot="mid"] .life-fridge-item').count() == 1)
        page.click(".life-reset")
        page.wait_for_timeout(450)
        check("이 활동 초기화 — 빈 냉장고 · 문 닫힘",
              page.locator(".life-fridge-item").count() == 0 and page.locator(".life-fridge.is-open").count() == 0)

        # 3-1. 끌기 — 트레이 사과를 위칸으로, 다시 꺼내기(칸 밖으로 놓기)
        page.click('.life-big-btn[data-act="door"]')
        page.wait_for_timeout(400)
        drag_to(page, '.life-tray-item[data-word="우유"]', '.life-shelf[data-slot="top"]')
        check("끌어서 넣기 — 우유를 위칸에 놓음",
              page.locator('.life-shelf[data-slot="top"] .life-fridge-item[data-word="우유"]').count() == 1,
              toast_text(page)[-70:])

        # 3-2. 지시 수행 — 냉장고 (완료해도 저절로 넘어가지 않고 [다음 지시]를 눌러야 넘어간다)
        page.click('.life-mode[data-mode="direct"]')
        page.wait_for_timeout(300)
        page.click(".life-reset")
        page.wait_for_timeout(700)
        check("지시 수행 — 첫 지시 표시", "냉장고 문을 열어" in page.inner_text(".life-direct-text"),
              page.inner_text(".life-direct-text"))
        audio = page.evaluate("window.__audioLog") or []
        check("지시 음성 — 자연 음성 mp3 재생 (l_01.mp3)",
              any("assets/audio/l_01.mp3" in (a.get("src") or "") for a in audio), str(audio[-2:]))
        page.click('.life-big-btn[data-act="door"]')
        page.wait_for_timeout(2000)
        check("지시를 해내도 자동으로 넘어가지 않음", "지시 1 / 4" in page.inner_text(".life-direct-step"),
              page.inner_text(".life-direct-step"))
        praise = page.locator(".life-direct-praise-badge")
        nxt = page.locator(".life-direct-next")
        check("완료 표시 — 잘했어요 배지 + 다음 지시 버튼",
              praise.count() == 1 and "잘했어요" in praise.first.inner_text() and nxt.count() == 1)
        check("다음 지시 버튼이 크고 누르기 쉽다 (높이 44px 이상)",
              nxt.first.bounding_box()["height"] >= 44, str(nxt.first.bounding_box()))
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(250)
        page.screenshot(path=str(SHOTS / "pc_08_direct_done.png"))
        nxt.first.click()
        page.wait_for_timeout(600)
        check("[다음 지시] 버튼을 눌러야 지시 2로 넘어감", "지시 2 / 4" in page.inner_text(".life-direct-step"),
              page.inner_text(".life-direct-step"))
        select_tray(page, "사과")
        page.click('.life-shelf[data-slot="top"]')
        page.wait_for_timeout(500)
        page.click(".life-direct-next")
        page.wait_for_timeout(400)
        select_tray(page, "우유")
        page.click('.life-shelf[data-slot="mid"]')
        page.wait_for_timeout(500)
        page.click(".life-direct-next")
        page.wait_for_timeout(400)
        check("지시 4 — 문 닫기", "지시 4 / 4" in page.inner_text(".life-direct-step"),
              page.inner_text(".life-direct-step"))
        page.click('.life-big-btn[data-act="door"]')
        page.wait_for_timeout(700)
        page.click(".life-direct-next")
        page.wait_for_timeout(600)
        check("냉장고 지시 4개 완료", "지시를 모두 해냈어요" in page.inner_text(".life-direct"),
              page.inner_text(".life-direct"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 4. 싱크대
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "sink")
        check("싱크대 — 더러운 그릇 3개로 시작", page.locator(".life-wash.is-dirty").count() == 3,
              f"n={page.locator('.life-wash.is-dirty').count()}")
        check("진짜 싱크대 모양 — 수도꼭지 그림·개수대 볼·물빠짐 홈 건조대",
              page.locator(".life-faucet-svg").count() == 1 and page.locator(".life-basin").count() == 1
              and page.locator(".life-rack-slats").count() == 1 and page.locator(".life-basin-drain").count() == 1)
        check("재료 고르기 패널은 조작 버튼과 나란히(PC)·아래(iPad·폰)에 있음",
              page.locator(".life-actions").count() == 1 and page.locator(".life-side").count() == 1)
        page.click('.life-wash[data-word="접시"]')
        page.click('.life-big-btn[data-act="rinse"]')
        page.wait_for_timeout(300)
        check("물이 잠긴 채로는 헹구기 불가", "물을 먼저" in toast_text(page), toast_text(page)[-60:])
        page.click('.life-big-btn[data-act="water"]')
        page.wait_for_timeout(400)
        check("물 틀기 — 흐르는 물 애니메이션", page.locator(".life-tap.is-on").count() == 1 and page.locator(".life-water.is-on").count() == 1)
        check("물이 틀면 개수대에 물이 차오름", page.locator(".life-basin.is-filled").count() == 1)
        page.click('.life-big-btn[data-act="scrub"]')
        page.wait_for_timeout(300)
        check("세제 없이 문지르기 불가", "세제를 먼저" in toast_text(page), toast_text(page)[-60:])
        page.click(".life-soap")
        page.wait_for_timeout(400)
        check("화면의 세제통을 눌러도 세제 묻히기", "세제 묻음" in page.inner_text(".life-side"),
              page.inner_text(".life-side")[-80:])
        select_wash(page, "접시")
        page.click(".life-scrubber")
        page.wait_for_timeout(500)
        check("그릇을 고른 채 화면의 수세미를 눌러도 문지르기",
              page.locator('.life-wash[data-word="접시"][data-state="foam"]').count() == 1,
              page.inner_text(".life-side")[-80:])
        check("문지르면 거품 상태", page.locator('.life-wash[data-word="접시"][data-state="foam"]').count() == 1)
        select_wash(page, "접시")
        page.click('.life-big-btn[data-act="rinse"]')
        page.wait_for_timeout(450)
        check("물로 헹구면 깨끗한 상태", page.locator('.life-wash[data-word="접시"][data-state="clean"]').count() == 1)
        select_wash(page, "접시")
        page.click('.life-big-btn[data-act="rack"]')
        page.wait_for_timeout(400)
        check("건조대에 놓기", page.locator('.life-rack-item[data-word="접시"]').count() == 1)
        page.click(".life-reset")
        page.wait_for_timeout(400)
        check("싱크대 초기화 — 다시 더러운 3개", page.locator(".life-wash.is-dirty").count() == 3)

        # ---------------------------------------------------------------
        # 5. 도마
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "board")
        page.click('.life-tray-item[data-word="사과"]')
        page.wait_for_timeout(400)
        check("도마에 사과 통째 1조각", page.locator(".life-piece").count() == 1,
              f"n={page.locator('.life-piece').count()}")
        page.click('.life-big-btn[data-act="cut"]')
        page.wait_for_timeout(350)
        check("두 조각으로 자르기", page.locator(".life-cuttingboard .life-piece").count() == 2)
        check("자른 면에 단면(속살·씨) 표시 — 반쪽 1면씩",
              page.locator('.life-cuttingboard .life-cut[data-cut="사과"]').count() == 2,
              str(page.locator('.life-cuttingboard .life-cut').count()))
        page.click('.life-big-btn[data-act="cut"]')
        page.wait_for_timeout(350)
        check("네 조각으로 자르기", page.locator(".life-cuttingboard .life-piece").count() == 4)
        check("사분의 1 조각은 두 면에 단면 표시 (조각당 2면)",
              page.locator(".life-cuttingboard .life-cut").count() == 8,
              str(page.locator('.life-cuttingboard .life-cut').count()))
        select_piece(page, 0)
        page.click('.life-big-btn[data-act="plate"]')
        page.wait_for_timeout(350)
        select_piece(page, 0)
        page.click('.life-big-btn[data-act="plate"]')
        page.wait_for_timeout(350)
        check("두 조각만 접시에 담고 남은 조각 유지",
              page.locator(".life-plate .life-piece").count() == 2 and page.locator(".life-cuttingboard .life-piece").count() == 2,
              f"plate={page.locator('.life-plate .life-piece').count()}")
        page.click('.life-big-btn[data-act="plate-all"]')
        page.wait_for_timeout(400)
        check("남은 조각 모두 담기", page.locator(".life-plate .life-piece").count() == 4 and page.locator(".life-cuttingboard .life-piece").count() == 0)
        check("접시에 담아도 단면 유지", page.locator(".life-plate .life-cut").count() == 8,
              str(page.locator('.life-plate .life-cut').count()))
        check("접시 조각 수 표시", "4조각" in page.inner_text(".life-plate-zone"))

        # 5-1. 칼 drag 자르기
        page.click(".life-reset")
        page.wait_for_timeout(400)
        page.click('.life-tray-item[data-word="바나나"]')
        page.wait_for_timeout(400)
        knife = page.locator(".life-knife").bounding_box()
        board = page.locator(".life-cuttingboard").bounding_box()
        page.mouse.move(knife["x"] + knife["width"] / 2, knife["y"] + knife["height"] / 2)
        page.mouse.down()
        page.mouse.move(board["x"] + board["width"] / 2, board["y"] + board["height"] / 2, steps=14)
        page.mouse.up()
        page.wait_for_timeout(450)
        check("칼을 끌어 자르기 (drag)", page.locator(".life-cuttingboard .life-piece").count() == 2,
              f"n={page.locator('.life-cuttingboard .life-piece').count()}")

        # ---------------------------------------------------------------
        # 6. 가스레인지
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "stove")
        check("안전 배너 — 어른과 함께 조리", "어른과 함께 조리" in page.inner_text(".life-safety"))
        page.click('.life-tray-item[data-word="냄비"]')
        page.wait_for_timeout(400)
        check("냄비 올리기", page.locator('.life-pan[data-pan="냄비"]').count() == 1)
        page.click('.life-tray-item[data-word="고기"]')
        page.wait_for_timeout(350)
        check("재료 넣기 (고기)", page.locator('.life-pan-item[data-word="고기"]').count() == 1)
        page.click('.life-big-btn[data-act="fire-on"]')
        page.wait_for_timeout(500)
        check("불 켜기 — 불꽃 표시", page.locator(".life-flame.is-on").count() == 1)
        page.wait_for_timeout(1600)
        badge = page.inner_text('.life-pan-item[data-word="고기"] .life-pan-item-badge')
        check("시간이 지나면 익는 중/완성으로 변함", ("익는 중" in badge) or ("완성" in badge), badge)
        page.click('.life-big-btn[data-act="flip-all"]')
        page.wait_for_timeout(400)
        check("뒤집개로 뒤집기 — 뒷면 표시",
              page.locator('.life-pan-item[data-side="back"]').count() == 1
              and "뒷면" in page.inner_text('.life-pan-item[data-side="back"]'))
        page.click('.life-big-btn[data-act="stir"]')
        page.wait_for_timeout(350)
        check("국자로 젓기", "저었어요" in toast_text(page), toast_text(page)[-60:])
        page.click('.life-big-btn[data-act="fire-off"]')
        page.wait_for_timeout(350)
        check("불 끄기", page.locator(".life-flame.is-on").count() == 0)
        page.click('.life-big-btn[data-act="dish"]')
        page.wait_for_timeout(400)
        check("조리한 음식을 그릇에 담기", page.locator(".life-dish-chip").count() == 1)
        page.click(".life-reset")
        page.wait_for_timeout(350)

        # ---------------------------------------------------------------
        # 7. 전자레인지
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "microwave")
        check("용기 안전 분류 — 사용 가능 2 / 불가 2",
              page.locator('.life-container-chip[data-safe="1"]').count() == 2
              and page.locator('.life-container-chip[data-safe="0"]').count() == 2)
        page.click('.life-container-chip[data-container="금속"]')
        page.wait_for_timeout(250)
        check("금속 용기 고르면 경고", "넣을 수 없어요" in toast_text(page), toast_text(page)[-60:])
        page.click('.life-big-btn[data-act="door"]')
        page.wait_for_timeout(400)
        select_tray(page, "밥")
        page.click('.life-big-btn[data-act="insert"]')
        page.wait_for_timeout(400)
        check("금속 용기는 넣기 거부 + 안전 안내",
              page.locator(".life-micro-food").count() == 0 and "넣을 수 없어요" in page.inner_text(".life-notice"))
        page.click('.life-container-chip[data-container="그릇"]')
        select_tray(page, "밥")
        page.click('.life-big-btn[data-act="insert"]')
        page.wait_for_timeout(400)
        check("사용 가능한 용기 + 밥 넣기", page.locator(".life-micro-food").count() == 1)
        check("그릇 위에 음식이 담긴 한 덩어리",
              page.locator(".life-micro-dish .life-micro-food").count() == 1
              and page.locator(".life-micro-dish").get_attribute("data-food") == "밥",
              page.locator(".life-micro-dish").get_attribute("data-food") if page.locator(".life-micro-dish").count() else "no dish")
        page.click('.life-big-btn[data-act="door"]')
        page.wait_for_timeout(350)
        page.click('.life-time[data-sec="30"]')
        page.wait_for_timeout(250)
        check("시간 설정 30초", "00:30" in page.inner_text("#view-life"))
        page.click('.life-big-btn[data-act="start"]')
        page.wait_for_timeout(600)
        check("시작 — 회전 애니메이션", page.locator(".life-micro-turntable.is-spinning").count() == 1)
        before = page.inner_text(".life-micro-clock")
        page.wait_for_timeout(900)
        after = page.inner_text(".life-micro-clock")
        check("남은 시간이 줄어듦", before != after, f"{before} → {after}")
        page.wait_for_timeout(3400)
        check("가열 완료 — 시간 00:00 · 따뜻하다",
              page.inner_text(".life-micro-clock") == "00:00" and "따뜻" in page.inner_text(".life-temp-badge"),
              page.inner_text(".life-temp-badge"))
        page.click('.life-big-btn[data-act="door"]')
        page.wait_for_timeout(300)
        page.click('.life-big-btn[data-act="take"]')
        page.wait_for_timeout(400)
        check("데운 음식 꺼내기", page.locator(".life-micro-food").count() == 0)
        # 두 번째 데우기 → 뜨겁다 + 어른 도움 안내
        page.click('.life-container-chip[data-container="그릇"]')
        select_tray(page, "우유")
        page.click('.life-big-btn[data-act="insert"]')
        page.wait_for_timeout(300)
        page.click('.life-big-btn[data-act="door"]')
        page.click('.life-time[data-sec="10"]')
        page.click('.life-big-btn[data-act="start"]')
        page.wait_for_timeout(2100)
        check("연속 데우기 — 뜨겁다 · 어른 도움 안내",
              "뜨겁" in page.inner_text(".life-temp-badge") and "어른" in page.inner_text(".life-notice"),
              page.inner_text(".life-notice")[:60])
        page.click(".life-reset")
        page.wait_for_timeout(350)

        # ---------------------------------------------------------------
        # 8. 식탁
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "table")
        check("식탁 — 인물 4명", page.locator(".life-person").count() == 4)
        check("인물 앞·왼쪽·오른쪽·가운데 자리 5곳", page.locator(".life-mat").count() == 5)
        select_tray(page, "접시")
        page.click('.life-mat[data-slot="mom"]')
        page.wait_for_timeout(350)
        check("엄마 앞에 접시 놓기", page.locator('.life-mat[data-slot="mom"] .life-dish[data-kind="접시"]').count() == 1)
        select_tray(page, "접시")
        page.click('.life-mat[data-slot="dad"]')
        page.wait_for_timeout(300)
        select_tray(page, "밥")
        page.click('.life-mat[data-slot="mom"] .life-dish')
        page.wait_for_timeout(400)
        check("엄마 접시에 밥 담기 (×2)", "밥 ×2" in page.inner_text('.life-mat[data-slot="mom"]'),
              page.inner_text('.life-mat[data-slot="mom"]'))
        page.click('.life-food-chip[data-name="밥"]')
        page.wait_for_timeout(250)
        page.click('.life-big-btn[data-act="share"]')
        page.wait_for_timeout(400)
        check("음식 나누기 — 아빠 그릇에 밥, 엄마는 1개",
              "밥 ×1" in page.inner_text('.life-mat[data-slot="dad"]') and "밥 ×1" in page.inner_text('.life-mat[data-slot="mom"]'),
              page.inner_text('.life-mat[data-slot="dad"]'))
        page.click('.life-food-chip[data-name="밥"]')
        page.wait_for_timeout(250)
        page.click('.life-big-btn[data-act="eat"]')
        page.wait_for_timeout(300)
        page.click('.life-food-chip[data-name="밥"]')
        page.wait_for_timeout(250)
        page.click('.life-big-btn[data-act="eat"]')
        page.wait_for_timeout(350)
        check("먹기 — 수량 0 (다 먹음) · 식탁 얼룩 생김",
              "비었어요" in page.inner_text('.life-mat[data-slot="mom"]') and page.locator(".life-stain").count() == 1,
              page.inner_text('.life-mat[data-slot="mom"]'))
        page.click('.life-mat[data-slot="mom"] .life-dish')
        page.wait_for_timeout(250)
        page.click('.life-big-btn[data-act="clear"]')
        page.wait_for_timeout(350)
        check("빈 그릇 치우기", page.locator(".life-cleared-item").count() == 1)
        page.click('.life-big-btn[data-act="cloth"]')
        page.wait_for_timeout(200)
        page.click('.life-big-btn[data-act="wipe"]')
        page.wait_for_timeout(400)
        check("행주로 식탁 닦기 — 얼룩 제거", page.locator(".life-stain").count() == 0)
        page.click('.life-big-btn[data-act="new"]')
        page.wait_for_timeout(400)
        check("새 식사 시작 — 식탁 비움", page.locator(".life-dish").count() == 0 and page.locator(".life-cleared-item").count() == 0)

        # 지시 수행 — 식탁
        page.click('.life-mode[data-mode="direct"]')
        page.wait_for_timeout(400)
        select_tray(page, "접시")
        page.click('.life-mat[data-slot="mom"]')
        page.wait_for_timeout(600)
        check("식탁 지시 — 접시 놓으면 완료 표시", page.locator(".life-direct-praise-badge").count() == 1,
              page.inner_text(".life-direct"))
        page.click(".life-direct-next")
        page.wait_for_timeout(600)
        check("식탁 지시 — [다음 지시]로 지시 2", "지시 2" in page.inner_text(".life-direct-step"),
              page.inner_text(".life-direct"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 9. 기기별 레이아웃 · 캡처
        # ---------------------------------------------------------------
        page.add_style_tag(content="#toast{display:none!important}")
        sizes = {"pc": (1280, 980), "ipad": (768, 1024), "phone": (390, 844)}
        for label, (w, h) in sizes.items():
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(500)
            go_home(page)
            page.wait_for_timeout(500)
            check(f"{label} 주방 메인 가로 넘침 없음", overflow(page) <= 1, str(overflow(page)))
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(200)
            page.screenshot(path=str(SHOTS / f"{label}_01_kitchen.png"))
            for idx, area in enumerate(["fridge", "sink", "board", "stove", "microwave", "table"], start=2):
                open_area(page, area)
                stage_area(page, area)
                page.wait_for_timeout(450)
                check(f"{label} {area} 가로 넘침 없음", overflow(page) <= 1, str(overflow(page)))
                layout = page.evaluate("""() => {
                  const a = document.querySelector('.life-actions').getBoundingClientRect();
                  const side = document.querySelector('.life-side').getBoundingClientRect();
                  const btns = [...document.querySelectorAll('.life-big-btn')].map(b => Math.round(b.getBoundingClientRect().x));
                  return { actionsBeforeSide: a.top < side.top, cols: new Set(btns).size, n: btns.length };
                }""")
                if label in ("phone", "ipad"):
                    check(f"{label} {area} 조작 버튼이 재료 고르기보다 위", layout["actionsBeforeSide"], str(layout))
                check(f"{label} {area} 상태는 1~2줄 요약 칩",
                      page.locator(".life-chips-row").count() == 1 and page.locator(".life-status").count() == 0)
                if label == "phone":
                    check(f"phone {area} 조작 버튼 2~3열 컴팩트 배치", layout["cols"] in (2, 3), str(layout))
                page.evaluate("window.scrollTo(0, 0)")
                page.wait_for_timeout(250)
                page.screenshot(path=str(SHOTS / f"{label}_{idx:02d}_{area}.png"))
                go_home(page)
                page.wait_for_timeout(300)
        # 지시 수행 모드 화면 (PC)
        page.set_viewport_size({"width": 1280, "height": 980})
        page.wait_for_timeout(400)
        go_home(page)
        page.click('.life-mode[data-mode="direct"]')
        open_area(page, "fridge")
        page.click(".life-reset")
        page.wait_for_timeout(700)
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        page.screenshot(path=str(SHOTS / "pc_08_direct_fridge.png"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)

        check("콘솔·페이지 오류 0건", not console_errors, str(console_errors[:4]))
        check("네트워크 오류 0건", not bad_responses, str(bad_responses[:4]))
        browser.close()

    if httpd:
        httpd.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} PASS")
    if passed != len(results):
        print("실패 목록:")
        for name, ok, detail in results:
            if not ok:
                print(f" - {name} {detail}")
        sys.exit(1)


if __name__ == "__main__":
    main()
