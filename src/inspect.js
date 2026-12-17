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

// A join records the complete set of bricks that moved together, including
// any smaller assemblies already attached to it. Intersect with the current
// view first so partial builds and alternate finishes stay local.
export function inspectionTree(seed, shown, data) {
  const visible = new Set(shown.filter((b) => !b.spare))
  const joins = data.ticks
    .filter((t) => t.join || t.event.placeFrom)
    .map((t) => t.moving.filter((b) => visible.has(b)))
    .filter((group) => group.length > 1)
    .sort((a, b) => b.length - a.length)
  const outer = joins.find((group) => group.includes(seed))
  const bricks = outer ?? cluster(seed, shown, data).sort((a, b) => a.tick - b.tick)

  function section(members) {
    const node = { bricks: members, children: [] }
    if (members.length === 1) return node
    const contained = new Set(members)
    const children = new Map()
    for (const group of joins) {
      if (group.length >= members.length || !group.every((b) => contained.has(b))) continue
      children.set(group[0], group)
      for (const b of group) contained.delete(b)
    }
    // Keep the runs built before and after a join together. For very large
    // unbroken runs, split near step boundaries to keep pieces legible.
    if (!children.size && members.length <= 24) {
      node.children = members.map((b) => ({ bricks: [b], children: [] }))
      return node
    }
    let run = []
    function flush() {
      if (run.length) node.children.push(section(run))
      run = []
    }
    for (const b of members) {
      if (children.has(b)) {
        flush()
        node.children.push(section(children.get(b)))
      } else if (contained.has(b)) {
        if (run.length >= 24 || (run.length >= 16 && run.at(-1).n !== b.n)) flush()
        run.push(b)
      }
    }
    flush()
    return node
  }
  return section(bricks)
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
  const startEye = camera.position.clone(),
    startTarget = controls.target.clone()
  const originalDirection = startEye.clone().sub(startTarget).normalize()
  const direction = originalDirection.clone()
  const right = vec(),
    up = vec()
  const root = new T.Group()
  const ray = new T.Raycaster()
  const matrix = new T.Matrix4()
  const tree = inspectionTree(
    seed,
    shown.filter((b) => {
      b.h.mesh.getMatrixAt(b.slot, matrix)
      return matrix.determinant() !== 0
    }),
    data,
  )
  const copies = new Map()
  for (const b of tree.bricks) {
    const mesh = new T.Mesh(b.h.g, b.h.mat.clone())
    const lines = new T.LineSegments(
      new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(b.h.edge, 3)),
      new T.LineBasicMaterial({ transparent: true, depthWrite: false }),
    )
    mesh.matrixAutoUpdate = false
    mesh.add(lines)
    root.add(mesh)
    const start = pose(b)
    mesh.matrix.copy(start)
    copies.set(b, { b, mesh, lines, start, from: vec() })
    b.h.mesh.setMatrixAt(b.slot, new T.Matrix4().makeScale(0, 0, 0))
    b.h.mesh.instanceMatrix.needsUpdate = true
  }
  scene.add(root)
  const history = []
  let parts, index, solo, spread, targetSpread, progress, playing
  let needsUpdate = true,
    active = false,
    opening = true,
    closing = false
  let time, last, duration, fromEye, fromTarget
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const lift = direction
    .clone()
    .multiplyScalar(Math.min(170, startEye.distanceTo(startTarget) * 0.22))
  const center = vec(),
    destination = vec()
  let radius = 1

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
    destination.copy(center).addScaledVector(direction, Math.max(40, distance))
  }
  function home() {
    fit()
    if (active) return
    controls.target.copy(center)
    camera.position.copy(destination)
    controls.update()
  }
  function update() {
    needsUpdate = true
    parts.forEach(({ members }, i) => {
      const highlight = i === index && !solo && parts.length > 1
      for (const { mesh, lines } of members) {
        mesh.visible = !solo || i === index
        mesh.material.emissive.setHex(highlight ? 0x1a0900 : 0)
        lines.material.color.setHex(highlight ? 0xfa5c1e : 0x151915)
        lines.material.opacity = highlight ? 0.88 : 0.32
      }
    })
    notify({
      bricks: parts[index].node.bricks,
      count: parts.length,
      index,
      solo,
      spread: targetSpread,
      depth: history.length,
      sections: parts.some((p) => p.members.length > 1),
      progress,
      playing,
    })
  }
  function transition(ms) {
    fromEye = camera.position.clone()
    fromTarget = controls.target.clone()
    for (const { from, mesh } of copies.values()) from.setFromMatrixPosition(mesh.matrix)
    duration = reduced ? 1 : ms
    time = last = performance.now()
    active = true
    controls.enabled = false
  }
  function show(nodes, selected) {
    const initial = !history.length
    for (const { mesh } of copies.values()) mesh.visible = false
    parts = nodes.map((node) => {
      const box = new T.Box3()
      for (const b of node.bricks) box.union(b.box)
      return {
        node,
        members: node.bricks.map((b) => copies.get(b)),
        b: node.bricks.length === 1 ? node.bricks[0] : { box, mid: box.getCenter(vec()) },
        offset: vec(),
      }
    })
    index = nodes.findIndex((n) => n.bricks.includes(selected))
    playing = solo = false
    progress = 0
    spread = targetSpread = initial ? 0 : 1
    direction.copy(camera.position).sub(controls.target).normalize()
    right.crossVectors(camera.up, direction).normalize()
    up.crossVectors(direction, right)
    if (!initial) layout(parts, right, up)
    fit()
    transition(opening ? 860 : 520)
    update()
  }
  function open(i, selected) {
    if (closing || solo) return
    const { node } = parts[i]
    if (!node.children.length) return select(i)
    opening = false
    history.push(parts.map((p) => p.node))
    show(node.children, selected ?? node.bricks[0])
  }
  function select(i) {
    if (closing) return
    playing = false
    index = (i + parts.length) % parts.length
    update()
    if (solo) home()
  }
  function seek(value, play = false) {
    progress = T.MathUtils.clamp(value, 0, parts.length)
    const wasPlaying = playing
    playing = play
    if (progress === parts.length) playing = false
    if (!targetSpread) spread = targetSpread = 1
    const next = Math.max(0, Math.ceil(progress) - 1)
    if (next !== index || !playing || !wasPlaying) {
      index = next
      update()
    } else notify({ progress, playing })
  }
  function frame(now) {
    if (!active && !needsUpdate && !playing && spread === targetSpread) return false
    needsUpdate = false
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const t = T.MathUtils.clamp((now - time) / duration, 0, 1)
    if (closing && t >= 1) {
      root.removeFromParent()
      for (const { b, mesh, lines, start } of copies.values()) {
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
    if (active) {
      const travel = closing ? ease(t / 0.78) : opening ? ease((t - 0.12) / 0.71) : ease(t)
      controls.target.lerpVectors(fromTarget, closing ? startTarget : center, travel)
      // Orbit back to the original view without going through the model.
      const axis = fromEye.clone().sub(fromTarget)
      const length = axis.length()
      axis.normalize()
      const rotation = new T.Quaternion().setFromUnitVectors(
        axis,
        closing ? originalDirection : direction,
      )
      axis.applyQuaternion(new T.Quaternion().slerp(rotation, travel))
      const endDistance = closing
        ? startEye.distanceTo(startTarget)
        : destination.distanceTo(center)
      camera.position
        .copy(controls.target)
        .addScaledVector(axis, T.MathUtils.lerp(length, endDistance, travel))
      controls.update()
      if (closing) context(ease((t - 0.6) / 0.32))
      else if (opening) context(1 - ease((t - 0.08) / 0.32))
      else context(0)
      if (t >= 1) {
        active = false
        controls.enabled = true
      }
    }
    const pos = vec()
    if (closing) {
      for (const { mesh, start, from } of copies.values()) {
        mesh.matrix.setPosition(pos.setFromMatrixPosition(start).lerp(from, ease((1 - t) / 0.8)))
        mesh.matrixWorldNeedsUpdate = true
      }
      return true
    }
    if (playing && !active) seek(progress + dt / 0.85, true)
    const changing = Math.abs(spread - targetSpread) > 0.001
    spread = changing && !reduced ? T.MathUtils.damp(spread, targetSpread, 19, dt) : targetSpread
    const travel = opening ? ease(t / 0.42) : ease(t)
    for (const [i, { members, offset }] of parts.entries()) {
      // A subassembly moves rigidly until it is opened. During replay only
      // the current placement moves, leaving later pieces spread out.
      const amount = solo ? 0 : spread * (1 - ease((progress - i) / 0.8))
      for (const { b, mesh, from } of members) {
        pos.setFromMatrixPosition(b.transform).add(lift).addScaledVector(offset, amount)
        mesh.matrix.copy(b.transform).setPosition(pos.lerp(from, 1 - travel))
        mesh.matrixWorldNeedsUpdate = true
      }
    }
    return true
  }
  show([tree], seed)
  return {
    frame,
    home,
    get radius() {
      return radius
    },
    changeSpread(x) {
      if (closing) return
      if (progress === parts.length) spread = 0
      playing = false
      progress = 0
      targetSpread = x
      update()
    },
    play() {
      if (closing || solo || parts.length < 2) return
      last = performance.now()
      seek(progress === parts.length ? 0 : progress, !playing)
    },
    scrub(value) {
      if (!closing) seek(value)
    },
    open() {
      open(index, history.length ? undefined : seed)
    },
    back() {
      if (!closing && history.length) show(history.pop(), parts[index].node.bricks[0])
    },
    shift(d) {
      select(index + d)
    },
    toggle() {
      if (closing || parts.length === 1) return
      playing = false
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
      const hit = ray.intersectObjects(
        root.children.filter((m) => m.visible),
        false,
      )[0]
      if (!hit) return
      for (const [i, part] of parts.entries()) {
        const selected = part.members.find((m) => m.mesh === hit.object)
        if (selected) return open(i, selected.b)
      }
    },
    close() {
      if (closing) return
      playing = false
      closing = true
      transition(860)
      for (const { mesh, from, b } of copies.values()) {
        if (!mesh.visible) from.setFromMatrixPosition(b.transform).add(lift)
        mesh.visible = true
      }
    },
  }
}
