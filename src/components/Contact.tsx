import { useReveal } from '../hooks/useReveal'
import { useMagnetic } from '../hooks/useMagnetic'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { usePhysicsPills } from '../effects/usePhysicsPills'
import { pt as siteContent } from '../content/siteContent'

const EMAIL = 'felippenalim2004@gmail.com'
const WHATSAPP = '5521979076630'
const { contact } = siteContent

/* Tudo sai de skills.categories: as peças do "brinquedo" são a stack real. */
const PILLS = [
  'Go',
  'Python',
  'TypeScript',
  'FastAPI',
  'RAG',
  'Agentes de IA',
  'MCP',
  'PostgreSQL',
  'Redis',
  'Docker',
  'Kubernetes',
  'AWS',
  'React',
  'LangChain',
  'DDD',
  'Clean Architecture',
  'gRPC',
  'Observabilidade',
]

const Arrow = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M7 17 17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const pillClass = (i: number) =>
  `select-none whitespace-nowrap rounded-full px-[clamp(16px,1.6vw,26px)] py-[clamp(8px,0.9vw,14px)] text-[clamp(14px,1.5vw,22px)] font-bold uppercase tracking-[0.01em] [font-stretch:115%] ${
    i % 3 === 0 ? 'bg-ink text-bg' : i % 3 === 1 ? 'border border-ink bg-bg text-ink' : 'bg-surface text-ink'
  }`

export default function Contact() {
  const reduced = useReducedMotion()
  const head = useReveal<HTMLDivElement>()
  const mailBtn = useMagnetic<HTMLAnchorElement>(0.3)
  const playground = usePhysicsPills(!reduced)

  return (
    <section className="relative overflow-hidden pt-[clamp(96px,16vh,180px)]" id="contato">
      <div className="wrap">
        <div ref={head} className="reveal-head border-t border-line pt-5">
          <span className="flex justify-between font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
            <span>(07)</span>
            <span>Contato</span>
          </span>
          <h2 className="display-type mt-4 -ml-[0.04em] text-[clamp(34px,9.4vw,200px)]">
            Vamos
            <br />
            conversar?
          </h2>
        </div>

        <div className="mt-[clamp(32px,5vh,56px)] grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <p className="max-w-[520px] text-[clamp(16px,1.6vw,19px)] leading-[1.55] text-muted">{contact.description}</p>
          <div className="flex flex-wrap gap-3 max-[560px]:grid">
            <a
              ref={mailBtn}
              href={`mailto:${EMAIL}`}
              className="inline-flex min-w-0 items-center justify-between gap-5 rounded-full bg-ink px-7 py-4 font-mono text-[clamp(13px,1.2vw,15px)] text-bg transition-shadow duration-300 hover:shadow-ember-cta-lg focus-visible:shadow-ember-cta-lg"
            >
              <span className="min-w-0 break-all">{EMAIL}</span>
              {Arrow}
            </a>
            <a
              href={`https://wa.me/${WHATSAPP}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-between gap-5 rounded-full border border-line-strong px-7 py-4 font-mono text-[clamp(13px,1.2vw,15px)] transition-colors duration-300 hover:border-ink hover:bg-ink hover:text-bg focus-visible:border-ink focus-visible:bg-ink focus-visible:text-bg"
            >
              {contact.btnWhatsapp}
              {Arrow}
            </a>
          </div>
        </div>
      </div>

      {/* Brinquedo: as pílulas caem quando a área entra na tela; dá para
          arremessar ou dar um peteleco. Decorativo, por isso aria-hidden. */}
      {reduced ? (
        <ul aria-hidden="true" className="wrap mt-16 flex flex-wrap gap-2 pb-16">
          {PILLS.map((pill, i) => (
            <li key={pill} className={pillClass(i)}>
              {pill}
            </li>
          ))}
        </ul>
      ) : (
        <div className="wrap relative mt-[clamp(32px,6vh,72px)]">
          <span className="pointer-events-none absolute left-0 top-3 z-10 font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
            ↓ Arraste, jogue, clique
          </span>
          <div
            ref={playground}
            aria-hidden="true"
            className="relative h-[clamp(320px,46svh,480px)] touch-pan-y overflow-hidden border-b border-ink"
          >
            {PILLS.map((pill, i) => (
              <span
                key={pill}
                data-pill
                className={`absolute left-0 top-0 cursor-grab touch-none will-change-transform [&.is-grabbed]:cursor-grabbing ${pillClass(i)}`}
                style={{ transform: 'translate3d(0,-200px,0)' }}
              >
                {pill}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
