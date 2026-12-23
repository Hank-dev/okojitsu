export const ALARM_PEAK_GAIN = 0.88
export const ALARM_DURATION_SECONDS = 3.0
export const ALARM_TAIL_SILENCE_SECONDS = 0.25
export const ALARM_BEEP_STARTS = [0, 0.42, 0.84] as const
export const ALARM_BEEP_DURATIONS = [1.35, 1.55, 2.16] as const
export const ALARM_REPEAT_INTERVAL_MS = 4_200
export const ALARM_MAX_CYCLES = 12
export const ALARM_VIBRATION_PATTERN = [350, 120, 350, 120, 700, 150, 700]
export const WARNING_VIBRATION_PATTERN = [90, 70, 90]
export const START_VIBRATION_PATTERN = [45]
export const TEST_VIBRATION_PATTERN = [240, 100, 360]

/**
 * Physically modeled acoustic cues synthesized with FrankenSim
 * (`fs-instruments`: 3D MITC3+ bronze bell FEM + 3D Burton-Miller BEM,
 * Wyndorps aluminum vibraphone bars, and La Favre rosewood marimba bars).
 * Each clip ends with a pure digital-zero silent tail for iOS Safari unlock priming.
 */
export const TIMER_AUDIO_PATHS = {
  alarm: '/audio/timer-alarm.mp3',
  test: '/audio/timer-test.mp3',
  start: '/audio/timer-start.mp3',
  warning: '/audio/timer-warning.mp3',
} as const

type ModalPartial = readonly [freqHz: number, weight: number, decayPerSec: number]

/** Solved bronze dojo bell modes from FrankenSim `bell_strike` (taylor-d5-1983, scale 0.667). */
const FRANKENSIM_DOJO_BELL_MODES: readonly ModalPartial[] = [
  [341.03, 0.22, 0.85],  // hum (2,0)
  [877.89, 0.56, 1.25],  // prime (2,1)
  [929.27, 0.24, 1.45],  // tierce (3,0)
  [1269.34, 0.22, 1.85], // quint (3,1)
  [1712.82, 0.30, 2.25], // nominal (4,0)
  [2722.47, 0.10, 3.8],  // superquint (5,0)
]

function vibraphoneModes(fundamentalHz: number): readonly ModalPartial[] {
  return [
    [fundamentalHz, 0.86, 1.75],
    [fundamentalHz * 4, 0.18, 7.5],
  ]
}

function marimbaModes(fundamentalHz: number): readonly ModalPartial[] {
  return [
    [fundamentalHz, 0.9, 3.4],
    [fundamentalHz * 4, 0.22, 12.5],
    [fundamentalHz * 8, 0.06, 24.0],
  ]
}

export const TIMER_PREFS_STORAGE_KEY = 'okojitsu:timer-prefs'

export interface TimerAlertPreferences {
  sound: boolean
  vibrate: boolean
  keepAlive: boolean
}

export const DEFAULT_TIMER_ALERT_PREFS: TimerAlertPreferences = {
  sound: true,
  vibrate: true,
  keepAlive: true,
}

export interface TimerAlertCapabilities {
  vibrationSupported: boolean
  audioSessionSupported: boolean
  wakeLockSupported: boolean
  isLikelyIOS: boolean
}

export interface TimerTestResult {
  soundPlayed: boolean
  vibrated: boolean
}

export interface MediaSessionInfo {
  title: string
  remainingText: string
  sessionTitle: string
  isRinging?: boolean
  onStopAlarm?: () => void
}

type AudioSessionNavigator = Navigator & {
  audioSession?: { type: string }
}

type WebkitAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext
}

export function detectTimerAlertCapabilities(): TimerAlertCapabilities {
  const nav = typeof navigator !== 'undefined' ? (navigator as AudioSessionNavigator) : undefined
  const ua = nav?.userAgent ?? ''
  const platform = nav?.platform ?? ''
  const maxTouchPoints = nav?.maxTouchPoints ?? 0
  const isLikelyIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  return {
    vibrationSupported: Boolean(nav && typeof nav.vibrate === 'function' && !isLikelyIOS),
    audioSessionSupported: Boolean(nav && 'audioSession' in nav && nav.audioSession),
    wakeLockSupported: Boolean(nav && 'wakeLock' in nav && typeof nav.wakeLock?.request === 'function'),
    isLikelyIOS,
  }
}

export function loadTimerAlertPreferences(): TimerAlertPreferences {
  try {
    const raw = window.localStorage.getItem(TIMER_PREFS_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_TIMER_ALERT_PREFS }
    const parsed = JSON.parse(raw) as Partial<TimerAlertPreferences>
    return {
      sound: typeof parsed.sound === 'boolean' ? parsed.sound : DEFAULT_TIMER_ALERT_PREFS.sound,
      vibrate: typeof parsed.vibrate === 'boolean' ? parsed.vibrate : DEFAULT_TIMER_ALERT_PREFS.vibrate,
      keepAlive: typeof parsed.keepAlive === 'boolean' ? parsed.keepAlive : DEFAULT_TIMER_ALERT_PREFS.keepAlive,
    }
  } catch {
    return { ...DEFAULT_TIMER_ALERT_PREFS }
  }
}

export function saveTimerAlertPreferences(prefs: TimerAlertPreferences): void {
  try {
    window.localStorage.setItem(TIMER_PREFS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {}
}

/**
 * Encodes mono [-1, 1] PCM samples into a standard 16-bit little-endian RIFF/WAVE file.
 * Pure & zero-dependency so alarms work 100% offline with no network audio requests.
 */
export function encodeMonoWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataByteLength = samples.length * 2
  const buffer = new ArrayBuffer(44 + dataByteLength)
  const view = new DataView(buffer)

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i))
    }
  }

  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + dataByteLength, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM fmt chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(36, 'data')
  view.setUint32(40, dataByteLength, true)

  let offset = 44
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff)
    view.setInt16(offset, int16, true)
    offset += 2
  }
  return new Uint8Array(buffer)
}

function addModalStrike(
  target: Float32Array,
  sampleRate: number,
  startSeconds: number,
  durationSeconds: number,
  modes: readonly ModalPartial[],
  gain: number,
  attackSeconds = 0.004,
): void {
  const startSample = Math.max(0, Math.floor(startSeconds * sampleRate))
  const lengthSamples = Math.max(1, Math.floor(durationSeconds * sampleRate))
  const endSample = Math.min(target.length, startSample + lengthSamples)
  const attackSamples = Math.max(1, Math.floor(attackSeconds * sampleRate))
  const releaseSamples = Math.max(1, Math.floor(Math.min(0.18, durationSeconds * 0.25) * sampleRate))

  for (let i = startSample; i < endSample; i += 1) {
    const local = i - startSample
    const t = local / sampleRate
    let env = 1
    if (local < attackSamples) {
      env = 0.5 * (1 - Math.cos((Math.PI * local) / attackSamples))
    } else if (endSample - i < releaseSamples) {
      env = 0.5 * (1 - Math.cos((Math.PI * (endSample - i)) / releaseSamples))
    }
    let sample = 0
    for (let m = 0; m < modes.length; m += 1) {
      const [freqHz, weight, decay] = modes[m]
      sample += Math.sin(2 * Math.PI * freqHz * t) * weight * Math.exp(-decay * t)
    }
    target[i] += sample * env * gain
  }
}

function normalizeActiveRegion(
  samples: Float32Array,
  activeSamples: number,
  targetPeak: number,
): void {
  let peak = 0
  const limit = Math.min(samples.length, activeSamples)
  for (let i = 0; i < limit; i += 1) {
    peak = Math.max(peak, Math.abs(samples[i]))
  }
  if (peak <= 0) return
  const scale = targetPeak / peak
  for (let i = 0; i < limit; i += 1) {
    samples[i] *= scale
  }
  for (let i = limit; i < samples.length; i += 1) {
    samples[i] = 0
  }
}

export function synthesizeGymAlarmSamples(sampleRate = 22_050): Float32Array {
  const activeSamples = Math.floor(ALARM_DURATION_SECONDS * sampleRate)
  const totalSeconds = ALARM_DURATION_SECONDS + ALARM_TAIL_SILENCE_SECONDS
  const samples = new Float32Array(Math.ceil(totalSeconds * sampleRate))
  const gains = [0.76, 0.86, 1.0]
  for (let i = 0; i < ALARM_BEEP_STARTS.length; i += 1) {
    const start = ALARM_BEEP_STARTS[i]
    const duration = Math.min(ALARM_BEEP_DURATIONS[i] ?? 1.5, ALARM_DURATION_SECONDS - start)
    addModalStrike(samples, sampleRate, start, duration, FRANKENSIM_DOJO_BELL_MODES, gains[i] ?? 0.9)
  }
  addModalStrike(samples, sampleRate, 0.84, ALARM_DURATION_SECONDS - 0.84, vibraphoneModes(442), 0.24, 0.008)
  normalizeActiveRegion(samples, activeSamples, ALARM_PEAK_GAIN)
  return samples
}

export function synthesizeTestSamples(sampleRate = 22_050): Float32Array {
  const activeSeconds = 1.7
  const samples = new Float32Array(Math.ceil((activeSeconds + 0.2) * sampleRate))
  addModalStrike(samples, sampleRate, 0, 0.68, vibraphoneModes(295), 0.56, 0.008)
  addModalStrike(samples, sampleRate, 0.13, 0.78, vibraphoneModes(442), 0.7, 0.008)
  addModalStrike(samples, sampleRate, 0.3, 1.4, FRANKENSIM_DOJO_BELL_MODES, 1.0, 0.004)
  normalizeActiveRegion(samples, Math.floor(activeSeconds * sampleRate), ALARM_PEAK_GAIN)
  return samples
}

export function synthesizeCueSamples(kind: 'start' | 'warning', sampleRate = 22_050): Float32Array {
  if (kind === 'start') {
    const activeSeconds = 1.05
    const samples = new Float32Array(Math.ceil((activeSeconds + 0.2) * sampleRate))
    addModalStrike(samples, sampleRate, 0, 1.02, vibraphoneModes(295), 0.72, 0.008)
    addModalStrike(samples, sampleRate, 0.12, 0.93, vibraphoneModes(442), 1.0, 0.008)
    normalizeActiveRegion(samples, Math.floor(activeSeconds * sampleRate), 0.74)
    return samples
  }
  const activeSeconds = 0.95
  const samples = new Float32Array(Math.ceil((activeSeconds + 0.2) * sampleRate))
  addModalStrike(samples, sampleRate, 0, 0.48, marimbaModes(392), 0.88, 0.004)
  addModalStrike(samples, sampleRate, 0.21, 0.74, marimbaModes(523.25), 1.0, 0.004)
  normalizeActiveRegion(samples, Math.floor(activeSeconds * sampleRate), 0.84)
  return samples
}

export function synthesizeSilenceSamples(sampleRate = 8_000, durationSeconds = 1): Float32Array {
  return new Float32Array(Math.ceil(sampleRate * durationSeconds))
}

function setPlaybackAudioSession(): void {
  try {
    const nav = typeof navigator !== 'undefined' ? (navigator as AudioSessionNavigator) : undefined
    if (nav?.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback'
    }
  } catch {}
}

function triggerVibration(pattern: number | number[]): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false
    return Boolean(navigator.vibrate(pattern))
  } catch {
    return false
  }
}

export interface TimerAlertEngine {
  preload: () => void
  prepare: (options: { keepAlive: boolean; playStartCue?: boolean; vibrateStart?: boolean }) => void
  setKeepAliveActive: (active: boolean, mediaInfo?: MediaSessionInfo) => void
  updateMediaSession: (info: MediaSessionInfo | null) => void
  playWarning: (prefs: Pick<TimerAlertPreferences, 'sound' | 'vibrate'>) => void
  playTest: (prefs: Pick<TimerAlertPreferences, 'sound' | 'vibrate'>) => Promise<TimerTestResult>
  startAlarm: (id: string, getPrefs: () => Pick<TimerAlertPreferences, 'sound' | 'vibrate'>, onAutoStop?: () => void) => void
  stopAlarm: (id?: string) => void
  resumeContextIfNeeded: () => void
  dispose: () => void
}

export type TimerIntervalHandle = ReturnType<typeof setInterval> | number

export interface TimerAlertEngineDeps {
  createAudio?: (src: string) => HTMLAudioElement
  createAudioContext?: () => AudioContext | null
  createObjectUrl?: (blob: Blob) => string
  revokeObjectUrl?: (url: string) => void
  vibrate?: (pattern: number | number[]) => boolean
  setIntervalFn?: (cb: () => void, ms: number) => TimerIntervalHandle
  clearIntervalFn?: (id: TimerIntervalHandle) => void
  setPlaybackSession?: () => void
}

export function createTimerAlertEngine(deps: TimerAlertEngineDeps = {}): TimerAlertEngine {
  const createAudioEl =
    deps.createAudio ??
    ((src: string) => {
      const audio = new Audio(src)
      audio.preload = 'auto'
      audio.setAttribute('playsinline', 'true')
      return audio
    })
  const createAudioContext =
    deps.createAudioContext ??
    (() => {
      if (typeof window === 'undefined') return null
      const Ctor = window.AudioContext ?? (window as WebkitAudioWindow).webkitAudioContext
      return Ctor ? new Ctor() : null
    })
  const createObjectUrl = deps.createObjectUrl ?? ((blob: Blob) => URL.createObjectURL(blob))
  const revokeObjectUrl = deps.revokeObjectUrl ?? ((url: string) => URL.revokeObjectURL(url))
  const vibrate = deps.vibrate ?? triggerVibration
  const setIntervalFn = deps.setIntervalFn ?? ((cb, ms) => window.setInterval(cb, ms))
  const clearIntervalFn = deps.clearIntervalFn ?? ((id) => window.clearInterval(id as number))
  const setPlaybackSession = deps.setPlaybackSession ?? setPlaybackAudioSession

  let disposed = false
  let audioContext: AudioContext | null = null
  const blobUrls: string[] = []

  type ManagedAudio = {
    el: HTMLAudioElement
    token: number
    tailSeconds: number
    failed: boolean
  }

  let alarmAudio: ManagedAudio | null = null
  let testAudio: ManagedAudio | null = null
  let startCueAudio: ManagedAudio | null = null
  let warningCueAudio: ManagedAudio | null = null
  let keepAliveAudio: HTMLAudioElement | null = null

  let activeAlarm: { id: string; cleanup: () => void } | null = null
  let webAudioCleanup: (() => void) | null = null
  let vibrationActive = false

  const emitVibration = (pattern: number | number[]): boolean => {
    const isCancel = pattern === 0 || (Array.isArray(pattern) && pattern.length === 0)
    if (isCancel) {
      if (!vibrationActive) return false
      vibrationActive = false
      return vibrate(0)
    }
    const ok = vibrate(pattern)
    if (ok) vibrationActive = true
    return ok
  }

  const makeBundledAudio = (src: string, tailSeconds: number): ManagedAudio | null => {
    try {
      const el = createAudioEl(src)
      const managed: ManagedAudio = { el, token: 0, tailSeconds, failed: false }
      if (typeof el.addEventListener === 'function') {
        el.addEventListener('error', () => {
          managed.failed = true
        })
      }
      el.load?.()
      return managed
    } catch {
      return null
    }
  }

  const ensureAudioElements = () => {
    if (disposed) return
    if (!alarmAudio) alarmAudio = makeBundledAudio(TIMER_AUDIO_PATHS.alarm, ALARM_TAIL_SILENCE_SECONDS)
    if (!testAudio) testAudio = makeBundledAudio(TIMER_AUDIO_PATHS.test, 0.2)
    if (!startCueAudio) startCueAudio = makeBundledAudio(TIMER_AUDIO_PATHS.start, 0.2)
    if (!warningCueAudio) warningCueAudio = makeBundledAudio(TIMER_AUDIO_PATHS.warning, 0.2)
    if (!keepAliveAudio) {
      try {
        const wav = encodeMonoWav(synthesizeSilenceSamples(8_000, 1), 8_000)
        const blob = new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' })
        const url = createObjectUrl(blob)
        blobUrls.push(url)
        const el = createAudioEl(url)
        el.loop = true
        el.volume = 0.01
        el.load?.()
        keepAliveAudio = el
      } catch {}
    }
  }

  const ensureAudioContext = (): AudioContext | null => {
    if (disposed) return null
    try {
      if (!audioContext || audioContext.state === 'closed') {
        audioContext = createAudioContext()
      }
      return audioContext
    } catch {
      return null
    }
  }

  const unlockAudioContext = () => {
    const ctx = ensureAudioContext()
    if (!ctx) return
    try {
      if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
        void ctx.resume().catch(() => {})
      }
      if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
        const silent = ctx.createBuffer(1, 1, 22_050)
        const source = ctx.createBufferSource()
        source.buffer = silent
        source.connect(ctx.destination)
        source.start(0)
      }
    } catch {}
  }

  /**
   * Unlocks an HTMLAudioElement inside a user gesture without mutating `src`
   * (preserving iOS Safari's per-element whitelist) and without audible glitches
   * by seeking into the clip's silent tail when metadata is loaded.
   */
  const primeManagedAudio = (managed: ManagedAudio | null) => {
    if (!managed) return
    const { el, tailSeconds } = managed
    const token = ++managed.token
    try {
      const canSeekSilentTail =
        (el.readyState ?? 0) >= 1 &&
        Number.isFinite(el.duration) &&
        el.duration > tailSeconds + 0.05
      if (canSeekSilentTail) {
        el.muted = false
        el.currentTime = Math.max(0, el.duration - Math.min(tailSeconds * 0.6, 0.12))
      } else {
        el.muted = true
        el.currentTime = 0
      }
      const playPromise = el.play()
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise.then(
          () => {
            if (managed.token !== token) return
            try {
              el.pause()
              el.currentTime = 0
              el.muted = false
            } catch {}
          },
          () => {
            if (managed.token !== token) return
            try {
              el.muted = false
            } catch {}
          },
        )
      } else {
        el.pause()
        el.currentTime = 0
        el.muted = false
      }
    } catch {
      try {
        el.muted = false
      } catch {}
    }
  }

  const stopManagedAudio = (managed: ManagedAudio | null) => {
    if (!managed) return
    managed.token += 1
    try {
      managed.el.pause()
      managed.el.currentTime = 0
      managed.el.muted = false
    } catch {}
  }

  const stopWebAudio = () => {
    webAudioCleanup?.()
    webAudioCleanup = null
  }

  type WebAudioModalStrike = {
    startSeconds: number
    durationSeconds: number
    modes: readonly ModalPartial[]
    gain: number
  }

  const playWebAudioModalStrikes = (
    strikes: readonly WebAudioModalStrike[],
    masterPeak: number,
  ): Promise<boolean> => {
    const ctx = ensureAudioContext()
    if (!ctx) return Promise.resolve(false)
    stopWebAudio()

    let cancelled = false
    const nodes: AudioNode[] = []
    const oscillators: OscillatorNode[] = []

    const cleanup = () => {
      cancelled = true
      for (const osc of oscillators) {
        try { osc.stop() } catch {}
        try { osc.disconnect() } catch {}
      }
      for (const node of nodes) {
        try { node.disconnect() } catch {}
      }
    }
    webAudioCleanup = cleanup

    const schedule = (): boolean => {
      if (cancelled || disposed) return false
      try {
        const now = ctx.currentTime
        const masterGain = ctx.createGain()
        masterGain.gain.setValueAtTime(Math.max(0.001, masterPeak), now)
        masterGain.connect(ctx.destination)
        nodes.push(masterGain)

        for (const strike of strikes) {
          const strikeStart = now + strike.startSeconds
          const strikeEnd = strikeStart + strike.durationSeconds
          for (const [freqHz, weight, decay] of strike.modes) {
            const osc = ctx.createOscillator()
            const partialGain = ctx.createGain()
            const peak = Math.max(0.0005, weight * strike.gain * 0.65)
            const naturalEnd = Math.max(0.0001, peak * Math.exp(-decay * strike.durationSeconds))
            osc.type = 'sine'
            osc.frequency.setValueAtTime(freqHz, strikeStart)
            partialGain.gain.setValueAtTime(0.0001, strikeStart)
            partialGain.gain.exponentialRampToValueAtTime(peak, strikeStart + 0.006)
            partialGain.gain.exponentialRampToValueAtTime(Math.min(peak, Math.max(0.0001, naturalEnd)), strikeEnd)
            osc.connect(partialGain)
            partialGain.connect(masterGain)
            osc.start(strikeStart)
            osc.stop(strikeEnd + 0.03)
            oscillators.push(osc)
            nodes.push(partialGain)
          }
        }
        return true
      } catch {
        return false
      }
    }

    try {
      if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
        return ctx.resume().then(
          () => {
            const ok = schedule()
            return ok && (ctx.state === undefined || ctx.state === 'running')
          },
          () => false,
        )
      }
      const ok = schedule()
      return Promise.resolve(ok && (ctx.state === undefined || ctx.state === 'running'))
    } catch {
      return Promise.resolve(false)
    }
  }

  const playManagedWithFallback = (
    managed: ManagedAudio | null,
    fallback: () => Promise<boolean>,
  ): Promise<boolean> => {
    setPlaybackSession()
    if (!managed || managed.failed) return fallback()
    const token = ++managed.token
    try {
      managed.el.muted = false
      managed.el.volume = 1
      managed.el.currentTime = 0
      const promise = managed.el.play()
      if (promise && typeof promise.then === 'function') {
        return promise.then(
          () => true,
          () => (managed.token === token && !disposed ? fallback() : false),
        )
      }
      return Promise.resolve(true)
    } catch {
      return fallback()
    }
  }

  const playAlarmBurst = (): Promise<boolean> =>
    playManagedWithFallback(alarmAudio, () =>
      playWebAudioModalStrikes(
        [
          { startSeconds: 0, durationSeconds: 1.35, modes: FRANKENSIM_DOJO_BELL_MODES, gain: 0.76 },
          { startSeconds: 0.42, durationSeconds: 1.55, modes: FRANKENSIM_DOJO_BELL_MODES, gain: 0.86 },
          { startSeconds: 0.84, durationSeconds: 2.16, modes: FRANKENSIM_DOJO_BELL_MODES, gain: 1.0 },
          { startSeconds: 0.84, durationSeconds: 1.9, modes: vibraphoneModes(442), gain: 0.24 },
        ],
        ALARM_PEAK_GAIN,
      ),
    )

  const playTestBurst = (): Promise<boolean> =>
    playManagedWithFallback(testAudio, () =>
      playWebAudioModalStrikes(
        [
          { startSeconds: 0, durationSeconds: 0.68, modes: vibraphoneModes(295), gain: 0.56 },
          { startSeconds: 0.13, durationSeconds: 0.78, modes: vibraphoneModes(442), gain: 0.7 },
          { startSeconds: 0.3, durationSeconds: 1.4, modes: FRANKENSIM_DOJO_BELL_MODES, gain: 1.0 },
        ],
        ALARM_PEAK_GAIN,
      ),
    )

  const playCueBurst = (kind: 'start' | 'warning'): Promise<boolean> => {
    if (kind === 'start') {
      return playManagedWithFallback(startCueAudio, () =>
        playWebAudioModalStrikes(
          [
            { startSeconds: 0, durationSeconds: 1.02, modes: vibraphoneModes(295), gain: 0.72 },
            { startSeconds: 0.12, durationSeconds: 0.93, modes: vibraphoneModes(442), gain: 1.0 },
          ],
          0.74,
        ),
      )
    }
    return playManagedWithFallback(warningCueAudio, () =>
      playWebAudioModalStrikes(
        [
          { startSeconds: 0, durationSeconds: 0.48, modes: marimbaModes(392), gain: 0.88 },
          { startSeconds: 0.21, durationSeconds: 0.74, modes: marimbaModes(523.25), gain: 1.0 },
        ],
        0.84,
      ),
    )
  }

  const updateMediaSession = (info: MediaSessionInfo | null) => {
    try {
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) return
      const ms = navigator.mediaSession
      if (!info) {
        ms.playbackState = 'none'
        try { ms.setActionHandler('stop', null) } catch {}
        try { ms.setActionHandler('pause', null) } catch {}
        return
      }
      if (typeof MediaMetadata === 'function') {
        ms.metadata = new MediaMetadata({
          title: info.isRinging ? `Time's up — ${info.title}` : info.title,
          artist: info.isRinging ? 'Tap to stop alarm' : `${info.remainingText} remaining`,
          album: info.sessionTitle || 'ØkoJitsu',
        })
      }
      ms.playbackState = 'playing'
      // Only let lock-screen stop/pause silence a ringing alarm; never silently pause a live round on Bluetooth disconnect.
      const stopHandler = info.isRinging && info.onStopAlarm ? () => info.onStopAlarm?.() : null
      try { ms.setActionHandler('stop', stopHandler) } catch {}
      try { ms.setActionHandler('pause', stopHandler) } catch {}
    } catch {}
  }

  const setKeepAliveActive = (active: boolean, mediaInfo?: MediaSessionInfo) => {
    if (disposed) return
    if (!active) {
      try {
        keepAliveAudio?.pause()
        if (keepAliveAudio) keepAliveAudio.currentTime = 0
      } catch {}
      updateMediaSession(null)
      return
    }
    ensureAudioElements()
    setPlaybackSession()
    if (keepAliveAudio && keepAliveAudio.paused) {
      try {
        keepAliveAudio.muted = false
        keepAliveAudio.loop = true
        keepAliveAudio.volume = 0.01
        const promise = keepAliveAudio.play()
        if (promise && typeof promise.catch === 'function') {
          void promise.catch(() => {})
        }
      } catch {}
    }
    if (mediaInfo) updateMediaSession(mediaInfo)
  }

  const stopAlarm = (id?: string) => {
    const current = activeAlarm
    if (current && (!id || current.id === id)) {
      current.cleanup()
      activeAlarm = null
    } else if (!id) {
      stopManagedAudio(alarmAudio)
      stopManagedAudio(testAudio)
      stopWebAudio()
      emitVibration(0)
    }
  }

  return {
    preload() {
      ensureAudioElements()
    },

    prepare({ keepAlive, playStartCue = false, vibrateStart = false }) {
      if (disposed) return
      setPlaybackSession()
      ensureAudioElements()
      unlockAudioContext()
      primeManagedAudio(alarmAudio)
      primeManagedAudio(warningCueAudio)
      primeManagedAudio(testAudio)
      if (!playStartCue) primeManagedAudio(startCueAudio)
      if (keepAlive) {
        setKeepAliveActive(true)
      }
      if (playStartCue) {
        void playCueBurst('start')
      }
      if (vibrateStart) {
        emitVibration(START_VIBRATION_PATTERN)
      }
    },

    setKeepAliveActive,
    updateMediaSession,

    playWarning(prefs) {
      if (disposed) return
      if (prefs.sound) void playCueBurst('warning')
      if (prefs.vibrate) emitVibration(WARNING_VIBRATION_PATTERN)
    },

    async playTest(prefs) {
      if (disposed) return { soundPlayed: false, vibrated: false }
      stopAlarm()
      setPlaybackSession()
      ensureAudioElements()
      unlockAudioContext()
      primeManagedAudio(alarmAudio)
      primeManagedAudio(warningCueAudio)
      const vibrated = prefs.vibrate ? emitVibration(TEST_VIBRATION_PATTERN) : false
      const soundPlayed = prefs.sound ? await playTestBurst() : false
      return { soundPlayed, vibrated }
    },

    startAlarm(id, getPrefs, onAutoStop) {
      if (disposed) return
      stopAlarm()
      ensureAudioElements()

      let cancelled = false
      let cycles = 0
      let intervalId: TimerIntervalHandle | null = null

      const fireCycle = () => {
        if (cancelled || disposed) return
        if (cycles >= ALARM_MAX_CYCLES) {
          cleanup()
          if (activeAlarm?.id === id) activeAlarm = null
          onAutoStop?.()
          return
        }
        cycles += 1
        const prefs = getPrefs()
        if (prefs.sound) void playAlarmBurst()
        if (prefs.vibrate) emitVibration(ALARM_VIBRATION_PATTERN)
      }

      const cleanup = () => {
        cancelled = true
        if (intervalId !== null) {
          clearIntervalFn(intervalId)
          intervalId = null
        }
        stopManagedAudio(alarmAudio)
        stopWebAudio()
        emitVibration(0)
      }

      activeAlarm = { id, cleanup }
      fireCycle()
      if (!cancelled && cycles < ALARM_MAX_CYCLES) {
        intervalId = setIntervalFn(fireCycle, ALARM_REPEAT_INTERVAL_MS)
      }
    },

    stopAlarm,

    resumeContextIfNeeded() {
      if (disposed || !audioContext) return
      try {
        if (audioContext.state === 'suspended' || (audioContext.state as string) === 'interrupted') {
          void audioContext.resume().catch(() => {})
        }
      } catch {}
    },

    dispose() {
      disposed = true
      stopAlarm()
      setKeepAliveActive(false)
      stopManagedAudio(startCueAudio)
      stopManagedAudio(warningCueAudio)
      stopManagedAudio(testAudio)
      try {
        void audioContext?.close().catch(() => {})
      } catch {}
      audioContext = null
      for (const url of blobUrls) {
        try { revokeObjectUrl(url) } catch {}
      }
      blobUrls.length = 0
    },
  }
}
