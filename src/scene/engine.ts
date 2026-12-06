import {
  Camera,
  LinearFilter,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  ShaderMaterial,
  Texture,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import { blackHoleFragment, fullscreenVertex } from './blackHoleShader'
import { oceanFragment } from './oceanPlanetShader'

/**
 * Motor da cena de fundo.
 *
 * Três shaders em um único quad de tela cheia:
 *   1. buraco negro (foto + zoom + esfera procedural) direto no canvas;
 *   2. oceano, num render target de resolução reduzida;
 *   3. cópia do render target por cima do canvas, com alpha.
 *
 * O loop só existe enquanto há algo a fazer: o progresso ainda está
 * convergindo, o mouse se moveu ou a cena está animando. Na fase do buraco
 * negro a animação ambiente roda a 30fps; o oceano roda a 60fps. Aba oculta
 * cancela o loop.
 */

export type EngineOptions = {
  reducedMotion: boolean
  coarse: boolean
  onReady: () => void
  onFail: () => void
}

export type Engine = {
  setProgress: (p: number) => void
  dispose: () => void
}

// Medidas tiradas do master (2560x1440), em unidades de altura da imagem
const IMG_ASPECT = 2560 / 1440
const FOCUS = new Vector2((1115 / 2560 - 0.5) * IMG_ASPECT, 0.5 - 509 / 1440)
const PLANET_R = 25 / 1440
const RING = new Vector2((0.85 - 0.5) * IMG_ASPECT, 0.5 - 0.373)
const RING_R = 0.28
const ZOOM_MAX = 70
// Abaixo de 1: o buraco negro começa longe, menor, sem ofuscar o hero
const ZOOM_START = 0.65
const WAVE_PERIOD = 16

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1)
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

async function loadBitmap(coarse: boolean): Promise<ImageBitmap> {
  const width = coarse || window.innerWidth * devicePixelRatio < 1600 ? 1280 : 2000
  for (const ext of ['avif', 'webp', 'jpg']) {
    try {
      const res = await fetch(`/img/buraco-negro-${width}.${ext}`)
      if (!res.ok) continue
      return await createImageBitmap(await res.blob())
    } catch {
      // formato não suportado: tenta o próximo
    }
  }
  throw new Error('imagem de fundo indisponível')
}

export function createEngine(canvas: HTMLCanvasElement, options: EngineOptions): Engine {
  const { reducedMotion, coarse } = options

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    })
  } catch {
    options.onFail()
    return { setProgress() {}, dispose() {} }
  }

  const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1 : 1.5)
  renderer.setPixelRatio(dpr)
  renderer.autoClear = false

  const camera = new Camera()
  const geometry = new PlaneGeometry(2, 2)
  const res = new Vector2()
  const mouse = new Vector2()

  const blackHole = new ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: blackHoleFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTex: { value: null },
      uRes: { value: res },
      uImgAspect: { value: IMG_ASPECT },
      uFocus: { value: FOCUS },
      uPlanetR: { value: PLANET_R },
      uRing: { value: RING },
      uRingR: { value: RING_R },
      uZoom: { value: ZOOM_START },
      uSphere: { value: 0 },
      uDive: { value: 0 },
      uDim: { value: 1 },
      uTime: { value: 0 },
      uMouse: { value: mouse },
    },
  })

  const oceanRes = new Vector2()
  const ocean = new ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: oceanFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uRes: { value: oceanRes },
      uTime: { value: 0 },
      uWaveZ: { value: 300 },
      uWaveH: { value: 10 },
      uMist: { value: 0 },
      uMouse: { value: mouse },
      uAlpha: { value: 1 },
    },
  })

  const target = new WebGLRenderTarget(1, 1, {
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
  })

  const blit = new ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform sampler2D uTex;
      uniform float uAlpha;
      varying vec2 vUv;
      void main() { gl_FragColor = vec4(texture2D(uTex, vUv).rgb, uAlpha); }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { uTex: { value: target.texture }, uAlpha: { value: 0 } },
  })

  const quad = new Mesh(geometry, blackHole)
  quad.frustumCulled = false

  // Escala do oceano: abaixa sozinha se os frames ficarem lentos
  let oceanScale = coarse ? 0.5 : 0.75
  let texture: Texture | null = null
  let disposed = false

  function resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    renderer.setSize(w, h, false)
    renderer.getDrawingBufferSize(res)
    oceanRes.set(Math.max(1, Math.round(res.x * oceanScale)), Math.max(1, Math.round(res.y * oceanScale)))
    target.setSize(oceanRes.x, oceanRes.y)
    dirty = true
    schedule()
  }

  // ---- Estado ----
  let targetP = 0
  let p = 0
  const mouseTarget = new Vector2()
  let dirty = true
  let raf = 0
  let lastRender = 0
  let startTime = performance.now()
  // Movimento reduzido: um frame parado e bonito da onda, sem ciclo
  const frozenTime = 6.2

  // Janela de medição para a qualidade adaptativa
  let slowFrames = 0
  let sampled = 0
  let lastFrameAt = 0

  function render(time: number) {
    const zp = clamp01(p / 0.9)
    const zoom = ZOOM_START * Math.exp(Math.log(ZOOM_MAX / ZOOM_START) * Math.pow(zp, 1.8))
    const dive = smooth(0.88, 1, p)
    const oceanAlpha = smooth(0.5, 1, dive)

    // Legibilidade: claro no hero, escuro sob o conteúdo, claro de novo no fim
    const dim = 1 - 0.62 * smooth(0.0, 0.05, p) + 0.5 * smooth(0.72, 0.9, p)

    const u = blackHole.uniforms
    u.uZoom.value = zoom
    u.uSphere.value = smooth(1.4, 4, zoom)
    u.uDive.value = dive
    u.uDim.value = Math.min(dim, 1)
    u.uTime.value = time

    if (oceanAlpha < 1) {
      quad.material = blackHole
      renderer.setRenderTarget(null)
      renderer.render(quad, camera)
    }

    if (oceanAlpha > 0) {
      const phase = (time / WAVE_PERIOD) % 1
      const approach = smooth(0, 0.9, phase)
      const o = ocean.uniforms
      o.uTime.value = time
      o.uWaveZ.value = 380 - (380 - 30) * approach
      o.uWaveH.value = 6 + 30 * smooth(0, 0.6, phase)
      o.uMist.value = phase > 0.5 ? smooth(0.9, 0.97, phase) : 1 - smooth(0, 0.05, phase)
      renderer.setRenderTarget(target)
      quad.material = ocean
      renderer.render(quad, camera)

      renderer.setRenderTarget(null)
      blit.uniforms.uAlpha.value = oceanAlpha
      quad.material = blit
      renderer.render(quad, camera)
    }
  }

  function frame(now: number) {
    raf = 0
    if (disposed || !texture) return

    const prevP = p
    p += (targetP - p) * (reducedMotion ? 1 : 0.1)
    if (Math.abs(targetP - p) < 1e-4) p = targetP
    const moving = p !== prevP

    mouse.x += (mouseTarget.x - mouse.x) * 0.06
    mouse.y += (mouseTarget.y - mouse.y) * 0.06
    const mouseMoving = Math.abs(mouseTarget.x - mouse.x) + Math.abs(mouseTarget.y - mouse.y) > 1e-3

    const oceanOn = smooth(0.88, 1, p) > 0
    const animating = !reducedMotion
    // Buraco negro: ambiente a 30fps. Oceano: todo frame.
    const interval = oceanOn ? 0 : 1000 / 30
    const due = now - lastRender >= interval - 1

    if (dirty || moving || mouseMoving || (animating && due)) {
      const time = reducedMotion ? frozenTime : (now - startTime) / 1000
      render(time)
      lastRender = now
      dirty = false

      if (oceanOn && animating) adapt(now)
    }

    if (animating || moving || mouseMoving) schedule()
  }

  function adapt(now: number) {
    if (lastFrameAt) {
      if (now - lastFrameAt > 24) slowFrames++
      sampled++
      if (sampled >= 60) {
        if (slowFrames > 30 && oceanScale > 0.4) {
          oceanScale = Math.max(0.35, oceanScale - 0.2)
          resize()
        }
        slowFrames = 0
        sampled = 0
      }
    }
    lastFrameAt = now
  }

  function schedule() {
    if (!raf && !disposed && !document.hidden) raf = requestAnimationFrame(frame)
  }

  function onVisibility() {
    if (document.hidden) {
      cancelAnimationFrame(raf)
      raf = 0
    } else {
      lastFrameAt = 0
      dirty = true
      schedule()
    }
  }

  function onPointer(e: PointerEvent) {
    mouseTarget.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1))
    schedule()
  }

  function onContextLost(e: Event) {
    e.preventDefault()
    options.onFail()
  }

  window.addEventListener('resize', resize, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  canvas.addEventListener('webglcontextlost', onContextLost)
  if (!coarse && !reducedMotion) window.addEventListener('pointermove', onPointer, { passive: true })

  resize()

  loadBitmap(coarse)
    .then((bitmap) => {
      if (disposed) {
        bitmap.close()
        return
      }
      texture = new Texture(bitmap)
      texture.flipY = false
      texture.generateMipmaps = false
      texture.minFilter = LinearFilter
      texture.magFilter = LinearFilter
      texture.colorSpace = NoColorSpace
      texture.needsUpdate = true
      blackHole.uniforms.uTex.value = texture

      // Compila os shaders antes do primeiro frame visível
      renderer.compile(quad, camera)
      startTime = performance.now()
      dirty = true
      render(reducedMotion ? frozenTime : 0)
      options.onReady()
      schedule()
    })
    .catch(() => options.onFail())

  return {
    setProgress(value: number) {
      targetP = clamp01(value)
      schedule()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      window.removeEventListener('pointermove', onPointer)
      geometry.dispose()
      blackHole.dispose()
      ocean.dispose()
      blit.dispose()
      target.dispose()
      if (texture) {
        ;(texture.image as ImageBitmap).close?.()
        texture.dispose()
      }
      renderer.dispose()
    },
  }
}
