import { useEffect, useRef } from 'react'
import { subscribeToScroll } from '../lib/scrollScheduler'

/**
 * Clip-path reveal de seção: um bloco escuro (.theme-dark) que se abre como um
 * círculo crescendo do centro da tela enquanto entra na viewport. Antes de
 * chegar, o conteúdo dele simplesmente não existe na tela — não é fade, é
 * recorte. Quando o topo do bloco encosta no topo da tela, o recorte sai.
 */
export default function ClipZone({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let top = 0
    let vh = 1
    let vw = 1
    return subscribeToScroll({
      read() {
        top = el.getBoundingClientRect().top
        vh = window.innerHeight
        vw = window.innerWidth
      },
      write() {
        // 0 quando o topo do bloco está no pé da tela, 1 quando chega ao topo
        const p = Math.min(1, Math.max(0, (vh - top) / vh))
        if (p >= 1) {
          el.style.clipPath = ''
          return
        }
        const eased = p * p * (3 - 2 * p)
        const cy = vh * 0.5 - top // centro da tela, em coordenadas do bloco
        const radius = eased * Math.hypot(vw, vh) * 0.75
        el.style.clipPath = `circle(${radius.toFixed(1)}px at 50% ${cy.toFixed(1)}px)`
      },
    })
  }, [])

  return (
    <div ref={ref} className={`theme-dark relative ${className}`}>
      {children}
    </div>
  )
}
