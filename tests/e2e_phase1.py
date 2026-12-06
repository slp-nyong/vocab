"""어휘 놀이터 Phase 1 · 실제 기능 E2E 검증
1) 초기 시드(83종) 로드 + 품사/장소/검색 필터
2) 신규 어휘 등록 → 수정 → 삭제 → 새로고침 후 IndexedDB 영구 유지
3) 테스트 PNG 2장 일괄 업로드 → 파일명 자동 매칭 확인 → 일괄 반영
4) 배경 등록 → 백업 JSON 내보내기 → 초기화 → 복원 후 동일 데이터 복구
5) PC / 패드 / 폰 스크린샷 + 가로 넘침·모달 잘림 점검

실행: python3 tests/e2e_phase1.py
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time
from pathlib import Path

os.environ.setdefault(
    "LD_LIBRARY_PATH",
    "/workspace/.cache/chrome/libs/usr/lib/x86_64-linux-gnu:/workspace/.cache/chrome/libs/lib/x86_64-linux-gnu",
)
if not os.path.isdir("/workspace/.cache/chrome/libs"):
    os.environ.pop("LD_LIBRARY_PATH", None)

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
WIP = ROOT / "wip"
# 테스트용 브라우저: 기본은 Playwright에 설치된 Chromium, 필요하면 VOCAB_CHROME 환경변수로 경로 지정
CHROME = os.environ.get("VOCAB_CHROME") or None

results = []


def check(name, condition, detail=""):
    results.append((name, bool(condition), detail))
    print(f"{'PASS' if condition else 'FAIL'} · {name}{(' — ' + detail) if detail and not condition else ''}")


def wait_toast_gone(page):
    try:
        page.wait_for_selector(".toast-item", state="detached", timeout=6000)
    except Exception:
        pass


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


def make_assets():
    """테스트용 PNG 2장 (사과.png, 바나나.png) — 실제 업로드 경로 검증용"""
    WIP.mkdir(exist_ok=True)
    assets = WIP / "test_assets"
    assets.mkdir(exist_ok=True)
    apple = Image.new("RGBA", (240, 240), (0, 0, 0, 0))
    d = ImageDraw.Draw(apple)
    d.ellipse((30, 40, 210, 220), fill=(232, 85, 78, 255), outline=(40, 40, 40, 255), width=8)
    d.rectangle((112, 20, 128, 60), fill=(120, 80, 50, 255))
    d.ellipse((128, 18, 190, 56), fill=(107, 191, 89, 255), outline=(40, 40, 40, 255), width=5)
    apple.save(assets / "사과.png")

    banana = Image.new("RGBA", (240, 240), (0, 0, 0, 0))
    d = ImageDraw.Draw(banana)
    d.arc((20, 20, 220, 220), start=200, end=340, fill=(255, 201, 77, 255), width=56)
    d.arc((20, 20, 220, 220), start=200, end=340, fill=(40, 40, 40, 255), width=4)
    banana.save(assets / "바나나.png")

    apple_cut = Image.new("RGBA", (240, 240), (0, 0, 0, 0))
    d = ImageDraw.Draw(apple_cut)
    d.ellipse((30, 60, 210, 220), fill=(250, 240, 220, 255), outline=(40, 40, 40, 255), width=8)
    d.ellipse((86, 110, 154, 178), fill=(232, 85, 78, 255), outline=(40, 40, 40, 255), width=5)
    for x, y in [(100, 130), (130, 150), (110, 160)]:
        d.ellipse((x - 4, y - 6, x + 4, y + 6), fill=(90, 60, 30, 255))
    apple_cut.save(assets / "사과_자른.png")

    big = Image.new("RGB", (2000, 2000), (255, 255, 255))
    d = ImageDraw.Draw(big)
    d.ellipse((100, 100, 1900, 1900), fill=(250, 200, 120), outline=(40, 40, 40), width=40)
    big.save(assets / "large_test.png")
    return [str(assets / "사과.png"), str(assets / "바나나.png"), str(assets / "사과_자른.png")], str(assets / "large_test.png")


def main():
    live_url = os.environ.get("VOCAB_BASE_URL")
    httpd = None
    if live_url:
        base = live_url.rstrip("/") + "/"
        print(f"대상: 실서버 {base}")
    else:
        httpd = Server(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        port = httpd.server_address[1]
        base = f"http://127.0.0.1:{port}/"
    pngs, big_png = make_assets()
    console_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, accept_downloads=True)
        page = ctx.new_page()
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)

        page.goto(base, wait_until="networkidle")
        page.click('#nav .tab[data-view="admin"]')  # Phase 2부터 기본 탭은 ① 어휘 배움터
        page.wait_for_selector(".word-card")
        page.wait_for_timeout(400)

        # ---------------------------------------------------------------
        # 1. 초기 시드 + 필터
        # ---------------------------------------------------------------
        check("초기 시드 어휘 로드(60종 이상)", page.locator(".word-card").count() >= 60,
              f"cards={page.locator('.word-card').count()}")
        check("상단 공통 DB 통계 표시", "어휘" in (page.inner_text("#dbStat") or ""))

        search = page.locator(".toolbar input[type=search]")
        search.fill("사과")
        page.wait_for_timeout(300)
        check("어휘명 검색 '사과' = 1개", page.locator(".word-card").count() == 1,
              f"cards={page.locator('.word-card').count()}")
        check("검색 결과 어휘명 일치", page.locator(".word-card .word-name").first.inner_text().startswith("사과"))

        search.fill("")
        page.select_option(".filters select >> nth=0", "동사")
        page.wait_for_timeout(300)
        check("품사 필터 '동사' = 19개", page.locator(".word-card").count() == 19,
              f"cards={page.locator('.word-card').count()}")

        page.select_option(".filters select >> nth=0", "")
        page.select_option(".filters select >> nth=2", "주방")
        page.wait_for_timeout(300)
        place_count = page.locator(".word-card").count()
        check("장소 필터 '주방' 동작", 40 <= place_count <= 83, f"cards={place_count}")

        page.select_option(".filters select >> nth=3", "no")
        page.wait_for_timeout(300)
        check("그림 없음 필터 = 0개", page.locator(".word-card").count() == 0)
        page.click("#view-admin >> text=필터 초기화")
        page.wait_for_timeout(300)
        check("필터 초기화 후 전체 복귀", page.locator(".word-card").count() == 83,
              f"cards={page.locator('.word-card').count()}")

        # ---------------------------------------------------------------
        # 2. 신규 등록 → 수정 → 새로고침 유지 → 삭제
        # ---------------------------------------------------------------
        page.click(".toolbar .btn.primary")
        page.wait_for_selector(".modal")
        page.fill(".modal input[maxlength='24']", "테스트낱말")
        page.select_option(".modal .editor-fields select >> nth=0", "명사")
        page.select_option(".modal .editor-fields select >> nth=1", "과일")
        page.click(".modal .modal-foot .btn.primary")
        page.wait_for_timeout(700)
        check("신규 어휘 등록 후 카드 수 84", page.locator(".word-card").count() == 84,
              f"cards={page.locator('.word-card').count()}")

        search.fill("테스트낱말")
        page.wait_for_timeout(300)
        check("신규 어휘 검색 노출", page.locator(".word-card").count() == 1)
        page.locator(".word-card").first.click()
        page.wait_for_selector(".modal")
        # 편집기에서 큰 PNG 업로드 → 저장 시 1200px로 자동 축소되는지
        with page.expect_file_chooser() as fc:
            page.click(".modal .btn.tiny.primary")
        fc.value.set_files(big_png)
        page.wait_for_timeout(900)
        check("편집기 기본 그림 업로드 미리보기", page.locator(".modal .image-main img").get_attribute("src").startswith("data:image/png"))
        page.fill(".modal input[maxlength='24']", "테스트낱말수정")
        page.click(".modal .modal-foot .btn.primary")
        page.wait_for_timeout(900)

        page.reload(wait_until="networkidle")
        page.click('#nav .tab[data-view="admin"]')
        page.wait_for_selector(".word-card")
        page.fill(".toolbar input[type=search]", "테스트낱말수정")
        page.wait_for_timeout(400)
        check("새로고침 후 수정 내용 유지(IndexedDB)", page.locator(".word-card").count() == 1,
              f"cards={page.locator('.word-card').count()}")
        resized = page.evaluate("""async () => {
          const db = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const words = await new Promise((res) => { const r = db.transaction('words').objectStore('words').getAll(); r.onsuccess = () => res(r.result); });
          const w = words.find(x => x.word === '테스트낱말수정');
          const a = await new Promise((res) => { const r = db.transaction('assets').objectStore('assets').get(w.images.default); r.onsuccess = () => res(r.result); });
          return { width: a.width, height: a.height, mime: a.mime, source: a.source };
        }""")
        check("큰 그림은 저장 시 1200px로 자동 축소", resized["width"] == 1200 and resized["source"] == "upload", str(resized))

        page.locator(".word-card").first.click()
        page.wait_for_selector(".modal")
        page.click(".modal .modal-foot .btn.soft-danger")
        page.wait_for_selector(".modal .btn.danger")
        page.click(".modal .btn.danger")
        page.wait_for_timeout(700)
        page.fill(".toolbar input[type=search]", "")
        page.wait_for_timeout(300)
        check("어휘 삭제 후 83개 복귀", page.locator(".word-card").count() == 83,
              f"cards={page.locator('.word-card').count()}")

        # ---------------------------------------------------------------
        # 3. 그림 일괄 등록 (PNG 2장 → 파일명 자동 매칭 → 반영)
        # ---------------------------------------------------------------
        page.click("#adminTabs .admin-tab[data-panel=batch]")
        page.wait_for_selector(".dropzone")
        page.set_input_files("#admin-panel input[type=file]", pngs)
        page.wait_for_selector("table.batch-table tbody tr")
        page.wait_for_timeout(600)
        rows = page.locator("table.batch-table tbody tr").count()
        check("일괄 업로드 확인 테이블 3행", rows == 3, f"rows={rows}")
        first_match = page.locator("table.batch-table tbody tr >> nth=0 >> select >> nth=0").input_value()
        second_match = page.locator("table.batch-table tbody tr >> nth=1 >> select >> nth=0").input_value()
        third_role = page.locator("table.batch-table tbody tr >> nth=2 >> select >> nth=1").input_value()
        third_state = page.locator("table.batch-table tbody tr >> nth=2 >> input[type=text]").input_value()
        check("'사과.png' 파일명 자동 매칭", first_match.startswith("voc_seed") and first_match != "__new__", first_match)
        check("'바나나.png' 파일명 자동 매칭", second_match.startswith("voc_seed") and second_match != "__new__", second_match)
        check("'사과_자른.png' → 상태별 그림 '자른' 제안", third_role == "state" and third_state == "자른", f"{third_role}/{third_state}")
        wait_toast_gone(page)
        page.screenshot(path=str(WIP / "phase1_batch.png"))
        page.click(".batch-foot .btn.primary")
        page.wait_for_timeout(1200)
        uploaded = page.evaluate("""async () => {
          const db = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const all = await new Promise((res) => { const r = db.transaction('assets').objectStore('assets').getAll(); r.onsuccess = () => res(r.result); });
          const words = await new Promise((res) => { const r = db.transaction('words').objectStore('words').getAll(); r.onsuccess = () => res(r.result); });
          const apple = words.find(w => w.word === '사과');
          const banana = words.find(w => w.word === '바나나');
          const a = all.find(x => x.id === apple.images.default);
          const b = all.find(x => x.id === banana.images.default);
          const st = all.find(x => x.id === apple.images.states['자른']);
          return { a: a && a.source, b: b && b.source, aName: a && a.name, bName: b && b.name,
                   state: st && st.source, stateName: st && st.name };
        }""")
        check("일괄 반영: 사과 기본 그림이 업로드 PNG로 교체", uploaded.get("a") == "upload" and uploaded.get("aName") == "사과.png", str(uploaded))
        check("일괄 반영: 바나나 기본 그림이 업로드 PNG로 교체", uploaded.get("b") == "upload" and uploaded.get("bName") == "바나나.png", str(uploaded))
        check("일괄 반영: 사과 '자른' 상태 그림 등록", uploaded.get("state") == "upload" and uploaded.get("stateName") == "사과_자른.png", str(uploaded))

        # ---------------------------------------------------------------
        # 4. 배경 등록 → 백업 → 초기화 → 복원
        # ---------------------------------------------------------------
        page.click("#adminTabs .admin-tab[data-panel=backgrounds]")
        page.wait_for_selector(".bg-card")
        check("배경 관리 초기 2종(주방 기본/빈)", page.locator(".bg-card").count() == 2,
              f"bg={page.locator('.bg-card').count()}")
        page.click("text=＋ 새 배경 등록")
        page.wait_for_selector(".modal")
        page.fill(".modal input[type=text]", "테스트 거실 배경")
        page.select_option(".modal .field-row select >> nth=0", "거실")
        modal_input = page.locator(".modal input[type=file]")
        modal_input.set_input_files(pngs[0])
        page.wait_for_timeout(700)
        page.click(".modal .modal-foot .btn.primary")
        page.wait_for_timeout(800)
        check("배경 신규 등록 후 3종", page.locator(".bg-card").count() == 3,
              f"bg={page.locator('.bg-card').count()}")

        page.click("#adminTabs .admin-tab[data-panel=backup]")
        page.wait_for_selector("text=JSON 백업 파일 내려받기")
        with page.expect_download() as dl_info:
            page.click("text=⬇ JSON 백업 파일 내려받기")
        download = dl_info.value
        backup_path = WIP / "test_backup.json"
        download.save_as(str(backup_path))
        payload = json.loads(backup_path.read_text())
        check("백업 JSON 내보내기(어휘 83 · 배경 3 · 업로드 그림 포함)",
              len(payload["words"]) == 83 and len(payload["backgrounds"]) == 3
              and any(a.get("name") == "사과.png" for a in payload["assets"]),
              f"words={len(payload['words'])} bgs={len(payload['backgrounds'])} assets={len(payload['assets'])}")

        # 초기화
        page.click(".danger-zone .btn.danger")
        page.wait_for_selector(".typed-confirm input")
        page.fill(".typed-confirm input", "초기화")
        page.click(".modal-foot .btn.danger")
        page.wait_for_timeout(1200)
        page.click("#adminTabs .admin-tab[data-panel=backgrounds]")
        page.wait_for_timeout(300)
        check("초기화 후 배경 2종", page.locator(".bg-card").count() == 2,
              f"bg={page.locator('.bg-card').count()}")
        page.click("#adminTabs .admin-tab[data-panel=words]")
        page.wait_for_timeout(300)
        check("초기화 후 어휘 83개", page.locator(".word-card").count() == 83,
              f"cards={page.locator('.word-card').count()}")

        # 복원(전체 덮어쓰기)
        page.click("#adminTabs .admin-tab[data-panel=backup]")
        page.wait_for_selector("text=백업 가져오기")
        page.set_input_files("#admin-panel input[type=file]", str(backup_path))
        page.wait_for_selector("text=복원 방식")
        page.click("input[value=overwrite]")
        page.click("text=복원 실행")
        page.wait_for_selector(".modal .btn.danger")
        page.click(".modal .btn.danger")
        page.wait_for_timeout(1500)
        restored = page.evaluate("""async () => {
          const db = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const words = await new Promise((res) => { const r = db.transaction('words').objectStore('words').getAll(); r.onsuccess = () => res(r.result); });
          const bgs = await new Promise((res) => { const r = db.transaction('backgrounds').objectStore('backgrounds').count(); r.onsuccess = () => res(r.result); });
          const assets = await new Promise((res) => { const r = db.transaction('assets').objectStore('assets').getAll(); r.onsuccess = () => res(r.result); });
          const apple = words.find(w => w.word === '사과');
          const a = assets.find(x => x.id === apple.images.default);
          return { words: words.length, bgs, appleSource: a && a.source, appleName: a && a.name, hasNewBg: bgs >= 3 };
        }""")
        check("JSON 복원 후 어휘 83개 유지", restored["words"] == 83, str(restored))
        check("JSON 복원 후 신규 배경 복구", restored["bgs"] >= 3 and restored["hasNewBg"], str(restored))
        check("JSON 복원 후 업로드 그림(사과.png) 복구", restored["appleSource"] == "upload" and restored["appleName"] == "사과.png", str(restored))

        # ---------------------------------------------------------------
        # 5. 뷰포트별 레이아웃 + 스크린샷 (깨끗한 초기 시드 상태의 새 브라우저)
        # ---------------------------------------------------------------
        shot_ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        shot = shot_ctx.new_page()
        shot.on("pageerror", lambda e: console_errors.append(f"pageerror(shot): {e}"))
        shot.on("console", lambda m: console_errors.append(f"console.{m.type}(shot): {m.text}") if m.type == "error" else None)
        shot.goto(base, wait_until="networkidle")
        shot.click('#nav .tab[data-view="admin"]')
        shot.wait_for_selector(".word-card")
        wait_toast_gone(shot)
        check("새 브라우저에서 초기 시드 83개 자동 생성", shot.locator(".word-card").count() == 83,
              f"cards={shot.locator('.word-card').count()}")

        def layout(name, width, height, screenshot):
            shot.set_viewport_size({"width": width, "height": height})
            shot.wait_for_timeout(400)
            shot.evaluate("window.scrollTo(0, 0)")
            shot.wait_for_timeout(350)
            overflow = shot.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check(f"{name} 가로 넘침 없음", overflow <= 1, f"overflow={overflow}px")
            shot.screenshot(path=str(WIP / screenshot))

        layout("PC 1280×800", 1280, 800, "phase1_pc.png")
        layout("아이패드 820×1180", 820, 1180, "phase1_pad.png")
        layout("아이폰 390×844", 390, 844, "phase1_phone.png")

        # 폰에서 5개 메뉴가 모두 보이는지 (짧은 라벨 + 가로 스크롤 안내)
        nav_boxes = shot.evaluate("""() => {
          const tabs = [...document.querySelectorAll('#nav .tab')];
          const nav = document.getElementById('nav');
          return tabs.map(t => { const r = t.getBoundingClientRect(); return { label: t.innerText.trim(), left: r.left, right: r.right, w: r.width, navLeft: nav.getBoundingClientRect().left, navRight: nav.getBoundingClientRect().right }; });
        }""")
        check("폰 상단 5개 메뉴 모두 표시", len(nav_boxes) == 5 and all(b["w"] > 30 for b in nav_boxes), str(nav_boxes))
        active_visible = shot.evaluate("""() => {
          const t = document.querySelector('#nav .tab.active');
          const r = t.getBoundingClientRect();
          return r.left >= 0 && r.right <= window.innerWidth + 1;
        }""")
        check("폰에서 현재 메뉴(관리자)가 화면 안에 보임", active_visible)
        admin_tab_boxes = shot.evaluate("""() => [...document.querySelectorAll('#adminTabs .admin-tab')].map(t => { const r = t.getBoundingClientRect(); return { l: r.left, r: r.right, w: r.width }; })""")
        check("폰에서 관리자 4개 탭이 모두 화면 폭 안에 표시", len(admin_tab_boxes) == 4 and all(b["w"] > 60 and b["r"] <= 391 for b in admin_tab_boxes), str(admin_tab_boxes))

        # 폰에서 편집 모달이 잘리지 않는지
        shot.locator(".word-card").first.click()
        shot.wait_for_selector(".modal")
        shot.wait_for_timeout(400)
        box = shot.locator(".modal").bounding_box()
        footer_visible = shot.locator(".modal-foot .btn.primary").is_visible()
        check("폰 편집 모달 화면 안에 표시", box["height"] <= 844 and box["y"] >= 0, str(box))
        check("폰 편집 모달 저장 버튼 보임", footer_visible)
        shot.screenshot(path=str(WIP / "phase1_phone_editor.png"))
        shot.keyboard.press("Escape")
        shot_ctx.close()

        # ---------------------------------------------------------------
        # JS 오류 점검
        # ---------------------------------------------------------------
        significant = [e for e in console_errors if "favicon" not in e]
        check("JS 오류 0건", len(significant) == 0, " | ".join(significant[:4]))

        browser.close()

    if httpd:
        httpd.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"\n{passed}/{total} PASS")
    if passed != total:
        for name, ok, detail in results:
            if not ok:
                print(f"  FAIL: {name} {detail}")
        sys.exit(1)


if __name__ == "__main__":
    main()
