import { useEffect, useRef } from 'react'
import { subscribeToScroll } from '../lib/scrollScheduler'

/**
 * Cylinder carousel.
 *
 * As faces ficam num cilindro 3D (`rotateY(i·passo) translateZ(raio)`) e o
 * cilindro gira com o scroll de uma seção sticky. Arrastar na horizontal soma
 * um deslocamento com inércia, que no fim encaixa na face mais próxima.
 *
 * Escreve no DOM direto (sem estado React por frame): transform do cilindro,
 * opacidade de cada face e `data-active` na face/índice da frente.
 * `onActive` só é chamado quando a face da frente muda.
 */
export function useCylinder(count: number, onActive: (index: number) => void) {
  const track = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const activeCb = useRef(onActive)
  activeCb.current = onActive

  useEffect(() => {
    const scroller = track.current
    const area = stage.current
    const cyl = ring.current
    if (!scroller || !area || !cyl) return

    const faces = Array.from(cyl.children) as HTMLElement[]
    const step = 360 / count
    let radius = 0
    let scrollAngle = 0
    let drag = 0
    let velocity = 0
    let dragging = false
    let current = 0
    let raf = 0
    let active = -1

    const measure = () => {
      const w = faces[0]?.offsetWidth ?? 400
      radius = (w / 2 / Math.tan(Math.PI / count)) * 1.12
      faces.forEach((face, i) => {
        face.style.transform = `translate(-50%, -50%) rotateY(${i * step}deg) translateZ(${radius.toFixed(1)}px)`
      })
    }

    const render = () => {
      raf = 0
      if (!dragging) {
        // Inércia do arrasto e, depois, encaixe na face mais próxima
        if (Math.abs(velocity) > 0.05) {
          drag += velocity
          velocity *= 0.92
        } else {
          velocity = 0
          // O arrasto encaixa em passos inteiros; o scroll continua contínuo
          drag += (Math.round(drag / step) * step - drag) * 0.12
        }
      }

      const target = scrollAngle + drag
      current += (target - current) * 0.14

      cyl.style.transform = `translateZ(${(-radius).toFixed(1)}px) rotateY(${current.toFixed(2)}deg)`

      let front = 0
      let best = -2
      faces.forEach((face, i) => {
        let rel = (i * step + current) % 360
        if (rel > 180) rel -= 360
        if (rel < -180) rel += 360
        const c = Math.cos((rel * Math.PI) / 180)
        if (c > best) {
          best = c
          front = i
        }
        face.style.opacity = Math.max(0, c * 0.85 + 0.15).toFixed(3)
        face.style.visibility = c < -0.2 ? 'hidden' : ''
      })
      if (front !== active) {
        active = front
        faces.forEach((face, i) => face.toggleAttribute('data-active', i === front))
        activeCb.current(front)
      }

      const moving =
        dragging || Math.abs(velocity) > 0.05 || Math.abs(target - current) > 0.02 ||
        Math.abs(drag - Math.round(drag / step) * step) > 0.05
      if (moving) raf = requestAnimationFrame(render)
    }

    const kick = () => {
      if (!raf) raf = requestAnimationFrame(render)
    }

    let progress = 0
    const unsubscribe = subscribeToScroll({
      read() {
        const r = scroller.getBoundingClientRect()
        const span = r.height - window.innerHeight
        progress = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0
      },
      write() {
        const next = -progress * (count - 1) * step
        if (next !== scrollAngle) {
          scrollAngle = next
          kick()
        }
      },
    })

    let lastX = 0
    let startX = 0
    let startY = 0
    let decided = false
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      dragging = true
      decided = false
      lastX = startX = e.clientX
      startY = e.clientY
      velocity = 0
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      if (!decided) {
        const dx = Math.abs(e.clientX - startX)
        const dy = Math.abs(e.clientY - startY)
        if (dx < 6 && dy < 6) return
        decided = true
        if (dy > dx) {
          dragging = false // gesto vertical: é scroll, não arrasto
          return
        }
        area.setPointerCapture?.(e.pointerId)
        area.classList.add('is-dragging')
      }
      const dx = e.clientX - lastX
      lastX = e.clientX
      drag += dx * 0.22
      velocity = dx * 0.22
      kick()
    }
    const onUp = () => {
      if (!dragging) return
      dragging = false
      area.classList.remove('is-dragging')
      kick()
    }

    area.addEventListener('pointerdown', onDown)
    area.addEventListener('pointermove', onMove)
    area.addEventListener('pointerup', onUp)
    area.addEventListener('pointercancel', onUp)

    const onResize = () => {
      measure()
      kick()
    }
    window.addEventListener('resize', onResize, { passive: true })
    measure()
    kick()

    return () => {
      unsubscribe()
      window.removeEventListener('resize', onResize)
      area.removeEventListener('pointerdown', onDown)
      area.removeEventListener('pointermove', onMove)
      area.removeEventListener('pointerup', onUp)
      area.removeEventListener('pointercancel', onUp)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [count])

  return { track, stage, ring }
}
