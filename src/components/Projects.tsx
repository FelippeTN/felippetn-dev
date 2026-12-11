import { useState } from 'react'
import { useReveal } from '../hooks/useReveal'
import { useTilt } from '../hooks/useTilt'
import { pt as content } from '../content/siteContent'
import SectionHead from './SectionHead'

const { projects } = content

type Project = (typeof projects.items)[number]

const ArrowIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M7 17 17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/* 3D flip: a frente mostra o produto como peça gráfica, o verso explica.
   Gira no hover/foco (mouse e teclado) e no toque, pelo botão. O tilt fica na
   moldura de fora para não brigar com o giro de dentro. */
function FlipCard({ project, index }: { project: Project; index: number }) {
  const [flipped, setFlipped] = useState(false)
  const tilt = useTilt<HTMLDivElement>({ max: 5, scale: 1.01 })
  const n = String(index + 1).padStart(2, '0')
  const initials = project.title
    .split(' ')
    .map((w) => w[0])
    .join('')

  return (
    <div ref={tilt} className="[perspective:1400px]">
      <div
        className={`group/flip relative aspect-[4/5] w-full transition-transform duration-[900ms] ease-[cubic-bezier(0.7,0,0.2,1)] [transform-style:preserve-3d] max-[640px]:aspect-[5/6] [@media(hover:hover)]:hover:[transform:rotateY(180deg)] focus-within:[transform:rotateY(180deg)] ${
          flipped ? '[transform:rotateY(180deg)]' : ''
        }`}
      >
        {/* Frente */}
        <div className="absolute inset-0 flex flex-col overflow-hidden border border-line-strong bg-bg-soft p-[clamp(20px,2.2vw,32px)] [backface-visibility:hidden]">
          <div className="flex justify-between font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            <span>({n})</span>
            <span>{project.tags[0]}</span>
          </div>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-[0.18em] -right-[0.04em] select-none text-[clamp(160px,20vw,300px)] font-extrabold uppercase leading-none tracking-[-0.06em] text-transparent [-webkit-text-stroke:1px_var(--color-line-strong)] [font-stretch:125%]"
          >
            {initials}
          </span>
          <h3 className="display-type mt-auto text-[clamp(30px,3.4vw,54px)]">{project.title}</h3>
          <p className="mt-3 font-mono text-[12px] tracking-[0.04em] text-muted">{project.url}</p>
          <button
            type="button"
            onClick={() => setFlipped(true)}
            className="relative mt-6 inline-flex w-fit items-center gap-2 rounded-full border border-line-strong px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-ink [@media(hover:hover)]:hidden"
          >
            Ver detalhes ↻
          </button>
        </div>

        {/* Verso */}
        <div className="absolute inset-0 flex flex-col bg-ink p-[clamp(20px,2.2vw,32px)] text-bg [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <div className="flex justify-between font-mono text-[11px] uppercase tracking-[0.16em] opacity-70">
            <span>({n})</span>
            <button
              type="button"
              onClick={() => setFlipped(false)}
              className="uppercase [@media(hover:hover)]:hidden"
              aria-label={`Voltar para a frente do cartão ${project.title}`}
            >
              ↺ Voltar
            </button>
          </div>
          <h3 className="mt-6 text-[clamp(20px,1.8vw,26px)] font-bold uppercase leading-tight [font-stretch:115%]">
            {project.title}
          </h3>
          <p className="mt-4 text-[15px] leading-[1.6] opacity-80">{project.description}</p>
          <ul className="mt-5 flex flex-wrap gap-1.5">
            {project.tags.map((tag) => (
              <li
                key={tag}
                className="rounded-full border border-current/25 px-3 py-1 font-mono text-[11px] opacity-80"
              >
                {tag}
              </li>
            ))}
          </ul>
          <a
            href={`https://${project.url}`}
            target="_blank"
            rel="noreferrer"
            className="mt-auto inline-flex items-center justify-between gap-4 border-t border-current/25 pt-5 font-mono text-[12px] uppercase tracking-[0.14em]"
          >
            Visitar {project.url}
            <span className="grid h-11 w-11 place-items-center rounded-full bg-bg text-ink transition-transform duration-500 ease-out-expo group-hover/flip:rotate-45">
              {ArrowIcon}
            </span>
          </a>
        </div>
      </div>
    </div>
  )
}

export default function Projects() {
  const grid = useReveal<HTMLDivElement>()

  return (
    <section className="relative py-[clamp(96px,16vh,180px)]" id="projetos">
      <div className="wrap">
        <SectionHead index="05" label="Produtos" title={projects.title} intro={projects.description} />
        <div ref={grid} className="reveal-stagger grid gap-[clamp(16px,2vw,28px)] md:grid-cols-3">
          {projects.items.map((project, i) => (
            <FlipCard project={project} index={i} key={project.title} />
          ))}
        </div>
      </div>
    </section>
  )
}
