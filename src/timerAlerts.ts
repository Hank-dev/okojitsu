export const ALARM_PEAK_GAIN = 0.88
export const ALARM_DURATION_SECONDS = 3.0
export const ALARM_TAIL_SILENCE_SECONDS = 0.25
export const ALARM_BEEP_STARTS = [0, 0.36, 0.72, 1.18, 1.95] as const
export const ALARM_BEEP_DURATIONS = [0.22, 0.22, 0.22, 0.62, 0.85] as const
export const ALARM_REPEAT_INTERVAL_MS = 4_200
export const ALARM_MAX_CYCLES = 12
export const ALARM_VIBRATION_PATTERN = [350, 120, 350, 120, 700, 150, 700]
export const WARNING_VIBRATION_PATTERN = [90, 70, 90]
export const START_VIBRATION_PATTERN = [45]
export const TEST_VIBRATION_PATTERN = [240, 100, 360]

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

function addBellTone(
  target: Float32Array,
  sampleRate: number,
  startSeconds: number,
  durationSeconds: number,
  baseHz: number,
  gain: number,
): void {
  const startSample = Math.max(0, Math.floor(startSeconds * sampleRate))
  const lengthSamples = Math.max(1, Math.floor(durationSeconds * sampleRate))
  const endSample = Math.min(target.length, startSample + lengthSamples)
  const attackSamples = Math.max(1, Math.floor(0.012 * sampleRate))
  const releaseSamples = Math.max(1, Math.floor(0.035 * sampleRate))

  for (let i = startSample; i < endSample; i += 1) {
    const local = i - startSample
    const t = local / sampleRate
    let env = 1
    if (local < attackSamples) {
      env = local / attackSamples
    } else if (endSample - i < releaseSamples) {
      env = (endSample - i) / releaseSamples
    }
    // Multi-harmonic gym bell/buzzer cuts through noisy mats on small phone speakers.
    const raw =
      Math.sin(2 * Math.PI * baseHz * t) * 0.56 +
      Math.sin(2 * Math.PI * (baseHz * 1.5) * t) * 0.34 +
      Math.sin(2 * Math.PI * (baseHz * 2.0) * t) * 0.26 +
      Math.sin(2 * Math.PI * (baseHz * 3.0) * t) * 0.16
    target[i] += Math.tanh(raw * 1.25) * env * gain
  }
}

export function synthesizeGymAlarmSamples(sampleRate = 22_050): Float32Array {
  const totalSeconds = ALARM_DURATION_SECONDS + ALARM_TAIL_SILENCE_SECONDS
  const samples = new Float32Array(Math.ceil(totalSeconds * sampleRate))
  for (let i = 0; i < ALARM_BEEP_STARTS.length; i += 1) {
    const start = ALARM_BEEP_STARTS[i]
    const duration = ALARM_BEEP_DURATIONS[i] ?? 0.25
    const freq = i >= 3 ? 988 : 880 // Step up pitch on the final two long blasts
    addBellTone(samples, sampleRate, start, duration, freq, ALARM_PEAK_GAIN)
  }
  return samples
}

export function synthesizeTestSamples(sampleRate = 22_050): Float32Array {
  const samples = new Float32Array(Math.ceil(1.25 * sampleRate))
  addBellTone(samples, sampleRate, 0, 0.2, 880, ALARM_PEAK_GAIN)
  addBellTone(samples, sampleRate, 0.28, 0.2, 880, ALARM_PEAK_GAIN)
  addBellTone(samples, sampleRate, 0.56, 0.48, 988, ALARM_PEAK_GAIN)
  return samples
}

export function synthesizeCueSamples(kind: 'start' | 'warning', sampleRate = 22_050): Float32Array {
  if (kind === 'start') {
    const samples = new Float32Array(Math.ceil(0.26 * sampleRate))
    addBellTone(samples, sampleRate, 0, 0.07, 784, 0.45)
    addBellTone(samples, sampleRate, 0.08, 0.09, 1046.5, 0.48)
    return samples
  }
  const samples = new Float32Array(Math.ceil(0.5 * sampleRate))
  addBellTone(samples, sampleRate, 0, 0.12, 1046.5, 0.65)
  addBellTone(samples, sampleRate, 0.19, 0.15, 1046.5, 0.68)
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

  const makeManagedAudio = (samples: Float32Array, sampleRate: number, tailSeconds: number): ManagedAudio | null => {
    try {
      const wav = encodeMonoWav(samples, sampleRate)
      const blob = new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' })
      const url = createObjectUrl(blob)
      blobUrls.push(url)
      const el = createAudioEl(url)
      el.load?.()
      return { el, token: 0, tailSeconds }
    } catch {
      return null
    }
  }

  const ensureAudioElements = () => {
    if (disposed) return
    if (!alarmAudio) alarmAudio = makeManagedAudio(synthesizeGymAlarmSamples(22_050), 22_050, ALARM_TAIL_SILENCE_SECONDS)
    if (!testAudio) testAudio = makeManagedAudio(synthesizeTestSamples(22_050), 22_050, 0.15)
    if (!startCueAudio) startCueAudio = makeManagedAudio(synthesizeCueSamples('start', 22_050), 22_050, 0.08)
    if (!warningCueAudio) warningCueAudio = makeManagedAudio(synthesizeCueSamples('warning', 22_050), 22_050, 0.1)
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
   * by seeking into the WAV's silent tail when metadata is loaded.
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

  const playWebAudioPattern = (
    starts: readonly number[],
    durations: readonly number[],
    frequencies: readonly number[],
    peakGain: number,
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
        masterGain.gain.setValueAtTime(1, now)
        masterGain.connect(ctx.destination)
        nodes.push(masterGain)

        const harmonics: readonly [number, number][] = [
          [1, 0.56],
          [1.5, 0.34],
          [2, 0.24],
        ]
        for (let i = 0; i < starts.length; i += 1) {
          const pulseStart = now + starts[i]
          const duration = durations[i] ?? 0.25
          const baseFreq = frequencies[i] ?? 880
          const pulseGain = ctx.createGain()
          pulseGain.gain.setValueAtTime(0.0001, pulseStart)
          pulseGain.gain.exponentialRampToValueAtTime(Math.max(0.001, peakGain), pulseStart + 0.015)
          pulseGain.gain.setValueAtTime(Math.max(0.001, peakGain), pulseStart + Math.max(0.02, duration - 0.04))
          pulseGain.gain.exponentialRampToValueAtTime(0.0001, pulseStart + duration)
          pulseGain.connect(masterGain)
          nodes.push(pulseGain)

          for (const [mult, weight] of harmonics) {
            const osc = ctx.createOscillator()
            const partialGain = ctx.createGain()
            osc.type = 'sine'
            osc.frequency.setValueAtTime(baseFreq * mult, pulseStart)
            partialGain.gain.setValueAtTime(weight, pulseStart)
            osc.connect(partialGain)
            partialGain.connect(pulseGain)
            osc.start(pulseStart)
            osc.stop(pulseStart + duration + 0.02)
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
    if (!managed) return fallback()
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
      playWebAudioPattern(
        ALARM_BEEP_STARTS,
        ALARM_BEEP_DURATIONS,
        [880, 880, 880, 988, 988],
        ALARM_PEAK_GAIN,
      ),
    )

  const playTestBurst = (): Promise<boolean> =>
    playManagedWithFallback(testAudio, () =>
      playWebAudioPattern([0, 0.28, 0.56], [0.2, 0.2, 0.48], [880, 880, 988], ALARM_PEAK_GAIN),
    )

  const playCueBurst = (kind: 'start' | 'warning'): Promise<boolean> => {
    if (kind === 'start') {
      return playManagedWithFallback(startCueAudio, () =>
        playWebAudioPattern([0, 0.08], [0.07, 0.09], [784, 1046.5], 0.45),
      )
    }
    return playManagedWithFallback(warningCueAudio, () =>
      playWebAudioPattern([0, 0.19], [0.12, 0.15], [1046.5, 1046.5], 0.65),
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
