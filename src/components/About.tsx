import { useReveal } from '../hooks/useReveal'
import { pt as content } from '../content/siteContent'

const { about } = content

/* Variantes geradas por scripts/images.mjs (ver public/img/).
   O retrato usa Felippe.jpg; o hero usa a nova versão sem fundo. */
const PHOTO_SIZES = '(max-width: 640px) 92vw, 30vw'

/* Fotos de eventos e palestras. Todas geradas em 320/440/640. */
const PHOTOS = [
  {
    name: 'fastapi',
    alt: 'Felippe ao lado de Sebastián Ramírez (Tiangolo), criador do FastAPI',
    caption: 'Com Sebastián Ramírez, criador do FastAPI',
  },
  {
    name: 'evento-rf',
    alt: 'Felippe palestrando na Receita Federal sobre a assessoria de inteligência artificial em que atua',
    caption: 'Palestra sobre IA na Receita Federal',
  },
  {
    name: 'evento-pge',
    alt: 'Felippe apresentando internamente na PGE-RJ os produtos desenvolvidos pela assessoria de IA',
    caption: 'Apresentando os produtos de IA na PGE-RJ',
  },
] as const

const RETRATO_SRCSET = {
  avif: '/img/retrato-400.avif 400w, /img/retrato-600.avif 600w, /img/retrato-785.avif 785w',
  webp: '/img/retrato-400.webp 400w, /img/retrato-600.webp 600w, /img/retrato-785.webp 785w',
  png: '/img/retrato-400.png 400w, /img/retrato-600.png 600w, /img/retrato-785.png 785w',
}
const RETRATO_SIZES = '(max-width: 1024px) min(420px, 92vw), 38vw'

type Photo = (typeof PHOTOS)[number]

/* Miniatura clicável: abre o master em tamanho cheio numa nova aba. */
function PhotoCard({ photo }: { photo: Photo }) {
  const { name, alt, caption } = photo
  const srcSet = (ext: string) =>
    `/img/${name}-320.${ext} 320w, /img/${name}-440.${ext} 440w, /img/${name}-640.${ext} 640w`

  return (
    <a
      href={`/img/${name}-640.jpg`}
      target="_blank"
      rel="noreferrer"
      aria-label={`Abrir foto em tamanho real, em nova aba: ${alt}`}
      className="group block"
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
          className="aspect-[4/3] w-full object-cover transition-transform duration-500 ease-out-expo group-hover:scale-[1.04] group-focus-visible:scale-[1.04]"
        />
      </picture>
      </span>
      <span data-dust className="mt-3 block text-sm leading-snug text-muted transition-colors duration-300 group-hover:text-ink">{caption}</span>
    </a>
  )
}

export default function About() {
  const head = useReveal<HTMLDivElement>()
  const intro = useReveal<HTMLDivElement>()
  const photos = useReveal<HTMLDivElement>()

  return (
    <section className="relative overflow-x-clip pb-[clamp(72px,12vh,140px)] pt-[max(120px,20vh)]" id="sobre">
      <div className="wrap">
        <div className="grid gap-x-[clamp(32px,6vw,120px)] gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.62fr)] lg:items-center">
          <div>
            <div className="reveal-head mb-[clamp(32px,6vh,64px)]" ref={head}>
              <h2 data-dust className="display-type -ml-[0.03em] text-[clamp(30px,6vw,96px)]">{about.title}</h2>
            </div>
            <div className="reveal" ref={intro}>
              <p className="max-w-[34em] text-[clamp(19px,1.9vw,27px)] leading-[1.5] text-ink-soft">{about.description}</p>
              <p className="mt-8 max-w-[38em] text-base leading-[1.65] text-muted">{about.funFact}</p>
            </div>
          </div>

          {/* Sem moldura: com a cena no ar, a foto é desenhada nela e a borda
              direita vive virando pó (createDissolver em scene/particles.ts). */}
          <picture>
            <source type="image/avif" srcSet={RETRATO_SRCSET.avif} sizes={RETRATO_SIZES} />
            <source type="image/webp" srcSet={RETRATO_SRCSET.webp} sizes={RETRATO_SIZES} />
            <img
              data-dust="alive"
              src="/img/retrato-600.png"
              srcSet={RETRATO_SRCSET.png}
              sizes={RETRATO_SIZES}
              width={785}
              height={861}
              alt="Retrato de Felippe Toscano Nalim"
              loading="lazy"
              decoding="async"
              draggable={false}
              className="h-auto w-full max-lg:max-w-[420px]"
            />
          </picture>
        </div>

        <div className="reveal-stagger mt-[clamp(56px,9vh,104px)] grid gap-x-5 gap-y-8 sm:grid-cols-3" ref={photos}>
          {PHOTOS.map((photo) => (
            <PhotoCard key={photo.name} photo={photo} />
          ))}
        </div>
      </div>

      {/* Em tela larga cada linha contorna o anel do buraco negro conforme a
          página rola, e a do meio acende (updateOrbit em scene/engine.ts). Sem
          a cena, é uma lista comum alinhada à esquerda. */}
      <ul className="orbit wrap relative mt-[clamp(72px,16vh,180px)] list-none">
        {about.features.map((feature) => (
          <li data-orbit key={feature.title} className="orbit-row">
            <h3 data-dust className="display-type text-balance text-[clamp(24px,4vw,74px)] leading-[1.06]">
              {feature.title}
            </h3>
            <p className="mt-5 max-w-[30em] text-[clamp(15px,1.15vw,18px)] leading-[1.6] text-ink-soft">
              {feature.description}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
