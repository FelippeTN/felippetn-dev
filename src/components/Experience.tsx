import { useState } from 'react'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useReveal } from '../hooks/useReveal'
import { useFlythrough } from '../effects/useFlythrough'
import { pt as content } from '../content/siteContent'
import SectionHead from './SectionHead'

const { experience } = content
const COUNT = experience.items.length

type Item = (typeof experience.items)[number]

const shortCompany = (company: string) => company.split(' — ')[0].split(' · ')[0].split(' - ')[0]

function Card({ item, index }: { item: Item; index: number }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line pb-4 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
        <span>{String(index + 1).padStart(2, '0')} / {String(COUNT).padStart(2, '0')}</span>
        <span>{item.period}</span>
      </div>
      <h3 className="display-type mt-6 text-[clamp(26px,3.4vw,52px)]">{item.title}</h3>
      <p className="mt-3 text-[15px] font-semibold text-ink-soft">{item.company}</p>
      <p className="mt-5 text-[15px] leading-[1.65] text-muted">{item.description}</p>
      <ul className="mt-6 grid gap-2 border-t border-line pt-5 text-[14px] leading-[1.5] text-ink-soft">
        {item.achievements.map((a) => (
          <li key={a} className="grid grid-cols-[18px_1fr]">
            <span aria-hidden="true" className="text-faint">—</span>
            {a}
          </li>
        ))}
      </ul>
    </>
  )
}

function ExperienceList() {
  const list = useReveal<HTMLOListElement>()
  return (
    <section className="relative py-[clamp(96px,16vh,180px)]" id="experiencia">
      <div className="wrap">
        <SectionHead index="03" label="Trajetória" title={experience.title} intro={experience.description} />
        <ol ref={list} className="reveal-stagger grid gap-px border border-line bg-line lg:grid-cols-2">
          {experience.items.map((item, i) => (
            <li key={item.title + item.period} className="bg-bg p-[clamp(24px,3vw,44px)]">
              <Card item={item} index={i} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function ExperienceFlythrough() {
  const [active, setActive] = useState(0)
  const { track, world, meter } = useFlythrough(COUNT, setActive)

  return (
    <section className="relative pt-[clamp(96px,16vh,180px)]" id="experiencia">
      <div className="wrap">
        <SectionHead index="03" label="Trajetória" title={experience.title} intro={experience.description} className="!mb-0" />
      </div>

      <div ref={track} className="relative" style={{ height: `${COUNT * 90 + 60}svh` }}>
        <div className="sticky top-0 h-svh overflow-hidden [perspective:1000px]">
          {/* Piso em perspectiva: as linhas correm com a câmera e vendem a profundidade */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[-10%] left-[-50%] h-[70%] w-[200%] origin-bottom [transform:rotateX(78deg)] [mask-image:linear-gradient(to_top,black,transparent_85%)]"
            style={{
              backgroundImage:
                'linear-gradient(var(--color-line-strong) 1px, transparent 1px), linear-gradient(90deg, var(--color-line-strong) 1px, transparent 1px)',
              backgroundSize: '90px 90px',
              backgroundPosition: 'center calc(var(--fly, 0) * 900px)',
            }}
          />

          <div ref={world} className="absolute inset-0 [transform-style:preserve-3d]">
            {experience.items.map((item, i) => (
              <article
                key={item.title + item.period}
                className="absolute left-1/2 top-1/2 w-[min(720px,88vw)] border border-line-strong bg-bg p-[clamp(22px,3vw,44px)] shadow-[0_40px_80px_-40px_rgba(20,20,20,0.35)] will-change-transform"
              >
                <Card item={item} index={i} />
              </article>
            ))}
          </div>

          {/* HUD: empresa atual e progresso da viagem */}
          <div className="wrap pointer-events-none absolute inset-x-0 bottom-[clamp(16px,4vh,40px)] flex items-end justify-between gap-6 font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
            <span aria-hidden="true">
              {shortCompany(experience.items[active].company)} · {experience.items[active].period.split(' · ')[0]}
            </span>
            <span className="relative block h-px w-[min(240px,30vw)] bg-line-strong">
              <span ref={meter} className="absolute inset-0 origin-left scale-x-0 bg-ink" />
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function Experience() {
  const reduced = useReducedMotion()
  return reduced ? <ExperienceList /> : <ExperienceFlythrough />
}
