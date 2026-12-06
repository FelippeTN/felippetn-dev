import { useReveal } from '../hooks/useReveal'
import { useParallax } from '../hooks/useParallax'
import { useMagnetic } from '../hooks/useMagnetic'
import { useScrollProgress } from '../hooks/useScrollProgress'
import { pt as siteContent } from '../content/siteContent'

const EMAIL = 'felippenalim2004@gmail.com'
const WHATSAPP = '5521979076630'
const { contact } = siteContent

export default function Contact() {
  const section = useScrollProgress<HTMLElement>()
  const content = useReveal<HTMLDivElement>()
  // As duas linhas do título deslizam em direções opostas durante o scroll
  const lineA = useParallax<HTMLSpanElement>(-0.07)
  const lineB = useParallax<HTMLSpanElement>(0.07)
  const mailBtn = useMagnetic<HTMLAnchorElement>(0.45)
  const whatsappBtn = useMagnetic<HTMLAnchorElement>(0.35)

  return (
    <section
      className="relative flex min-h-svh items-center overflow-hidden py-[clamp(96px,14vh,160px)] text-center"
      id="contato"
      ref={section}
    >
      {/* Arco térmico da página: sete seções atravessam o mesmo quase-preto e o
          fim, onde está a conversão, acende. A brasa nasce da borda inferior e
          cresce com --scroll-reveal, o mesmo mecanismo que as outras seções já
          usam. Pico em 0.10 — medido: mantém o parágrafo em muted a 6.06:1. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[78%] bg-[radial-gradient(125%_100%_at_50%_100%,var(--color-accent-bloom),transparent_68%)] opacity-[var(--scroll-reveal,0)]"
      />

      {/* Chegada da cena: o oceano aparece atrás desta seção. O scrim escurece
          só o miolo, onde está o texto, e deixa a onda e o céu nas bordas. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_55%_at_50%_50%,rgba(5,4,3,0.62),rgba(5,4,3,0.28)_70%,transparent)]"
      />

      <div className="wrap reveal reveal-zoom relative" ref={content}>
        <span className="label-mono mb-6 block text-accent">/ 07 — Contato</span>
        <h2 className="display-type mb-8 text-[clamp(30px,9vw,140px)]">
          <span className="inline-block will-change-transform" ref={lineA}>
            Vamos
          </span>
          <br />
          <span
            className="inline-block text-transparent will-change-transform [-webkit-text-stroke:1.5px_var(--color-ink)]"
            ref={lineB}
          >
            conversar?
          </span>
        </h2>

        <p className="mx-auto mb-12 max-w-[620px] text-[clamp(15px,1.8vw,19px)] leading-[1.6] text-muted">
          {contact.description}
        </p>

        <div className="flex flex-wrap justify-center gap-3 max-[560px]:grid max-[560px]:grid-cols-1">
          <a
            ref={mailBtn}
            href={`mailto:${EMAIL}`}
            className="inline-flex min-w-0 items-center justify-center gap-4 rounded-full border border-line-strong px-10 py-5 font-mono text-[clamp(14px,2vw,18px)] tracking-[0.02em] transition-[border-color,background-color,color,box-shadow] duration-[350ms] ease-out-expo will-change-transform hover:border-accent hover:bg-accent hover:text-bg hover:shadow-ember-cta-lg focus-visible:border-accent focus-visible:bg-accent focus-visible:text-bg focus-visible:shadow-ember-cta-lg max-[560px]:w-full max-[560px]:px-5 max-[560px]:py-4"
          >
            <span className="min-w-0 break-all">{EMAIL}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M7 17 17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>

          <a
            ref={whatsappBtn}
            href={`https://wa.me/${WHATSAPP}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-4 rounded-full border border-line-strong px-10 py-5 font-mono text-[clamp(14px,2vw,18px)] tracking-[0.02em] text-muted transition-[border-color,background-color,color,box-shadow] duration-[350ms] ease-out-expo will-change-transform hover:border-accent hover:bg-accent hover:text-bg hover:shadow-ember-cta-lg focus-visible:border-accent focus-visible:bg-accent focus-visible:text-bg focus-visible:shadow-ember-cta-lg max-[560px]:w-full max-[560px]:px-5 max-[560px]:py-4"
          >
            WhatsApp
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12.04 2A9.94 9.94 0 0 0 2.1 11.94c0 1.75.46 3.45 1.34 4.96L2 22l5.24-1.38a9.9 9.9 0 0 0 4.8 1.22h.01A9.94 9.94 0 0 0 12.04 2Zm5.85 14.22c-.25.7-1.45 1.34-2.03 1.43-.52.08-1.18.12-1.91-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5-4.36-5.15-4.56-.15-.2-1.23-1.64-1.23-3.13s.78-2.22 1.06-2.52c.28-.3.61-.38.81-.38h.58c.18.01.44-.07.69.53.25.6.85 2.08.93 2.23.08.15.13.33.03.53-.1.2-.15.33-.3.51-.15.18-.32.4-.46.54-.15.15-.31.31-.13.61.18.3.79 1.31 1.7 2.12 1.17 1.04 2.16 1.36 2.46 1.51.3.15.48.13.66-.08.18-.2.76-.89.96-1.19.2-.3.41-.25.69-.15.28.1 1.78.84 2.09.99.31.15.51.23.59.36.08.13.08.76-.17 1.46Z" />
            </svg>
          </a>
        </div>

        <div className="mt-10 flex justify-center gap-3">
          <a
            href="https://github.com/FelippeTN"
            target="_blank"
            rel="noreferrer"
            className="icon-btn"
            aria-label="GitHub"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.63.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.36 1.12 2.94.86.09-.67.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.7 0 0 .84-.28 2.75 1.05a9.36 9.36 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.4.2 2.44.1 2.7.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.38-.01 2.49-.01 2.83 0 .27.18.6.69.49A10.25 10.25 0 0 0 22 12.25C22 6.58 17.52 2 12 2Z" />
            </svg>
          </a>
          <a
            href="https://www.linkedin.com/in/felippe-toscano-nalim"
            target="_blank"
            rel="noreferrer"
            className="icon-btn"
            aria-label="LinkedIn"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V9h3.56v11.45Z" />
            </svg>
          </a>
        </div>
      </div>
    </section>
  )
}
