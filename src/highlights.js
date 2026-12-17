import * as T from 'three'

export const highlightStyles = [
  ['Double outline', 'Yellow with a dark outer edge'],
  ['Amber glow', 'A soft halo with a bright rim'],
  ['Pink fill', 'A vivid, shaded replacement color'],
  ['Spotlight', 'Dim the rest of the build'],
  ['Blueprint', 'Cyan faces on a navy grid'],
  ['Safety stripes', 'Diagonal bands across the piece'],
  ['Corner brackets', 'Frame the part without covering it'],
  ['Pointer', 'A bold arrow aimed at the part'],
  ['Frosted build', 'Wash out the surrounding bricks'],
  ['Pulse rings', 'Expanding rings around the part'],
  ['Green glow', 'The original green outline with a soft halo'],
]

// Draw the selected instances separately, using their actual in-flight poses.
// The mask records coverage, directional lighting and the facing of the surface.
// Omitting the surrounding geometry here also marks occluded placements.
const maskMaterial = new T.ShaderMaterial({
  side: T.DoubleSide,
  vertexShader: `
    varying vec3 n;
    void main(){
      n=normalMatrix*normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader: `
    varying vec3 n;
    void main(){
      vec3 v=normalize(n);
      if(v.z<0.) v=-v;
      float light=clamp(.52+.48*dot(v,normalize(vec3(-.48,.83,.65))),0.,1.);
      gl_FragColor=vec4(1.,light,v.z,1.);
    }`,
})

// Work in display pixels, so strokes stay readable at any zoom or pixel ratio.
const fragmentShader = `
uniform sampler2D photo;
uniform sampler2D mask;
uniform vec2 size;
uniform vec4 bounds;
uniform vec3 arrowTip;
uniform int style;
uniform float phase;
uniform bool linearSource;
varying vec2 uv0;
const vec3 ink=vec3(.06,.075,.105);
const vec3 snow=vec3(1.);
const vec3 orange=vec3(1.,.27,.025);
const vec3 lemon=vec3(1.,.90,.035);
const vec3 blue=vec3(.075,.28,1.);
const vec3 pink=vec3(1.,.025,.41);
const float tau=6.28318530718;
float stripe(float d,float width){ return 1.-smoothstep(width-.55,width+.55,d); }
float coverage(vec2 p){return texture2D(mask,p/size).r;}
float expandMask(vec2 p,float radius){
  float result=0.;
  for(int i=0;i<12;i++){
    float a=tau*float(i)/12.;
    result=max(result,coverage(p+vec2(cos(a),sin(a))*radius));
  }
  return result;
}
float rectangle(vec2 p,vec2 h){
  vec2 d=abs(p)-h;
  return length(max(d,0.))+min(max(d.x,d.y),0.);
}
vec3 mark(vec3 base,vec2 p){
  vec3 info=texture2D(mask,uv0).rgb;
  float m=info.r;
  float light=info.g/max(.001,m);
  float facing=info.b/max(.001,m);
  float lum=dot(base,vec3(.299,.587,.114));
  vec2 center=(bounds.xy+bounds.zw)*.5;
  vec2 halfSize=(bounds.zw-bounds.xy)*.5;
  vec2 outDist=abs(p-center)-halfSize;
  float gap=max(outDist.x,outDist.y);
  bool nearPart=gap<7.;
  float rim=0.;
  if(nearPart&&m<1.) rim=max(expandMask(p,1.1),expandMask(p,2.2));
  if(style==0){
    if(!nearPart||m>=1.)return base;
    float gold=max(rim,expandMask(p,3.65));
    float outer=max(gold,expandMask(p,5.5));
    vec3 c=mix(mix(base,ink,outer),lemon,gold);
    return mix(mix(c,ink,expandMask(p,1.)),base,m);
  }
  if(style==1||style==10){
    if(gap>24.|| (style==10&&m>=1.))return base;
    float glow=0.;
    // Rotate the green halo's samples per pixel to soften bands along long edges.
    int taps=style==10?64:36;
    float rotation=style==10?tau*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))):0.;
    for(int i=0;i<taps;i++){
      float radius=(float(i)+.5)/float(taps);
      float angle=float(i)*2.399963+rotation;
      glow+=coverage(p+vec2(cos(angle),sin(angle))*radius*22.)*(1.-radius);
    }
    if(style==10){
      // Deepen the green against pale bricks and brighten it in shadow.
      vec3 halo=mix(vec3(.05,1.,.42),vec3(.0,.73,.29),lum);
      vec3 c=mix(base,halo,min(.82,glow*.079));
      c=mix(c,vec3(.0,.64,.27),rim);
      c=mix(c,vec3(.23,1.,.50),nearPart?expandMask(p,1.25):0.);
      return mix(c,base,m);
    }
    vec3 c=mix(base,vec3(1.,.26,0.),min(1.,glow*.16));
    c=mix(c,vec3(1.,.78,.06),rim);
    c=mix(c,snow,nearPart?expandMask(p,1.):0.);
    return mix(c,mix(base,vec3(1.,.55,.03),.23),m);
  }
  if(style==2){
    vec3 dye=mix(vec3(.54,.002,.17),vec3(1.,.10,.54),light);
    return mix(mix(base,snow,rim),dye+vec3(.08)*pow(facing,12.),m);
  }
  if(style==3){
    vec3 dim=mix(vec3(.016,.032,.07),base,.35);
    return mix(mix(dim,snow,rim),base,m);
  }
  if(style==4){
    vec2 grid=abs(mod(p,16.)-8.);
    vec3 navy=vec3(.025,.086,.20)+lum*vec3(.10,.25,.42);
    navy+=vec3(.025,.055,.08)*stripe(min(grid.x,grid.y),.48);
    vec3 c=mix(vec3(.01,.48,.85),vec3(.16,1.,1.),light);
    c+=vec3(.43,.08,.05)*pow(1.-facing,2.);
    return mix(mix(navy,snow,rim),c,m);
  }
  if(style==5){
    float bar=stripe(abs(mod(p.x-p.y,17.)-8.5),3.7);
    vec3 c=mix(ink,lemon,bar)*(.52+light*.5);
    return mix(mix(base,lemon,rim),c,m);
  }
  if(style==6){
    vec2 extent=max(halfSize+10.,vec2(21.));
    vec2 q=abs(p-center)-extent;
    float arm=clamp(min(extent.x,extent.y)*.55,12.,24.);
    float dist=min(rectangle(q+vec2(arm*.5,0.),vec2(arm*.5,1.85)),
                   rectangle(q+vec2(0.,arm*.5),vec2(1.85,arm*.5)));
    return mix(mix(base,ink,stripe(dist,1.7)),lemon,stripe(dist,0.));
  }
  if(style==7){
    vec2 q=p-arrowTip.xy;
    q.y*=arrowTip.z;
    float head=max(abs(q.x)*.86-q.y*.51,q.y-22.);
    float shape=min(head,rectangle(q-vec2(0.,32.),vec2(5.,15.)));
    vec3 c=mix(mix(base,snow,rim),base,m);
    c=mix(c,ink,stripe(shape,3.7));
    c=mix(c,snow,stripe(shape,2.2));
    return mix(c,orange,stripe(shape,0.));
  }
  if(style==8){
    vec3 frost=mix(vec3(.92,.945,.99),vec3(lum),.24);
    return mix(mix(frost,blue,rim),base,m);
  }
  float d=length(p-center)-max(length(halfSize),11.)-7.;
  vec3 c=mix(mix(base,snow,rim),base,m);
  c=mix(c,ink,stripe(abs(d),2.7));
  c=mix(c,pink,stripe(abs(d),1.65));
  float wave=stripe(abs(d-3.-phase*23.),2.);
  return mix(c,pink,wave*(1.-phase));
}
void main(){
  vec3 base=texture2D(photo,uv0).rgb;
  if(linearSource)base=sRGBTransferOETF(vec4(base,1.)).rgb;
  bool offscreen=bounds.z<0.||bounds.w<0.||bounds.x>size.x||bounds.y>size.y;
  gl_FragColor=vec4(offscreen||style<0?base:mark(base,uv0*size),1.);
}`

const target = (w, h, options = {}) =>
  new T.WebGLRenderTarget(w, h, { depthBuffer: false, ...options })

export function createHighlights(renderer, scene, camera, ao) {
  const canvas = renderer.domElement
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const maskScene = new T.Scene(),
    pool = []
  const color = target(1, 1)
  const mask = target(1, 1, { depthBuffer: true })
  const uniforms = {
    photo: { value: null },
    mask: { value: null },
    size: { value: new T.Vector2() },
    bounds: { value: new T.Vector4() },
    arrowTip: { value: new T.Vector3() },
    style: { value: 0 },
    phase: { value: 0 },
    linearSource: { value: false },
  }
  const shader = new T.ShaderMaterial({
    uniforms,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 uv0;void main(){uv0=uv; gl_Position=vec4(position.xy,0.,1.);}`,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), shader)
  quad.frustumCulled = false
  const projection = new T.Matrix4(),
    matrix = new T.Matrix4()
  const point = new T.Vector3(),
    world = new T.Box3(),
    box = new T.Box3()
  let live = false,
    lastPulse = 0
  function poses(parts) {
    world.makeEmpty()
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      let mesh = pool[i]
      if (!mesh) {
        mesh = new T.Mesh(part.h.g, maskMaterial)
        mesh.matrixAutoUpdate = false
        mesh.frustumCulled = false
        maskScene.add(mesh)
        pool.push(mesh)
      }
      mesh.visible = true
      mesh.geometry = part.h.g
      part.h.mesh.getMatrixAt(part.slot, mesh.matrix)
      mesh.matrixWorldNeedsUpdate = true
      world.union(box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrix))
    }
    for (let i = parts.length; i < pool.length; i++) pool[i].visible = false
  }
  function prepare(cam, source, matte, w, h, linear) {
    uniforms.photo.value = source.texture
    uniforms.mask.value = matte.texture
    uniforms.linearSource.value = linear
    uniforms.size.value.set(w, h)
    cam.updateMatrixWorld()
    projection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      topX = 0,
      bottomX = 0
    // Tight screen bounds for the pointer and brackets, not the full model box.
    for (const mesh of pool) {
      if (!mesh.visible) break
      matrix.multiplyMatrices(projection, mesh.matrix)
      const xyz = mesh.geometry.attributes.position
      for (let j = 0; j < xyz.count; j++) {
        point.fromBufferAttribute(xyz, j).applyMatrix4(matrix)
        const x = (point.x + 1) * 0.5 * w,
          y = (point.y + 1) * 0.5 * h
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        if (y < y0) {
          y0 = y
          bottomX = x
        }
        if (y > y1) {
          y1 = y
          topX = x
        }
      }
    }
    uniforms.bounds.value.set(x0, y0, x1, y1)
    const above = y1 + 60 <= h || h - y1 >= y0
    uniforms.arrowTip.value.set(
      T.MathUtils.clamp(above ? topX : bottomX, 19, w - 19),
      above ? Math.min(h - 53, y1 + 6) : Math.max(53, y0 - 6),
      above ? 1 : -1,
    )
    renderer.setRenderTarget(matte)
    renderer.render(maskScene, cam)
  }
  function paint(style, destination = null, phase = 0.42) {
    uniforms.style.value = style
    uniforms.phase.value = phase
    renderer.setRenderTarget(destination)
    renderer.render(quad, camera)
  }
  function pulse() {
    if (!live || reduced.matches || document.hidden) return
    const now = performance.now()
    if (now - lastPulse < 33) return
    lastPulse = now
    paint(9, null, (now % 1500) / 1500)
  }
  function render(parts, style) {
    live = false
    if (!parts.length) {
      ao.render(renderer, null, null, 0)
      return
    }
    color.setSize(canvas.width, canvas.height)
    mask.setSize(canvas.width, canvas.height)
    ao.renderToScreen = false
    try {
      ao.render(renderer, color, null, 0)
    } finally {
      ao.renderToScreen = true
    }
    poses(parts)
    prepare(camera, color, mask, canvas.clientWidth, canvas.clientHeight, false)
    paint(style)
    live = style === 9
  }
  // Make every tile from one temporary close-up. No timeline, camera or
  // instance changes are needed, even when comparing from the finished view.
  function samples(parts) {
    if (!parts.length) return []
    live = false
    poses(parts)
    const w = 480,
      h = 300
    const cam = camera.clone()
    const mid = world.getCenter(new T.Vector3())
    const dir = camera.getWorldDirection(new T.Vector3()).negate()
    const dim = world.getSize(new T.Vector3())
    cam.aspect = w / h
    cam.near = 0.2
    cam.far = 12000
    cam.position.copy(mid).addScaledVector(dir, Math.max(45, dim.length() * 3.7))
    cam.lookAt(mid)
    cam.updateProjectionMatrix()
    const image = target(w, h, { depthBuffer: true, samples: 4 })
    image.texture.colorSpace = T.SRGBColorSpace
    const matte = target(w, h, { depthBuffer: true, samples: 4 })
    const tile = target(w, h)
    try {
      renderer.setRenderTarget(image)
      renderer.render(scene, cam)
      prepare(cam, image, matte, w / 1.5, h / 1.5, true)
      const pixels = new Uint8Array(w * h * 4)
      // The final tile previews the same view with highlighting disabled.
      return Array.from({ length: highlightStyles.length + 1 }, (_, style) => {
        paint(style === highlightStyles.length ? -1 : style, tile)
        renderer.readRenderTargetPixels(tile, 0, 0, w, h, pixels)
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        const data = new ImageData(w, h)
        for (let i = 0; i < h; i++)
          data.data.set(pixels.subarray(i * w * 4, (i + 1) * w * 4), (h - i - 1) * w * 4)
        c.getContext('2d').putImageData(data, 0, 0)
        return c
      })
    } finally {
      renderer.setRenderTarget(null)
      image.dispose()
      matte.dispose()
      tile.dispose()
    }
  }
  return { render, samples, pulse }
}
