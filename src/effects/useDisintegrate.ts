import { useEffect, useRef } from 'react'
import { subscribeToScroll } from '../lib/scrollScheduler'

/**
 * Particle disintegration ligada ao scroll.
 *
 * O título continua sendo texto de verdade no DOM. Quando a página começa a
 * rolar, ele é redesenhado num canvas (mesma fonte, mesma posição), amostrado
 * em grãos e escondido; cada grão sai voando com atraso proporcional à posição
 * horizontal, então o nome se desfaz da esquerda para a direita. Rolar de volta
 * remonta o nome: o estado é função do scroll, não do tempo.
 *
 * `source` aponta para o elemento cujas linhas (`[data-line]`) viram partículas;
 * `hideAlso` recebe outros elementos que devem sumir junto (a cópia do título
 * na camada do liquid reveal). O canvas cobre o `host` inteiro.
 */

type Particle = {
  x: number
  y: number
  dx: number
  dy: number
  delay: number
  wobble: number
  size: number
}

const STRETCH: Record<string, string> = {
  '100%': 'normal',
  '112.5%': 'semi-expanded',
  '125%': 'expanded',
}

export function useDisintegrate<Host extends HTMLElement = HTMLElement>() {
  const host = useRef<Host>(null)
  const source = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const hideAlso = useRef<HTMLElement>(null)

  useEffect(() => {
    const root = host.current
    const text = source.current
    const cvs = canvas.current
    if (!root || !text || !cvs) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const ctx = cvs.getContext('2d')
    if (!ctx) return

    const coarse = window.matchMedia('(pointer: coarse)').matches
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2)
    let particles: Particle[] = []
    let ready = false
    let progress = 0
    let lastDrawn = -1
    let width = 0
    let height = 0
    let color = '#f2f0eb'

    const sample = () => {
      width = root.clientWidth
      height = root.clientHeight
      cvs.width = Math.round(width * dpr)
      cvs.height = Math.round(height * dpr)
      cvs.style.width = `${width}px`
      cvs.style.height = `${height}px`

      const off = document.createElement('canvas')
      off.width = cvs.width
      off.height = cvs.height
      const octx = off.getContext('2d', { willReadFrequently: true })
      if (!octx) return
      octx.scale(dpr, dpr)

      const hostRect = root.getBoundingClientRect()
      const lines = text.querySelectorAll<HTMLElement>('[data-line]')
      let minX = Infinity
      let maxX = -Infinity

      lines.forEach((line) => {
        const cs = getComputedStyle(line)
        const r = line.getBoundingClientRect()
        const fontSize = parseFloat(cs.fontSize)
        const stretch = STRETCH[cs.fontStretch] ?? 'normal'
        octx.font = `${cs.fontWeight} ${stretch} ${fontSize}px ${cs.fontFamily}`
        if ('fontStretch' in octx) octx.fontStretch = stretch as CanvasFontStretch
        if ('letterSpacing' in octx) {
          ;(octx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = cs.letterSpacing
        }
        octx.textBaseline = 'alphabetic'
        octx.fillStyle = '#000'
        const label = cs.textTransform === 'uppercase' ? (line.textContent ?? '').toUpperCase() : line.textContent ?? ''
        const m = octx.measureText(label)
        const ascent = m.fontBoundingBoxAscent ?? fontSize * 0.9
        const descent = m.fontBoundingBoxDescent ?? fontSize * 0.25
        const lineHeight = parseFloat(cs.lineHeight) || r.height
        const baseline = r.top - hostRect.top + (lineHeight - (ascent + descent)) / 2 + ascent
        const x = r.left - hostRect.left
        octx.fillText(label, x, baseline)
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x + m.width)
      })

      const data = octx.getImageData(0, 0, off.width, off.height).data
      const step = Math.max(2, Math.round((coarse ? 4 : 3) * dpr))
      const span = Math.max(maxX - minX, 1)
      const next: Particle[] = []
      for (let py = 0; py < off.height; py += step) {
        for (let px = 0; px < off.width; px += step) {
          if (data[(py * off.width + px) * 4 + 3] < 128) continue
          const x = px / dpr
          const y = py / dpr
          // Vento para cima e para a direita, com espalhamento
          const angle = -Math.PI / 2 + 0.55 + (Math.random() - 0.5) * 1.6
          const dist = 120 + Math.random() * 320
          next.push({
            x,
            y,
            dx: Math.cos(angle) * dist + 60,
            dy: Math.sin(angle) * dist - 40,
            delay: ((x - minX) / span) * 0.5 + Math.random() * 0.12,
            wobble: Math.random() * Math.PI * 2,
            size: (step / dpr) * (1.05 + Math.random() * 0.35),
          })
        }
      }
      particles = next
      color = getComputedStyle(text).color
      ready = true
      lastDrawn = -1
    }

    const draw = () => {
      if (!ready || progress === lastDrawn) return
      lastDrawn = progress
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      const active = progress > 0.002
      text.style.opacity = active ? '0' : ''
      if (hideAlso.current) hideAlso.current.style.opacity = active ? '0' : ''
      if (!active) return

      ctx.fillStyle = color
      for (const p of particles) {
        const t = Math.min(1, Math.max(0, (progress - p.delay) / 0.38))
        if (t >= 1) continue
        const e = t * t * (3 - 2 * t)
        const sway = Math.sin(p.wobble + t * 6) * 14 * t
        ctx.globalAlpha = 1 - t
        const s = p.size * (1 - t * 0.6)
        ctx.fillRect(p.x + p.dx * e + sway, p.y + p.dy * e, s, s)
      }
      ctx.globalAlpha = 1
    }

    let scrollY = 0
    let heroHeight = 1
    const unsubscribe = subscribeToScroll({
      read() {
        scrollY = window.scrollY
        heroHeight = root.offsetHeight || 1
      },
      write() {
        progress = Math.min(1, Math.max(0, scrollY / (heroHeight * 0.7)))
        if (progress > 0 && !ready) sample()
        draw()
      },
    })

    let resizeTimer = 0
    const onResize = () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => {
        ready = false
        text.style.opacity = ''
        if (progress > 0) sample()
        draw()
      }, 150)
    }
    window.addEventListener('resize', onResize, { passive: true })

    // A fonte precisa estar carregada antes da amostragem
    document.fonts?.ready.then(() => {
      ready = false
      if (progress > 0) {
        sample()
        draw()
      }
    })

    return () => {
      unsubscribe()
      window.removeEventListener('resize', onResize)
      window.clearTimeout(resizeTimer)
      text.style.opacity = ''
      if (hideAlso.current) hideAlso.current.style.opacity = ''
    }
  }, [])

  return { host, source, canvas, hideAlso }
}
