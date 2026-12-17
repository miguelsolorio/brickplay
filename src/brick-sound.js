// Render a light contact followed by the deeper snap of the studs seating.
// Short, unevenly spaced resonances give the plastic a hollow body.
function makeSnap(context) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.065), rate)
  const samples = buffer.getChannelData(0)
  function impact(delay, pitch, level) {
    let noise = 0
    const start = Math.round(delay * rate)
    for (let i = start; i < samples.length; i++) {
      const t = ((i - start) * pitch) / rate
      // The plastic flexes on contact, then settles to a lower pitch.
      const phase = 2 * Math.PI * (t + 0.00027 * (1 - Math.exp(-t / 0.001)))
      const grain = Math.random() * 2 - 1
      noise += 0.42 * (grain - noise)
      samples[i] +=
        level *
        (1 - Math.exp(-t / 0.000045)) *
        ((grain - noise) * 0.32 * Math.exp(-t / 0.00075) +
          noise * (0.88 * Math.exp(-t / 0.0025) + 0.14 * Math.exp(-t / 0.008)) +
          0.26 * Math.sin(phase * 3720) * Math.exp(-t / 0.0011) +
          0.36 * Math.sin(phase * 2050) * Math.exp(-t / 0.0018) +
          0.42 * Math.sin(phase * 1050) * Math.exp(-t / 0.003) +
          0.38 * Math.sin(phase * 518) * Math.exp(-t / 0.0045) +
          0.3 * Math.sin(phase * 245) * Math.exp(-t / 0.007))
    }
  }
  impact(0, 1.24, 0.23)
  impact(0.011, 0.94, 0.54)
  impact(0.0134, 0.75, 0.2)
  return buffer
}

let context, snap

export function enableAudio() {
  if (!window.AudioContext) return
  try {
    context ??= new AudioContext()
    if (context.state !== 'running') context.resume().catch(() => {})
    snap ??= makeSnap(context)
  } catch {
    // Playback can continue even when the browser has no audio device.
  }
}

export function playSnap() {
  if (!snap) return
  const source = context.createBufferSource()
  source.buffer = snap
  source.playbackRate.value = 0.93 + Math.random() * 0.14
  source.connect(context.destination)
  source.start()
}
