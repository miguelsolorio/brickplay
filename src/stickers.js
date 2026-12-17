import * as T from 'three'
import { asset } from './assets'

// All of a book's stickers share a single local atlas, including in the offline player.
export async function loadStickers() {
  const atlas = await new T.TextureLoader().loadAsync(asset('/stickers.png'))
  atlas.colorSpace = T.SRGBColorSpace
  atlas.flipY = false
  atlas.anisotropy = 8
  return atlas
}

// Use part-local coordinates so decals follow instances through assembly and inspection.
// Keep projection data in userData so Material.clone() also works in the parts viewer.
export class StickerMaterial extends T.MeshStandardMaterial {
  customProgramCacheKey() {
    return 'stickers/' + this.userData.prints.length
  }

  onBeforeCompile(shader) {
    const { prints } = this.userData
    const { width, height } = this.map.image
    const varying = 'varying vec3 printPosition;\n'
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nprintPosition = position;',
      )
    let declarations = varying
    let paint = ''
    prints.forEach(({ center, right, down, size, rect, depth }, i) => {
      const [x, y, w, h] = rect
      const rows = [
        [...center, depth],
        [...right, size[0]],
        [...down, size[1]],
        [x / width, y / height, w / width, h / height],
      ]
      shader.uniforms['print' + i] = { value: rows.map((row) => new T.Vector4(...row)) }
      declarations += `uniform vec4 print${i}[4];\n`
      // Derivatives give the visible side even for double-sided LDraw triangles.
      // Reject sides and inner walls of pin holes, and limit depth on thin parts.
      paint += `{
        vec4 origin = print${i}[0], u = print${i}[1], v = print${i}[2], crop = print${i}[3];
        vec3 p = printPosition - origin.xyz;
        vec3 outward = cross(v.xyz, u.xyz);
        vec2 st = vec2(dot(p,u.xyz)/u.w, dot(p,v.xyz)/v.w) + 0.5;
        vec4 ink = texture2D(map, crop.xy + clamp(st,0.0,1.0)*crop.zw);
        if (dot(surface, outward) > 0.32 && abs(dot(p, outward)) < origin.w
            && all(lessThanEqual(abs(st - 0.5), vec2(0.5)))) {
          diffuseColor.rgb = mix(diffuseColor.rgb, max(ink.rgb,vec3(0.009,0.010,0.013)) * diffuse, ink.a);
          diffuseColor.a = mix(diffuseColor.a, 1.0, ink.a);
        }
      }\n`
    })
    shader.fragmentShader =
      declarations +
      shader.fragmentShader.replace('#include <map_fragment>', '').replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 surface = normalize(cross(dFdx(printPosition), dFdy(printPosition)));
        ${paint}`,
      )
  }
}
