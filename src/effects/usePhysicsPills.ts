import { useEffect, useRef } from 'react'

/**
 * Object click momentum.
 *
 * Cada pílula é uma cápsula rígida (segmento + raio) com posição, ângulo e
 * velocidades. Gravidade, colisão cápsula×cápsula e cápsula×paredes, resolvidas
 * por impulso com atrito e sub-passos. Pode ser agarrada e arremessada; um
 * clique sem arrasto dá um peteleco para cima.
 *
 * O loop só roda enquanto a área está na tela e algo ainda se mexe.
 * Sem motion: o componente nem chama isto (ver Contact).
 */

type Body = {
  el: HTMLElement
  x: number
  y: number
  a: number
  vx: number
  vy: number
  va: number
  h: number // meia-largura do segmento interno
  r: number // raio (metade da altura)
  m: number
  I: number
}

const GRAVITY = 2200
const SUBSTEPS = 4
const RESTITUTION = 0.32
const FRICTION = 0.4

function closestOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax
  const dy = by - ay
  const len = dx * dx + dy * dy
  let t = len > 0 ? ((px - ax) * dx + (py - ay) * dy) / len : 0
  t = Math.max(0, Math.min(1, t))
  return [ax + dx * t, ay + dy * t] as const
}

function endpoints(b: Body) {
  const c = Math.cos(b.a) * b.h
  const s = Math.sin(b.a) * b.h
  return [b.x - c, b.y - s, b.x + c, b.y + s] as const
}

/* Pontos mais próximos entre dois segmentos (aproximação por iteração curta) */
function closestSegments(A: readonly number[], B: readonly number[]) {
  let [qx, qy] = closestOnSegment((B[0] + B[2]) / 2, (B[1] + B[3]) / 2, A[0], A[1], A[2], A[3])
  let px = 0
  let py = 0
  for (let k = 0; k < 3; k++) {
    ;[px, py] = closestOnSegment(qx, qy, B[0], B[1], B[2], B[3])
    ;[qx, qy] = closestOnSegment(px, py, A[0], A[1], A[2], A[3])
  }
  return [qx, qy, px, py] as const
}

function applyImpulse(b: Body, jx: number, jy: number, rx: number, ry: number) {
  b.vx += jx / b.m
  b.vy += jy / b.m
  b.va += (rx * jy - ry * jx) / b.I
}

function resolve(b1: Body, b2: Body | null, cx: number, cy: number, nx: number, ny: number, depth: number) {
  // Contato em (cx, cy), normal apontando de b2 para b1. b2 = null: parede.
  const r1x = cx - b1.x
  const r1y = cy - b1.y
  const v1x = b1.vx - b1.va * r1y
  const v1y = b1.vy + b1.va * r1x
  let v2x = 0
  let v2y = 0
  let r2x = 0
  let r2y = 0
  if (b2) {
    r2x = cx - b2.x
    r2y = cy - b2.y
    v2x = b2.vx - b2.va * r2y
    v2y = b2.vy + b2.va * r2x
  }
  const rvx = v1x - v2x
  const rvy = v1y - v2y
  const vn = rvx * nx + rvy * ny

  // Correção de posição (evita afundar)
  const inv1 = 1 / b1.m
  const inv2 = b2 ? 1 / b2.m : 0
  const corr = (Math.max(depth - 0.5, 0) / (inv1 + inv2)) * 0.6
  b1.x += nx * corr * inv1
  b1.y += ny * corr * inv1
  if (b2) {
    b2.x -= nx * corr * inv2
    b2.y -= ny * corr * inv2
  }

  if (vn > 0) return
  const rn1 = r1x * ny - r1y * nx
  const rn2 = r2x * ny - r2y * nx
  const k = inv1 + inv2 + (rn1 * rn1) / b1.I + (b2 ? (rn2 * rn2) / b2.I : 0)
  const j = (-(1 + RESTITUTION) * vn) / k
  applyImpulse(b1, nx * j, ny * j, r1x, r1y)
  if (b2) applyImpulse(b2, -nx * j, -ny * j, r2x, r2y)

  // Atrito tangencial
  const tx = -ny
  const ty = nx
  const vt = rvx * tx + rvy * ty
  const rt1 = r1x * ty - r1y * tx
  const rt2 = r2x * ty - r2y * tx
  const kt = inv1 + inv2 + (rt1 * rt1) / b1.I + (b2 ? (rt2 * rt2) / b2.I : 0)
  let jt = -vt / kt
  const maxF = Math.abs(j) * FRICTION
  jt = Math.max(-maxF, Math.min(maxF, jt))
  applyImpulse(b1, tx * jt, ty * jt, r1x, r1y)
  if (b2) applyImpulse(b2, -tx * jt, -ty * jt, r2x, r2y)
}

export function usePhysicsPills(enabled: boolean) {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const area = box.current
    if (!area || !enabled) return

    let W = area.clientWidth
    let H = area.clientHeight
    const els = Array.from(area.querySelectorAll<HTMLElement>('[data-pill]'))
    const bodies: Body[] = els.map((el, i) => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      const r = h / 2
      const half = Math.max(0, w / 2 - r)
      const m = (w * h) / 1000
      return {
        el,
        x: r + half + Math.random() * Math.max(1, W - 2 * (r + half)),
        y: -h - i * (h * 0.9) - Math.random() * 60,
        a: (Math.random() - 0.5) * 0.8,
        vx: (Math.random() - 0.5) * 200,
        vy: 0,
        va: (Math.random() - 0.5) * 2,
        h: half,
        r,
        m,
        I: (m * (w * w + h * h)) / 12,
      }
    })

    let raf = 0
    let last = 0
    let visible = false
    let started = false
    let calm = 0
    const grab = { body: null as Body | null, lx: 0, ly: 0, px: 0, py: 0, moved: 0, id: -1 }

    const render = () => {
      for (const b of bodies) {
        b.el.style.transform = `translate3d(${(b.x - b.h - b.r).toFixed(1)}px, ${(b.y - b.r).toFixed(1)}px, 0) rotate(${b.a.toFixed(3)}rad)`
      }
    }

    const step = (dt: number) => {
      for (const b of bodies) {
        if (grab.body === b) {
          // Mola até o ponteiro, no ponto onde foi agarrada
          const c = Math.cos(b.a)
          const s = Math.sin(b.a)
          const gx = b.x + grab.lx * c - grab.ly * s
          const gy = b.y + grab.lx * s + grab.ly * c
          const fx = (grab.px - gx) * 60
          const fy = (grab.py - gy) * 60
          b.vx += (fx - b.vx * 9) * dt
          b.vy += (fy - b.vy * 9) * dt
          b.va += ((grab.lx * c - grab.ly * s) * fy - (grab.lx * s + grab.ly * c) * fx) * dt * 0.0004
          b.va *= 0.9
        } else {
          b.vy += GRAVITY * dt
        }
        b.vx *= 0.999
        b.va *= 0.995
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.a += b.va * dt
      }

      // Paredes: chão, laterais (o teto fica aberto para elas caírem de cima)
      for (const b of bodies) {
        const [ax, ay, bx, by] = endpoints(b)
        for (const [ex, ey] of [
          [ax, ay],
          [bx, by],
        ]) {
          if (ey + b.r > H) resolve(b, null, ex, H, 0, -1, ey + b.r - H)
          if (ex - b.r < 0) resolve(b, null, 0, ey, 1, 0, b.r - ex)
          if (ex + b.r > W) resolve(b, null, W, ey, -1, 0, ex + b.r - W)
        }
      }

      for (let i = 0; i < bodies.length; i++) {
        const A = bodies[i]
        const sa = endpoints(A)
        for (let j = i + 1; j < bodies.length; j++) {
          const B = bodies[j]
          if (Math.abs(A.x - B.x) > A.h + B.h + A.r + B.r) continue
          if (Math.abs(A.y - B.y) > A.h + B.h + A.r + B.r) continue
          const sb = endpoints(B)
          const [qx, qy, px, py] = closestSegments(sa, sb)
          const dx = qx - px
          const dy = qy - py
          const d = Math.hypot(dx, dy)
          const min = A.r + B.r
          if (d >= min) continue
          const nx = d > 1e-4 ? dx / d : 0
          const ny = d > 1e-4 ? dy / d : -1
          resolve(A, B, px + nx * B.r, py + ny * B.r, nx, ny, min - d)
        }
      }
    }

    const frame = (now: number) => {
      raf = 0
      const dt = Math.min(1 / 30, (now - (last || now)) / 1000 || 1 / 60)
      last = now
      for (let s = 0; s < SUBSTEPS; s++) step(dt / SUBSTEPS)
      render()

      const energy = bodies.reduce((e, b) => e + Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.va) * 40, 0)
      calm = energy / bodies.length < 6 && !grab.body ? calm + 1 : 0
      if (visible && calm < 45) raf = requestAnimationFrame(frame)
      else last = 0
    }

    const kick = () => {
      calm = 0
      if (!raf && visible) raf = requestAnimationFrame(frame)
    }

    const local = (e: PointerEvent) => {
      const r = area.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top] as const
    }

    const onDown = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-pill]')
      const body = bodies.find((b) => b.el === el)
      if (!body) return
      e.preventDefault()
      const [px, py] = local(e)
      const c = Math.cos(-body.a)
      const s = Math.sin(-body.a)
      const dx = px - body.x
      const dy = py - body.y
      grab.body = body
      grab.lx = dx * c - dy * s
      grab.ly = dx * s + dy * c
      grab.px = px
      grab.py = py
      grab.moved = 0
      grab.id = e.pointerId
      area.setPointerCapture?.(e.pointerId)
      body.el.classList.add('is-grabbed')
      kick()
    }
    const onMove = (e: PointerEvent) => {
      if (!grab.body || e.pointerId !== grab.id) return
      const [px, py] = local(e)
      grab.moved += Math.abs(px - grab.px) + Math.abs(py - grab.py)
      grab.px = px
      grab.py = py
      kick()
    }
    const onUp = (e: PointerEvent) => {
      const body = grab.body
      if (!body || e.pointerId !== grab.id) return
      body.el.classList.remove('is-grabbed')
      grab.body = null
      if (grab.moved < 6) {
        // Clique: peteleco para cima com giro
        body.vy = -900 - Math.random() * 300
        body.vx += (Math.random() - 0.5) * 500
        body.va += (Math.random() - 0.5) * 12
      }
      kick()
    }

    area.addEventListener('pointerdown', onDown)
    area.addEventListener('pointermove', onMove)
    area.addEventListener('pointerup', onUp)
    area.addEventListener('pointercancel', onUp)

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting
        if (visible && !started) {
          started = true
          area.classList.add('is-live')
        }
        if (visible) kick()
        else if (raf) {
          cancelAnimationFrame(raf)
          raf = 0
          last = 0
        }
      },
      { threshold: 0.25 },
    )
    observer.observe(area)

    const onResize = () => {
      W = area.clientWidth
      H = area.clientHeight
      kick()
    }
    window.addEventListener('resize', onResize, { passive: true })
    render()

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
      area.removeEventListener('pointerdown', onDown)
      area.removeEventListener('pointermove', onMove)
      area.removeEventListener('pointerup', onUp)
      area.removeEventListener('pointercancel', onUp)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [enabled])

  return box
}
