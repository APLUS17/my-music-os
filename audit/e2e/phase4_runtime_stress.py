#!/usr/bin/env python3
"""Phase 4 Part 2: Runtime stress test (20 songs, 5-min beat, 10 takes, 300 lines) under 4x CPU throttle."""
import json
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
FIXTURES = Path(__file__).parent / "fixtures"
OUT_JSON = Path(__file__).parent / "phase4_runtime_results.json"

IPHONE_15 = {
    "viewport": {"width": 393, "height": 852},
    "device_scale_factor": 3,
    "is_mobile": True,
    "has_touch": True,
    "ignore_https_errors": True,
}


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
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        cdp = ctx.new_cdp_session(page)
        page.goto(BASE, wait_until="domcontentloaded")
        page.locator("button:has-text('Get started')").wait_for(state="visible", timeout=10000)
        page.get_by_role("button", name="Get started").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="Skip").click()
        page.wait_for_timeout(300)

        # Seed 20 songs + 5-min beat + 10 takes + 300 lines
        seed_info = page.evaluate("""async () => {
            const db = await new Promise((res, rej) => {
                const r = indexedDB.open('lyriq', 1);
                r.onupgradeneeded = () => {
                    if (!r.result.objectStoreNames.contains('meta')) r.result.createObjectStore('meta');
                    if (!r.result.objectStoreNames.contains('blobs')) r.result.createObjectStore('blobs');
                };
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            });
            const sr = 16000, secs = 300, numSamples = sr * secs;
            const buf = new ArrayBuffer(44 + numSamples * 2);
            const dv = new DataView(buf);
            const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
            ws(0, 'RIFF'); dv.setUint32(4, 36 + numSamples * 2, true); ws(8, 'WAVE');
            ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
            dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
            ws(36, 'data'); dv.setUint32(40, numSamples * 2, true);
            const beatBlob = new Blob([buf], { type: 'audio/wav' });
            const takeBuf = new ArrayBuffer(44 + 16000 * 20 * 2);
            const takeBlob = new Blob([takeBuf], { type: 'audio/wav' });

            const lines300 = Array.from({ length: 300 }, (_, i) => `Bar ${i + 1}: walking down the neon avenue under rain`).join('\\n');
            const now = Date.now();
            const takes10 = Array.from({ length: 10 }, (_, i) => ({
                id: `stress-take-${i}`,
                timestamp: 'Just now',
                duration: 20,
                beatOffsetSec: i * 4,
                blobKey: `take:stress-take-${i}`,
                waveform: Array(48).fill(0.4),
            }));
            const sessions = Array.from({ length: 20 }, (_, i) => ({
                id: `stress-song-${i}`,
                title: i === 0 ? 'Heavy Stress Song' : `Library Song ${i + 1}`,
                isCustomTitle: true,
                updatedAt: 'Just now',
                updatedAtTimestamp: now - i * 3600_000,
                createdAt: now - i * 3600_000,
                bpm: 120,
                importedBeat: i === 0 ? {
                    id: 'stress-beat-0', name: '5 Min Stress Beat', duration: 300,
                    waveform: Array(90).fill(0.5), bpm: 120, gridOriginSec: 0, mimeType: 'audio/wav',
                    createdAt: now, blobKey: 'beat:stress-beat-0'
                } : null,
                sections: [{
                    id: `sec-${i}-0`, type: 'verse', repetitions: 1, isLooping: false,
                    text: i === 0 ? lines300 : `Short verse for song ${i + 1}\\nLine two`,
                    voiceNotes: i === 0 ? takes10 : [],
                }],
            }));
            const tx = db.transaction(['meta', 'blobs'], 'readwrite');
            tx.objectStore('blobs').put(beatBlob, 'beat:stress-beat-0');
            for (const t of takes10) tx.objectStore('blobs').put(takeBlob, t.blobKey);
            tx.objectStore('meta').put({
                version: 1, activeSessionId: 'stress-song-0', sessions,
                beats: [sessions[0].importedBeat], savedAt: now
            }, 'workspace');
            await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
            db.close();
            const est = await navigator.storage?.estimate?.();
            return { beatBytes: beatBlob.size, takeBytes: takeBlob.size, storageUsageMB: est?.usage ? +(est.usage / 1048576).toFixed(2) : null };
        }""")

        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(1800)

        # Scroll FPS on 20-song Home (if still on Home)
        scroll_fps = None
        if page.get_by_test_id("mind-home").count() > 0:
            if page.get_by_test_id("pile").count() > 0:
                page.get_by_test_id("layout-toggle").click()
                page.wait_for_timeout(300)
            scroll_fps = page.evaluate("""async () => {
                const el = document.querySelector('[data-testid="everything"]');
                if (!el) return null;
                let frames = 0;
                const start = performance.now();
                return await new Promise(resolve => {
                    function step(now) {
                        frames++;
                        el.scrollTop = ((now - start) / 1000) * 600;
                        if (now - start < 1000) requestAnimationFrame(step);
                        else resolve(Math.round(frames * 1000 / (now - start)));
                    }
                    requestAnimationFrame(step);
                });
            }""")
            page.get_by_test_id("card").filter(has_text="Heavy Stress Song").first.click()
            page.locator("textarea").first.wait_for(state="visible", timeout=10000)
            page.wait_for_timeout(600)

        heap_before = cdp.send("Runtime.getHeapUsage")

        # Typing latency on 300-line textarea (4x CPU throttle!)
        ta = page.locator("textarea").first
        ta.click()
        page.wait_for_timeout(200)
        latencies = []
        for ch in "Testing typing latency on 300!":
            t0 = time.perf_counter()
            page.keyboard.type(ch)
            page.evaluate("() => new Promise(r => requestAnimationFrame(r))")
            latencies.append(round((time.perf_counter() - t0) * 1000, 1))
        ls = sorted(latencies)
        typing_stats = {"p50_ms": ls[len(ls)//2], "p95_ms": ls[int(len(ls)*0.95)], "max_ms": ls[-1]}

        # Long tasks during simultaneous beat play + recording (4x CPU)
        page.evaluate("""() => {
            window.__recLT = [];
            window.__recObs = new PerformanceObserver(l => { for (const e of l.getEntries()) window.__recLT.push(Math.round(e.duration)); });
            window.__recObs.observe({ type: 'longtask', buffered: false });
        }""")
        t_rec = time.perf_counter()
        page.locator("button[aria-label*='Record' i]").first.click()
        page.locator("button[aria-label*='Stop' i]").first.wait_for(state="visible", timeout=6000)
        tap_rec_ms = round((time.perf_counter() - t_rec) * 1000)
        page.wait_for_timeout(5500)
        stop_btn = page.locator("button[aria-label*='Stop' i]").first
        if stop_btn.count() > 0 and stop_btn.is_visible():
            stop_btn.click()
        page.wait_for_timeout(1500)
        rec_lt = page.evaluate("() => { window.__recObs?.disconnect(); return window.__recLT; }")

        # Long tasks during beat sectioning (64s beat, 4x CPU)
        page.evaluate("""() => {
            window.__secLT = [];
            window.__secObs = new PerformanceObserver(l => { for (const e of l.getEntries()) window.__secLT.push(Math.round(e.duration)); });
            window.__secObs.observe({ type: 'longtask', buffered: false });
        }""")
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-120bpm-trap.wav"))
        page.wait_for_timeout(6000)
        sec_lt = page.evaluate("() => { window.__secObs?.disconnect(); return window.__secLT; }")

        # Heap after
        heap_after = cdp.send("Runtime.getHeapUsage")

        # Also measure 1 song with 1 beat (5-min) + 5 takes storage growth
        res = {
            "seed": seed_info,
            "scroll_fps_20songs_4xcpu": scroll_fps,
            "typing_300lines_4xcpu": typing_stats,
            "tap_record_to_ui_ms": tap_rec_ms,
            "recording_longtasks_ms": rec_lt,
            "recording_max_longtask_ms": max(rec_lt) if rec_lt else 0,
            "sectioning_longtasks_ms": sec_lt,
            "sectioning_max_longtask_ms": max(sec_lt) if sec_lt else 0,
            "heap_before_mb": round(heap_before["usedSize"] / 1048576, 2),
            "heap_after_mb": round(heap_after["usedSize"] / 1048576, 2),
            "heap_delta_mb": round((heap_after["usedSize"] - heap_before["usedSize"]) / 1048576, 2),
        }
        OUT_JSON.write_text(json.dumps(res, indent=2))
        print("RUNTIME_STRESS:", json.dumps(res, indent=2), flush=True)
        ctx.close()
        browser.close()


if __name__ == "__main__":
    main()
