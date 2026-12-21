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
import { createDissolver, createDust, type Dissolver } from './particles'

/**
 * Motor da cena de fundo.
 *
 * Ordem de cada quadro:
 *   1. buraco negro + planeta e a poeira do disco, num alvo HDR;
 *   2. bloom e composição no canvas (tonemap, escurecimento);
 *   3. oceano, no próprio render target, por cima e com alpha;
 *   4. elementos da página em pó, em resolução cheia.
 *
 * As escalas da cena e do oceano caem sozinhas se os quadros atrasarem. Aba
 * oculta cancela o loop; com movimento reduzido ele só roda quando há scroll.
 */

export type EngineOptions = {
  reducedMotion: boolean
  coarse: boolean
  /** Título do hero: o scroll comanda a desintegração */
  title: HTMLElement
  /** Blocos de conteúdo que viram pó ao sair pelo topo */
  dust: HTMLElement[]
  /** Linhas que orbitam a sombra em tela larga */
  orbit: HTMLElement[]
  /** 0..1: quanto do hero já virou pó (suavizado, no ritmo da cena) */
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
// Saída: o bloco começa a se desfazer quando o meio dele passa da primeira
// altura e termina na segunda (frações da tela)
const EXIT_START = 0.3
const EXIT_END = 0.02
// O retrato nunca fica inteiro: a borda segue se desfazendo
const PHOTO_REST = 0.07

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
  const title = createDissolver(options.title, coarse ? 15000 : 60000)
  // Movimento reduzido: os elementos ficam no DOM, sem passar por aqui
  const dissolvers: Dissolver[] = reducedMotion
    ? []
    : options.dust.map((el) => createDissolver(el, el instanceof HTMLImageElement ? (coarse ? 12000 : 60000) : coarse ? 5000 : 14000))
  const view = new Vector2()
  const hole = new Vector2()
  let holeR = 1
  const pointer = new Vector2(-1e4, -1e4)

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
    title.invalidate()
    for (const item of dissolvers) item.invalidate()
    resize()
  }

  function draw(item: Dissolver, amount: number, rect: DOMRect, time: number) {
    if (!item.prepare()) return
    const u = item.uniforms
    u.uView.value.copy(view)
    u.uOrigin.value.set(rect.left, rect.top)
    // Mais adiante o zoom leva o buraco negro para longe: a poeira ainda vem
    // daquele lado, mas de perto o bastante para se ver
    u.uHole.value.set(
      Math.min(Math.max(hole.x, -0.2 * view.x), 1.15 * view.x),
      Math.min(Math.max(hole.y, -0.3 * view.y), 1.3 * view.y),
    )
    u.uHoleR.value = Math.min(holeR, 0.3 * view.y)
    if (item.alive) u.uPointer.value.copy(pointer)
    u.uDpr.value = dpr
    // A frente irregular da foto já nasce adiantada: sem recuo ela pularia
    u.uDis.value = item.photo && !item.alive ? amount * 1.1 - 0.1 : amount
    u.uTime.value = time
    if (item.photo) renderer.render(item.photo, camera)
    if (amount > 0) renderer.render(item.grains, camera)
  }

  /** Quanto do bloco já saiu, 0..1: pelo topo, ou pela esquerda na trilha horizontal. */
  function exitOf(item: Dissolver, rect: DOMRect) {
    const middle = (rect.top + rect.height / 2) / view.y
    // Foto é alta: sai mais cedo, antes de o topo dela sumir sob a navbar
    const start = EXIT_START + (item.photo ? (0.35 * rect.height) / view.y : 0)
    const up = (start - middle) / (start - EXIT_END)
    const left = item.sideways ? -rect.left / Math.max(rect.width * 0.8, view.x * 0.12) : 0
    return clamp01(Math.max(up, left))
  }

  /** Desfaz o que sai da tela, no ritmo do scroll; rolar para trás remonta. */
  function updateDust(rects: DOMRect[], dt: number, time: number) {
    // Amostrar custa caro: no máximo ~4ms por quadro, o resto fica para o próximo
    const deadline = performance.now() + 4
    dissolvers.forEach((item, i) => {
      const rect = rects[i]
      if (!rect.width) return
      const rest = item.alive ? PHOTO_REST : 0
      const goal = Math.max(rest, exitOf(item, rect))
      const onScreen = rect.top < view.y && rect.bottom > -0.2 * view.y && rect.left < view.x

      if (!item.ready()) {
        const near = rect.top < view.y * 2 && rect.bottom > -view.y
        if (!near || performance.now() > deadline || !item.prepare()) return
      } else if (rect.top > view.y * 4 || rect.bottom < -view.y * 3) item.release()

      const before = item.amount
      item.amount = onScreen && before >= 0 ? before + (goal - before) * (1 - Math.exp(-12 * dt)) : goal
      if (Math.abs(goal - item.amount) < 5e-4) item.amount = goal

      if (item.amount !== before) {
        item.el.style.setProperty('--dis', item.amount.toFixed(4))
        item.el.classList.toggle('dusting', item.amount > 0)
      }
      if (onScreen && item.amount > 0 && item.amount < 1) draw(item, item.amount, rect, time)
    })
  }

  /** Cada linha contorna a sombra: a do meio da tela fica mais afastada e acesa. */
  function updateOrbit(rects: DOMRect[], left: number) {
    const wide = view.x >= 1000 && view.x / view.y > 1.2
    options.orbit.forEach((row, i) => {
      const rect = rects[i]
      if (rect.bottom < -200 || rect.top > view.y + 200) return
      const middle = rect.top + rect.height / 2
      const lit = 1 - smooth(0.1, 0.36, Math.abs(middle / view.y - 0.5))
      row.style.setProperty('--lit', lit.toFixed(3))
      if (!wide) {
        row.style.transform = ''
        return
      }
      const d = Math.min(Math.abs(middle - hole.y) / (view.y * 0.72), 1)
      const reach = (holeR + view.x * 0.045) * (0.25 + 0.75 * Math.sqrt(1 - d * d))
      const right = Math.min(Math.max(hole.x - reach, rect.width + 40), view.x - 40)
      row.style.transform = `translate3d(${(right - rect.width - left).toFixed(1)}px, 0, 0)`
    })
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

  function render(time: number, dt: number) {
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
    // Sem o disco sobra pouca luz: só escurece de fato quando o planeta cresce
    // atrás do conteúdo. Com movimento reduzido o disco fica, então apaga mais
    const dim = Math.min(1 - (reducedMotion ? 0.78 : 0.15 + 0.4 * smooth(0.25, 0.5, p)) * smooth(0.92, 1.3, h) + 0.45 * smooth(0.88, 1, p), 1)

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

    if (oceanAlpha < 1) {
      renderer.setRenderTarget(sceneTarget)
      quad.material = blackHole
      renderer.render(quad, camera)
      // Zoom adiantado: o anel saiu da tela e a poeira com ele
      if (!reducedMotion && zoom < 6) renderer.render(dust, camera)
      // Com renderToScreen = false o bloom soma de volta no próprio alvo
      bloom.render(renderer, sceneTarget, sceneTarget, 0, false)

      renderer.setRenderTarget(null)
      composite.uniforms.uDim.value = dim
      composite.uniforms.uScrim.value = (1 - portrait) * (1 - smooth(0.1, 0.8, h))
      quad.material = composite
      renderer.render(quad, camera)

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

    hole.set((RING.x - cx) * scale * view.y + view.x / 2, view.y / 2 - (RING.y - cy) * scale * view.y)
    holeR = RING_R * scale * view.y
    if (reducedMotion) return

    // Todas as leituras de layout antes da primeira escrita: intercalar forçaria
    // um recálculo por elemento
    const titleRect = options.title.getBoundingClientRect()
    const dustRects = dissolvers.map((item) => item.el.getBoundingClientRect())
    const orbitRects = options.orbit.map((row) => row.getBoundingClientRect())
    const orbitLeft = options.orbit[0]?.offsetParent?.getBoundingClientRect().left ?? 0

    if (dis !== shownDis) {
      shownDis = dis
      options.onDisintegrate(dis)
    }
    updateOrbit(orbitRects, orbitLeft)
    if (dis > 0 && dis < 1) draw(title, dis, titleRect, time)
    updateDust(dustRects, dt, time)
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
      render(reducedMotion ? frozenTime : (now - startTime) / 1000, dt)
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
    pointer.set(e.clientX, e.clientY)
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
  const firstPhoto = dissolvers.find((item) => item.photo)?.photo
  const photoPrograms = firstPhoto ? [renderer.compileAsync(firstPhoto, camera)] : []
  Promise.all([...compile, renderer.compileAsync(dust, camera), renderer.compileAsync(title.grains, camera), ...photoPrograms, document.fonts.ready])
    .then(() => {
      if (disposed) return
      ready = true
      startTime = lastTick = performance.now()
      p = targetP
      h = targetH
      render(reducedMotion ? frozenTime : 0, 0)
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
      dust.geometry.dispose()
      dust.material.dispose()
      for (const item of [title, ...dissolvers]) {
        item.dispose()
        item.el.classList.remove('dusting')
      }
      for (const row of options.orbit) row.removeAttribute('style')
      renderer.dispose()
    },
  }
}
