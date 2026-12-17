import * as T from 'three'

const vec = () => new T.Vector3()
const ease = (x) => T.MathUtils.smoothstep(x, 0, 1)
const pose = (b) => {
  const matrix = new T.Matrix4()
  b.h.mesh.getMatrixAt(b.slot, matrix)
  return matrix
}

// Raycast the current instance transforms, including parts mid-flight. The
// InstancedMesh bounding sphere can be stale after a jump on the timeline.
export function pickPart(canvas, camera, event, shown) {
  const r = canvas.getBoundingClientRect()
  const ray = new T.Raycaster()
  camera.updateMatrixWorld()
  ray.setFromCamera(
    new T.Vector2(
      (2 * (event.clientX - r.left)) / r.width - 1,
      1 - (2 * (event.clientY - r.top)) / r.height,
    ),
    camera,
  )
  if (!shown.length) return
  const probe = new T.Mesh(shown[0].h.g, shown[0].h.mat)
  const box = new T.Box3(),
    hits = []
  let picked
  for (const b of shown) {
    b.h.mesh.getMatrixAt(b.slot, probe.matrixWorld)
    box.copy(b.h.g.boundingBox).applyMatrix4(probe.matrixWorld)
    if (!ray.ray.intersectsBox(box) || !probe.matrixWorld.determinant()) continue
    probe.geometry = b.h.g
    probe.material = b.h.mat
    hits.length = 0
    probe.raycast(ray, hits)
    for (const hit of hits)
      if (hit.distance < ray.far) {
        picked = b
        ray.far = hit.distance
      }
  }
  return picked
}

// Grow locally through touching boxes. Prefer pieces from the same build
// operation, and keep repeated copies (e.g. the four wheels) separate.
function cluster(seed, shown, data) {
  const source = data.ticks[seed.tick]
  const sameStep = (b) => data.ticks[b.tick].event === source.event
  const wheel = (b) => ['32019.dat', '86652.dat'].includes(b.id)
  const nearby = shown.filter((b) => b !== seed && !b.spare && !seed.spare)
  if (wheel(seed)) {
    const pair = nearby.find((b) => wheel(b) && b.id !== seed.id && b.mid.distanceTo(seed.mid) < 12)
    if (pair) return [seed, pair]
  }
  const result = [seed]
  const group = source.group
  const pool = nearby.map((b) => ({
    b,
    step: sameStep(b),
    assembly: group && data.ticks[b.tick].group === group,
    gap: b.mid.distanceTo(seed.mid),
    size: b.box.getSize(vec()).length(),
    box: b.box.clone().expandByScalar(2.5),
  }))
  const radius = Math.max(50, seed.box.getSize(vec()).length() * 0.85)
  const limit = source.event.batch ? Math.min(14, source.pieces.length) : 10
  while (result.length < limit) {
    let best,
      score = Infinity
    for (const candidate of pool) {
      const { b, step, assembly, gap, size, box } = candidate
      if (result.includes(b) || !result.some((part) => box.intersectsBox(part.box))) continue
      if (
        !step &&
        (source.event.batch || result.length >= (assembly ? 8 : 5) || gap > radius + size * 0.45)
      )
        continue
      if (!step && result.length >= 2 && result.every(sameStep) && !assembly) continue
      const cost =
        gap +
        size * 0.26 +
        Math.min(70, Math.abs(seed.tick - b.tick) * 2) -
        (step ? 170 : assembly ? 55 : 0)
      if (cost < score) {
        best = b
        score = cost
      }
    }
    if (!best) break
    result.push(best)
  }
  return result
}

function projectBox(box, axis) {
  const size = box.getSize(vec())
  return (Math.abs(axis.x) * size.x + Math.abs(axis.y) * size.y + Math.abs(axis.z) * size.z) / 2
}

// Keep the original orientations. Increase radial separation, then relax
// overlapping silhouettes in the initial camera plane. The resulting offsets
// are world-space, so rotating the exploded view never reshuffles the pieces.
function layout(parts, right, up) {
  const center = parts.reduce((c, p) => c.add(p.b.mid), vec()).divideScalar(parts.length)
  const avg = parts.reduce((s, p) => s + p.b.box.getSize(vec()).length(), 0) / parts.length
  for (const part of parts) {
    part.offset = part.b.mid.clone().sub(center).multiplyScalar(0.68)
    part.width = projectBox(part.b.box, right)
    part.height = projectBox(part.b.box, up)
  }
  if (parts.length === 2 && parts.some((p) => p.b.id === '32019.dat')) {
    const tire = parts.find((p) => p.b.id === '32019.dat')
    const axis = new T.Vector3(0, 0, 1).transformDirection(tire.b.transform)
    if (Math.abs(axis.dot(right)) < 0.28) axis.addScaledVector(right, 0.8).normalize()
    tire.offset.copy(axis).multiplyScalar(112)
    parts
      .find((p) => p !== tire)
      .offset.copy(tire.offset)
      .negate()
    return
  }
  for (let pass = 0; pass < 24; pass++) {
    for (let i = 0; i < parts.length; i++)
      for (let j = 0; j < i; j++) {
        const a = parts[i],
          b = parts[j]
        const d = a.b.mid.clone().add(a.offset).sub(b.b.mid).sub(b.offset)
        const x = d.dot(right),
          y = d.dot(up)
        const dx = (a.width + b.width) * 1.17 + avg * 0.14 - Math.abs(x)
        const dy = (a.height + b.height) * 1.17 + avg * 0.14 - Math.abs(y)
        if (dx <= 0 || dy <= 0) continue
        const horizontal = dx < dy
        const shift = (horizontal ? right : up)
          .clone()
          .multiplyScalar((horizontal ? dx : dy) * 0.51 * (Math.sign(horizontal ? x : y) || 1))
        a.offset.add(shift)
        b.offset.sub(shift)
      }
  }
}

export function inspect({ seed, shown, data, camera, controls, scene, context, notify, finish }) {
  let needsUpdate = true
  const startEye = camera.position.clone(),
    startTarget = controls.target.clone()
  const direction = startEye.clone().sub(startTarget).normalize()
  const right = vec().crossVectors(camera.up, direction).normalize()
  const up = vec().crossVectors(direction, right)
  const root = new T.Group()
  const ray = new T.Raycaster()
  const parts = cluster(seed, shown, data).map((b) => {
    const mesh = new T.Mesh(b.h.g, b.h.mat.clone())
    const lines = new T.LineSegments(
      new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(b.h.edge, 3)),
      new T.LineBasicMaterial({ transparent: true, depthWrite: false }),
    )
    mesh.matrixAutoUpdate = false
    mesh.add(lines)
    root.add(mesh)
    const start = pose(b)
    // Temporarily remove this one instance from the assembled model.
    b.h.mesh.setMatrixAt(b.slot, new T.Matrix4().makeScale(0, 0, 0))
    b.h.mesh.instanceMatrix.needsUpdate = true
    return { b, mesh, lines, start }
  })
  scene.add(root)
  layout(parts, right, up)
  let index = 0,
    solo = false,
    spread = 0.88,
    targetSpread = 0.88,
    active = true,
    closing = false
  let time = performance.now(),
    last = time
  let fromEye = startEye,
    fromTarget = startTarget,
    fromSpread = 0
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const duration = reduced ? 1 : 860
  const lift = direction
    .clone()
    .multiplyScalar(Math.min(170, startEye.distanceTo(startTarget) * 0.22))
  const center = vec()
  let destination = vec(),
    radius = 1
  function fit() {
    const bounds = new T.Box3()
    for (const part of parts) {
      if (solo && part !== parts[index]) continue
      bounds.union(part.b.box)
      if (!solo) bounds.union(part.b.box.clone().translate(part.offset))
    }
    bounds.getCenter(center).add(lift)
    radius = Math.max(10, bounds.getSize(vec()).length() * 0.5)
    const fov = Math.tan((camera.fov * Math.PI) / 360)
    const width = projectBox(bounds, right),
      height = projectBox(bounds, up)
    const distance =
      Math.max(width / (camera.aspect * 0.74), height / 0.74) / fov + projectBox(bounds, direction)
    destination = center.clone().addScaledVector(direction, Math.max(40, distance))
  }
  function home() {
    fit()
    controls.target.copy(center)
    camera.position.copy(destination)
    controls.update()
  }
  function update() {
    needsUpdate = true
    parts.forEach(({ mesh, lines }, i) => {
      const highlight = i === index && !solo && parts.length > 1
      mesh.visible = !solo || i === index
      mesh.material.emissive.setHex(highlight ? 0x1a0900 : 0)
      lines.material.color.setHex(highlight ? 0xfa5c1e : 0x151915)
      lines.material.opacity = highlight ? 0.88 : 0.32
    })
    notify({ part: parts[index].b, count: parts.length, index, solo, spread: targetSpread })
  }
  function select(i) {
    if (closing || i < 0) return
    index = (i + parts.length) % parts.length
    update()
    if (solo) home()
  }
  function frame(now) {
    if (!active && !needsUpdate && spread === targetSpread) return false
    needsUpdate = false
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const t = T.MathUtils.clamp((now - time) / duration, 0, 1)
    if (closing && t >= 1) {
      root.removeFromParent()
      for (const { b, mesh, lines, start } of parts) {
        b.h.mesh.setMatrixAt(b.slot, start)
        b.h.mesh.instanceMatrix.needsUpdate = true
        mesh.material.dispose()
        lines.material.dispose()
        lines.geometry.dispose()
      }
      controls.enabled = true
      controls.target.copy(startTarget)
      camera.position.copy(startEye)
      controls.update()
      context(1)
      finish()
      return false
    }
    const phase = closing ? 1 - t : t
    const pull = ease(phase / 0.42)
    if (active) {
      const travel = closing ? ease(t / 0.78) : ease((t - 0.12) / 0.71)
      controls.target.lerpVectors(fromTarget, closing ? startTarget : center, travel)
      // Interpolate the viewing direction separately so a rotated close-up
      // never passes through the center of the assembly on its way back.
      const axis = fromEye.clone().sub(fromTarget)
      const length = axis.length()
      axis.normalize()
      const rotation = new T.Quaternion().setFromUnitVectors(axis, direction)
      axis.applyQuaternion(new T.Quaternion().slerp(rotation, travel))
      const endDistance = closing
        ? startEye.distanceTo(startTarget)
        : destination.distanceTo(center)
      camera.position
        .copy(controls.target)
        .addScaledVector(axis, T.MathUtils.lerp(length, endDistance, travel))
      controls.update()
      context(1 - ease((phase - 0.08) / 0.32))
      if (t >= 1) {
        active = false
        controls.enabled = true
      }
    }
    const changing = Math.abs(spread - targetSpread) > 0.001
    spread = changing && !reduced ? T.MathUtils.damp(spread, targetSpread, 19, dt) : targetSpread
    const amount = solo ? 0 : (closing ? fromSpread : spread) * ease((phase - 0.38) / 0.62)
    for (const { b, mesh, start, offset } of parts) {
      mesh.matrix.copy(b.transform)
      const p = vec()
        .setFromMatrixPosition(start)
        .lerp(vec().setFromMatrixPosition(b.transform), pull)
      mesh.matrix.setPosition(p.addScaledVector(lift, pull).addScaledVector(offset, amount))
      mesh.matrixWorldNeedsUpdate = true
    }
    return true
  }
  fit()
  controls.enabled = false
  update()
  return {
    frame,
    home,
    get radius() {
      return radius
    },
    changeSpread(x) {
      if (!closing) targetSpread = x
    },
    shift(d) {
      select(index + d + parts.length)
    },
    toggle() {
      if (closing || parts.length === 1) return
      solo = !solo
      update()
      home()
    },
    pick(event, canvas) {
      if (active || solo) return
      const r = canvas.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2(
          (2 * (event.clientX - r.left)) / r.width - 1,
          1 - (2 * (event.clientY - r.top)) / r.height,
        ),
        camera,
      )
      const hit = ray.intersectObjects(root.children, false)[0]
      if (hit) select(root.children.indexOf(hit.object))
    },
    close() {
      if (closing) return
      fromEye = camera.position.clone()
      fromTarget = controls.target.clone()
      fromSpread = solo ? 0 : spread
      const elapsed = performance.now() - time
      time = performance.now() - (active ? Math.max(0, duration - elapsed) : 0)
      closing = active = true
      controls.enabled = false
      solo = false
      for (const part of parts) part.mesh.visible = true
    },
  }
}
