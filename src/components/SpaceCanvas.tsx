import { useEffect, useRef } from 'react'
import { subscribeToScroll } from '../lib/scrollScheduler'
import type { Engine } from '../scene/engine'

/**
 * Todo bloco de conteúdo fora do hero, um por um: cada parágrafo, título, item
 * de lista, foto e botão se desfaz sozinho ao sair da tela. [data-dust] marca o
 * que o seletor não alcança ou agrupa vários blocos em um.
 */
function dustBlocks() {
  const blocks: HTMLElement[] = []
  const found = document.querySelectorAll<HTMLElement>(
    'main > :not(#top) :is([data-dust], h2, h3, h4, p, img, dl > div, li:not([data-orbit]), a)',
  )
  for (const el of found) {
    // Contêiner de outros blocos não conta; filho de bloco já escolhido também não
    if (!el.hasAttribute('data-dust') && el.querySelector('[data-dust], h3, p, img, dl')) continue
    if (blocks.some((block) => block.contains(el))) continue
    blocks.push(el)
  }
  return blocks
}

/**
 * Fundo fixo da home: buraco negro -> desintegração do hero -> zoom no planeta
 * -> chegada ao oceano.
 *
 * O pôster em CSS aparece no primeiro paint e continua como fallback (sem
 * WebGL, contexto perdido, erro de carga). O three.js só é baixado depois
 * do `load`, em tempo ocioso, então não disputa banda nem CPU com o LCP.
 *
 * Dois progressos: o da página (0 no topo, 1 quando #contato ocupa a tela) e
 * o do hero (0 no topo, 1 quando ele se solta, seguindo adiante depois disso).
 */
export default function SpaceCanvas() {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const root = wrap.current
    const el = canvas.current
    const hero = document.getElementById('top')
    const title = hero?.querySelector<HTMLElement>('.hero-title')
    if (!root || !el || !hero || !title) return

    let engine: Engine | null = null
    let cancelled = false
    let progress = 0
    let heroProgress = 0
    const contact = document.getElementById('contato')

    const unsubscribe = subscribeToScroll({
      read() {
        const vh = window.innerHeight
        const end = contact
          ? contact.getBoundingClientRect().top + window.scrollY - vh * 0.08
          : document.documentElement.scrollHeight - vh
        // Sem hero preso (movimento reduzido) o trecho seria zero, e o conteúdo
        // já está sobre o disco com meia tela de scroll
        const heroRange = Math.max(hero.offsetHeight - vh, vh * 0.5)
        heroProgress = window.scrollY / heroRange
        progress = Math.min(Math.max(window.scrollY / Math.max(end, 1), 0), 1)
      },
      write() {
        engine?.setProgress(progress, heroProgress)
        root.style.setProperty('--hero-p', Math.min(heroProgress, 2).toFixed(3))
      },
    })

    const disintegrate = (amount: number) => {
      hero.style.setProperty('--dis', amount.toFixed(4))
      hero.classList.toggle('is-dissolving', amount > 0)
      hero.classList.toggle('is-gone', amount > 0.6)
    }

    const start = () => {
      import('../scene/engine')
        .then(({ createEngine }) => {
          if (cancelled) return
          engine = createEngine(el, {
            reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
            coarse: window.matchMedia('(pointer: coarse)').matches,
            title,
            dust: dustBlocks(),
            orbit: [...document.querySelectorAll<HTMLElement>('[data-orbit]')],
            onDisintegrate: disintegrate,
            onReady: () => root.classList.add('is-live'),
            onFail: () => {
              root.classList.remove('is-live')
              disintegrate(0)
              engine?.dispose()
              engine = null
              el.remove()
            },
          })
          engine.setProgress(progress, heroProgress)
        })
        .catch(() => el.remove())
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
      <span className="space-bg__scrim" />
      <span className="space-bg__dim" />
      <canvas ref={canvas} className="space-bg__canvas" />
    </div>
  )
}
