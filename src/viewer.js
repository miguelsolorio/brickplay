import { loadStickers, StickerMaterial } from './stickers'
import { createHighlights } from './highlights'
import { placementTime } from './timeline'
import { inspect, pickPart } from './inspect'
import { fetchAsset, loadJSON } from './assets'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { N8AOPass } from 'n8ao'

const v = (...args) => new T.Vector3(...args),
  box = () => new T.Box3()
const overrides = {
  0: 0x202227,
  256: 0x1c1c1f,
  378: 0x7fa68d,
  14: 0xffc207,
  4: 0xd91816,
  15: 0xe1e1dd,
  71: 0xa7aaad,
  72: 0x61656b,
  1: 0x0062b1,
  28: 0x9a7957,
  47: 0xbed3da,
}
const shade = (c) => new T.Color(overrides[c] ?? palette[c]?.[1] ?? '#e6e6e6')
let palette
const clamp = (t) => Math.min(Math.max(0, t), 1)
const labels = {
  '@3166.dat': 'Wheel arch',
  '@70495.dat': 'Windscreen',
  '@42195.dat': 'Technic connector',
  '@3262.dat': 'Round brick',
  '@77844.dat': 'Corner plate',
  '@1126pt0.dat': 'Land Rover badge',
}
const rounded = (n) => (n + 3) & ~3
export async function viewer(container, data, changed) {
  const [meta, raw] = await Promise.all([
    loadJSON('/parts.json'),
    fetchAsset('/mesh.pack').then((r) =>
      new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    ),
  ])
  const atlas = meta.stickers && (await loadStickers())
  palette = meta.colors
  const renderer = new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  })
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(24, 1, 1, 10000)
  const canvas = renderer.domElement
  container.prepend(canvas)
  const controls = new OrbitControls(camera, canvas)
  controls.minDistance = 12
  controls.maxDistance = data.pages[0].viewDirection ? 32000 : 8000
  controls.zoomSpeed = 1.1
  controls.screenSpacePanning = true
  controls.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.PAN, RIGHT: T.MOUSE.PAN }
  let checkDistance = 0,
    locked = false,
    dirty = true,
    stage = '',
    current = null,
    whole = false,
    preview = false,
    showHighlight = true
  let inspection, onPick, gesture
  // OrbitControls emits start even on a stationary press. Only actual drags
  // should lock the build camera. Multi-touch is always a camera gesture.
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.isPrimary || e.button !== 0 || gesture) {
        gesture = null
        return
      }
      gesture = {
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        eye: camera.position.clone(),
        target: controls.target.clone(),
      }
    },
    true,
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (gesture && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 5) {
        gesture = null
        move()
      }
    },
    true,
  )
  canvas.addEventListener('pointercancel', () => {
    gesture = null
  })
  canvas.addEventListener('pointerup', (e) => {
    const tap = gesture
    gesture = null
    if (!tap || tap.id !== e.pointerId || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 5)
      return
    if (controls.enabled) {
      camera.position.copy(tap.eye)
      controls.target.copy(tap.target)
      controls.update()
    }
    if (inspection) {
      inspection.pick(e, canvas)
      dirty = true
      return
    }
    const part = pickPart(canvas, camera, e, shown)
    if (part) onPick?.(part)
  })
  const move = () => {
    dirty = true
    if (inspection || gesture) return
    locked = true
    changed()
  }
  controls.addEventListener('change', () => (dirty = true))
  controls.addEventListener('start', move)
  controls.addEventListener('end', () => {
    dirty = true
    if (!inspection && !gesture) changed()
  })
  const env = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment()
  scene.environment = env.fromScene(room, 0.035).texture
  room.dispose()
  env.dispose()
  scene.environmentIntensity = 0.5
  const key = new T.DirectionalLight(0xfff6e7, 1.74)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.normalBias = 0.48
  key.shadow.bias = -0.00015
  key.shadow.radius = 3
  scene.add(key, key.target, new T.HemisphereLight(0xf5faff, 0xfff0d7, 0.79))
  const rim = new T.DirectionalLight(0xe0edff, 1.18)
  rim.position.set(-4, 5, -5)
  scene.add(rim)
  const ao = new N8AOPass(scene, camera, 512, 512)
  ao.renderToScreen = true
  ao.setQualityMode('Medium')
  Object.assign(ao.configuration, {
    aoRadius: 16,
    distanceFalloff: 0.55,
    intensity: 2.8,
    halfRes: true,
    transparencyAware: false,
    gammaCorrection: true,
  })
  const meshes = new Map(),
    batches = new Map()
  function geometry(id, color, prints) {
    const key = id + '/' + color + (prints ? JSON.stringify(prints) : '')
    if (meshes.has(key)) return meshes.get(key)
    let [title, n, count, edgeCount, start] = meta.items[id]
    const g = new T.BufferGeometry()
    const xyz = new Float32Array(raw, start, n * 3)
    start += n * 12
    g.setAttribute('position', new T.BufferAttribute(xyz, 3))
    g.setAttribute('normal', new T.BufferAttribute(new Int8Array(raw, start, n * 3), 3, true))
    start += rounded(n * 3)
    const colors = new Uint16Array(raw, start, n)
    start += rounded(n * 2)
    g.setIndex(new T.BufferAttribute(new Uint32Array(raw, start, count), 1))
    start += count * 4
    const edge = new Float32Array(raw, start, edgeCount * 6)
    // Opaque prints on transparent parts (such as the Falcon canopy) keep
    // their own opacity. LDraw color 16 inherits the part's glazing.
    const glass = palette[color]?.[2] < 200
    const channels = glass ? 4 : 3
    const rgb = new Float32Array(n * channels),
      cache = {}
    for (let i = 0; i < n; i++) {
      const c = colors[i] === 16 ? color : colors[i]
      ;(cache[c] ??= shade(c)).toArray(rgb, i * channels)
      if (glass) rgb[i * channels + 3] = palette[c]?.[2] < 200 ? 0.26 : 1
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, channels))
    g.computeBoundingBox()
    const Material = prints ? StickerMaterial : T.MeshStandardMaterial
    const mat = new Material({
      map: prints ? atlas : null,
      userData: { prints },
      vertexColors: true,
      side: T.DoubleSide,
      roughness: glass ? 0.16 : color === 256 ? 0.76 : 0.305,
      metalness: color === 179 ? 0.48 : 0.025,
      transparent: glass,
      depthWrite: !glass,
    })
    mat.forceSinglePass = true
    const name =
      labels[id] ??
      (id.startsWith('@642')
        ? 'Sticker'
        : id.startsWith('@shock')
          ? 'Shock absorber'
          : id.startsWith('@string')
            ? 'Tie-down cord'
            : id.startsWith('@rope')
              ? 'Winch cord'
              : id.startsWith('@rubber')
                ? 'Drive belt'
                : title)
    const item = { id, name, g, mat, edge, bricks: [], color, key }
    meshes.set(key, item)
    return item
  }
  const orient = new T.Matrix4().makeRotationX(Math.PI)
  const badges = []
  for (const [index, b] of data.bricks.entries()) {
    const print = meta.stickers?.[index]
    if (print && print.id !== b.id) throw new Error('Sticker placement mismatch at part ' + index)
    const h = geometry(b.id, b.color, print?.prints)
    b.h = h
    if (b.edition === '29' && (print?.alternate || /^jp(mark|number|plate)29/.test(b.id))) {
      const variant = geometry(b.id.replace('29', '18'), b.color, print?.alternate)
      variant.bricks.push(b)
      badges.push({ brick: b, alternate: variant, standard: h })
    }
    h.bricks.push(b)
    b.transform = new T.Matrix4().set(...b.matrix, 0, 0, 0, 1).premultiply(orient)
    b.box = h.g.boundingBox.clone().applyMatrix4(b.transform)
    b.mid = b.box.getCenter(v())
    b.name = h.name
    b.paint = palette[b.color]?.[0] || ''
  }
  function setEdition(id) {
    data.state.edition = id
    for (const { brick, alternate, standard } of badges) {
      const h = id === '18' ? alternate : standard
      brick.h = h
      brick.id = h.id
      brick.name = h.name
      brick.box.copy(h.g.boundingBox).applyMatrix4(brick.transform)
      brick.box.getCenter(brick.mid)
    }
    current = null
    stage = ''
  }
  if (badges.length) setEdition(data.state.edition)
  for (const h of meshes.values()) {
    const mesh = new T.InstancedMesh(h.g, h.mat, h.bricks.length)
    mesh.frustumCulled = false
    mesh.count = 0
    mesh.castShadow = mesh.receiveShadow = !h.mat.transparent
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // The library provides true crease edges. Keep them in the same instance buffer.
    const lineGeo = new T.InstancedBufferGeometry()
    lineGeo.setAttribute('position', new T.BufferAttribute(h.edge, 3))
    lineGeo.setAttribute('placement', mesh.instanceMatrix)
    const lineMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute mat4 placement;
       void main(){gl_Position=projectionMatrix*modelViewMatrix*placement*vec4(position,1.);
       gl_Position.z-=0.49*projectionMatrix[3][2]*-1.0/gl_Position.w;}`,
      fragmentShader: `void main(){gl_FragColor=vec4(.006,.009,.013,${h.mat.transparent ? '.13' : '.29'});}`,
    })
    h.lines = new T.LineSegments(lineGeo, lineMat)
    h.lines.frustumCulled = false
    h.lines.renderOrder = 3
    if (h.edge.length) scene.add(h.lines)
    mesh.userData.h = h
    h.mesh = mesh
    batches.set(h.key, mesh)
    scene.add(mesh)
  }
  // Ground contact and soft penumbra are derived from the current assembly footprint.
  const plane = new T.PlaneGeometry(1, 1)
  const shadowCanvas = document.createElement('canvas')
  shadowCanvas.width = shadowCanvas.height = 512
  const ctx = shadowCanvas.getContext('2d')
  const shadowMap = new T.CanvasTexture(shadowCanvas)
  const ground = new T.Mesh(
    plane,
    new T.MeshBasicMaterial({
      map: shadowMap,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  )
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  function lightBounds(parts, bounds) {
    const mid = bounds.getCenter(v()),
      dim = bounds.getSize(v()),
      len = Math.max(20, dim.length())
    key.target.position.copy(mid)
    key.position.copy(mid).addScaledVector(v(-0.5, 1, 0.65), len)
    const sc = key.shadow.camera
    Object.assign(sc, {
      left: -len * 0.55,
      right: len * 0.55,
      bottom: -len * 0.55,
      top: len * 0.55,
      near: len * 0.1,
      far: len * 2.5,
    })
    sc.updateProjectionMatrix()
    key.shadow.normalBias = Math.min(0.6, len / 600)
    const width = Math.max(dim.x, dim.z, dim.y * 0.34, 24) * 1.65
    ground.scale.set(width, width, 1)
    ground.position.set(mid.x, bounds.min.y - 0.7, mid.z)
    ctx.clearRect(0, 0, 512, 512)
    const s = 512 / width
    for (const [blur, opacity, range] of [
      [20, 0.33, 1],
      [8, 0.55, 0.14],
      [3, 0.88, 0.018],
    ]) {
      ctx.beginPath()
      for (const b of parts) {
        if (b.box.min.y - bounds.min.y > len * range) continue
        const size = b.box.getSize(v()),
          x = 256 + (b.mid.x - mid.x) * s,
          y = 256 + (b.mid.z - mid.z) * s
        const w = Math.max(size.x * s * 0.48, 2),
          d = Math.max(size.z * s * (b.id === '32019.dat' ? 0.24 : 0.48), 2)
        ctx.moveTo(x + w, y)
        ctx.ellipse(x, y, w, d, 0, 0, Math.PI * 2)
      }
      ctx.filter = 'blur(' + blur + 'px)'
      ctx.fillStyle = 'rgba(28,33,32,' + opacity + ')'
      ctx.fill()
    }
    ctx.filter = 'none'
    for (const b of parts)
      if (b.id === '32019.dat' && b.n === 415) {
        ctx.save()
        ctx.translate(256 + (b.mid.x - mid.x) * s, 256 + (b.mid.z - mid.z) * s)
        ctx.scale(55 * s, 55 * s)
        const spot = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
        spot.addColorStop(0, 'rgba(11,12,12,.98)')
        spot.addColorStop(1, 'rgba(16,18,17,0)')
        ctx.fillStyle = spot
        ctx.fillRect(-1, -1, 2, 2)
        ctx.restore()
      }
    shadowMap.needsUpdate = true
  }
  const highlights = createHighlights(renderer, scene, camera, ao)
  let style = 0
  function activeParts() {
    if (preview || !current || (current.event.remove && lastTime >= placementTime)) return []
    return current.moving
  }
  function highlightSamples() {
    const selected = activeParts()
    // The finished model has no current move. Use a visible piece as an example.
    const rect = canvas.getBoundingClientRect()
    const example = selected.length
      ? null
      : (pickPart(
          canvas,
          camera,
          {
            clientX: rect.left + rect.width * 0.56,
            clientY: rect.top + rect.height * 0.56,
          },
          shown,
        ) ?? shown[0])
    const parts = example ? [example] : selected
    dirty = true
    return { example: !!example, parts, images: highlights.samples(parts) }
  }
  let shown = [],
    framed = [],
    bounds = box(),
    delta = v(),
    lastTime = -1
  function setup(t, mode) {
    current = t
    preview = mode
    const { pg, event, group } = t,
      p = pg.page,
      n = event.n
    const all = whole || preview
    // Keep the local room in frame as the station grows. Include already-built
    // supports in the same area, even when they came from an earlier book.
    if (!all && pg.context && !pg.area) {
      const area = box()
      for (const b of data.bricks) if (b.p === p) area.union(b.box)
      for (const frame of data.ticks.slice(pg.start, pg.end)) {
        if (frame.join || frame.event.placeFrom) {
          for (const b of frame.moving) area.union(b.box)
        }
      }
      if (area.isEmpty()) {
        for (const b of data.bricks) if (b.p >= p - 4 && b.p < p) area.union(b.box)
      }
      if (!area.isEmpty()) pg.area = area.expandByScalar(pg.context)
    }
    const keyName = preview
      ? 'preview' + p
      : [
          pg.route,
          all ? 'all' : group?.until || 0,
          p >= 209 && p <= 226 ? 'bottom' : 'top',
          p,
        ].join('/')
    const reset = stage !== keyName
    stage = keyName
    for (const mesh of batches.values()) mesh.count = 0
    shown = data.bricks.filter(
      (b) => data.visible(b, t, all) && (all || !pg.area || pg.area.intersectsBox(b.box)),
    )
    if (!shown.length)
      shown = t.moving.length ? t.moving : data.bricks.filter((b) => data.visible(b, t, true))
    for (const b of shown) {
      const mesh = b.h.mesh
      b.slot = mesh.count++
      mesh.setMatrixAt(b.slot, b.transform)
    }
    for (const mesh of batches.values()) {
      mesh.visible = mesh.count > 0
      mesh.userData.h.lines.visible = mesh.visible
      mesh.userData.h.lines.geometry.instanceCount = mesh.count
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true
    }
    const extent = box()
    for (const b of t.moving) extent.union(b.box)
    if (reset) {
      bounds = box()
      // Frame all pieces for this page within the current subassembly.
      const finish = data.ticks[Math.min(pg.end - 1, !all && group ? group.until - 1 : Infinity)]
      framed = data.bricks.filter(
        (b) =>
          data.visible(b, finish, true) &&
          (all || !pg.area || pg.area.intersectsBox(b.box)) &&
          (all || !pg.detailFrom || b.p >= pg.detailFrom || b.placeOn === pg.page) &&
          (all ||
            !group ||
            (b.route === pg.route &&
              (group.start == null ? b.n >= group.from : b.tick >= group.start))),
      )
      for (const b of framed) bounds.union(b.box)
      if (bounds.isEmpty()) bounds.copy(extent)
      lightBounds(framed, bounds)
      if (!locked) fit(false, framed)
    }
    const size = extent.getSize(v()),
      center = extent.getCenter(v()),
      model = bounds.getCenter(v())
    let axis = v(0, 1, 0)
    if (t.pieces.length === 1) {
      const b = t.pieces[0]
      axis = v(0, -1, 0).transformDirection(b.transform)
      if (/Pin|Axle|Bush|Wheel|Tyre|Gear/.test(b.name)) {
        const d = b.h.g.boundingBox.getSize(v())
        axis = (
          /Wheel|Tyre|Gear/.test(b.name)
            ? v(0, 0, 1)
            : d.x >= d.z && d.x >= d.y
              ? v(1, 0, 0)
              : d.z >= d.y
                ? v(0, 0, 1)
                : v(0, 1, 0)
        ).transformDirection(b.transform)
        if (axis.dot(center.clone().sub(model)) < 0) axis.negate()
      }
    } else if (t.join || event.batch) {
      const diff = center.clone().sub(model)
      if (Math.abs(diff.z) > Math.abs(diff.y) * 2 && Math.abs(diff.z) > Math.abs(diff.x))
        axis.set(0, 0, Math.sign(diff.z))
      else if (Math.abs(diff.x) > Math.abs(diff.y) * 1.2) axis.set(Math.sign(diff.x), 0, 0)
    }
    if (event.remove) axis.set(0, -1, 0)
    delta = axis.multiplyScalar(
      Math.min(
        bounds.getSize(v()).length() * 0.32,
        Math.max(24, Math.min(size.length() * 0.7, 160)),
      ),
    )
    dirty = true
    lastTime = -1
  }
  function fit(detail = false, parts = framed) {
    if (!current) return
    const p = current.pg.route === 'import' ? 16 : current.pg.page
    let direction = v(1.16, 0.72, 1)
    if (preview || p >= 230) direction = v(1.24, 0.465, 1)
    if (p < 16) direction = v(1, 0.63, 1.2)
    if (p >= 16 && p <= 31) direction = v(0.85, 0.82, 1.22)
    if (p >= 32 && p < 230) direction = v(1, 1.08, 1)
    if (
      (p >= 65 && p <= 72) ||
      (p >= 138 && p <= 157) ||
      (p >= 194 && p <= 205) ||
      p === 227 ||
      p === 228 ||
      p === 231 ||
      p === 275
    )
      direction.z *= -1
    if ((p >= 209 && p <= 226) || p === 80 || p === 81) direction.y *= -1
    if (!preview && (p === 240 || p === 241))
      direction = p === 240 ? v(0.61, 1.46, 1) : v(-1.1, 0.7, 1)
    if (!preview && p >= 249 && p <= 273) direction.y = 1.4
    if (p === 20 || p === 21) direction.x = 0.25

    if (data.state.edition) {
      const page = current.pg.page
      if (preview || page === 372) direction = v(1.12, 0.66, 1.38)
      else if (page >= 352) direction = v(1.5, 0.76, 0.9)
      else if ([15, 16, 17, 18, 19, 64, 65].includes(page)) direction.y *= -1
      else if (
        (page >= 102 && page <= 106) ||
        (page >= 149 && page <= 162) ||
        (page >= 229 && page <= 239)
      )
        direction.z *= -1
      else if ((page >= 115 && page <= 135) || (page >= 277 && page <= 283)) direction.x *= -1
    }
    // Some instructions need a view from the back of the assembly.
    if (current.pg.viewDirection) direction = v(...current.pg.viewDirection)
    if (detail) {
      direction = camera.position.clone().sub(controls.target)
      parts = current.moving.length ? current.moving : shown
    }
    direction.normalize()
    const right = v()
      .crossVectors(v(0, 1, 0), direction)
      .normalize()
    const up = v().crossVectors(direction, right)
    const projected = box(),
      points = []
    for (const { box: b } of parts) {
      for (const x of [b.min.x, b.max.x])
        for (const y of [b.min.y, b.max.y])
          for (const z of [b.min.z, b.max.z]) {
            const a = v(x, y, z),
              q = v(a.dot(right), a.dot(up), a.dot(direction))
            points.push(q)
            projected.expandByPoint(q)
          }
    }
    const mid = projected.getCenter(v()),
      target = v()
        .addScaledVector(right, mid.x)
        .addScaledVector(up, mid.y)
        .addScaledVector(direction, mid.z)
    const span = Math.tan((camera.fov * Math.PI) / 360)
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      small = w < 680
    let spaceX = small ? 0.86 : preview ? 0.79 : 0.73,
      spaceY = preview ? 0.856 : 0.69
    if (!preview && small) spaceY = 0.54
    let dist = detail ? 160 : 60
    for (const point of points) {
      point.sub(mid)
      dist = Math.max(
        dist,
        Math.max(Math.abs(point.x) / (camera.aspect * spaceX), Math.abs(point.y) / spaceY) / span +
          point.z,
      )
    }
    const offset = preview ? (small ? 0 : -0.112) : small ? 0.025 : -0.04
    target.addScaledVector(up, dist * span * offset)
    camera.position.copy(target).addScaledVector(direction, dist)
    controls.target.copy(target)
    checkDistance = dist
    controls.update()
    dirty = true
  }

  function startInspection(seed, notify, done) {
    const contextObjects = [ground]
    for (const mesh of batches.values())
      if (mesh.visible) contextObjects.push(mesh, mesh.userData.h.lines)
    const visible = contextObjects.filter((o) => o.visible)
    const state = locked
      ? { eye: camera.position.toArray(), target: controls.target.toArray() }
      : null
    // Fade only the assembled model. Inspection copies have independent
    // materials, so none of these changes affect the lifted pieces.
    const materials = new Map()
    for (const object of visible) {
      const mat = object.material
      if (!materials.has(mat))
        materials.set(mat, {
          color: mat.color?.clone(),
          emissive: mat.emissive?.clone(),
          opacity: mat.opacity,
          env: mat.envMapIntensity,
        })
    }
    const background = new T.Color(0xeef1ef)
    const context = (weight) => {
      for (const obj of visible)
        obj.visible = weight > 0 && (!obj.material.isShaderMaterial || weight > 0.6)
      for (const [mat, source] of materials) {
        if (source.emissive) {
          mat.color.copy(source.color).multiplyScalar(weight)
          mat.emissive.copy(source.emissive).lerp(background, 1 - weight)
          mat.envMapIntensity = source.env * weight
        }
        if (mat.transparent) mat.opacity = source.opacity * weight
      }
    }
    inspection = inspect({
      seed,
      shown,
      data,
      camera,
      controls,
      scene,
      context,
      notify,
      finish() {
        inspection = null
        dirty = true
        lastTime = -1
        renderer.shadowMap.needsUpdate = true
        done()
      },
    })
    inspection.state = state
    dirty = true
    return inspection
  }
  function draw(t, fraction, mode) {
    if (inspection) {
      const moving = inspection.frame(performance.now())
      if (inspection) {
        if (!moving && !dirty) return
        camera.near = 0.25
        camera.far = Math.max(3500, camera.position.distanceTo(controls.target) + 2500)
        camera.updateProjectionMatrix()
        ao.configuration.aoRadius = Math.min(12, Math.max(1.5, inspection.radius * 0.055))
        renderer.shadowMap.needsUpdate = true
        ao.render(renderer, null, null, 0)
        dirty = moving
        return
      }
    }
    if (t !== current || mode !== preview) setup(t, mode)
    if (!dirty && fraction === lastTime) {
      highlights.pulse()
      return
    }
    const a = clamp((fraction - 0.04) / (placementTime - 0.04))
    const amount = t.event.remove ? a * a : Math.pow(1 - a, 3)
    if (lastTime !== fraction) {
      for (const b of t.moving) {
        if (!mode && t.event.check) continue
        const m = b.transform.clone()
        if (!preview) {
          m.elements[12] += delta.x * amount
          m.elements[13] += delta.y * amount
          m.elements[14] += delta.z * amount
        }
        if (t.event.remove && a === 1) m.makeScale(0, 0, 0)
        b.h.mesh.setMatrixAt(b.slot, m)
        b.h.mesh.instanceMatrix.needsUpdate = true
      }
      renderer.shadowMap.needsUpdate = true
    }
    if (t.event.check && !locked && !preview) {
      camera.position
        .sub(controls.target)
        .normalize()
        .multiplyScalar(Math.max(0.4, 1 - 0.14 * Math.sin(fraction * Math.PI)) * checkDistance)
        .add(controls.target)
      controls.update()
    }
    const radius = bounds.getSize(v()).length()
    const distance = camera.position.distanceTo(controls.target)
    camera.near = Math.max(
      0.25,
      Math.min(distance * 0.08, camera.position.distanceTo(bounds.getCenter(v())) - radius),
    )
    camera.far = Math.max(3500, distance + radius * 2 + 800)
    camera.updateProjectionMatrix()
    ground.visible = camera.position.y > ground.position.y
    ao.configuration.aoRadius = Math.min(25, Math.max(4, radius * 0.036))
    lastTime = fraction
    highlights.render(showHighlight ? activeParts() : [], style)
    dirty = false
  }
  function resize() {
    const w = container.clientWidth,
      h = container.clientHeight
    const bg = document.createElement('canvas')
    bg.width = w * 2
    bg.height = h * 2
    const c = bg.getContext('2d')
    c.scale(2, 2)
    const gradient = c.createRadialGradient(
      w * 0.51,
      h * 0.4,
      0,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.67,
    )
    gradient.addColorStop(0, '#f7f8f7')
    gradient.addColorStop(1, '#e5e8e7')
    c.fillStyle = gradient
    c.fillRect(0, 0, w, h)
    for (let x = (w / 2) % 28; x < w; x += 28)
      for (let y = 14; y < h; y += 28) {
        c.fillStyle = 'rgba(42,55,50,.105)'
        c.beginPath()
        c.arc(x, y, 0.83, 0, Math.PI * 2)
        c.fill()
      }
    scene.background?.dispose()
    scene.background = new T.CanvasTexture(bg)
    scene.background.colorSpace = T.SRGBColorSpace
    const dpr = Math.min(2.15, Math.max(devicePixelRatio, 1.65), Math.sqrt(4400000 / (w * h)))
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h, false)
    ao.setSize(Math.floor(w * dpr), Math.floor(h * dpr))
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (inspection) inspection.home()
    else if (!locked && current) fit()
    dirty = true
  }
  new ResizeObserver(resize).observe(container)
  resize()
  function restore(state) {
    locked = !!state
    if (state) {
      camera.position.fromArray(state.eye)
      controls.target.fromArray(state.target)
      controls.update()
    }
    stage = ''
    current = null
    dirty = true
  }
  return {
    draw,
    setEdition,
    restore,
    resize,
    onPick(fn) {
      onPick = fn
    },
    inspect: startInspection,
    state: () =>
      inspection
        ? inspection.state
        : locked
          ? { eye: camera.position.toArray(), target: controls.target.toArray() }
          : null,
    zoom(scale) {
      camera.position.sub(controls.target).multiplyScalar(scale).add(controls.target)
      controls.update()
      move()
    },
    focus() {
      if (inspection) return
      fit(true)
      move()
    },
    reset() {
      if (inspection) {
        inspection.home()
        dirty = true
        return
      }
      restore(null)
      changed()
    },
    highlightSamples,
    highlight(on, choice = style) {
      showHighlight = on
      style = choice
      dirty = true
    },
    whole(on) {
      whole = on
      stage = ''
      current = null
      dirty = true
    },
    canvas,
    controls,
  }
}

// Reuse the model's materials and geometry for the current parts tray.
export function thumbnailer() {
  const cache = new Map()
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000)
  const light = new T.DirectionalLight(0xfffbf4, 2.35)
  light.position.set(-3, 7, 5)
  scene.add(light, new T.HemisphereLight(0xffffff, 0xdeddd9, 1.65))
  let renderer
  return (b) => {
    const key = b.members?.map((part) => part.h.key).join('+') ?? b.h.key
    if (cache.has(key)) return cache.get(key)
    if (!renderer) {
      renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
      renderer.setSize(288, 240)
    }
    const mesh = new T.Group()
    mesh.rotation.x = Math.PI
    // Opposite-side decals face away from the parts camera in local coordinates.
    if (/^jp(?:crest186|(?:number|plate)\d{2}1)\.dat$/.test(b.id)) mesh.rotateY(Math.PI)
    // Frame the decorated face even when the part's default orientation hides it.
    const print = b.h.mat.userData.prints?.[0]
    if (print && !b.members) {
      const right = v(...print.right),
        down = v(...print.down)
      const front = v().crossVectors(down, right)
      mesh.setRotationFromMatrix(new T.Matrix4().makeBasis(right, down.negate(), front).transpose())
    }
    const lines = []
    const relative = b.transform.clone().invert()
    for (const part of b.members ?? [b]) {
      const model = new T.Mesh(part.h.g, part.h.mat)
      if (b.members) model.applyMatrix4(relative.clone().multiply(part.transform))
      const edge = new T.LineSegments(
        new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(part.h.edge, 3)),
        new T.LineBasicMaterial({ color: 0x202824, transparent: true, opacity: 0.3 }),
      )
      model.add(edge)
      lines.push(edge)
      mesh.add(model)
    }
    const bounds = new T.Box3().setFromObject(mesh),
      size = bounds.getSize(v()),
      c = bounds.getCenter(v())
    const d = Math.max(size.length(), 1)
    const direction =
      print && !b.members ? v(0.35, 0.42, 1.5) : size.z > size.x ? v(1.4, 1, 0.66) : v(0.66, 1, 1.4)
    camera.position.copy(c).addScaledVector(direction, d)
    camera.lookAt(c)
    camera.zoom = 1.95 / d
    camera.updateProjectionMatrix()
    scene.add(mesh)
    renderer.render(scene, camera)
    const url = renderer.domElement.toDataURL()
    cache.set(key, url)
    scene.remove(mesh)
    for (const edge of lines) {
      edge.geometry.dispose()
      edge.material.dispose()
    }
    return url
  }
}
