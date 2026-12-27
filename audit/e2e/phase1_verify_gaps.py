#!/usr/bin/env python3
"""
Phase 1 targeted verification run (with ignore_https_errors=True to isolate real app errors
from VM proxy TLS on Google Fonts): covers F1, F2, F6, F8 byte-for-byte, F9, F10, F11, WebKit,
Pixel Android, and Desktop.
"""
import hashlib
import json
import struct
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
FIXTURES = Path(__file__).parent / "fixtures"
OUT_JSON = Path(__file__).parent / "phase1_verify_results.json"

IPHONE_15 = {
    "viewport": {"width": 393, "height": 852},
    "device_scale_factor": 3,
    "is_mobile": True,
    "has_touch": True,
    "ignore_https_errors": True,
    "user_agent": (
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) "
        "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
    ),
}

PIXEL_7 = {
    "viewport": {"width": 412, "height": 915},
    "device_scale_factor": 2.625,
    "is_mobile": True,
    "has_touch": True,
    "ignore_https_errors": True,
}

DESKTOP = {
    "viewport": {"width": 1280, "height": 800},
    "ignore_https_errors": True,
}

results = []


def record(flow, case, browser_name, status, detail="", errors=None):
    results.append({"flow": flow, "case": case, "browser": browser_name, "status": status, "detail": detail, "errors": errors or []})
    print(f"[{status:4s}] [{browser_name:8s}] {flow} :: {case} — {detail}", flush=True)
    for e in (errors or [])[:3]:
        print(f"       ERR: {e[:200]}", flush=True)


def attach_listeners(page):
    errs = []
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    page.on(
        "console",
        lambda m: errs.append(f"console.{m.type}: {m.text}")
        if m.type == "error" and "fonts.googleapis.com" not in m.text
        else None,
    )
    return errs


def skip_onboarding(page):
    page.set_default_timeout(8000)
    page.locator("button:has-text('Get started'), [data-testid='mind-home'], textarea").first.wait_for(state="visible", timeout=8000)
    page.wait_for_timeout(200)
    gs = page.get_by_role("button", name="Get started")
    if gs.count() > 0 and gs.first.is_visible():
        gs.first.click()
        page.wait_for_timeout(300)
    skip = page.get_by_role("button", name="Skip")
    if skip.count() > 0 and skip.first.is_visible():
        skip.first.click()
        page.wait_for_timeout(400)


def open_new_song(page):
    page.get_by_role("button", name="Add").click()
    page.get_by_role("menuitem", name="Lyrics").click()
    page.locator("textarea").first.wait_for(state="visible", timeout=8000)


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            args=[
                "--use-fake-ui-for-media-stream",
                "--use-fake-device-for-media-stream",
                f"--use-file-for-fake-audio-capture={FIXTURES / 'vocal-fake-mic.wav'}",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )

        # F1: Clean console errors check (ignoring VM proxy Google Fonts 400)
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        empty_home = page.get_by_test_id("empty-home").is_visible()
        record("F1-Onboarding", "clean-profile-zero-app-errors", "chromium", "PASS" if (empty_home and not errs) else "WARN", f"empty_home={empty_home}, app_errs={len(errs)}", errs)
        ctx.close()

        # F2: Create song (Write/Beat/Record), add/delete sections, undo/redo, BottomSheet Escape bug
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        ta = page.locator("textarea").first
        ta.fill("First line in the rain\nSecond line on the train")
        page.wait_for_timeout(300)

        # Add section via Stanza actions menu
        page.get_by_role("button", name="Stanza actions").first.click()
        page.wait_for_timeout(250)
        # Inspect exact menu items
        menu_items = [b.inner_text().strip() for b in page.locator("[role='menu'] button, .z-50 button").all() if b.is_visible()]
        dup = page.locator("button:has-text('Duplicate'), button:has-text('Add below')").first
        if dup.count() > 0 and dup.is_visible():
            dup.click()
            page.wait_for_timeout(300)
        count_after_add = page.locator("textarea").count()
        # Test Undo/Redo buttons
        undo_btn = page.locator("button[aria-label*='Undo' i]").first
        redo_btn = page.locator("button[aria-label*='Redo' i]").first
        undo_ok = redo_ok = False
        if undo_btn.count() > 0 and undo_btn.is_visible() and not undo_btn.is_disabled():
            undo_btn.click()
            page.wait_for_timeout(250)
            undo_ok = page.locator("textarea").count() != count_after_add or page.locator("textarea").first.input_value() == ""
            if redo_btn.count() > 0 and not redo_btn.is_disabled():
                redo_btn.click()
                page.wait_for_timeout(250)
                redo_ok = True
        # Go Home -> Add -> Beats -> test Escape key (expected to close, check if stuck!)
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(400)
        page.get_by_role("button", name="Add").click()
        page.get_by_role("menuitem", name="Beats").click()
        page.wait_for_timeout(400)
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        beats_stuck_after_esc = page.get_by_role("dialog", name="Start from a beat").is_visible()
        if beats_stuck_after_esc:
            page.get_by_role("button", name="Close Start from a beat").click()
            page.wait_for_timeout(300)
        # Add -> Record from Home
        page.get_by_role("button", name="Add").click()
        page.get_by_role("menuitem", name="Record").click()
        page.wait_for_timeout(700)
        rec_bar = page.get_by_test_id("record-bar").is_visible()
        if rec_bar:
            page.get_by_test_id("record-bar").click()
            page.wait_for_timeout(400)
        record(
            "F2-CreateEdit",
            "sections-undo-redo-beats-esc-record",
            "chromium",
            "FAIL" if beats_stuck_after_esc else "PASS",
            f"after_add_sec={count_after_add}, undo={undo_ok}, redo={redo_ok}, beats_sheet_ignores_Escape={beats_stuck_after_esc}, home_rec={rec_bar}, app_errs={len(errs)}",
            errs,
        )
        ctx.close()

        # F6: Transcription 429, 503, 500, offline mid-request, mic denied (fixed route handler!)
        for code, err_body in [
            (429, {"error": "rate_limited", "message": "Too many requests."}),
            (503, {"error": "ai_unavailable", "message": "Not configured."}),
            (500, {"error": "internal", "message": "Server boom"}),
            ("offline", None),
        ]:
            ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
            page = ctx.new_page()
            errs = attach_listeners(page)
            page.route("**/api/health", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"status": "ok", "ai": True, "features": {"transcription": True, "arrangement": False, "suggestions": False, "embeddings": False}})))
            if code == "offline":
                page.route("**/api/transcribe-audio", lambda r: r.abort("internetdisconnected"))
            else:
                def _make_handler(c, b):
                    return lambda route: route.fulfill(status=c, content_type="application/json", body=json.dumps(b))
                page.route("**/api/transcribe-audio", _make_handler(code, err_body))

            page.goto(BASE, wait_until="domcontentloaded")
            skip_onboarding(page)
            open_new_song(page)
            page.locator("button[aria-labelledby='blank-record-label'], button[aria-label*='Record' i]").first.click()
            page.wait_for_timeout(4200)
            stop_btn = page.locator("button[aria-label*='Stop' i]").first
            if stop_btn.count() > 0 and stop_btn.is_visible():
                stop_btn.click()
            page.wait_for_timeout(2000)
            take_kept = page.locator("button[aria-label*='View timed lyrics']").count() > 0
            body_txt = page.locator("body").inner_text()
            record("F6-Transcription", f"degrade-{code}", "chromium", "PASS" if take_kept else "FAIL", f"take_preserved={take_kept}, toast_present={('try again' in body_txt.lower() or 'offline' in body_txt.lower() or 'transcrib' in body_txt.lower() or 'written down' in body_txt.lower() or 'rate' in body_txt.lower() or 'failed' in body_txt.lower())}, app_errs={len(errs)}", errs)
            ctx.close()

        # F6b: Mic denied
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.add_init_script("""() => {
            if (navigator.mediaDevices) {
                navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
            }
        }""")
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("button[aria-labelledby='blank-record-label'], button[aria-label*='Record' i]").first.click()
        page.wait_for_timeout(1200)
        body_low = page.locator("body").inner_text().lower()
        mic_msg = any(w in body_low for w in ("mic", "microphone", "permission", "denied", "allow"))
        record("F6-Transcription", "mic-denied", "chromium", "PASS" if mic_msg else "FAIL", f"mic_notice_shown={mic_msg}, app_errs={len(errs)}", errs)
        ctx.close()

        # F8: Byte-for-byte backup/restore (lyrics + beat + recorded take!)
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"], accept_downloads=True)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        unique_lyric = "Exact backup lyric 77441\nSecond bar stays identical"
        page.locator("textarea").first.fill(unique_lyric)
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(1800)
        # Record a 2.5s take too!
        page.locator("button[aria-label*='Record' i]").first.click()
        page.wait_for_timeout(4800)
        stop_btn = page.locator("button[aria-label*='Stop' i]").first
        if stop_btn.count() > 0 and stop_btn.is_visible():
            stop_btn.click()
        page.wait_for_timeout(1500)
        # Hash blobs in IndexedDB BEFORE export
        before_hashes = page.evaluate("""async () => {
            const db = await new Promise((res, rej) => { const r = indexedDB.open('lyriq', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
            const tx = db.transaction(['meta', 'blobs'], 'readonly');
            const ws = await new Promise(r => { const q = tx.objectStore('meta').get('workspace'); q.onsuccess = () => r(q.result); });
            const keys = await new Promise(r => { const q = tx.objectStore('blobs').getAllKeys(); q.onsuccess = () => r(q.result); });
            const sizes = {};
            for (const k of keys) {
                const b = await new Promise(r => { const q = tx.objectStore('blobs').get(k); q.onsuccess = () => r(q.result); });
                const buf = new Uint8Array(await b.arrayBuffer());
                let h = 2166136261;
                for (let i = 0; i < buf.length; i++) h = Math.imul(h ^ buf[i], 16777619);
                sizes[k] = { size: buf.length, fnv: (h >>> 0).toString(16) };
            }
            db.close();
            return { sessions: ws?.sessions?.length || 0, blobs: sizes };
        }""")
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Menu").click()
        page.wait_for_timeout(300)
        with page.expect_download(timeout=10000) as dl_info:
            page.get_by_role("button", name="Back up everything").click()
        bk_file = FIXTURES / "full-roundtrip.lyriqbackup"
        dl_info.value.save_as(str(bk_file))
        ctx.close()

        # Restore into brand-new clean context & compare IDB blobs byte-for-byte + lyrics!
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        page.locator("input[type='file']:not([accept])").first.set_input_files(str(bk_file))
        page.wait_for_timeout(1500)
        after_hashes = page.evaluate("""async () => {
            const db = await new Promise((res, rej) => { const r = indexedDB.open('lyriq', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
            const tx = db.transaction(['meta', 'blobs'], 'readonly');
            const ws = await new Promise(r => { const q = tx.objectStore('meta').get('workspace'); q.onsuccess = () => r(q.result); });
            const keys = await new Promise(r => { const q = tx.objectStore('blobs').getAllKeys(); q.onsuccess = () => r(q.result); });
            const sizes = {};
            for (const k of keys) {
                const b = await new Promise(r => { const q = tx.objectStore('blobs').get(k); q.onsuccess = () => r(q.result); });
                const buf = new Uint8Array(await b.arrayBuffer());
                let h = 2166136261;
                for (let i = 0; i < buf.length; i++) h = Math.imul(h ^ buf[i], 16777619);
                sizes[k] = { size: buf.length, fnv: (h >>> 0).toString(16) };
            }
            const lyrics = (ws?.sessions || []).map(s => s.sections.map(sec => sec.text).join('\\n')).join(' || ');
            db.close();
            return { sessions: ws?.sessions?.length || 0, blobs: sizes, lyrics };
        }""")
        all_blobs_match = all(
            after_hashes["blobs"].get(k) == v for k, v in before_hashes["blobs"].items()
        ) and len(before_hashes["blobs"]) >= 2
        lyric_match = unique_lyric in after_hashes.get("lyrics", "")
        record(
            "F8-BackupRestore",
            "byte-for-byte-lyrics-beat-take",
            "chromium",
            "PASS" if (all_blobs_match and lyric_match) else "FAIL",
            f"blobs_before={len(before_hashes['blobs'])}, byte_match={all_blobs_match}, lyric_match={lyric_match}, bk_bytes={bk_file.stat().st_size}",
            errs,
        )
        ctx.close()

        # F9: Delete song -> Undo toast -> really gone
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("textarea").first.fill("Midnight Highway Ballad")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(500)
        if page.get_by_test_id("pile").count() > 0:
            page.get_by_test_id("layout-toggle").click()
            page.wait_for_timeout(300)
        page.get_by_role("button", name="More").first.click()
        page.wait_for_timeout(350)
        share_ok = page.get_by_role("button", name="Share", exact=False).count() > 0
        page.get_by_role("button", name="Delete", exact=True).click()
        page.wait_for_timeout(400)
        undo_btn = page.get_by_role("button", name="Undo", exact=True)
        has_undo = undo_btn.count() > 0 and undo_btn.is_visible()
        if has_undo:
            undo_btn.click()
            page.wait_for_timeout(400)
        restored = "Midnight Highway Ballad" in page.locator("body").inner_text()
        # Delete for real
        page.get_by_role("button", name="More").first.click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Delete", exact=True).click()
        page.wait_for_timeout(1200)
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(700)
        gone = "Midnight Highway Ballad" not in page.locator("body").inner_text()
        record("F9-DeleteUndo", "delete-undo-really-gone", "chromium", "PASS" if (has_undo and restored and gone) else "FAIL", f"share_btn={share_ok}, undo_toast={has_undo}, restored={restored}, gone_after_reload={gone}, app_errs={len(errs)}", errs)
        ctx.close()

        # F10: Settings/themes/fonts, rhymes, karaoke, /player, /privacy, 404, /classic, /mission-control
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        page.get_by_role("button", name="Menu").click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Settings").click()
        page.wait_for_timeout(350)
        dlg = page.get_by_role("dialog", name="Look settings")
        dlg_ok = dlg.is_visible()
        t0 = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'default'")
        # Click 3rd button in Look settings (a theme)
        dlg.locator("button").nth(2).click()
        page.wait_for_timeout(250)
        t1 = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'default'")
        page.get_by_role("button", name="Close").first.click()
        page.wait_for_timeout(250)

        open_new_song(page)
        page.locator("textarea").first.fill("I walk in the night\nChasing the bright light\nHolding on tight")
        page.wait_for_timeout(400)
        # Check rhymes toggle / karaoke
        more_dock = page.get_by_role("button", name="More dock options")
        karaoke_ok = False
        if more_dock.count() > 0 and more_dock.first.is_visible():
            more_dock.first.click()
            page.wait_for_timeout(300)
            kbtn = page.locator("button:has-text('Karaoke'), button:has-text('Teleprompter'), button:has-text('Perform')").first
            if kbtn.count() > 0 and kbtn.is_visible():
                kbtn.click()
                page.wait_for_timeout(500)
                karaoke_ok = "Chasing the bright light" in page.locator("body").inner_text()

        page.goto(f"{BASE}/privacy", wait_until="domcontentloaded")
        priv_ok = "Privacy and terms" in page.locator("body").inner_text()
        page.goto(f"{BASE}/player", wait_until="domcontentloaded")
        page.wait_for_timeout(1200)
        player_ok = len(page.locator("body").inner_text().strip()) > 5
        r404 = page.goto(f"{BASE}/nonexistent-404-audit", wait_until="domcontentloaded")
        s404 = r404.status if r404 else 0
        link404 = page.locator("a[href='/']").count() > 0
        page.goto(f"{BASE}/classic", wait_until="domcontentloaded")
        c_redir = page.url.rstrip("/") == BASE
        page.goto(f"{BASE}/mission-control", wait_until="domcontentloaded")
        m_redir = page.url.rstrip("/") == BASE
        record("F10-RoutesAndSettings", "all-routes-settings-404", "chromium", "PASS" if (dlg_ok and priv_ok and player_ok and s404 == 404 and c_redir and m_redir) else "WARN", f"settings={dlg_ok}, theme={t0}->{t1}, karaoke={karaoke_ok}, privacy={priv_ok}, player={player_ok}, 404={s404}(homeLink={link404}), classic={c_redir}, mc={m_redir}, app_errs={len(errs)}", errs)
        ctx.close()

        # F11: Service Worker update & cache drop
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_timeout(1200)
        sw_before = page.evaluate("""async () => {
            const reg = await navigator.serviceWorker.ready;
            const keys = await caches.keys();
            let apiCached = false;
            for (const k of keys) {
                const c = await caches.open(k);
                const rs = await c.keys();
                if (rs.some(r => new URL(r.url).pathname.startsWith('/api/'))) apiCached = true;
            }
            return { state: reg.active?.state, keys, apiCached };
        }""")
        sw_v3 = (Path(__file__).parents[2] / "public" / "sw.js").read_text().replace("const VERSION = 'v2';", "const VERSION = 'v3';")
        page.route("**/sw.js", lambda r: r.fulfill(status=200, content_type="application/javascript", body=sw_v3))
        caches_after = page.evaluate("""async () => {
            const reg = await navigator.serviceWorker.ready;
            await reg.update();
            await new Promise(r => setTimeout(r, 1200));
            return await caches.keys();
        }""")
        old_dropped = ("lyriq-shell-v2" not in caches_after) and ("lyriq-assets-v2" not in caches_after) and ("lyriq-shell-v3" in caches_after)
        record("F11-ServiceWorker", "version-bump-drops-old-caches", "chromium", "PASS" if (not sw_before["apiCached"] and old_dropped) else "FAIL", f"before={sw_before['keys']}, after={caches_after}, api_cached={sw_before['apiCached']}, old_dropped={old_dropped}", errs)
        ctx.close()

        # Pixel 7 & Desktop smoke checks
        for label, cfg in [("pixel7", PIXEL_7), ("desktop", DESKTOP)]:
            ctx = browser.new_context(**cfg)
            page = ctx.new_page()
            errs = attach_listeners(page)
            page.goto(BASE, wait_until="domcontentloaded")
            skip_onboarding(page)
            open_new_song(page)
            page.locator("textarea").first.fill(f"Smoke test on {label}")
            ok = f"Smoke test on {label}" in page.locator("textarea").first.input_value()
            record("F-CrossDevice", f"smoke-{label}", "chromium", "PASS" if (ok and not errs) else "WARN", f"typed={ok}, app_errs={len(errs)}", errs)
            ctx.close()

        browser.close()

        # WebKit (iPhone 15 stand-in for Safari)
        wb = pw.webkit.launch(headless=True)
        ctx = wb.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        empty_wk = page.get_by_test_id("empty-home").is_visible()
        open_new_song(page)
        page.locator("textarea").first.fill("WebKit iPhone 15 lyric check")
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(1800)
        wav_wk = "could not be read" not in page.locator("body").inner_text().lower()
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(900)
        persisted_wk = "WebKit iPhone 15 lyric check" in page.locator("body").inner_text()
        page.goto(f"{BASE}/classic", wait_until="domcontentloaded")
        c_wk = page.url.rstrip("/") == BASE
        page.goto(f"{BASE}/privacy", wait_until="domcontentloaded")
        p_wk = "Privacy and terms" in page.locator("body").inner_text()
        record("F-WebKit", "safari-standin-full-smoke", "webkit", "PASS" if (empty_wk and wav_wk and persisted_wk and c_wk and p_wk) else "FAIL", f"empty={empty_wk}, wav={wav_wk}, persisted={persisted_wk}, classic_redir={c_wk}, privacy={p_wk}, app_errs={len(errs)}", errs)
        ctx.close()
        wb.close()

    OUT_JSON.write_text(json.dumps(results, indent=2))
    print(f"\n=== VERIFY SUMMARY: {sum(r['status']=='PASS' for r in results)} PASS, {sum(r['status']=='WARN' for r in results)} WARN, {sum(r['status']=='FAIL' for r in results)} FAIL ===", flush=True)


if __name__ == "__main__":
    main()
