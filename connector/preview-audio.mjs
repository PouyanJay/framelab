// Stretch the short mono previews with waveform similarity overlap-add (WSOLA).
// Keep the original for 1x playback. The buffer source changes pitch separately.
export function stretchVoice(input, sampleRate, ratio) {
  if (Math.abs(ratio - 1) < 0.00001) return input
  const hop = Math.round(sampleRate * 0.02)
  const radius = Math.round(sampleRate * 0.008)
  const stride = Math.max(1, Math.round(sampleRate / 8000))
  const output = new Float32Array(Math.round(input.length * ratio))
  output.set(input.subarray(0, Math.min(2 * hop, output.length)))
  for (let offset = hop; offset < output.length; offset += hop) {
    const target = Math.round(offset / ratio)
    const overlap = Math.min(hop, output.length - offset)
    let best = target
    let score = -Infinity
    // Search within one pitch period on either side of the requested time.
    const last = Math.min(target + radius, input.length - overlap)
    for (let x = Math.max(0, target - radius); x <= last; x += stride) {
      let dot = 0
      let energy = 1e-10
      for (let i = 0; i < overlap; i += stride) {
        const v = input[x + i]
        dot += v * output[offset + i]
        energy += v * v
      }
      const match = dot / Math.sqrt(energy)
      if (match > score) {
        score = match
        best = x
      }
    }
    for (let i = 0; i < overlap; i++) {
      const t = i / hop
      output[offset + i] = (1 - t) * output[offset + i] + t * (input[best + i] || 0)
    }
    if (offset + hop < output.length)
      output.set(
        input.subarray(best + hop, best + Math.min(hop * 2, output.length - offset)),
        offset + hop,
      )
  }
  return output
}

// Runs only inside the ChatGPT panel. No blob media URL, AudioWorklet or
// extra permissions. The workbench supplies playUI, sounds, p and note.
let ac, player, level, started, startTime, speed, basic
let active = ''
let playSeq = 0
const clips = new Map()

function stop() {
  playSeq++
  if (player) {
    player.onended = null
    if (basic) player.pause()
    else {
      player.stop()
      player.disconnect()
      level.disconnect()
    }
  }
  player = level = null
  active = ''
  playUI()
}

function previewGain() {
  if (!player) return
  const gain = 10 ** (p.gain / 20)
  if (basic) player.volume = Math.min(1, gain)
  else level.gain.setTargetAtTime(gain, ac.currentTime, 0.01)
}

async function listen(k, restart = false) {
  const same = k === active
  const position =
    !restart || !player
      ? 0
      : basic
        ? player.currentTime
        : started + (ac.currentTime - startTime) * speed
  stop()
  if (same && !restart) return
  active = k
  playUI()
  const serial = playSeq
  try {
    ac ??= new (window.AudioContext || window.webkitAudioContext)()
    await ac.resume()
    if (!clips.has(k)) {
      const response = await fetch(sounds[k], {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw Error('Sample unavailable')
      clips.set(k, await ac.decodeAudioData(await response.arrayBuffer()))
    }
    if (serial !== playSeq) return
    const clip = clips.get(k)
    const factor = 2 ** (p.pitch / 12)
    const pcm = clip.getChannelData(0)
    const adjusted = stretchVoice(pcm, clip.sampleRate, factor / p.rate)
    let buffer = clip
    if (adjusted !== pcm) {
      buffer = ac.createBuffer(1, adjusted.length, clip.sampleRate)
      buffer.copyToChannel(adjusted, 0)
    }
    basic = false
    level = ac.createGain()
    level.gain.value = 10 ** (p.gain / 20)
    player = ac.createBufferSource()
    player.buffer = buffer
    player.playbackRate.value = factor
    player.connect(level).connect(ac.destination)
    player.onended = stop
    speed = p.rate
    started = position
    startTime = ac.currentTime
    player.start(0, (position * factor) / speed)
  } catch {
    if (serial !== playSeq) return
    stop()
    basic = true
    active = k
    playUI()
    const attempt = playSeq
    player = new Audio(sounds[k])
    player.onended = stop
    player.playbackRate = p.rate
    previewGain()
    try {
      await player.play()
      if (attempt === playSeq) note('Basic playback. Pitch and gain boost unavailable here.')
    } catch {
      if (attempt !== playSeq) return
      stop()
      note('Playback unavailable here. Try the web workspace.')
    }
  }
}
