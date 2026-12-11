import { useReveal } from '../hooks/useReveal'
import { pt as content } from '../content/siteContent'
import SectionHead from './SectionHead'

const { about } = content

/* Variantes geradas por scripts/images.mjs (ver public/img/). */
const PHOTO_SIZES = '(max-width: 640px) 92vw, 30vw'

const PHOTOS = [
  {
    name: 'fastapi',
    alt: 'Felippe ao lado de Sebastián Ramírez (Tiangolo), criador do FastAPI',
    caption: 'eu & Tiangolo · FastAPI',
  },
  {
    name: 'evento-rf',
    alt: 'Felippe palestrando na Receita Federal sobre a assessoria de inteligência artificial em que atua',
    caption: 'Receita Federal · Assessoria de IA',
  },
  {
    name: 'evento-pge',
    alt: 'Felippe apresentando internamente na PGE-RJ os produtos desenvolvidos pela assessoria de IA',
    caption: 'PGE-RJ · Produtos da assessoria',
  },
] as const

const RETRATO_SRCSET = {
  avif: '/img/retrato-400.avif 400w, /img/retrato-600.avif 600w, /img/retrato-785.avif 785w',
  webp: '/img/retrato-400.webp 400w, /img/retrato-600.webp 600w, /img/retrato-785.webp 785w',
  png: '/img/retrato-400.png 400w, /img/retrato-600.png 600w, /img/retrato-785.png 785w',
}
const RETRATO_SIZES = '(max-width: 1024px) min(420px, 92vw), 30vw'

type Photo = (typeof PHOTOS)[number]

/* Miniatura clicável que entra por clip-path, com atraso escalonado. */
function PhotoCard({ photo, index }: { photo: Photo; index: number }) {
  const ref = useReveal<HTMLAnchorElement>()
  const { name, alt, caption } = photo
  const srcSet = (ext: string) =>
    `/img/${name}-320.${ext} 320w, /img/${name}-440.${ext} 440w, /img/${name}-640.${ext} 640w`

  return (
    <a
      ref={ref}
      href={`/img/${name}-640.jpg`}
      target="_blank"
      rel="noreferrer"
      aria-label={`Abrir foto em tamanho real, em nova aba: ${alt}`}
      className="reveal-clip group block"
      style={{ '--reveal-delay': `${index * 0.12}s` } as React.CSSProperties}
    >
      <span className="block overflow-hidden">
        <picture>
          <source type="image/avif" srcSet={srcSet('avif')} sizes={PHOTO_SIZES} />
          <source type="image/webp" srcSet={srcSet('webp')} sizes={PHOTO_SIZES} />
          <img
            src={`/img/${name}-440.jpg`}
            srcSet={srcSet('jpg')}
            sizes={PHOTO_SIZES}
            width={440}
            height={330}
            alt={alt}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="aspect-[4/3] w-full object-cover grayscale transition-[transform,filter] duration-700 ease-out-expo group-hover:scale-[1.04] group-hover:grayscale-0 group-focus-visible:grayscale-0"
          />
        </picture>
      </span>
      <span className="mt-2 block font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        {caption}
      </span>
    </a>
  )
}

export default function About() {
  const statement = useReveal<HTMLParagraphElement>()
  const portrait = useReveal<HTMLElement>()
  const fact = useReveal<HTMLDivElement>()
  const list = useReveal<HTMLOListElement>()

  return (
    <section className="relative py-[clamp(96px,16vh,180px)]" id="sobre">
      <div className="wrap">
        <SectionHead index="01" label="Sobre" title={about.title} />

        <div className="grid gap-[clamp(32px,5vw,96px)] lg:grid-cols-[minmax(260px,0.42fr)_minmax(0,1fr)]">
          <figure ref={portrait} className="reveal-clip relative self-start bg-surface max-lg:max-w-[420px]">
            <picture className="block">
              <source type="image/avif" srcSet={RETRATO_SRCSET.avif} sizes={RETRATO_SIZES} />
              <source type="image/webp" srcSet={RETRATO_SRCSET.webp} sizes={RETRATO_SIZES} />
              <img
                src="/img/retrato-600.png"
                srcSet={RETRATO_SRCSET.png}
                sizes={RETRATO_SIZES}
                width={785}
                height={861}
                alt="Retrato de Felippe Toscano Nalim"
                decoding="async"
                draggable={false}
                className="aspect-[4/5] w-full object-cover object-top grayscale [filter:grayscale(1)_contrast(1.08)]"
              />
            </picture>
            <figcaption className="flex justify-between border-t border-line bg-bg px-0 pt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              <span>Felippe Toscano Nalim</span>
              <span>RJ</span>
            </figcaption>
          </figure>

          <div>
            <p
              ref={statement}
              className="reveal text-[clamp(22px,2.7vw,40px)] font-medium leading-[1.22] tracking-[-0.02em] text-ink"
            >
              {about.description}
            </p>

            <div ref={fact} className="reveal mt-[clamp(40px,6vh,72px)] grid gap-6 border-t border-line pt-6 md:grid-cols-[180px_minmax(0,1fr)]">
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
                {about.funFactLabel}
              </span>
              <p className="max-w-[620px] text-[15px] leading-[1.65] text-ink-soft">{about.funFact}</p>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {PHOTOS.map((photo, i) => (
                <PhotoCard key={photo.name} photo={photo} index={i} />
              ))}
            </div>
          </div>
        </div>

        <ol
          ref={list}
          className="reveal-stagger mt-[clamp(72px,12vh,140px)] grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3"
        >
          {about.features.map((feature, i) => (
            <li
              key={feature.title}
              className="group relative bg-bg p-[clamp(24px,2.4vw,36px)] transition-colors duration-500 hover:bg-bg-soft"
            >
              <span className="font-mono text-[11px] tracking-[0.14em] text-muted">
                {String(i + 1).padStart(2, '0')}
              </span>
              <h3 className="mt-6 text-[17px] font-bold uppercase leading-tight tracking-[0.01em] [font-stretch:115%]">
                {feature.title}
              </h3>
              <p className="mt-3 max-w-[420px] text-[14.5px] leading-[1.65] text-muted">{feature.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
