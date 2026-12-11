import { useMagnetic } from '../hooks/useMagnetic'
import { useLiquidReveal } from '../effects/useLiquidReveal'
import { useDisintegrate } from '../effects/useDisintegrate'
import { pt as content } from '../content/siteContent'

const { hero } = content

const HERO_SRCSET = {
  avif: '/img/hero-640.avif 640w, /img/hero-900.avif 900w, /img/hero-1080.avif 1080w',
  webp: '/img/hero-640.webp 640w, /img/hero-900.webp 900w, /img/hero-1080.webp 1080w',
  png: '/img/hero-640.png 640w, /img/hero-900.png 900w, /img/hero-1080.png 1080w',
}
const HERO_SIZES = '(max-width: 760px) 100vw, 58vw'

const ArrowIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <path d="M7 17 17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const socials = [
  { label: 'GitHub', href: 'https://github.com/FelippeTN' },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/felippe-toscano-nalim' },
  { label: 'YouTube', href: 'https://www.youtube.com/@felippetndev' },
]

/* Foto em P&B com fundo transparente. Na camada escura ela é invertida: o
   moletom preto vira um negativo claro por baixo da gota. */
function HeroPhoto({ inverted = false }: { inverted?: boolean }) {
  return (
    <picture>
      <source type="image/avif" srcSet={HERO_SRCSET.avif} sizes={HERO_SIZES} />
      <source type="image/webp" srcSet={HERO_SRCSET.webp} sizes={HERO_SIZES} />
      <img
        src="/img/hero-900.png"
        srcSet={HERO_SRCSET.png}
        sizes={HERO_SIZES}
        width={1080}
        height={720}
        alt={inverted ? '' : 'Felippe Toscano Nalim programando no notebook'}
        fetchPriority={inverted ? 'low' : 'high'}
        decoding="async"
        draggable={false}
        className={`pointer-events-none absolute bottom-0 right-[-4vw] h-auto w-[min(60vw,1080px)] max-w-none select-none max-[760px]:bottom-[clamp(130px,19svh,180px)] max-[760px]:right-[-12vw] max-[760px]:w-[112vw] max-[760px]:[mask-image:linear-gradient(to_bottom,black_72%,transparent)] ${
          inverted ? '[filter:invert(1)_contrast(1.05)]' : '[filter:contrast(1.04)]'
        }`}
      />
    </picture>
  )
}

/* Mesmo esqueleto nas duas camadas, para que a gota revele "o outro lado"
   exatamente no mesmo lugar. */
function Frame({
  dark,
  titleRef,
  lines,
  children,
}: {
  dark: boolean
  titleRef?: React.Ref<HTMLHeadingElement>
  lines: [string, string]
  children?: React.ReactNode
}) {
  const Title = dark ? 'p' : 'h1'
  return (
    <div className="wrap relative flex min-h-svh flex-col pb-[clamp(20px,4vh,48px)] pt-[clamp(104px,15vh,150px)]">
      <div className="flex items-start justify-between gap-6 font-mono text-[11px] uppercase tracking-[0.2em] text-muted max-[640px]:text-[10px]">
        <span>{dark ? '(Backend · IA · Arquitetura)' : '(Portfolio — 2026)'}</span>
        <span className="text-right max-[640px]:hidden">
          {dark ? 'Go · Python · TypeScript' : `${hero.locationBadge} — UTC-3`}
        </span>
      </div>

      <div className="relative z-10 mt-[clamp(28px,7vh,80px)] max-w-[440px] max-[760px]:max-w-[92%]">{children}</div>

      <Title
        ref={titleRef}
        aria-label={dark ? undefined : 'Felippe Toscano Nalim, Engenheiro de Software'}
        data-cursor="grow"
        className="display-type relative z-10 mt-auto text-[clamp(46px,8.6vw,176px)] text-[#f2f0eb] mix-blend-difference max-[640px]:text-[clamp(40px,12.6vw,72px)]"
      >
        <span className="block overflow-hidden pb-[0.04em]">
          <span data-line className="block animate-line-up [animation-delay:0.25s]">
            {lines[0]}
          </span>
        </span>
        <span className="block overflow-hidden pb-[0.04em]">
          <span data-line className="block animate-line-up [animation-delay:0.38s]">
            {lines[1]}
          </span>
        </span>
      </Title>
    </div>
  )
}

export default function Hero() {
  const cta = useMagnetic<HTMLAnchorElement>(0.35)
  const liquid = useLiquidReveal<HTMLElement, HTMLDivElement>()
  const dust = useDisintegrate<HTMLDivElement>()

  return (
    <section
      ref={liquid.host}
      className="relative isolate overflow-hidden bg-bg text-ink"
      id="top"
    >
      <div ref={dust.host} className="relative">
        {/* ---- Camada clara: o conteúdo real ---- */}
        <HeroPhoto />
        <Frame dark={false} titleRef={dust.source as React.Ref<HTMLHeadingElement>} lines={['Felippe', 'Toscano Nalim']}>
          <p className="flex animate-rise items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft [animation-delay:0.5s]">
            <span className="h-2 w-2 shrink-0 animate-pulse-dot rounded-full bg-[#2f855a]" aria-hidden="true" />
            {hero.available}
          </p>
          <p className="mt-6 animate-rise text-[clamp(22px,2.2vw,32px)] font-semibold leading-[1.12] tracking-[-0.015em] [animation-delay:0.6s]">
            Engenheiro de Software — backend de alta performance e IA em produção.
          </p>
          <p className="mt-5 animate-rise text-[15px] leading-[1.6] text-muted [animation-delay:0.7s] max-[640px]:hidden">
            {hero.description}
          </p>
          <div className="mt-8 flex animate-rise flex-wrap items-center gap-3 [animation-delay:0.85s]">
            <a
              ref={cta}
              href="#projetos"
              className="group inline-flex items-center gap-3 rounded-full bg-ink px-6 py-3.5 text-sm font-semibold text-bg transition-shadow duration-300 hover:shadow-ember-cta focus-visible:shadow-ember-cta"
            >
              Ver projetos
              <span className="transition-transform duration-300 ease-out-expo group-hover:-translate-y-0.5 group-hover:translate-x-0.5">
                {ArrowIcon}
              </span>
            </a>
            <a
              href="#contato"
              className="inline-flex items-center rounded-full border border-line-strong px-6 py-3.5 text-sm font-semibold transition-colors duration-300 hover:border-ink hover:bg-ink hover:text-bg focus-visible:border-ink focus-visible:bg-ink focus-visible:text-bg"
            >
              {hero.btnContact}
            </a>
          </div>
          <ul className="mt-6 flex animate-rise gap-5 font-mono text-[11px] uppercase tracking-[0.16em] [animation-delay:1s]">
            {socials.map((s) => (
              <li key={s.label}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noreferrer"
                  className="touch-target link-underline text-muted transition-colors duration-300 hover:text-ink focus-visible:text-ink"
                >
                  {s.label} ↗
                </a>
              </li>
            ))}
          </ul>
        </Frame>

        {/* ---- Camada escura: só aparece dentro da gota ---- */}
        <div
          ref={liquid.layer}
          aria-hidden="true"
          className="theme-dark pointer-events-none absolute inset-0 z-20 select-none [clip-path:circle(0px_at_50%_50%)]"
        >
          <HeroPhoto inverted />
          <Frame dark titleRef={dust.hideAlso as React.Ref<HTMLHeadingElement>} lines={['Backend', '& IA aplicada']}>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">o outro lado</p>
            <p className="mt-6 text-[clamp(22px,2.2vw,32px)] font-semibold leading-[1.12] tracking-[-0.015em]">
              Do desenho da arquitetura ao go-live: modelos experimentais viram sistemas confiáveis.
            </p>
            <p className="mt-5 font-mono text-[12px] leading-[2] text-muted max-[640px]:hidden">
              Go · Python · FastAPI · RAG · Agentes · MCP · PostgreSQL · Docker · Kubernetes · AWS
            </p>
          </Frame>
        </div>

        <canvas
          ref={dust.canvas}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-30 mix-blend-difference"
        />
      </div>

      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[clamp(20px,4vh,48px)] right-[clamp(20px,2.25vw,44px)] z-30 flex flex-col items-center gap-3 font-mono text-[10px] uppercase tracking-[0.3em] text-muted [writing-mode:vertical-rl] after:h-12 after:w-px after:animate-scroll-hint after:bg-muted after:content-[''] max-[980px]:hidden"
      >
        Role
      </span>
    </section>
  )
}
