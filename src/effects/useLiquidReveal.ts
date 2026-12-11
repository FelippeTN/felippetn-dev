import { useEffect, useRef } from 'react'

/**
 * Liquid cursor reveal.
 *
 * Uma camada escura fica por cima do hero, recortada por um `clip-path: path()`
 * que é redesenhado a cada frame: uma gota que segue o cursor, estica na
 * direção do movimento e deixa um rastro de gotas menores. Tudo é união de
 * elipses no mesmo sentido de giro (regra nonzero), então não há filtro, canvas
 * nem máscara: o navegador só recorta.
 *
 * Em tela de toque a gota passeia sozinha (não há cursor para seguir) e segue o
 * dedo quando ele encosta. Com `prefers-reduced-motion` a camada nem aparece.
 */

const TRAIL = 9

type Point = { x: number; y: number }

const circle = (x: number, y: number, r: number) =>
  r < 0.5
    ? ''
    : `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0Z`

const ellipse = (x: number, y: number, rx: number, ry: number, angle: number) => {
  if (rx < 0.5 || ry < 0.5) return ''
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const deg = ((angle * 180) / Math.PI).toFixed(1)
  const ax = (x + rx * c).toFixed(1)
  const ay = (y + rx * s).toFixed(1)
  const bx = (x - rx * c).toFixed(1)
  const by = (y - rx * s).toFixed(1)
  const r = `${rx.toFixed(1)} ${ry.toFixed(1)} ${deg}`
  return `M${ax} ${ay}A${r} 1 0 ${bx} ${by}A${r} 1 0 ${ax} ${ay}Z`
}

export function useLiquidReveal<
  Host extends HTMLElement = HTMLElement,
  Layer extends HTMLElement = HTMLDivElement,
>() {
  const host = useRef<Host>(null)
  const layer = useRef<Layer>(null)

  useEffect(() => {
    const root = host.current
    const el = layer.current
    if (!root || !el) return

    const hide = () => el.style.setProperty('clip-path', 'circle(0px at 50% 50%)')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hide()
      return
    }

    const coarse = window.matchMedia('(hover: none)').matches
    let width = root.clientWidth
    let height = root.clientHeight

    const target: Point = { x: width * 0.7, y: height * 0.55 }
    const trail: Point[] = Array.from({ length: TRAIL }, () => ({ ...target }))
    let prevHead: Point = { ...target }
    let size = 0
    let sizeTarget = 0
    let grow = 1
    let growTarget = 1
    let stretch = 0
    let angle = 0
    let raf = 0
    let visible = true
    let autopilot = coarse
    let lastTouch = 0
    let start = performance.now()

    const baseRadius = () => Math.min(150, Math.max(70, Math.min(width, height) * 0.13))

    const frame = (now: number) => {
      raf = 0
      const t = (now - start) / 1000

      if (autopilot) {
        // Lissajous lento por cima da foto e do título
        target.x = width * (0.66 + 0.2 * Math.sin(t * 0.43))
        target.y = height * (0.64 + 0.12 * Math.sin(t * 0.61 + 1.2))
        sizeTarget = 0.85
      }

      const head = trail[0]
      head.x += (target.x - head.x) * 0.2
      head.y += (target.y - head.y) * 0.2
      for (let i = 1; i < TRAIL; i++) {
        trail[i].x += (trail[i - 1].x - trail[i].x) * 0.42
        trail[i].y += (trail[i - 1].y - trail[i].y) * 0.42
      }

      const vx = head.x - prevHead.x
      const vy = head.y - prevHead.y
      prevHead = { x: head.x, y: head.y }
      const speed = Math.hypot(vx, vy)
      stretch += (Math.min(speed / 30, 0.55) - stretch) * 0.15
      if (speed > 0.4) {
        const a = Math.atan2(vy, vx)
        // Gira pelo caminho mais curto
        let d = a - angle
        d = Math.atan2(Math.sin(d), Math.cos(d))
        angle += d * 0.25
      }

      size += (sizeTarget - size) * 0.1
      grow += (growTarget - grow) * 0.12

      const R = baseRadius() * size * grow
      let d = ''
      if (R > 0.5) {
        d += ellipse(head.x, head.y, R * (1 + stretch), R * (1 - stretch * 0.35), angle)
        // Três lóbulos que orbitam o centro: a borda nunca fica um círculo perfeito
        for (let k = 0; k < 3; k++) {
          const phase = t * (0.9 + k * 0.35) + k * 2.1
          const ox = Math.cos(phase) * R * 0.38
          const oy = Math.sin(phase * 1.3) * R * 0.38
          d += circle(head.x + ox, head.y + oy, R * (0.62 + 0.06 * Math.sin(t * 1.7 + k)))
        }
        for (let i = 1; i < TRAIL; i++) {
          const r = R * 0.62 * (1 - i / TRAIL) * Math.min(1, stretch * 2.4 + 0.25)
          d += circle(trail[i].x, trail[i].y, r)
        }
      }

      el.style.setProperty('clip-path', d ? `path('${d}')` : 'circle(0px at 50% 50%)')

      const settled =
        !autopilot &&
        Math.abs(sizeTarget - size) < 0.002 &&
        speed < 0.05 &&
        Math.abs(trail[TRAIL - 1].x - head.x) < 0.5 &&
        Math.abs(trail[TRAIL - 1].y - head.y) < 0.5
      // Parada: só segue animando se algo ainda se mexe (os lóbulos param junto)
      if (visible && (!settled || size > 0.01)) raf = requestAnimationFrame(frame)
    }

    const kick = () => {
      if (!raf && visible) raf = requestAnimationFrame(frame)
    }

    const local = (e: PointerEvent) => {
      const r = root.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    const onMove = (e: PointerEvent) => {
      const p = local(e)
      if (e.pointerType === 'touch') {
        lastTouch = performance.now()
        autopilot = false
        window.setTimeout(() => {
          if (performance.now() - lastTouch > 1900) autopilot = coarse
          kick()
        }, 2000)
      }
      target.x = p.x
      target.y = p.y
      sizeTarget = 1
      const over = (e.target as HTMLElement | null)?.closest?.('[data-cursor="grow"]')
      growTarget = over ? 1.8 : 1
      kick()
    }

    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      sizeTarget = 0
      kick()
    }

    const onResize = () => {
      width = root.clientWidth
      height = root.clientHeight
      kick()
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) {
        start = performance.now() - 1000
        kick()
      } else if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    })
    observer.observe(root)

    root.addEventListener('pointermove', onMove, { passive: true })
    root.addEventListener('pointerdown', onMove, { passive: true })
    root.addEventListener('pointerleave', onLeave)
    window.addEventListener('resize', onResize, { passive: true })
    hide()
    kick()

    return () => {
      observer.disconnect()
      root.removeEventListener('pointermove', onMove)
      root.removeEventListener('pointerdown', onMove)
      root.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('resize', onResize)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  return { host, layer }
}
