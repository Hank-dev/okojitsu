import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  addMinute,
  createTimerState,
  deserializeTimerStates,
  getNextDeadlineMs,
  hasRunningTimer,
  sampleTimer,
  serializeTimerStates,
  shouldTriggerWarning,
  startTimer,
  type TimerState,
} from '../src/sessionTimer.ts'
import {
  ALARM_MAX_CYCLES,
  ALARM_PEAK_GAIN,
  ALARM_REPEAT_INTERVAL_MS,
  ALARM_TAIL_SILENCE_SECONDS,
  ALARM_VIBRATION_PATTERN,
  START_VIBRATION_PATTERN,
  TEST_VIBRATION_PATTERN,
  TIMER_AUDIO_PATHS,
  WARNING_VIBRATION_PATTERN,
  createTimerAlertEngine,
  encodeMonoWav,
  synthesizeCueSamples,
  synthesizeGymAlarmSamples,
  synthesizeSilenceSamples,
  synthesizeTestSamples,
} from '../src/timerAlerts.ts'

test('encodes valid 16-bit mono RIFF/WAVE audio with loud alarm peak and clean silent unlock tail', () => {
  const sampleRate = 22_050
  const alarmSamples = synthesizeGymAlarmSamples(sampleRate)
  const wav = encodeMonoWav(alarmSamples, sampleRate)
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)

  const ascii = (start: number, len: number) =>
    String.fromCharCode(...wav.slice(start, start + len))

  assert.equal(ascii(0, 4), 'RIFF')
  assert.equal(ascii(8, 4), 'WAVE')
  assert.equal(ascii(12, 4), 'fmt ')
  assert.equal(view.getUint16(20, true), 1) // PCM
  assert.equal(view.getUint16(22, true), 1) // mono
  assert.equal(view.getUint32(24, true), sampleRate)
  assert.equal(view.getUint16(34, true), 16)
  assert.equal(ascii(36, 4), 'data')
  assert.equal(view.getUint32(40, true), alarmSamples.length * 2)
  assert.equal(wav.byteLength, 44 + alarmSamples.length * 2)

  let peak = 0
  for (let i = 0; i < alarmSamples.length; i += 1) {
    peak = Math.max(peak, Math.abs(alarmSamples[i]))
  }
  assert.ok(peak >= 0.75, `expected loud alarm peak >= 0.75, got ${peak}`)
  assert.ok(ALARM_PEAK_GAIN >= 0.8)

  // Verify silent tail at the end for click-free unmuted iOS unlock priming
  const tailSamples = Math.floor((ALARM_TAIL_SILENCE_SECONDS - 0.05) * sampleRate)
  let tailPeak = 0
  for (let i = alarmSamples.length - tailSamples; i < alarmSamples.length; i += 1) {
    tailPeak = Math.max(tailPeak, Math.abs(alarmSamples[i]))
  }
  assert.equal(tailPeak, 0, 'alarm WAV should end with pure silence for unmuted unlock priming')

  const silence = synthesizeSilenceSamples(8_000, 1)
  assert.equal(silence.length, 8_000)
  assert.equal(silence.every(v => v === 0), true)

  assert.ok(synthesizeTestSamples(sampleRate).some(v => Math.abs(v) > 0.5))
  assert.ok(synthesizeCueSamples('start', sampleRate).some(v => Math.abs(v) > 0.3))
  assert.ok(synthesizeCueSamples('warning', sampleRate).some(v => Math.abs(v) > 0.4))
})

test('detects 10-second warning crossing cleanly without misfiring on short or jumped-to-zero timers', () => {
  const runningLong = startTimer(createTimerState(1), 0) // 60s
  const at11 = sampleTimer(runningLong, 49_000)
  const at10 = sampleTimer(runningLong, 50_000)
  const at9 = sampleTimer(runningLong, 51_000)
  const at0 = sampleTimer(runningLong, 60_500)

  assert.equal(shouldTriggerWarning(at11, at10, 1), true)
  assert.equal(shouldTriggerWarning(at10, at9, 1), false)
  assert.equal(shouldTriggerWarning(at11, at0, 1), false, 'jumping past 10s straight to 0 should skip warning')

  const runningShort = startTimer(createTimerState(0.25), 0) // 15s (< 30s min)
  assert.equal(shouldTriggerWarning(sampleTimer(runningShort, 4_000), sampleTimer(runningShort, 5_000), 0.25), false)

  // Adding a minute above 10s re-arms the 10s warning naturally
  const extended = addMinute(at9, 51_000)
  assert.equal(extended.remainingSeconds, 69)
  assert.equal(shouldTriggerWarning(sampleTimer(extended, 109_000), sampleTimer(extended, 110_000), 1), true)
})

test('persists and restores multi-block timers safely with wall-clock resampling and stale-alarm guard', () => {
  const now = 1_700_000_000_000
  const running = startTimer(createTimerState(5), now) // 300s
  const soonDone = startTimer(createTimerState(0.5), now) // 30s
  const map = new Map<string, TimerState>([
    ['b1', running],
    ['b2', soonDone],
  ])

  assert.equal(getNextDeadlineMs(map.values()), now + 30_000)
  assert.equal(hasRunningTimer(map.values(), now + 10_000), true)

  const serialized = serializeTimerStates(map, now)

  // 45 seconds later: b1 still running (255s left), b2 recently finished (unsignaled so alarm fires on reload!)
  const restoredSoon = deserializeTimerStates(serialized, now + 45_000)
  assert.equal(restoredSoon.get('b1')?.status, 'running')
  assert.equal(restoredSoon.get('b1')?.remainingSeconds, 255)
  assert.equal(restoredSoon.get('b2')?.status, 'finished')
  assert.equal(restoredSoon.get('b2')?.completionSignaled, false)

  // 20 minutes later: b2 finished > 15 min ago → marked completionSignaled so stale alarms don't blast
  const restoredLate = deserializeTimerStates(serialized, now + 20 * 60_000)
  assert.equal(restoredLate.get('b2')?.status, 'finished')
  assert.equal(restoredLate.get('b2')?.completionSignaled, true)

  // 7 hours later: entire stale snapshot discarded
  assert.equal(deserializeTimerStates(serialized, now + 7 * 60 * 60_000).size, 0)
  assert.equal(deserializeTimerStates('{bad json', now).size, 0)
})

function makeMockAudio(src: string, options: { failPlay?: boolean; duration?: number } = {}) {
  const calls: string[] = []
  const el = {
    src,
    preload: 'auto',
    loop: false,
    volume: 1,
    muted: false,
    paused: true,
    readyState: 4,
    duration: options.duration ?? 3.25,
    currentTime: 0,
    calls,
    setAttribute() {},
    load() { calls.push('load') },
    play() {
      calls.push(`play@${el.currentTime.toFixed(2)}:muted=${el.muted}`)
      if (options.failPlay) return Promise.reject(new Error('NotAllowedError'))
      el.paused = false
      return Promise.resolve()
    },
    pause() {
      calls.push('pause')
      el.paused = true
    },
  }
  return el as unknown as HTMLAudioElement & { calls: string[] }
}

function makeMockAudioContext(options: { initialState?: string; failResume?: boolean } = {}) {
  let state = options.initialState ?? 'running'
  let resumeCalls = 0
  let oscillatorStarts = 0
  let bufferStarts = 0
  let closed = false

  const ctx = {
    get state() { return state },
    currentTime: 10,
    destination: {},
    resume() {
      resumeCalls += 1
      if (options.failResume) return Promise.reject(new Error('NotAllowedError'))
      state = 'running'
      return Promise.resolve()
    },
    close() {
      closed = true
      state = 'closed'
      return Promise.resolve()
    },
    createBuffer() { return {} },
    createBufferSource() {
      return {
        buffer: null,
        connect() {},
        start() { bufferStarts += 1 },
      }
    },
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
      }
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {} },
        connect() {},
        disconnect() {},
        start() { oscillatorStarts += 1 },
        stop() {},
      }
    },
    get stats() { return { resumeCalls, oscillatorStarts, bufferStarts, closed } },
  }
  return ctx as unknown as AudioContext & { stats: { resumeCalls: number; oscillatorStarts: number; bufferStarts: number; closed: boolean } }
}

test('unlocks playback audio session, primes silent tail without changing src, and starts keep-alive', async () => {
  const createdAudios: (HTMLAudioElement & { calls: string[] })[] = []
  const createdUrls: string[] = []
  const revokedUrls: string[] = []
  const vibrations: (number | number[])[] = []
  let playbackSessionCalls = 0
  const ctx = makeMockAudioContext({ initialState: 'suspended' })

  const engine = createTimerAlertEngine({
    createAudio: (src) => {
      const el = makeMockAudio(src)
      createdAudios.push(el)
      return el
    },
    createAudioContext: () => ctx,
    createObjectUrl: () => {
      const url = `blob:mock-${createdUrls.length}`
      createdUrls.push(url)
      return url
    },
    revokeObjectUrl: (url) => { revokedUrls.push(url) },
    vibrate: (pattern) => { vibrations.push(pattern); return true },
    setPlaybackSession: () => { playbackSessionCalls += 1 },
  })

  engine.prepare({ keepAlive: true, playStartCue: true, vibrateStart: true })
  await Promise.resolve()

  assert.ok(playbackSessionCalls >= 1)
  assert.equal(ctx.stats.resumeCalls, 1)
  assert.equal(ctx.stats.bufferStarts, 1)
  assert.deepEqual(vibrations, [START_VIBRATION_PATTERN])

  // Pool has 5 elements: alarm, test, startCue, warningCue, keepAlive
  assert.equal(createdAudios.length, 5)
  const [alarmEl, , startCueEl, , keepAliveEl] = createdAudios
  // Alarm was primed unmuted in its silent tail (> 3.0s) and then paused
  assert.ok(alarmEl.calls.some(call => call.startsWith('play@3.') && call.includes('muted=false')))
  assert.ok(alarmEl.calls.includes('pause'))
  // Start cue played from 0.00
  assert.ok(startCueEl.calls.some(call => call.startsWith('play@0.00')))
  // Keep-alive audio is actively playing in loop
  assert.equal(keepAliveEl.loop, true)
  assert.equal(keepAliveEl.paused, false)

  engine.setKeepAliveActive(false)
  assert.equal(keepAliveEl.paused, true)

  engine.dispose()
  assert.equal(ctx.stats.closed, true)
  assert.deepEqual(revokedUrls, createdUrls)
})

test('falls back to Web Audio (including interrupted AudioContext) when HTMLAudioElement playback rejects', async () => {
  const ctx = makeMockAudioContext({ initialState: 'interrupted' })
  const vibrations: (number | number[])[] = []

  const engine = createTimerAlertEngine({
    createAudio: (src) => makeMockAudio(src, { failPlay: true }),
    createAudioContext: () => ctx,
    createObjectUrl: () => 'blob:mock',
    revokeObjectUrl: () => {},
    vibrate: (pattern) => { vibrations.push(pattern); return true },
    setPlaybackSession: () => {},
  })

  const testResult = await engine.playTest({ sound: true, vibrate: true })
  assert.deepEqual(testResult, { soundPlayed: true, vibrated: true })
  assert.equal(ctx.stats.resumeCalls, 1)
  assert.ok(ctx.stats.oscillatorStarts > 0, 'Web Audio oscillators should schedule when HTMLAudioElement rejects')
  assert.deepEqual(vibrations, [TEST_VIBRATION_PATTERN])

  engine.playWarning({ sound: true, vibrate: true })
  await Promise.resolve()
  assert.deepEqual(vibrations[1], WARNING_VIBRATION_PATTERN)

  engine.dispose()
})

test('playTest reports honest failure when both HTMLAudioElement and AudioContext are blocked', async () => {
  const ctx = makeMockAudioContext({ initialState: 'suspended', failResume: true })
  const engine = createTimerAlertEngine({
    createAudio: (src) => makeMockAudio(src, { failPlay: true }),
    createAudioContext: () => ctx,
    createObjectUrl: () => 'blob:mock',
    revokeObjectUrl: () => {},
    vibrate: () => false,
    setPlaybackSession: () => {},
  })

  const result = await engine.playTest({ sound: true, vibrate: true })
  assert.deepEqual(result, { soundPlayed: false, vibrated: false })
  engine.dispose()
})

test('repeating alarm fires immediately, repeats every cycle, honors live toggles, stops cleanly, and auto-stops at cap', async () => {
  const vibrations: (number | number[])[] = []
  let scheduledCb: (() => void) | null = null
  let scheduledMs = 0
  let cleared = 0
  let autoStopped = 0
  let soundOn = true
  let vibrateOn = true

  const alarmEl = makeMockAudio('blob:alarm')
  let idx = 0

  const engine = createTimerAlertEngine({
    createAudio: (src) => (idx++ === 0 ? alarmEl : makeMockAudio(src)),
    createAudioContext: () => makeMockAudioContext(),
    createObjectUrl: () => 'blob:mock',
    revokeObjectUrl: () => {},
    vibrate: (pattern) => { vibrations.push(pattern); return true },
    setIntervalFn: (cb, ms) => {
      scheduledCb = cb
      scheduledMs = ms
      return 42 as unknown as ReturnType<typeof setInterval>
    },
    clearIntervalFn: () => { cleared += 1 },
    setPlaybackSession: () => {},
  })

  engine.startAlarm('station-1', () => ({ sound: soundOn, vibrate: vibrateOn }), () => { autoStopped += 1 })
  assert.equal(scheduledMs, ALARM_REPEAT_INTERVAL_MS)
  assert.equal(vibrations.length, 1)
  assert.deepEqual(vibrations[0], ALARM_VIBRATION_PATTERN)

  // Live toggle vibrate OFF mid-alarm
  vibrateOn = false
  scheduledCb!()
  assert.equal(vibrations.length, 1)

  // Manual stop silences alarm + stops vibration
  engine.stopAlarm('station-1')
  assert.equal(cleared, 1)
  assert.equal(vibrations.at(-1), 0)
  assert.equal(alarmEl.paused, true)

  // Verify auto-stop safety ceiling after ALARM_MAX_CYCLES
  vibrateOn = true
  engine.startAlarm('station-2', () => ({ sound: soundOn, vibrate: vibrateOn }), () => { autoStopped += 1 })
  for (let i = 1; i <= ALARM_MAX_CYCLES; i += 1) {
    scheduledCb!()
  }
  assert.equal(autoStopped, 1)
  engine.dispose()
})

test('CSP headers allow offline blob WAV playback, bundled FrankenSim audio caching, and same-origin timer worker', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  assert.match(headers, /media-src 'self' blob: data:/)
  assert.match(headers, /worker-src 'self'/)
  assert.match(headers, /object-src 'none'/)
  assert.match(headers, /frame-ancestors 'none'/)
  assert.match(headers, /\/audio\/\*/)
})

test('ships all four FrankenSim physically modeled timer audio files under public/audio', () => {
  for (const [key, relPath] of Object.entries(TIMER_AUDIO_PATHS)) {
    assert.ok(relPath.startsWith('/audio/timer-') && relPath.endsWith('.mp3'), `${key} path should point to /audio/timer-*.mp3`)
    const bytes = readFileSync(new URL(`../public${relPath}`, import.meta.url))
    assert.ok(bytes.byteLength >= 8_000, `${relPath} should be a non-empty audio file (got ${bytes.byteLength} bytes)`)
    const isId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33
    const isMpegSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0
    assert.ok(isId3 || isMpegSync, `${relPath} should have a valid MP3/ID3 header`)
  }
})
