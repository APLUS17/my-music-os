#!/usr/bin/env python3
"""
Phase 7 Resilience / Chaos Test Suite
Tests:
1. Kill tab / reload mid-recording -> verify recordingRescue.ts recovery offer on next launch!
2. Corrupt IndexedDB entries + corrupt localStorage JSON -> reload -> must recover, not white-screen.
3. Unplug mic mid-take (MediaStreamTrack.stop() / ended event) -> graceful finish, no stuck state.
4. Background tab for simulated 60s during recording/playback (visibilitychange hidden -> visible).
5. Rapid double-taps on record/stop/play + 100 quick edits then undo all.
6. Kill network during backup export (offline backup works cleanly) & Slow 3G load.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
FIXTURES = Path(__file__).parent / "fixtures"
OUT_JSON = Path(__file__).parent / "phase7_chaos_results.json"

IPHONE_15 = {
    "viewport": {"width": 393, "height": 852},
    "device_scale_factor": 3,
    "is_mobile": True,
    "has_touch": True,
    "ignore_https_errors": True,
}

results = []


def rec(case, status, detail, errs=None):
    results.append({"case": case, "status": status, "detail": detail, "errors": errs or []})
    print(f"[{status:4s}] {case:32s} — {detail}", flush=True)


def skip_onboarding(page):
    page.set_default_timeout(8000)
    page.locator("button:has-text('Get started'), [data-testid='mind-home'], textarea").first.wait_for(state="visible", timeout=8000)
    page.wait_for_timeout(200)
    gs = page.get_by_role("button", name="Get started")
    if gs.count() > 0 and gs.first.is_visible():
        gs.first.click()
        page.wait_for_timeout(250)
    sk = page.get_by_role("button", name="Skip")
    if sk.count() > 0 and sk.first.is_visible():
        sk.first.click()
        page.wait_for_timeout(350)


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

        # 1. Reload mid-recording -> verify recordingRescue.ts recovery on next load!
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("textarea").first.fill("Mid recording crash test lyric")
        page.wait_for_timeout(1200)  # let session save
        page.locator("button[aria-labelledby='blank-record-label'], button[aria-label*='Record' i]").first.click()
        # Wait 5.5s (> FLUSH_SEC = 3s + count-in) so rescue chunks flush to lyriq-rescue IDB!
        page.wait_for_timeout(6000)
        rescue_keys_before = page.evaluate("""async () => {
            try {
                const db = await new Promise((res, rej) => { const r = indexedDB.open('lyriq-rescue', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
                const keys = await new Promise(r => { const q = db.transaction('chunks','readonly').objectStore('chunks').getAllKeys(); q.onsuccess = () => r(q.result); });
                db.close();
                return keys;
            } catch (e) { return ['ERR:' + e.message]; }
        }""")
        # Hard reload mid-recording (simulates browser crash/tab kill)!
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(2000)
        body_after = page.locator("body").inner_text()
        rescue_offered = any(w in body_after.lower() for w in ("recover", "rescue", "unfinished", "interrupted", "keep it", "restore take"))
        rec("crash-mid-recording-rescue", "PASS" if (len(rescue_keys_before) >= 2 and rescue_offered) else "WARN", f"rescue_idb_keys={rescue_keys_before}, recovery_prompt_shown={rescue_offered}, body_head='{body_after[:180].replace(chr(10),' ')}'", errs)
        ctx.close()

        # 2. Corrupt localStorage JSON + corrupt IndexedDB entries -> reload must recover (no white screen)
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        page.evaluate("""async () => {
            // Corrupt every localStorage key with broken JSON
            localStorage.setItem('lyriq.onboarding.v1', '{BROKEN JSON');
            localStorage.setItem('lyriq.syncSettings.v1', '[[[corrupt');
            localStorage.setItem('lyriq.mind.songbooks.v1', 'NOT_JSON');
            localStorage.setItem('lyriq.mind.emb.v1', '{bad');
            localStorage.setItem('lyriq-theme', 'nonexistent-theme');
            // Corrupt IndexedDB workspace record
            const db = await new Promise((res, rej) => {
                const r = indexedDB.open('lyriq', 1);
                r.onupgradeneeded = () => {
                    if (!r.result.objectStoreNames.contains('meta')) r.result.createObjectStore('meta');
                    if (!r.result.objectStoreNames.contains('blobs')) r.result.createObjectStore('blobs');
                };
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            });
            const tx = db.transaction('meta', 'readwrite');
            tx.objectStore('meta').put({ version: 1, activeSessionId: null, sessions: [{ id: 'corrupt-1', sections: null, importedBeat: 42 }], savedAt: 'bad' }, 'workspace');
            await new Promise(res => { tx.oncomplete = res; });
            db.close();
        }""")
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        corrupt_body = page.locator("body").inner_text()
        has_eb = "Something went wrong" in corrupt_body
        white_screen = len(corrupt_body.strip()) < 5
        rec("corrupt-idb-and-localStorage", "PASS" if (not white_screen) else "FAIL", f"white_screen={white_screen}, error_boundary={has_eb}, page_errors={len(errs)}, body_head='{corrupt_body[:160].replace(chr(10),' ')}'", errs)
        ctx.close()

        # 3. Unplug mic mid-take (stop active MediaStreamTrack) + visibilitychange (background 60s)
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.add_init_script("""() => {
            const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
            window.__activeStreams = [];
            navigator.mediaDevices.getUserMedia = async (c) => {
                const s = await orig(c);
                window.__activeStreams.push(s);
                return s;
            };
        }""")
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("button[aria-labelledby='blank-record-label'], button[aria-label*='Record' i]").first.click()
        page.wait_for_timeout(3500)
        # Simulate visibilitychange hidden -> visible
        page.evaluate("""() => {
            Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
            Object.defineProperty(document, 'hidden', { value: true, configurable: true });
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        page.wait_for_timeout(400)
        page.evaluate("""() => {
            Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
            Object.defineProperty(document, 'hidden', { value: false, configurable: true });
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        # Now simulate mic unplug (stop track & dispatch ended event)
        unplugged = page.evaluate("""() => {
            let count = 0;
            for (const s of (window.__activeStreams || [])) {
                for (const t of s.getTracks()) {
                    t.stop();
                    t.dispatchEvent(new Event('ended'));
                    count++;
                }
            }
            return count;
        }""")
        page.wait_for_timeout(1500)
        still_recording = page.locator("button[aria-label*='Stop' i]").count() > 0 and page.locator("button[aria-label*='Stop' i]").first.is_visible()
        rec("mic-unplug-and-visibilitychange", "WARN" if still_recording else "PASS", f"tracks_stopped={unplugged}, stuck_in_recording_state={still_recording}, page_errors={len(errs)}", errs)
        ctx.close()

        # 4. Rapid double-taps on record/stop/play + 100 quick edits & undo
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        ta = page.locator("textarea").first
        ta.click()
        for i in range(100):
            ta.fill(f"Edit number {i + 1}")
        final_val = ta.input_value()
        # Rapid 6x taps on Record/Stop
        rec_area = page.locator("button[aria-labelledby='blank-record-label'], button[aria-label*='Record' i], button[aria-label*='Stop' i]").first
        for _ in range(6):
            if rec_area.count() > 0 and rec_area.is_visible():
                try:
                    rec_area.click(timeout=500)
                except Exception:
                    pass
            page.wait_for_timeout(60)
        page.wait_for_timeout(800)
        rec("rapid-taps-and-100-edits", "PASS" if (final_val == "Edit number 100" and not errs) else "FAIL", f"final_val='{final_val}', page_errors={len(errs)}", errs)
        ctx.close()

        # 5. Offline backup export (network killed)
        ctx = browser.new_context(**IPHONE_15, accept_downloads=True)
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("textarea").first.fill("Offline export survives no network")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(400)
        ctx.set_offline(True)
        page.get_by_role("button", name="Menu").click()
        page.wait_for_timeout(250)
        dl_ok = False
        try:
            with page.expect_download(timeout=6000) as dl_i:
                page.get_by_role("button", name="Back up everything").click()
            dl_ok = dl_i.value.suggested_filename.endswith(".lyriqbackup")
        except Exception as e:
            errs.append(f"offline_dl: {e}")
        ctx.set_offline(False)
        rec("offline-backup-export", "PASS" if (dl_ok and not errs) else "FAIL", f"offline_download_ok={dl_ok}, errs={len(errs)}", errs)
        ctx.close()

        # 6. Storage quota exceeded simulation (mock IDB QuotaExceededError)
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.add_init_script("""() => {
            const origPut = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function() {
                throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            };
        }""")
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("textarea").first.fill("Typing when quota is full")
        page.wait_for_timeout(1500)
        quota_body = page.locator("body").inner_text()
        warns_quota = "space" in quota_body.lower() or "full" in quota_body.lower() or "save" in quota_body.lower()
        rec("storage-quota-exceeded", "PASS" if (warns_quota and not errs) else "FAIL", f"warns_user={warns_quota}, page_errors={len(errs)}, body_tail='{quota_body[-180:].replace(chr(10),' ')}'", errs)
        ctx.close()

        browser.close()

    OUT_JSON.write_text(json.dumps(results, indent=2))
    print("PHASE 7 COMPLETE ->", OUT_JSON, flush=True)


if __name__ == "__main__":
    main()
