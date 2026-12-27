#!/usr/bin/env python3
"""
Phase 4 Performance Benchmark Suite (Playwright + CDP)
Measures:
1. Cold / Repeat / Offline load on Desktop & Mobile (4x CPU throttle, 4G & Fast 3G)
2. Runtime stress: 20 songs, 5-min beat, 10 takes, 300 lines -> typing latency, scroll FPS,
   JS heap before/after, Long Tasks during beat sectioning & simultaneous play+record.
3. Audio pipeline: tap-record to recording state latency, storage size per song (beat + 5 takes).
"""
import json
import math
import struct
import time
import wave
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
FIXTURES = Path(__file__).parent / "fixtures"
OUT_JSON = Path(__file__).parent / "phase4_perf_results.json"

IPHONE_15 = {
    "viewport": {"width": 393, "height": 852},
    "device_scale_factor": 3,
    "is_mobile": True,
    "has_touch": True,
    "ignore_https_errors": True,
}
DESKTOP = {"viewport": {"width": 1280, "height": 800}, "ignore_https_errors": True}


def make_5min_wav(path: Path):
    if path.exists() and path.stat().st_size > 1_000_000:
        return
    # 5 min @ 16 kHz mono 16-bit PCM = 9.6 MB
    sr = 16000
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        one_bar = bytearray(sr * 2 * 2)  # 2s bar @ 120 BPM
        for i in range(sr * 2):
            t = i / sr
            beat_pos = (t * 2.0) % 1.0
            kick = math.sin(2 * math.pi * 60 * beat_pos) * math.exp(-beat_pos * 25) * 0.6 if beat_pos < 0.2 else 0
            pad = math.sin(2 * math.pi * 110 * t) * 0.15
            struct.pack_into("<h", one_bar, i * 2, max(-32767, min(32767, int((kick + pad) * 32767))))
        for _ in range(150):  # 300s = 5 min
            wf.writeframes(one_bar)


def measure_load(browser, label, ctx_opts, cpu_rate=1, net_profile=None, offline=False, reuse_ctx=None):
    ctx = reuse_ctx or browser.new_context(**ctx_opts)
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    if cpu_rate > 1:
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": cpu_rate})
    if net_profile:
        cdp.send("Network.enable")
        cdp.send("Network.emulateNetworkConditions", net_profile)
    if offline:
        ctx.set_offline(True)

    # Track network JS transfer sizes
    js_bytes = {"total": 0, "count": 0}
    def on_resp(r):
        if "localhost:3000" in r.url and r.url.endswith(".js"):
            try:
                js_bytes["total"] += len(r.body())
                js_bytes["count"] += 1
            except Exception:
                pass
    page.on("response", on_resp)

    page.add_init_script("""() => {
        window.__perf = { lcp: 0, cls: 0, fcp: 0, longTasks: [] };
        try {
            new PerformanceObserver(l => {
                for (const e of l.getEntries()) window.__perf.lcp = Math.max(window.__perf.lcp, e.startTime);
            }).observe({ type: 'largest-contentful-paint', buffered: true });
            new PerformanceObserver(l => {
                for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value;
            }).observe({ type: 'layout-shift', buffered: true });
            new PerformanceObserver(l => {
                for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__perf.fcp = e.startTime;
            }).observe({ type: 'paint', buffered: true });
            new PerformanceObserver(l => {
                for (const e of l.getEntries()) window.__perf.longTasks.push(Math.round(e.duration));
            }).observe({ type: 'longtask', buffered: true });
        } catch {}
    }""")

    t0 = time.perf_counter()
    page.goto(BASE, wait_until="domcontentloaded", timeout=25000)
    page.locator("button:has-text('Get started'), [data-testid='mind-home'], textarea").first.wait_for(state="visible", timeout=25000)
    usable_ms = round((time.perf_counter() - t0) * 1000)
    page.wait_for_timeout(1200)
    metrics = page.evaluate("""() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const paints = performance.getEntriesByType('paint');
        const fcpEntry = paints.find(p => p.name === 'first-contentful-paint');
        const base = window.__perf || { lcp: 0, cls: 0, fcp: 0, longTasks: [] };
        return {
            lcp: base.lcp || (fcpEntry ? fcpEntry.startTime : 0),
            fcp: base.fcp || (fcpEntry ? fcpEntry.startTime : 0),
            cls: base.cls || 0,
            longTasks: base.longTasks || [],
            ttfb_ms: nav ? Math.round(nav.responseStart) : 0,
        };
    }""")
    metrics["usable_ms"] = usable_ms
    metrics["js_raw_kb"] = round(js_bytes["total"] / 1024, 1)
    metrics["js_chunks"] = js_bytes["count"]
    metrics["lcp_ms"] = round(metrics.pop("lcp"), 1)
    metrics["fcp_ms"] = round(metrics.pop("fcp"), 1)
    metrics["cls"] = round(metrics["cls"], 4)
    metrics["max_longtask_ms"] = max(metrics["longTasks"]) if metrics["longTasks"] else 0
    metrics["tbt_approx_ms"] = sum(max(0, d - 50) for d in metrics["longTasks"])
    print(f"[LOAD] {label:24s} | usable={usable_ms}ms | FCP={metrics['fcp_ms']}ms | LCP={metrics['lcp_ms']}ms | CLS={metrics['cls']} | TBT~={metrics['tbt_approx_ms']}ms | JS={metrics['js_raw_kb']}KB ({metrics['js_chunks']} files)", flush=True)
    if offline:
        ctx.set_offline(False)
    if not reuse_ctx:
        page.close()
        return metrics, ctx
    page.close()
    return metrics, ctx


def main():
    make_5min_wav(FIXTURES / "beat-5min.wav")
    report = {"loads": {}, "runtime": {}, "audio": {}}

    # Network profiles (CDP expects bytes/sec)
    NET_4G = {"offline": False, "latency": 40, "downloadThroughput": int(9 * 1024 * 1024 / 8), "uploadThroughput": int(3 * 1024 * 1024 / 8)}
    NET_FAST3G = {"offline": False, "latency": 150, "downloadThroughput": int(1.6 * 1024 * 1024 / 8), "uploadThroughput": int(750 * 1024 / 8)}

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

        # 1. Cold / Repeat / Offline loads
        m_desk, ctx_d = measure_load(browser, "desktop-cold", DESKTOP)
        ctx_d.close()
        report["loads"]["desktop_cold"] = m_desk

        m_4g, ctx_4g = measure_load(browser, "mobile-4xCPU-4G-cold", IPHONE_15, cpu_rate=4, net_profile=NET_4G)
        # Wait briefly for SW registration, then measure repeat & offline in same context!
        p_sw = ctx_4g.new_page()
        p_sw.goto(BASE, wait_until="domcontentloaded")
        p_sw.evaluate("async () => { if ('serviceWorker' in navigator) await navigator.serviceWorker.ready; }")
        p_sw.wait_for_timeout(800)
        p_sw.close()
        m_4g_rep, _ = measure_load(browser, "mobile-4xCPU-4G-repeat", IPHONE_15, cpu_rate=4, net_profile=NET_4G, reuse_ctx=ctx_4g)
        m_off, _ = measure_load(browser, "mobile-4xCPU-offline", IPHONE_15, cpu_rate=4, offline=True, reuse_ctx=ctx_4g)
        ctx_4g.close()
        report["loads"]["mobile_4g_cold"] = m_4g
        report["loads"]["mobile_4g_repeat"] = m_4g_rep
        report["loads"]["mobile_offline"] = m_off

        m_3g, ctx_3g = measure_load(browser, "mobile-4xCPU-Fast3G", IPHONE_15, cpu_rate=4, net_profile=NET_FAST3G)
        ctx_3g.close()
        report["loads"]["mobile_fast3g_cold"] = m_3g

        # 2. Runtime stress: 20 songs + 5-min beat + 10 takes + 300 lines of lyrics (on mobile 4x CPU)
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        cdp = ctx.new_cdp_session(page)
        page.goto(BASE, wait_until="domcontentloaded")
        page.locator("button:has-text('Get started')").wait_for(state="visible", timeout=10000)
        page.get_by_role("button", name="Get started").click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="Skip").click()
        page.wait_for_timeout(300)

        # Seed 20 songs (including one with 300 lines + 10 fake takes + 5-min beat blob) directly into IndexedDB
        beat_bytes = list((FIXTURES / "beat-5min.wav").read_bytes())
        take_bytes = list((FIXTURES / "vocal-fake-mic.wav").read_bytes())
        seed_info = page.evaluate("""async ({ beatLen, takeLen }) => {
            const db = await new Promise((res, rej) => {
                const r = indexedDB.open('lyriq', 1);
                r.onupgradeneeded = () => {
                    if (!r.result.objectStoreNames.contains('meta')) r.result.createObjectStore('meta');
                    if (!r.result.objectStoreNames.contains('blobs')) r.result.createObjectStore('blobs');
                };
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            });
            // Synthesize a valid 5-min WAV blob in JS quickly (faster than passing 9.6MB JSON)
            const sr = 16000, secs = 300, numSamples = sr * secs;
            const buf = new ArrayBuffer(44 + numSamples * 2);
            const dv = new DataView(buf);
            const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
            ws(0, 'RIFF'); dv.setUint32(4, 36 + numSamples * 2, true); ws(8, 'WAVE');
            ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
            dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
            ws(36, 'data'); dv.setUint32(40, numSamples * 2, true);
            const beatBlob = new Blob([buf], { type: 'audio/wav' });
            const takeBuf = new ArrayBuffer(44 + 16000 * 20 * 2); // 20s take (~640 KB)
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
            return { beatBytes: beatBlob.size, takeBytes: takeBlob.size, totalBlobs: 11, storageUsageMB: est?.usage ? +(est.usage / 1048576).toFixed(2) : null, storageQuotaMB: est?.quota ? +(est.quota / 1048576).toFixed(1) : null };
        }""", {"beatLen": 0, "takeLen": 0})
        print("[SEED]", seed_info, flush=True)
        report["runtime"]["seed_storage"] = seed_info

        # Reload with 4x CPU throttle and open the heavy 300-line / 10-take / 5-min beat song!
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        # Switch to grid view if piles, measure scroll FPS on 20-song Home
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

        # Open Heavy Stress Song
        if page.locator("textarea").count() == 0:
            page.get_by_text("Heavy Stress Song").first.click()
            page.locator("textarea").first.wait_for(state="visible", timeout=10000)
        page.wait_for_timeout(800)

        # Heap before typing/interaction
        heap_before = cdp.send("Runtime.getHeapUsage")

        # Measure typing latency (30 keystrokes on 300-line textarea under 4x CPU throttle!)
        ta = page.locator("textarea").first
        ta.click()
        page.wait_for_timeout(200)
        latencies = []
        for ch in "Testing typing latency on 300!":
            t_start = time.perf_counter()
            page.keyboard.type(ch)
            # Wait for browser paint frame after input
            page.evaluate("() => new Promise(r => requestAnimationFrame(r))")
            latencies.append(round((time.perf_counter() - t_start) * 1000, 1))
        latencies_sorted = sorted(latencies)
        typing_stats = {
            "p50_ms": latencies_sorted[len(latencies_sorted) // 2],
            "p95_ms": latencies_sorted[int(len(latencies_sorted) * 0.95)],
            "max_ms": latencies_sorted[-1],
        }
        print(f"[TYPING 4xCPU 300-lines] {typing_stats} | scroll_fps={scroll_fps}", flush=True)

        # Measure Long Tasks during simultaneous beat playback + recording!
        page.evaluate("""() => {
            window.__recLongTasks = [];
            window.__recObs = new PerformanceObserver(l => {
                for (const e of l.getEntries()) window.__recLongTasks.push(Math.round(e.duration));
            });
            window.__recObs.observe({ type: 'longtask', buffered: false });
        }""")
        t_rec_tap = time.perf_counter()
        rec_btn = page.locator("button[aria-label*='Record' i]").first
        rec_btn.click()
        # Wait for Stop button (countdown/recording active)
        page.locator("button[aria-label*='Stop' i]").first.wait_for(state="visible", timeout=5000)
        tap_to_ui_ms = round((time.perf_counter() - t_rec_tap) * 1000)
        # Let it count in + record for 5s under 4x CPU throttle
        page.wait_for_timeout(5500)
        stop_btn = page.locator("button[aria-label*='Stop' i]").first
        if stop_btn.count() > 0 and stop_btn.is_visible():
            stop_btn.click()
        page.wait_for_timeout(1500)
        rec_long_tasks = page.evaluate("() => { window.__recObs?.disconnect(); return window.__recLongTasks; }")

        # Measure Long Tasks during 64s beat sectioning (worker) under 4x CPU
        page.evaluate("""() => {
            window.__secLongTasks = [];
            window.__secObs = new PerformanceObserver(l => {
                for (const e of l.getEntries()) window.__secLongTasks.push(Math.round(e.duration));
            });
            window.__secObs.observe({ type: 'longtask', buffered: false });
        }""")
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-120bpm-trap.wav"))
        page.wait_for_timeout(6000)
        sec_long_tasks = page.evaluate("() => { window.__secObs?.disconnect(); return window.__secLongTasks; }")

        heap_after = cdp.send("Runtime.getHeapUsage")

        report["runtime"]["scroll_fps_20songs_4xcpu"] = scroll_fps
        report["runtime"]["typing_300lines_4xcpu"] = typing_stats
        report["runtime"]["recording_longtasks_ms"] = rec_long_tasks
        report["runtime"]["recording_max_longtask_ms"] = max(rec_long_tasks) if rec_long_tasks else 0
        report["runtime"]["sectioning_longtasks_ms"] = sec_long_tasks
        report["runtime"]["sectioning_max_longtask_ms"] = max(sec_long_tasks) if sec_long_tasks else 0
        report["runtime"]["tap_record_to_active_ui_ms"] = tap_to_ui_ms
        report["runtime"]["heap_before_mb"] = round(heap_before["usedSize"] / 1048576, 2)
        report["runtime"]["heap_after_mb"] = round(heap_after["usedSize"] / 1048576, 2)
        print(f"[STRESS] rec_max_lt={report['runtime']['recording_max_longtask_ms']}ms ({len(rec_long_tasks)} tasks) | sec_max_lt={report['runtime']['sectioning_max_longtask_ms']}ms ({len(sec_long_tasks)} tasks) | heap={report['runtime']['heap_before_mb']}->{report['runtime']['heap_after_mb']}MB | tap_rec_ui={tap_to_ui_ms}ms", flush=True)

        ctx.close()
        browser.close()

    OUT_JSON.write_text(json.dumps(report, indent=2))
    print("PHASE 4 COMPLETE ->", OUT_JSON, flush=True)


if __name__ == "__main__":
    main()
