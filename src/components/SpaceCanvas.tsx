import { useEffect, useRef } from 'react'
import { subscribeToScroll } from '../lib/scrollScheduler'
import type { Engine } from '../scene/engine'

/**
 * Fundo fixo da home: buraco negro -> zoom no planeta -> chegada ao oceano.
 *
 * Até o primeiro quadro WebGL o fundo é só a cor da página, e o canvas entra
 * com fade. O esboço em CSS do buraco negro só aparece como fallback (sem
 * WebGL, contexto perdido, erro de carga). O three.js só é baixado depois
 * do `load`, em tempo ocioso, então não disputa banda nem CPU com o LCP.
 *
 * Progresso: 0 no topo, 1 quando a seção #contato ocupa a tela.
 */
export default function SpaceCanvas() {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const root = wrap.current
    const el = canvas.current
    if (!root || !el) return

    let engine: Engine | null = null
    let cancelled = false
    let progress = 0
    const contact = document.getElementById('contato')

    const unsubscribe = subscribeToScroll({
      read() {
        const vh = window.innerHeight
        const end = contact
          ? contact.getBoundingClientRect().top + window.scrollY - vh * 0.08
          : document.documentElement.scrollHeight - vh
        progress = Math.min(Math.max(window.scrollY / Math.max(end, 1), 0), 1)
      },
      write() {
        engine?.setProgress(progress)
        root.style.setProperty('--space-p', progress.toFixed(4))
      },
    })

    const start = () => {
      import('../scene/engine')
        .then(({ createEngine }) => {
          if (cancelled) return
          engine = createEngine(el, {
            reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
            coarse: window.matchMedia('(pointer: coarse)').matches,
            onReady: () => root.classList.add('is-live'),
            onFail: () => {
              root.classList.remove('is-live')
              root.classList.add('is-fallback')
              engine?.dispose()
              engine = null
              el.remove()
            },
          })
          engine.setProgress(progress)
        })
        .catch(() => {
          root.classList.add('is-fallback')
          el.remove()
        })
    }

    const idle = (cb: () => void) => {
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 2000 })
      else setTimeout(cb, 300)
    }

    const kick = () => idle(start)
    if (document.readyState === 'complete') kick()
    else window.addEventListener('load', kick, { once: true })

    return () => {
      cancelled = true
      window.removeEventListener('load', kick)
      unsubscribe()
      engine?.dispose()
    }
  }, [])

  return (
    <div ref={wrap} className="space-bg" aria-hidden="true">
      <span className="space-bg__dim" />
      <canvas ref={canvas} className="space-bg__canvas" />
    </div>
  )
}
