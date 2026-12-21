import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CustomBlending,
  Mesh,
  NoColorSpace,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  type IUniform,
  type Texture,
} from 'three'
import { projection } from './blackHoleShader'
import { noise } from './glsl'

/**
 * Partículas da desintegração.
 *
 * Nenhuma guarda estado: a posição é função de (semente, tempo, progresso) e
 * sai inteira do vertex shader. Rolar para trás remonta tudo de graça.
 */

// Saída pré-multiplicada: alpha 0 soma luz, alpha 1 cobre como tinta
const blending = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const

function points(geometry: BufferGeometry, material: ShaderMaterial) {
  const mesh = new Points(geometry, material)
  mesh.frustumCulled = false
  return mesh
}

function seeds(count: number) {
  return new BufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4)
}

/** Poeira em órbita: solta-se aos poucos e é arremessada quando o disco queima. */
export function createDust(count: number, uniforms: Record<string, IUniform>) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', seeds(count))

  const material = new ShaderMaterial({
    ...blending,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      varying vec3 vCol;
      ${projection}

      void main() {
        float r = mix(DISK_IN + 0.2, DISK_OUT, pow(aSeed.x, 0.8));
        float a = aSeed.y * 6.2831853;
        float lift = (aSeed.z - 0.5) * 0.05 * r;
        float light = 0.5 * pow(DISK_IN / r, 0.7);

        // Desprendimento constante: parte dos grãos sobe e escapa em ciclo
        float loose = step(0.62, aSeed.w);
        float life = fract(uTime * (0.03 + 0.04 * aSeed.z) + aSeed.y * 7.0);
        r += loose * life * 2.6;
        lift += loose * life * life * (aSeed.z - 0.5) * 5.0;
        light *= mix(1.0, 2.2 * sin(3.14159 * life), loose);

        // Queima: cada grão parte quando a frente de corrosão passa por ele
        float start = (15.0 - r - (aSeed.z - 0.5) * 4.0) / 15.5;
        float k = clamp((uBurn - start) / 0.42, 0.0, 1.0);
        // Um terço resiste e segue em órbita: o anel não fica nu depois da queima
        k *= step(0.33, aSeed.w);
        float fly = k * k;
        r += fly * (3.0 + 9.0 * aSeed.w);
        lift += fly * ((aSeed.z - 0.5) * 9.0 + 1.6 * sin(a * 3.0 + aSeed.w * 6.0));
        light *= (1.0 + 5.0 * smoothstep(0.0, 0.12, k)) * (1.0 - smoothstep(0.35, 1.0, k));

        // Mesmo sentido e velocidade do disco no shader
        a -= uTime * 6.2831853 * (0.018 + 0.55 * pow(r, -1.5) * 0.35) + k * 0.9;
        vec3 pos = vec3(cos(a) * r, lift, sin(a) * r);

        mat3 cam = camBasis();
        vec3 rel = pos * cam + vec3(0.0, 0.0, CAM_D);
        float depth = max(rel.z, 0.5);
        vec2 s = rel.xy * CAM_D / depth;

        // Lente fina: o que está atrás aparece contornando a sombra. A fórmula fraca
        // usa 8; 26 encaixa a poeira no disco dobrado que o shader integra
        float behind = max(depth - CAM_D, 0.0);
        float b = max(length(s), 1e-3);
        float b2 = 0.5 * (b + sqrt(b * b + 26.0 * behind * CAM_D / depth));
        s *= b2 / b;
        if (behind > 0.0 && b2 < B_CRIT) light = 0.0;

        vec2 d = vec2(s.x * ROLL.x - s.y * ROLL.y, s.x * ROLL.y + s.y * ROLL.x) * uRingR / B_CRIT;
        vec2 p = (uRing + d - uCenter) * uScale;
        gl_Position = vec4(p * 2.0 * vec2(uRes.y / uRes.x, 1.0), 0.0, 1.0);

        float size = (0.0011 + 0.0016 * aSeed.w * aSeed.w) * (1.0 + 1.2 * k) * uScale * uRes.y * CAM_D / depth;
        // Abaixo de ~1.5px o ponto não encolhe mais: perde brilho
        gl_PointSize = clamp(size, 1.5, 24.0);
        light *= min(size / 1.5, 1.0);
        vCol = mix(vec3(1.0, 0.45, 0.14), vec3(1.0, 0.82, 0.6), pow(DISK_IN / r, 1.2)) * light;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vCol;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vCol * (1.0 - smoothstep(0.2, 1.0, d)), 0.0);
      }
    `,
  })

  return points(geometry, material)
}

/** Uniforms que o motor preenche a cada quadro para um elemento em pó. */
function grainUniforms() {
  return {
    uView: { value: new Vector2() }, // viewport em px de CSS
    uOrigin: { value: new Vector2() }, // canto do elemento na tela
    uSize: { value: new Vector2(1, 1) },
    uHole: { value: new Vector2() }, // centro da sombra em px de CSS
    uPointer: { value: new Vector2(-1e4, -1e4) },
    uHoleR: { value: 1 },
    uDpr: { value: 1 },
    uStep: { value: 2 }, // distância entre amostras
    uDis: { value: 0 },
    uTime: { value: 0 },
    // 1 em imagem: frente irregular, reage ao ponteiro e solta grãos sem parar
    uPhoto: { value: 0 },
    uTex: { value: null as Texture | null },
  }
}

const grainCommon = /* glsl */ `
  uniform vec2 uView;
  uniform vec2 uOrigin;
  uniform vec2 uSize;
  uniform vec2 uPointer;
  uniform float uDis;
  uniform float uPhoto;
  uniform float uTime;
  ${noise}

  // Quando cada ponto do elemento se solta: de 0.5 (esquerda) a 0 (direita).
  // Em texto a frente é reta e anda igual à máscara de .dusting em global.css.
  float releaseAt(vec2 uv) {
    float e = uv.x;
    if (uPhoto > 0.0) {
      vec2 px = uv * uSize;
      e += (fbm3(px / 46.0) - 0.45) * 0.5 + (vnoise(px / 7.0) - 0.5) * 0.12;
      // A foto é cortada no peito: a base inteira se desfaz, sem linha reta
      e += 0.95 * smoothstep(0.6, 1.0, uv.y);
      vec2 m = uOrigin + px - uPointer;
      e = min(e, 1.2) + 1.1 * exp(-dot(m, m) / 5200.0);
    }
    return (1.06 - e) / 1.12 * 0.5;
  }
`

/** Elemento em pó: nasce em cima das letras (ou da foto) e cai no buraco negro. */
function createGrains() {
  const material = new ShaderMaterial({
    ...blending,
    uniforms: grainUniforms(),
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute vec3 aCol;
      uniform vec2 uHole;
      uniform float uHoleR;
      uniform float uDpr;
      uniform float uStep;
      varying vec4 vCol;
      ${grainCommon}

      void main() {
        float t = uDis - releaseAt(position.xy / uSize) - aSeed.x * 0.09;
        float k = clamp(t / 0.4, 0.0, 1.0);
        float fade = 1.0;
        if (uPhoto > 0.0 && uDis < 0.3) {
          // Foto em repouso: o que já se soltou escapa em ciclo, sem fim
          float life = fract(aSeed.w + uTime * (0.05 + 0.07 * aSeed.z));
          float loose = clamp(t / 0.1, 0.0, 1.0);
          k = mix(pow(life, 1.4) * 0.6 * loose, k, smoothstep(0.12, 0.3, uDis));
          fade = 1.0 - loose * smoothstep(0.45, 1.0, life);
        }

        // Coordenadas no plano inclinado do disco, em volta da sombra
        const vec2 ROLL = vec2(0.966, -0.259);
        vec2 home = uOrigin + position.xy;
        vec2 v = home - uHole;
        vec2 s = vec2(dot(v, ROLL), dot(v, vec2(-ROLL.y, ROLL.x)));
        float fall = pow(k, 1.9);
        float R = length(s);
        float R2 = mix(R, uHoleR * (1.0 + 0.5 * aSeed.y), fall);
        float a = atan(s.y, s.x) + fall * (2.2 + 2.6 * aSeed.z);
        vec2 o = vec2(cos(a), sin(a) * mix(1.0, 0.4, fall)) * R2;
        vec2 pos = uHole + vec2(o.x * ROLL.x - o.y * ROLL.y, o.x * ROLL.y + o.y * ROLL.x);

        // Turbulência no caminho, zero nas duas pontas
        float loose = smoothstep(0.0, 0.5, k) * (1.0 - smoothstep(0.5, 1.0, k));
        vec2 w = position.xy * 0.011 + aSeed.w * 1.3;
        pos += loose * uHoleR * 0.28 * vec2(
          sin(w.y * 2.1 + uTime * 0.7) + 0.6 * sin(w.x * 3.7 - uTime * 0.5),
          cos(w.x * 1.9 - uTime * 0.6) + 0.6 * cos(w.y * 4.1 + uTime * 0.4) - 0.5
        ) * (0.4 + aSeed.y);

        gl_Position = vec4(pos.x / uView.x * 2.0 - 1.0, 1.0 - pos.y / uView.y * 2.0, 0.0, 1.0);
        gl_PointSize = uDpr * uStep * mix(1.4, 0.9 + 0.8 * aSeed.w, smoothstep(0.1, 0.5, k));

        // Esquenta ao cair; em casa é tinta opaca, solto vira luz
        float heat = smoothstep(0.02, 0.35, k);
        vec3 c = mix(aCol, mix(aCol, vec3(1.0, 0.56, 0.2), 0.65) * 1.25, heat);
        float alpha = smoothstep(-0.02, 0.0, t) * (1.0 - smoothstep(0.72, 1.0, k)) * fade;
        vCol = vec4(c * alpha, alpha * (1.0 - 0.85 * heat));
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec4 vCol;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vCol * (1.0 - smoothstep(0.6, 1.0, d));
      }
    `,
  })

  return points(new BufferGeometry(), material)
}

/** A parte da foto que ainda não virou pó. O <img> fica invisível por baixo. */
function createPhoto(uniforms: ReturnType<typeof grainUniforms>) {
  const material = new ShaderMaterial({
    ...blending,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      uniform vec2 uView;
      uniform vec2 uOrigin;
      uniform vec2 uSize;
      void main() {
        vUv = vec2(uv.x, 1.0 - uv.y);
        vec2 px = uOrigin + vUv * uSize;
        gl_Position = vec4(px.x / uView.x * 2.0 - 1.0, 1.0 - px.y / uView.y * 2.0, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uTex;
      varying vec2 vUv;
      ${grainCommon}
      void main() {
        vec4 c = texture2D(uTex, vUv);
        float edge = releaseAt(vUv) - uDis;
        // Borda em brasa, da mesma cor da queima do disco
        c.rgb += vec3(1.0, 0.45, 0.14) * c.a * 0.5 * (1.0 - smoothstep(0.0, 0.03, edge));
        gl_FragColor = c * smoothstep(-0.012, 0.006, edge);
      }
    `,
  })
  const mesh = new Mesh(new PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  return mesh
}

/**
 * Um elemento da página que vira pó: texto ou <img>.
 *
 * `amount` vai de 0 (inteiro) a 1 (consumido). O texto do DOM continua lá para
 * leitor de tela e seleção; a máscara de .dusting o esconde no mesmo ritmo.
 */
export function createDissolver(el: HTMLElement, max: number) {
  const grains = createGrains()
  const u = grains.material.uniforms as ReturnType<typeof grainUniforms>
  const photo = el instanceof HTMLImageElement ? createPhoto(u) : null
  u.uPhoto.value = photo ? 1 : 0

  let sampled = false
  return {
    el,
    grains,
    photo,
    uniforms: u,
    /** -1: ainda não medido */
    amount: -1,
    alive: el.dataset.dust === 'alive',
    /** Está na trilha horizontal, onde a saída é pela esquerda */
    sideways: !!el.closest('.h-scroll-track'),
    ready: () => sampled,
    /** Mede e amostra uma vez; falso enquanto a imagem não carregou. */
    prepare() {
      if (sampled) return true
      const result = sampleElement(el, max)
      if (!result) return false
      grains.geometry.dispose()
      grains.geometry = result.geometry
      u.uStep.value = result.step
      u.uSize.value.set(result.width, result.height)
      if (photo) {
        u.uTex.value?.dispose()
        const texture = new CanvasTexture(result.canvas)
        texture.flipY = false
        texture.premultiplyAlpha = true
        texture.colorSpace = NoColorSpace
        u.uTex.value = texture
      }
      sampled = true
      return true
    },
    /** O elemento mudou de tamanho: as amostras velhas não servem mais. */
    invalidate() {
      sampled = false
    },
    /** Longe da tela: devolve a memória. */
    release() {
      sampled = false
      grains.geometry.dispose()
      grains.geometry = new BufferGeometry()
      u.uTex.value?.dispose()
      u.uTex.value = null
    },
    dispose() {
      grains.geometry.dispose()
      grains.material.dispose()
      photo?.geometry.dispose()
      photo?.material.dispose()
      u.uTex.value?.dispose()
    },
  }
}

export type Dissolver = ReturnType<typeof createDissolver>

/** Recorte igual ao de object-fit: cover. */
function drawImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, width: number, height: number) {
  const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight)
  const w = img.naturalWidth * scale
  const h = img.naturalHeight * scale
  ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h)
}

/**
 * Redesenha o texto caractere a caractere, na posição que o layout deu a cada
 * um: assim o espaçamento entre letras não depende de ctx.letterSpacing.
 */
function drawText(ctx: CanvasRenderingContext2D, el: HTMLElement, box: DOMRect) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const style = getComputedStyle(node.parentElement!)
    const text = node.textContent ?? ''
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    ctx.fillStyle = style.color
    // Título vazado: só o contorno
    const stroke = parseFloat(style.webkitTextStrokeWidth) || 0
    ctx.lineWidth = stroke
    ctx.strokeStyle = style.webkitTextStrokeColor
    const ascent = ctx.measureText('H').fontBoundingBoxAscent
    for (let i = 0; i < text.length; i++) {
      if (!text[i].trim()) continue
      range.setStart(node, i)
      range.setEnd(node, i + 1)
      const rect = range.getBoundingClientRect()
      const glyph = style.textTransform === 'uppercase' ? text[i].toUpperCase() : text[i]
      ctx.fillText(glyph, rect.left - box.left, rect.top - box.top + ascent)
      if (stroke) ctx.strokeText(glyph, rect.left - box.left, rect.top - box.top + ascent)
    }
  }
}

function sampleElement(el: HTMLElement, max: number) {
  const img = el instanceof HTMLImageElement ? el : null
  if (img && !img.naturalWidth) return null
  // Entrada ainda em curso: as letras estariam deslocadas
  // (as infinitas não têm fim para onde ir)
  for (const animation of el.getAnimations({ subtree: true })) {
    if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish()
  }

  const box = el.getBoundingClientRect()
  const width = Math.ceil(box.width)
  const height = Math.ceil(box.height)
  // Foto vira textura: precisa da densidade da tela
  const density = img ? 2 : 1
  const canvas = document.createElement('canvas')
  canvas.width = width * density
  canvas.height = height * density
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || !width || !height) return null
  if (img) drawImage(ctx, img, canvas.width, canvas.height)
  else drawText(ctx, el, box)

  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  let ink = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] > 95) ink++
  const step = Math.max(1, Math.sqrt(ink / density ** 2 / max))

  const position: number[] = []
  const color: number[] = []
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (Math.floor(y * density) * canvas.width + Math.floor(x * density)) * 4
      if (data[i + 3] < 96) continue
      position.push(x, y, 0)
      color.push(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('aCol', new BufferAttribute(new Float32Array(color), 3))
  geometry.setAttribute('aSeed', seeds(position.length / 3))
  return { geometry, step, width, height, canvas }
}
