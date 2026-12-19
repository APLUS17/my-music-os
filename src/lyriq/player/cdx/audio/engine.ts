import { TRACKS } from './tracks'
import { damp } from '../tween'

export interface Bands {
  bass: number
  mid: number
  high: number
  level: number
  /** 1.0 on a detected bass hit, exponential decay */
  pulse: number
}

type EngineEvent = 'track' | 'state' | 'durations' | 'error' | 'time'

/**
 * Plays the queue (TRACKS) through one <audio> element wired into an analyser, so
 * the visuals react to the music. An element (not a decoded buffer) streams from
 * the blob, so a long beat does not sit in memory and any format the browser plays works.
 */
export class AudioEngine {
  ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private gain: GainNode | null = null
  private el: HTMLAudioElement | null = null
  private listeners: Record<string, Array<() => void>> = {}

  readonly freq = new Uint8Array(1024)
  readonly wave = new Uint8Array(1024)
  readonly bands: Bands = { bass: 0, mid: 0, high: 0, level: 0, pulse: 0 }

  trackIndex = 0
  playing = false
  unavailable = new Set<number>()
  durations: number[] = []

  private bassFast = 0
  private bassSlow = 0
  private beatCooldown = 0
  private lastError: string | null = null
  private pendingSeek = 0

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.72
    this.gain = this.ctx.createGain()
    this.gain.gain.value = 0.9

    const el = new Audio()
    el.preload = 'auto'
    el.setAttribute('playsinline', '')
    el.addEventListener('ended', () => this.next(true))
    el.addEventListener('play', () => this.setPlaying(true))
    el.addEventListener('pause', () => this.setPlaying(false))
    el.addEventListener('loadedmetadata', () => this.noteDuration())
    el.addEventListener('durationchange', () => this.noteDuration())
    el.addEventListener('error', () => this.fail())
    this.el = el

    this.ctx.createMediaElementSource(el).connect(this.analyser)
    this.analyser.connect(this.gain)
    this.gain.connect(this.ctx.destination)
    if (TRACKS[this.trackIndex]) el.src = TRACKS[this.trackIndex].file
  }

  /** Jump to a track and, once it is ready, to `startAt` seconds (used when the queue is rebuilt mid-song). */
  resumeAt(i: number, startAt: number, autoplay: boolean) {
    this.load(i, autoplay)
    this.pendingSeek = startAt
    if (this.el && this.el.readyState >= 1 && startAt > 0) {
      this.el.currentTime = startAt
      this.pendingSeek = 0
    }
  }

  private noteDuration() {
    if (this.pendingSeek > 0 && this.el && this.el.readyState >= 1) {
      this.el.currentTime = this.pendingSeek
      this.pendingSeek = 0
    }
    const d = this.el?.duration
    if (d && isFinite(d) && d > 0 && this.durations[this.trackIndex] !== d) {
      this.durations[this.trackIndex] = d
      this.emit('durations')
    }
  }

  private fail() {
    this.lastError = this.el?.error?.message ?? 'Could not play this audio'
    this.unavailable.add(this.trackIndex)
    this.emit('error')
    if (this.unavailable.size < TRACKS.length) this.next(true)
    else this.setPlaying(false)
  }

  /** Call after TRACKS changed. Keeps the engine's per-track state in step. */
  syncQueue(startIndex = 0) {
    this.unavailable.clear()
    this.durations = TRACKS.map((t) => t.duration ?? NaN)
    this.trackIndex = Math.max(0, Math.min(startIndex, TRACKS.length - 1))
    if (this.el && TRACKS[this.trackIndex]) {
      this.el.pause()
      this.el.src = TRACKS[this.trackIndex].file
    }
    this.emit('track')
    this.emit('durations')
  }

  load(i: number, autoplay: boolean) {
    const n = TRACKS.length
    if (!n) return
    this.trackIndex = ((i % n) + n) % n
    this.lastError = null
    this.pendingSeek = 0
    this.emit('track')
    if (!this.el) return
    this.el.pause()
    this.el.src = TRACKS[this.trackIndex].file
    this.el.currentTime = 0
    this.noteDuration()
    if (autoplay) void this.playEl()
  }

  private async playEl() {
    if (!this.el) return
    void this.ctx?.resume()
    try {
      await this.el.play()
    } catch {
      /* an interrupted load fires 'error' or a newer load; nothing to do */
    }
  }

  toggle() {
    if (!this.el) return
    if (this.playing) this.el.pause()
    else void this.playEl()
  }

  next(autoplay = true) {
    const n = TRACKS.length
    if (!n) return
    let i = this.trackIndex
    for (let step = 0; step < n; step++) {
      i = (i + 1) % n
      if (!this.unavailable.has(i)) break
    }
    this.load(i, autoplay)
  }

  prev() {
    if (this.time > 3) {
      this.seek(0)
      return
    }
    const n = TRACKS.length
    if (!n) return
    let i = this.trackIndex
    for (let step = 0; step < n; step++) {
      i = (i - 1 + n) % n
      if (!this.unavailable.has(i)) break
    }
    this.load(i, true)
  }

  /** frac is 0..1 of the track. */
  seek(frac: number) {
    const d = this.duration
    if (!this.el || !(d > 0)) return
    this.el.currentTime = Math.min(d, Math.max(0, frac * d))
    this.emit('time')
  }

  get time() {
    return this.el?.currentTime ?? 0
  }

  get duration() {
    const known = this.durations[this.trackIndex]
    if (known && isFinite(known)) return known
    const d = this.el?.duration
    return d && isFinite(d) ? d : 0
  }

  get progress() {
    const d = this.duration
    return d > 0 ? Math.min(1, this.time / d) : 0
  }

  get diagnostics() {
    return { backend: 'media-element', lastError: this.lastError }
  }

  setVolume(v: number) {
    if (this.gain) this.gain.gain.value = Math.max(0, Math.min(1, v))
  }

  dispose() {
    this.el?.pause()
    if (this.el) this.el.removeAttribute('src')
    this.el = null
    void this.ctx?.close()
    this.ctx = null
    this.listeners = {}
  }

  private setPlaying(v: boolean) {
    if (this.playing === v) return
    this.playing = v
    this.emit('state')
  }

  update(dt: number) {
    const b = this.bands
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.freq)
      this.analyser.getByteTimeDomainData(this.wave)
      // ~21.5 Hz per bin at 44.1kHz / fftSize 2048
      const avg = (from: number, to: number) => {
        let s = 0
        for (let i = from; i < to; i++) s += this.freq[i]
        return s / ((to - from) * 255)
      }
      const bass = avg(1, 7)
      const mid = avg(18, 90)
      const high = avg(90, 420)
      const atk = 14
      const rel = 4.5
      b.bass = damp(b.bass, bass, bass > b.bass ? atk : rel, dt)
      b.mid = damp(b.mid, mid, mid > b.mid ? atk : rel, dt)
      b.high = damp(b.high, high, high > b.high ? atk : rel, dt)
      b.level = b.bass * 0.5 + b.mid * 0.35 + b.high * 0.15

      this.bassFast = damp(this.bassFast, bass, 20, dt)
      this.bassSlow = damp(this.bassSlow, bass, 1.4, dt)
      this.beatCooldown -= dt
      if (this.playing && this.beatCooldown <= 0 && this.bassFast > this.bassSlow * 1.24 + 0.025) {
        b.pulse = 1
        this.beatCooldown = 0.16
      }
    }
    b.pulse *= Math.exp(-dt * 5.2)
    if (!this.playing) {
      b.bass = damp(b.bass, 0, 2, dt)
      b.mid = damp(b.mid, 0, 2, dt)
      b.high = damp(b.high, 0, 2, dt)
      b.level = damp(b.level, 0, 2, dt)
    }
  }

  on(ev: EngineEvent, cb: () => void) {
    ;(this.listeners[ev] ??= []).push(cb)
  }

  private emit(ev: EngineEvent) {
    for (const cb of this.listeners[ev] ?? []) cb()
  }
}
