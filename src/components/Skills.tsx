import { useEffect, useState } from 'react'
import { useReveal } from '../hooks/useReveal'
import { useHorizontalScroll } from '../hooks/useHorizontalScroll'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { pt as content } from '../content/siteContent'

const { skills } = content

type Category = (typeof skills.categories)[number]

/* Painel de uma categoria: título e as tecnologias em texto corrido */
function SkillPanel({
  category,
  className = '',
  tilt = false,
}: {
  category: Category
  className?: string
  tilt?: boolean
}) {
  return (
    <div
      className={`group relative flex flex-col justify-center ${className}`}
      {...(tilt ? { 'data-tilt': '' } : {})}
    >
      <h3 data-dust className="display-type text-[clamp(24px,2.6vw,40px)]">{category.title}</h3>
      <ul data-dust className="mt-7 flex max-w-[34em] list-none flex-wrap gap-x-6 gap-y-2 text-[clamp(16px,1.25vw,19px)] leading-[1.5] text-muted">
        {category.skills.map((skill) => (
          <li className="transition-colors duration-300 hover:text-accent" key={skill}>
            {skill}
          </li>
        ))}
      </ul>
    </div>
  )
}

/* Painéis com mais skills ganham mais largura na trilha horizontal */
const panelWidth = (category: Category) =>
  category.skills.length > 12
    ? 'w-[clamp(320px,40vw,640px)]'
    : 'w-[clamp(300px,30vw,480px)]'

/* ---- Fallback estático (prefers-reduced-motion): grade aberta ---- */
function SkillsGrid() {
  const head = useReveal<HTMLDivElement>()
  const grid = useReveal<HTMLDivElement>()
  const intro = useReveal<HTMLParagraphElement>()

  return (
    <section className="relative pb-[clamp(72px,12vh,140px)] pt-[max(120px,20vh)]" id="skills">
      <div className="wrap">
        <div
          className="reveal-head mb-[clamp(48px,8vh,80px)]"
          ref={head}
        >
          <h2 data-dust className="display-type -ml-[0.03em] text-[clamp(24px,6vw,88px)]">{skills.title}</h2>
        </div>

        <p
          className="reveal mb-[clamp(40px,6vh,64px)] max-w-[680px] text-[clamp(16px,1.8vw,20px)] leading-[1.55] text-muted"
          ref={intro}
        >
          {skills.description}
        </p>

        <div className="reveal-stagger grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-x-10 gap-y-12" ref={grid}>
          {skills.categories.map((category) => (
            <SkillPanel
              category={category}
              key={category.title}
              className="border-t border-line pt-7"
            />
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---- Experiência horizontal: o scroll vertical empurra o conteúdo para o lado ---- */
function SkillsHorizontal() {
  const { sectionRef, trackRef } = useHorizontalScroll<HTMLElement, HTMLDivElement>({
    tilt3d: true,
  })
  const total = skills.categories.length

  return (
    <section className="relative" id="skills" ref={sectionRef}>
      <div className="sticky top-0 flex h-screen flex-col justify-center overflow-hidden">
        {/* Trilha horizontal — translada via JS conforme o scroll */}
        <div
          className="h-scroll-track flex items-center gap-[clamp(40px,5vw,96px)] px-[clamp(40px,4.5vw,88px)] [@media(prefers-reduced-motion:no-preference)]:will-change-transform"
          ref={trackRef}
        >
          {/* Painel de introdução */}
          <div className="flex h-[clamp(360px,62vh,560px)] w-[clamp(300px,56vw,920px)] shrink-0 flex-col justify-center pr-4">
            <h2 data-dust className="display-type text-[clamp(40px,5.4vw,80px)]">{skills.title}</h2>
            <p className="mt-6 max-w-[460px] text-[clamp(16px,1.8vw,20px)] leading-[1.55] text-muted">
              {skills.description}
            </p>
            <p className="mt-10 flex items-center gap-3 text-base text-ink-soft">
              Role para ver as {total} categorias
              <span aria-hidden="true" className="animate-nudge-x text-accent">→</span>
            </p>
          </div>

          {/* Painéis de categoria — largura proporcional ao conteúdo */}
          {skills.categories.map((category) => (
            <SkillPanel
              category={category}
              key={category.title}
              tilt
              className={`h-[clamp(360px,62vh,560px)] shrink-0 [backface-visibility:hidden] ${panelWidth(category)}`}
            />
          ))}
        </div>

        {/* Barra de progresso horizontal */}
        <div className="wrap absolute inset-x-0 bottom-[max(40px,7vh)]">
          <div className="h-px w-full overflow-hidden bg-line">
            <span
              className="block h-full origin-left bg-accent"
              style={{ transform: 'scaleX(var(--hp,0))' }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}

/* O sequestro de scroll só faz sentido com mouse ou trackpad. Antes a decisão
   era só por largura, então um iPad de 820px em retrato recebia a versão
   horizontal: o dedo desliza na vertical e o conteúdo anda para o lado, sem
   affordance nenhuma. `pointer: coarse` cobre tablets grandes e notebooks com
   tela sensível ao toque, que a largura sozinha não distingue. */
const GRID_QUERY = '(max-width: 760px), (pointer: coarse)'

export default function Skills() {
  const reduced = useReducedMotion()
  const [useGrid, setUseGrid] = useState(false)

  useEffect(() => {
    const media = window.matchMedia(GRID_QUERY)
    const sync = () => setUseGrid(media.matches)

    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  return reduced || useGrid ? <SkillsGrid /> : <SkillsHorizontal />
}
