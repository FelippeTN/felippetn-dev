import { useEffect, useRef } from 'react'
import { subscribeToScroll } from '../lib/scrollScheduler'

/**
 * 3D page flythrough.
 *
 * Os cartões ficam enfileirados em profundidade (cada um `gap` px mais longe)
 * e o scroll da trilha sticky empurra a "câmera" para dentro da cena: o da
 * frente cresce, passa por nós e some, e o próximo chega do fundo.
 *
 * Só transform e opacity, calculados por cartão a cada frame de scroll.
 */
export function useFlythrough(count: number, onActive?: (index: number) => void) {
  const track = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const meter = useRef<HTMLSpanElement>(null)
  const activeCb = useRef(onActive)
  activeCb.current = onActive

  useEffect(() => {
    const scroller = track.current
    const scene = world.current
    if (!scroller || !scene) return

    const cards = Array.from(scene.children) as HTMLElement[]
    let progress = 0
    let gap = 1200
    let active = -1

    const unsubscribe = subscribeToScroll({
      read() {
        const r = scroller.getBoundingClientRect()
        const span = r.height - window.innerHeight
        progress = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0
        gap = Math.max(900, window.innerWidth * 0.9)
      },
      write() {
        // Câmera: do cartão 0 (z = 0) até o último, que fica parado na frente
        const camera = progress * (count - 1) * gap
        let front = 0
        cards.forEach((card, i) => {
          const z = camera - i * gap
          // z > 0: já passou da tela; z < 0: ainda vem do fundo
          // Quem passa pela câmera some rápido (e desfoca); quem vem do fundo
          // chega devagar. A janela curta evita dois cartões legíveis ao mesmo tempo.
          const passing = z > 0
          const opacity = passing
            ? 1 - Math.min(1, z / (gap * 0.22))
            : Math.max(0, 1 + z / (gap * 2.4))
          const side = i % 2 === 0 ? -1 : 1
          const x = side * Math.min(1, -Math.min(z, 0) / (gap * 2)) * 18
          card.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(2)}vw, 0, ${z.toFixed(1)}px)`
          card.style.opacity = opacity.toFixed(3)
          card.style.filter = passing ? `blur(${Math.min(10, (z / gap) * 40).toFixed(1)}px)` : ''
          card.style.visibility = opacity < 0.01 ? 'hidden' : ''
          if (z > -gap * 0.25) front = i
        })
        scroller.style.setProperty('--fly', (progress * (count - 1)).toFixed(4))
        if (meter.current) meter.current.style.transform = `scaleX(${progress.toFixed(4)})`
        if (front !== active) {
          active = front
          activeCb.current?.(front)
        }
      },
    })

    return unsubscribe
  }, [count])

  return { track, world, meter }
}
