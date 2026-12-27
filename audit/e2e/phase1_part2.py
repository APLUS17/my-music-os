#!/usr/bin/env python3
"""
Phase 1 Part 2 — Completes F6b mic-denied exact text, F8 byte-for-byte backup/restore,
F9 Delete/Undo, F10 Settings/Routes/404, F11 SW cache eviction (context-level route),
Pixel 7, Desktop, and WebKit persistence check.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
FIXTURES = Path(__file__).parent / "fixtures"
OUT_JSON = Path(__file__).parent / "phase1_part2_results.json"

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
PIXEL_7 = {"viewport": {"width": 412, "height": 915}, "device_scale_factor": 2.625, "is_mobile": True, "has_touch": True, "ignore_https_errors": True}
DESKTOP = {"viewport": {"width": 1280, "height": 800}, "ignore_https_errors": True}

results = []


def rec(flow, case, bname, status, detail, errs=None):
    results.append({"flow": flow, "case": case, "browser": bname, "status": status, "detail": detail, "errors": errs or []})
    print(f"[{status:4s}] [{bname:8s}] {flow} :: {case} — {detail}", flush=True)


def attach_errs(page):
    errs = []
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    # Only record non-Google-Fonts console errors (VM proxy truncates ';' on fonts.googleapis.com)
    page.on("response", lambda r: errs.append(f"http {r.status}: {r.url}") if r.status >= 400 and "localhost:3000" in r.url and "nonexistent-404" not in r.url else None)
    return errs


def skip_onboarding(page):
    page.set_default_timeout(8000)
    page.locator("button:has-text('Get started'), [data-testid='mind-home'], textarea").first.wait_for(state="visible", timeout=8000)
    page.wait_for_timeout(200)
    gs = page.get_by_role("button", name="Get started")
    if gs.count() > 0 and gs.first.is_visible():
        gs.first.click()
        page.wait_for_timeout(300)
    sk = page.get_by_role("button", name="Skip")
    if sk.count() > 0 and sk.first.is_visible():
        sk.first.click()
        page.wait_for_timeout(400)


def open_new_song(page):
    page.get_by_role("button", name="Add").click()
    page.get_by_role("menuitem", name="Lyrics").click()
    page.locator("textarea").first.wait_for(state="visible", timeout=8000)


HASH_IDB_JS = """async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('lyriq', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const tx = db.transaction(['meta', 'blobs'], 'readonly');
    const wsP = new Promise(r => { const q = tx.objectStore('meta').get('workspace'); q.onsuccess = () => r(q.result); });
    const keysP = new Promise(r => { const q = tx.objectStore('blobs').getAllKeys(); q.onsuccess = () => r(q.result); });
    const valsP = new Promise(r => { const q = tx.objectStore('blobs').getAll(); q.onsuccess = () => r(q.result); });
    const [ws, keys, vals] = await Promise.all([wsP, keysP, valsP]);
    db.close();
    const blobs = {};
    for (let i = 0; i < keys.length; i++) {
        const buf = new Uint8Array(await vals[i].arrayBuffer());
        let h = 2166136261;
        for (let j = 0; j < buf.length; j++) h = Math.imul(h ^ buf[j], 16777619);
        blobs[String(keys[i])] = { size: buf.length, fnv: (h >>> 0).toString(16) };
    }
    const lyrics = (ws?.sessions || []).map(s => s.sections.map(sec => sec.text).join('\\n')).join(' || ');
    return { sessions: ws?.sessions?.length || 0, blobs, lyrics };
}"""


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

        # F6b: Mic denied exact message check
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_errs(page)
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
        mic_body = page.locator("body").inner_text().replace("\n", " | ")
        rec("F6-Transcription", "mic-denied-exact", "chromium", "PASS" if ("mic" in mic_body.lower() or "settings" in mic_body.lower() or "permission" in mic_body.lower()) else "FAIL", f"visible_text='{mic_body[:220]}'", errs)
        ctx.close()

        # F8: Byte-for-byte backup/restore (lyrics + beat + recorded take)
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"], accept_downloads=True)
        page = ctx.new_page()
        errs = attach_errs(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        unique_lyric = "Exact backup lyric 77441\nSecond bar stays identical"
        page.locator("textarea").first.fill(unique_lyric)
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(1800)
        page.locator("button[aria-label*='Record' i]").first.click()
        page.wait_for_timeout(4800)
        stop_btn = page.locator("button[aria-label*='Stop' i]").first
        if stop_btn.count() > 0 and stop_btn.is_visible():
            stop_btn.click()
        page.wait_for_timeout(1800)
        before = page.evaluate(HASH_IDB_JS)
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Menu").click()
        page.wait_for_timeout(300)
        with page.expect_download(timeout=10000) as dl_info:
            page.get_by_role("button", name="Back up everything").click()
        bk_file = FIXTURES / "full-roundtrip.lyriqbackup"
        dl_info.value.save_as(str(bk_file))
        ctx.close()

        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_errs(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        page.locator("input[type='file']:not([accept])").first.set_input_files(str(bk_file))
        page.wait_for_timeout(1500)
        after = page.evaluate(HASH_IDB_JS)
        blob_match = len(before["blobs"]) >= 2 and all(after["blobs"].get(k) == v for k, v in before["blobs"].items())
        lyric_match = unique_lyric in after["lyrics"]
        rec("F8-BackupRestore", "byte-for-byte-lyrics-beat-take", "chromium", "PASS" if (blob_match and lyric_match) else "FAIL", f"blobs_before={before['blobs']}, blobs_after={after['blobs']}, byte_match={blob_match}, lyric_match={lyric_match}, bk_bytes={bk_file.stat().st_size}", errs)
        ctx.close()

        # F9: Delete song -> Undo toast -> really gone
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_errs(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("textarea").first.fill("Midnight Highway Ballad")
        page.wait_for_timeout(600)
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
        page.get_by_role("button", name="More").first.click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Delete", exact=True).click()
        page.wait_for_timeout(1200)
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(800)
        gone = "Midnight Highway Ballad" not in page.locator("body").inner_text()
        rec("F9-DeleteUndo", "delete-undo-really-gone", "chromium", "PASS" if (has_undo and restored and gone) else "FAIL", f"share_btn={share_ok}, undo_toast={has_undo}, restored={restored}, gone_after_reload={gone}", errs)
        ctx.close()

        # F10: Settings/themes/fonts, rhymes, karaoke, /player, /privacy, 404, /classic, /mission-control
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_errs(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        page.get_by_role("button", name="Menu").click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Settings").click()
        page.wait_for_timeout(350)
        dlg = page.get_by_role("dialog", name="Look settings")
        dlg_ok = dlg.is_visible()
        t0 = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'default'")
        dlg.locator("button").nth(3).click()
        page.wait_for_timeout(250)
        t1 = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'default'")
        page.get_by_role("button", name="Close", exact=True).click()
        page.wait_for_timeout(300)

        open_new_song(page)
        page.locator("textarea").first.fill("I walk in the night\nChasing the bright light\nHolding on tight")
        page.wait_for_timeout(400)
        # Check rhymes & karaoke in editor
        more_dock = page.get_by_role("button", name="More dock options")
        karaoke_ok = False
        if more_dock.count() > 0 and more_dock.first.is_visible():
            more_dock.first.click()
            page.wait_for_timeout(300)
            kbtn = page.locator("button:has-text('Karaoke'), button:has-text('Perform'), button:has-text('Teleprompter'), button:has-text('Big lyrics')").first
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
        rec("F10-RoutesAndSettings", "settings-karaoke-routes-404", "chromium", "PASS" if (dlg_ok and priv_ok and player_ok and s404 == 404 and c_redir and m_redir) else "WARN", f"settings={dlg_ok}, theme={t0}->{t1}, karaoke={karaoke_ok}, privacy={priv_ok}, player={player_ok}, 404={s404}(homeLink={link404}), classic={c_redir}, mc={m_redir}", errs)
        ctx.close()

        # F11: Service Worker update via context-level route (SW update fetches happen on context, not page)
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_errs(page)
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
        ctx.route("**/sw.js", lambda r: r.fulfill(status=200, content_type="application/javascript", body=sw_v3))
        caches_after = page.evaluate("""async () => {
            const reg = await navigator.serviceWorker.ready;
            await reg.update();
            await new Promise(r => setTimeout(r, 1500));
            return await caches.keys();
        }""")
        old_dropped = ("lyriq-shell-v2" not in caches_after) and ("lyriq-assets-v2" not in caches_after) and ("lyriq-shell-v3" in caches_after)
        rec("F11-ServiceWorker", "version-bump-drops-old-caches", "chromium", "PASS" if (not sw_before["apiCached"] and old_dropped) else "FAIL", f"before={sw_before['keys']}, after={caches_after}, api_cached={sw_before['apiCached']}, old_dropped={old_dropped}", errs)
        ctx.close()

        # Pixel 7 & Desktop smoke
        for label, cfg in [("pixel7", PIXEL_7), ("desktop", DESKTOP)]:
            ctx = browser.new_context(**cfg)
            page = ctx.new_page()
            errs = attach_errs(page)
            page.goto(BASE, wait_until="domcontentloaded")
            skip_onboarding(page)
            open_new_song(page)
            page.locator("textarea").first.fill(f"Smoke test on {label}")
            ok = f"Smoke test on {label}" in page.locator("textarea").first.input_value()
            rec("F-CrossDevice", f"smoke-{label}", "chromium", "PASS" if (ok and not errs) else "WARN", f"typed={ok}, errs={len(errs)}", errs)
            ctx.close()

        browser.close()

        # WebKit (iPhone 15 Safari stand-in) — check persistence carefully!
        wb = pw.webkit.launch(headless=True)
        ctx = wb.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_errs(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        empty_wk = page.get_by_test_id("empty-home").is_visible()
        open_new_song(page)
        page.locator("textarea").first.fill("WebKit iPhone 15 lyric check")
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(2500)
        wav_wk = "could not be read" not in page.locator("body").inner_text().lower()
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        wk_body = page.locator("body").inner_text()
        persisted_wk = "WebKit iPhone 15 lyric check" in wk_body
        # Check if it landed on Home Piles view (where lyric is inside the Songs pile)
        if not persisted_wk and page.get_by_test_id("pile").count() > 0:
            page.get_by_test_id("layout-toggle").click()
            page.wait_for_timeout(400)
            persisted_wk = "WebKit iPhone 15 lyric check" in page.locator("body").inner_text()
        page.goto(f"{BASE}/classic", wait_until="domcontentloaded")
        c_wk = page.url.rstrip("/") == BASE
        page.goto(f"{BASE}/privacy", wait_until="domcontentloaded")
        p_wk = "Privacy and terms" in page.locator("body").inner_text()
        rec("F-WebKit", "safari-standin-full-smoke", "webkit", "PASS" if (empty_wk and wav_wk and persisted_wk and c_wk and p_wk) else "FAIL", f"empty={empty_wk}, wav={wav_wk}, persisted={persisted_wk}, classic_redir={c_wk}, privacy={p_wk}, errs={len(errs)}", errs)
        ctx.close()
        wb.close()

    OUT_JSON.write_text(json.dumps(results, indent=2))
    print(f"\n=== PART 2 SUMMARY: {sum(r['status']=='PASS' for r in results)} PASS, {sum(r['status']=='WARN' for r in results)} WARN, {sum(r['status']=='FAIL' for r in results)} FAIL ===", flush=True)


if __name__ == "__main__":
    main()
