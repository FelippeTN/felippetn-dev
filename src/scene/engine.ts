import {
  Camera,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { blackHoleFragment, compositeFragment, fullscreenVertex } from './blackHoleShader'
import { oceanFragment } from './oceanPlanetShader'
import { createDust, createTitle, sampleTitle } from './particles'

/**
 * Motor da cena de fundo.
 *
 * Ordem de cada quadro:
 *   1. buraco negro + planeta e a poeira do disco, num alvo HDR;
 *   2. bloom e composição no canvas (tonemap, escurecimento);
 *   3. partículas do título, em resolução cheia;
 *   4. oceano, no próprio render target, por cima e com alpha.
 *
 * As escalas da cena e do oceano caem sozinhas se os quadros atrasarem. Aba
 * oculta cancela o loop; com movimento reduzido ele só roda quando há scroll.
 */

export type EngineOptions = {
  reducedMotion: boolean
  coarse: boolean
  title: HTMLElement
  stage: HTMLElement
  /** 0..1: quanto do título já virou pó (suavizado, no ritmo da cena) */
  onDisintegrate: (amount: number) => void
  onReady: () => void
  onFail: () => void
}

export type Engine = {
  /** `p`: página inteira, 0..1. `h`: hero, passa de 1 depois dele. */
  setProgress: (p: number, h: number) => void
  dispose: () => void
}

// Composição da cena, em alturas de tela com zoom 1 e tela 16:9
const IMG_ASPECT = 16 / 9
const FOCUS = new Vector2(-0.1146, 0.1465)
const PLANET_R = 25 / 1440
const RING = new Vector2(0.679, 0.143)
const RING_R = 0.329
const ZOOM_MAX = 70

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
      powerPreference: 'high-performance',
    })
  } catch {
    options.onFail()
    return { setProgress() {}, dispose() {} }
  }

  // Bloom e cena precisam de alvo em ponto flutuante
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
    renderer.dispose()
    options.onFail()
    return { setProgress() {}, dispose() {} }
  }

  const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 2 : 1.5)
  renderer.setPixelRatio(dpr)
  renderer.autoClear = false
  // Os shaders já entregam a cor final da tela
  renderer.outputColorSpace = LinearSRGBColorSpace

  const camera = new Camera()
  const geometry = new PlaneGeometry(2, 2)
  const res = new Vector2()
  const mouse = new Vector2()

  // Uniforms da projeção: os mesmos objetos na cena e na poeira
  const sceneRes = new Vector2()
  const shared = {
    uRes: { value: sceneRes },
    uCenter: { value: new Vector2() },
    uScale: { value: 1 },
    uRing: { value: RING },
    uRingR: { value: RING_R },
    uCam: { value: new Vector2() },
    uBurn: { value: 0 },
    uTime: { value: 0 },
  }

  const blackHole = new ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: blackHoleFragment,
    depthTest: false,
    depthWrite: false,
    defines: coarse
      ? { STEPS: 64, STEP_K: '0.14', DISK_OCT: 3 }
      : { STEPS: 110, STEP_K: '0.09', DISK_OCT: 5 },
    uniforms: {
      ...shared,
      uFocus: { value: FOCUS },
      uPlanetR: { value: PLANET_R },
      uDive: { value: 0 },
    },
  })

  const sceneTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
  })
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.2, 0.5, 0.7)
  bloom.renderToScreen = false

  const composite = new ShaderMaterial({
    vertexShader: fullscreenVertex,
    fragmentShader: compositeFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: { uTex: { value: sceneTarget.texture }, uDim: { value: 1 }, uScrim: { value: 1 } },
  })

  const dust = createDust(coarse ? 12000 : 40000, shared)
  const title = createTitle()
  const view = new Vector2()
  const hole = new Vector2()
  title.material.uniforms.uView.value = view
  title.material.uniforms.uHole.value = hole
  title.material.uniforms.uDpr.value = dpr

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
      void main() {
        // Entardecer: segura os médios para o texto por cima passar de 4.5:1
        vec3 col = texture2D(uTex, vUv).rgb;
        gl_FragColor = vec4(pow(col, vec3(1.5)) * 0.66, uAlpha);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { uTex: { value: target.texture }, uAlpha: { value: 0 } },
  })

  const quad = new Mesh(geometry, blackHole)
  quad.frustumCulled = false

  // Escalas de resolução: abaixam sozinhas se os quadros ficarem lentos
  let sceneScale = coarse ? 0.6 : 1
  let oceanScale = coarse ? 0.5 : 1
  let zoomStart = 0.7
  let ready = false
  let disposed = false
  let sampled = false

  function resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    view.set(w, h)
    renderer.setSize(w, h, false)
    renderer.getDrawingBufferSize(res)
    sceneRes.set(Math.max(1, Math.round(res.x * sceneScale)), Math.max(1, Math.round(res.y * sceneScale)))
    sceneTarget.setSize(sceneRes.x, sceneRes.y)
    bloom.setSize(sceneRes.x, sceneRes.y)
    oceanRes.set(Math.max(1, Math.round(res.x * oceanScale)), Math.max(1, Math.round(res.y * oceanScale)))
    target.setSize(oceanRes.x, oceanRes.y)
    dirty = true
    schedule()
  }

  function onResize() {
    // O título muda de tamanho junto: as amostras velhas não servem mais
    sampled = false
    resize()
  }

  function sample() {
    const result = sampleTitle(options.title, options.stage, coarse ? 15000 : 60000)
    if (!result) return
    title.geometry.dispose()
    title.geometry = result.geometry
    title.material.uniforms.uStep.value = result.step
    sampled = true
  }

  // ---- Estado ----
  let targetP = 0
  let p = 0
  let targetH = 0
  let h = 0
  let shownDis = 0
  const mouseTarget = new Vector2()
  let dirty = true
  let raf = 0
  let startTime = performance.now()
  // Movimento reduzido: um frame parado do mar
  const frozenTime = 6.2

  // Janela de medição para a qualidade adaptativa
  let slowFrames = 0
  let measured = 0
  let lastFrameAt = 0
  let lastTick = 0

  function render(time: number) {
    const aspect = view.x / view.y
    // 0 em tela larga, 1 em celular em pé
    const portrait = 1 - smooth(0.75, 1.3, aspect)
    zoomStart = 0.7 - 0.17 * portrait

    const zp = clamp01(p / 0.9)
    const zoom = zoomStart * Math.exp(Math.log(ZOOM_MAX / zoomStart) * Math.pow(zp, 1.8))
    const far = clamp01((1 - zoom) / (1 - zoomStart))
    const dive = smooth(0.88, 1, p)
    const oceanAlpha = smooth(0.5, 1, dive)

    const dis = reducedMotion ? 0 : clamp01(h)
    // Claro no hero, escuro sob o conteúdo, claro de novo no fim. Com movimento
    // reduzido o disco não se desfaz, então escurece mais
    const dim = Math.min(1 - (reducedMotion ? 0.78 : 0.55) * smooth(0.92, 1.3, h) + 0.45 * smooth(0.88, 1, p), 1)

    // O planeta migra para o centro conforme o zoom cresce. De longe o buraco
    // negro fica à direita e abaixo; em pé, centralizado no terço superior.
    const w = 1 - Math.pow(Math.max(zoom, 1), -1.5)
    const cx = FOCUS.x * w + (RING.x - 0.6 * (1 - portrait)) * far + (mouse.x * 0.012) / zoom
    const cy = FOCUS.y * w + (RING.y + 0.15 - 0.51 * portrait) * far + (mouse.y * 0.008) / zoom
    shared.uCenter.value.set(cx, cy)
    const scale = Math.max(aspect / IMG_ASPECT, 1) * zoom
    shared.uScale.value = scale
    shared.uCam.value.set(
      mouse.x * 0.22 + 0.05 * Math.sin(time * 0.11),
      0.17 + mouse.y * 0.07 + 0.018 * Math.sin(time * 0.17),
    )
    shared.uBurn.value = 1.42 * smooth(0.42, 1, dis)
    shared.uTime.value = time
    blackHole.uniforms.uDive.value = dive

    if (dis !== shownDis) {
      shownDis = dis
      options.onDisintegrate(dis)
    }

    if (oceanAlpha < 1) {
      renderer.setRenderTarget(sceneTarget)
      quad.material = blackHole
      renderer.render(quad, camera)
      if (!reducedMotion && shared.uBurn.value < 1.42) renderer.render(dust, camera)
      // Com renderToScreen = false o bloom soma de volta no próprio alvo
      bloom.render(renderer, sceneTarget, sceneTarget, 0, false)

      renderer.setRenderTarget(null)
      composite.uniforms.uDim.value = dim
      composite.uniforms.uScrim.value = (1 - portrait) * (1 - smooth(0.1, 0.8, h))
      quad.material = composite
      renderer.render(quad, camera)

      if (dis > 0 && dis < 1) {
        if (!sampled) sample()
        const u = title.material.uniforms
        hole.set(((RING.x - cx) * scale * view.y) + view.x / 2, view.y / 2 - (RING.y - cy) * scale * view.y)
        u.uHoleR.value = RING_R * scale * view.y
        u.uDis.value = dis
        u.uTime.value = time
        renderer.render(title, camera)
      }
    }

    if (oceanAlpha > 0) {
      ocean.uniforms.uTime.value = time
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
    if (disposed || !ready) return

    // Suavização por tempo, não por quadro: igual em 60, 120 ou 144 Hz
    const dt = Math.min((now - lastTick) / 1000, 0.05)
    lastTick = now
    const ease = reducedMotion ? 1 : 1 - Math.exp(-6.5 * dt)

    const prevP = p
    const prevH = h
    p += (targetP - p) * ease
    h += (targetH - h) * ease
    if (Math.abs(targetP - p) < 1e-4) p = targetP
    if (Math.abs(targetH - h) < 1e-4) h = targetH
    const moving = p !== prevP || h !== prevH

    mouse.x += (mouseTarget.x - mouse.x) * (1 - Math.exp(-3.7 * dt))
    mouse.y += (mouseTarget.y - mouse.y) * (1 - Math.exp(-3.7 * dt))

    if (dirty || moving || !reducedMotion) {
      render(reducedMotion ? frozenTime : (now - startTime) / 1000)
      dirty = false
    }

    if (!reducedMotion) {
      adapt(now)
      schedule()
    } else if (p !== targetP || h !== targetH) schedule()
  }

  function adapt(now: number) {
    if (lastFrameAt) {
      if (now - lastFrameAt > 24) slowFrames++
      measured++
      if (measured >= 60) {
        if (slowFrames > 30) {
          if (smooth(0.88, 1, p) > 0) oceanScale = Math.max(0.35, oceanScale - 0.2)
          else sceneScale = Math.max(0.35, sceneScale - 0.2)
          resize()
        }
        slowFrames = 0
        measured = 0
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

  window.addEventListener('resize', onResize, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  canvas.addEventListener('webglcontextlost', onContextLost)
  if (!coarse && !reducedMotion) window.addEventListener('pointermove', onPointer, { passive: true })

  resize()

  // Compila tudo antes do primeiro quadro, em paralelo quando o driver permite.
  // Fontes prontas: a amostragem do título mede as letras de verdade.
  const compile = [blackHole, composite, ocean, blit].map((material) => {
    quad.material = material
    return renderer.compileAsync(quad, camera)
  })
  Promise.all([...compile, renderer.compileAsync(dust, camera), renderer.compileAsync(title, camera), document.fonts.ready])
    .then(() => {
      if (disposed) return
      ready = true
      startTime = lastTick = performance.now()
      p = targetP
      h = targetH
      render(reducedMotion ? frozenTime : 0)
      options.onReady()
      schedule()
    })
    .catch(() => options.onFail())

  return {
    setProgress(page: number, hero: number) {
      targetP = clamp01(page)
      targetH = Math.min(Math.max(hero, 0), 2)
      schedule()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      window.removeEventListener('pointermove', onPointer)
      geometry.dispose()
      blackHole.dispose()
      ocean.dispose()
      blit.dispose()
      target.dispose()
      sceneTarget.dispose()
      bloom.dispose()
      composite.dispose()
      for (const mesh of [dust, title]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      renderer.dispose()
    },
  }
}
