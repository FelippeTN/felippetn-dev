import { useReveal } from '../hooks/useReveal'
import { pt as content } from '../content/siteContent'
import SectionHead from './SectionHead'

const { education } = content

type Certification = {
  title: string
  institution: string
  year: string
  issued: string
  credentialId?: string
  skills?: string[]
}

const certifications = education.certifications as ReadonlyArray<Certification>

type Degree = (typeof education.items)[number]

/* Linha editorial: período | curso e instituição | descrição. Cada linha entra
   com um wipe horizontal (clip-path), uma depois da outra. */
function DegreeRow({ item, index }: { item: Degree; index: number }) {
  const row = useReveal<HTMLLIElement>()
  return (
    <li
      ref={row}
      className="reveal-clip reveal-clip-x group grid gap-x-10 gap-y-3 border-b border-line py-[clamp(24px,4vh,40px)] md:grid-cols-[160px_minmax(0,1fr)] lg:grid-cols-[200px_minmax(0,1.1fr)_minmax(0,1fr)]"
      style={{ '--reveal-delay': `${index * 0.08}s` } as React.CSSProperties}
    >
      <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{item.period}</span>
      <div>
        <h3 className="text-[clamp(18px,1.9vw,26px)] font-bold leading-[1.18] tracking-[-0.01em]">{item.degree}</h3>
        <p className="mt-2 font-mono text-[12px] uppercase tracking-[0.12em] text-ink-soft">{item.institution}</p>
      </div>
      <div className="md:col-start-2 lg:col-start-auto">
        <p className="text-[14.5px] leading-[1.65] text-muted">{item.description}</p>
        <p className="mt-3 font-mono text-[11.5px] leading-[1.9] text-muted-deep">
          {item.highlights.join(' · ')}
        </p>
      </div>
    </li>
  )
}

export default function Education() {
  const certs = useReveal<HTMLDivElement>()
  const certsLabel = useReveal<HTMLHeadingElement>()

  return (
    <section className="relative py-[clamp(96px,16vh,180px)]" id="formacao">
      <div className="wrap">
        <SectionHead index="04" label="Formação" title={education.title} intro={education.description} />

        <ol className="border-t border-line">
          {education.items.map((item, i) => (
            <DegreeRow item={item} index={i} key={item.degree} />
          ))}
        </ol>

        <h3
          className="reveal mb-6 mt-[clamp(56px,10vh,120px)] font-mono text-[11px] uppercase tracking-[0.2em] text-muted"
          ref={certsLabel}
        >
          ({education.certifications.length}) {education.certificationsLabel}
        </h3>

        <div
          className="reveal-stagger grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4"
          ref={certs}
        >
          {certifications.map((cert) => (
            <article
              className="flex min-h-[180px] flex-col bg-bg p-6 transition-colors duration-500 hover:bg-bg-soft"
              key={cert.title}
            >
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">{cert.year}</span>
              <h4 className="mt-3 text-[15px] font-bold leading-[1.3] text-ink">{cert.title}</h4>
              <p className="mt-1 text-sm text-muted">{cert.institution}</p>
              {cert.credentialId && (
                <p className="mt-auto pt-4 font-mono text-[10px] uppercase tracking-[0.08em] text-faint">
                  {education.credentialIdLabel}: {cert.credentialId}
                </p>
              )}
            </article>
          ))}
          {/* Completa a última linha da grade de 4 */}
          <div className="hidden bg-bg lg:block" aria-hidden="true" />
        </div>
      </div>
    </section>
  )
}
