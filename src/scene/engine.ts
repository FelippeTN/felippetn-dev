import {
  Camera,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import { blackHoleFragment, fullscreenVertex } from './blackHoleShader'
import { createNoiseTexture } from './noiseTexture'
import { oceanFragment } from './oceanPlanetShader'

/**
 * Motor da cena de fundo.
 *
 * Três shaders, cada um num quad de tela cheia:
 *   1. buraco negro procedural (zoom + esfera do planeta) direto no canvas;
 *   2. oceano, num render target (escala cai sozinha se ficar lento);
 *   3. cópia do render target por cima do canvas, com alpha.
 *
 * O loop só existe enquanto há algo a fazer: o progresso ainda está
 * convergindo, o mouse se moveu ou a cena está animando. Na fase do buraco
 * negro a animação ambiente roda a 30fps (20fps sob o conteúdo); o oceano
 * roda a 60fps. Aba oculta cancela o loop.
 *
 * Sem travar a página: os shaders compilam em paralelo (compileAsync), o do
 * buraco negro antes do primeiro quadro e o do oceano logo depois, em
 * segundo plano, para o mergulho não engasgar. A resolução cai sozinha nas
 * duas fases se os quadros atrasarem.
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

// Composição em "mundo" (altura da tela = 1 com zoom 1)
const HOLE = new Vector2(0.68, 0.14)
const HOLE_R = 0.085
const FOCUS = new Vector2(-0.12, 0.17)
const PLANET_R = 0.0175
const ZOOM_MAX = 70
// Abaixo de 1: o buraco negro começa longe, menor, sem ofuscar o hero
const ZOOM_START = 0.7

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1)
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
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
      // 'high-performance' troca de GPU em notebooks com duas placas, e essa
      // troca é uma travada visível ao abrir a página
      powerPreference: 'default',
    })
  } catch {
    options.onFail()
    return { setProgress() {}, dispose() {} }
  }

  // Cena suave: acima de 1.25 o ganho de nitidez não paga o custo
  const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1 : 1.25)
  // Escala do buraco negro: abaixa sozinha se os frames ficarem lentos
  let bhScale = 1
  renderer.setPixelRatio(dpr)
  renderer.autoClear = false
  const noiseTexture = createNoiseTexture()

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
      uRes: { value: res },
      uFocus: { value: FOCUS },
      uPlanetR: { value: PLANET_R },
      uHole: { value: HOLE },
      uHoleR: { value: HOLE_R },
      uZoom: { value: ZOOM_START },
      uFar: { value: 1 },
      uDive: { value: 0 },
      uDim: { value: 1 },
      uTime: { value: 0 },
      uMouse: { value: mouse },
      uNoise: { value: noiseTexture },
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

  // Uma malha por shader: cada uma pode ser compilada antes de aparecer
  const quad = (material: ShaderMaterial) => {
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    return mesh
  }
  const blackHoleQuad = quad(blackHole)
  const oceanQuad = quad(ocean)
  const blitQuad = quad(blit)

  // Escala do oceano: abaixa sozinha se os frames ficarem lentos
  let oceanScale = coarse ? 0.5 : 1
  let ready = false
  let disposed = false

  function resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    renderer.setPixelRatio(dpr * bhScale)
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
  // Movimento reduzido: um frame parado do mar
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
    u.uFar.value = clamp01((1 - zoom) / (1 - ZOOM_START))
    u.uDive.value = dive
    u.uDim.value = Math.min(dim, 1)
    u.uTime.value = time

    if (oceanAlpha < 1) {
      renderer.setRenderTarget(null)
      renderer.render(blackHoleQuad, camera)
    }

    if (oceanAlpha > 0) {
      ocean.uniforms.uTime.value = time
      renderer.setRenderTarget(target)
      renderer.render(oceanQuad, camera)

      renderer.setRenderTarget(null)
      blit.uniforms.uAlpha.value = oceanAlpha
      renderer.render(blitQuad, camera)
    }
  }

  function frame(now: number) {
    raf = 0
    if (disposed || !ready) return

    const prevP = p
    p += (targetP - p) * (reducedMotion ? 1 : 0.1)
    if (Math.abs(targetP - p) < 1e-4) p = targetP
    const moving = p !== prevP

    mouse.x += (mouseTarget.x - mouse.x) * 0.06
    mouse.y += (mouseTarget.y - mouse.y) * 0.06
    const mouseMoving = Math.abs(mouseTarget.x - mouse.x) + Math.abs(mouseTarget.y - mouse.y) > 1e-3

    const oceanOn = smooth(0.88, 1, p) > 0
    const animating = !reducedMotion
    // Oceano: todo frame. Buraco negro: ambiente a 30fps no hero e 20fps
    // enquanto o conteúdo cobre o fundo escurecido (ninguém nota a diferença)
    const covered = p > 0.05 && p < 0.72
    const interval = oceanOn ? 0 : 1000 / (covered ? 20 : 30)
    const due = now - lastRender >= interval - 1

    if (dirty || moving || mouseMoving || (animating && due)) {
      const time = reducedMotion ? frozenTime : (now - startTime) / 1000
      render(time)
      lastRender = now
      dirty = false

      if (animating) adapt(now, oceanOn, interval)
    }

    if (animating || moving || mouseMoving) schedule()
  }

  // Atraso = intervalo entre quadros desenhados acima do esperado (60fps
  // no oceano e no scroll, 30fps no ambiente), com folga para telas a 30Hz
  function adapt(now: number, oceanOn: boolean, interval: number) {
    if (lastFrameAt) {
      if (now - lastFrameAt > Math.max(interval, 1000 / 60) + 20) slowFrames++
      sampled++
      if (sampled >= 45) {
        if (slowFrames > sampled / 2) {
          if (oceanOn && oceanScale > 0.4) {
            oceanScale = Math.max(0.35, oceanScale - 0.2)
            resize()
          } else if (!oceanOn && bhScale > 0.6) {
            bhScale = Math.max(0.55, bhScale - 0.15)
            resize()
          }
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

  // Nada a baixar: compila sem bloquear, desenha o primeiro quadro e entra
  // em cena. O oceano compila depois, enquanto o hero já está na tela.
  Promise.resolve()
    .then(() => renderer.compileAsync(blackHoleQuad, camera))
    .then(() => {
      if (disposed) return
      startTime = performance.now()
      ready = true
      render(reducedMotion ? frozenTime : 0)
      // Um frame depois, para o fade do canvas começar com a imagem já pintada
      requestAnimationFrame(() => {
        if (!disposed) options.onReady()
      })
      schedule()

      // O programa do oceano depende do destino (render target), então
      // compila com ele ativo; só a parte síncrona precisa dele
      renderer.setRenderTarget(target)
      const oceanReady = renderer.compileAsync(oceanQuad, camera)
      renderer.setRenderTarget(null)
      return Promise.all([oceanReady, renderer.compileAsync(blitQuad, camera)])
    })
    .catch(() => {
      if (!disposed) options.onFail()
    })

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
      noiseTexture.dispose()
      target.dispose()
      renderer.dispose()
    },
  }
}
