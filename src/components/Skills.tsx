import { useState } from 'react'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useCylinder } from '../effects/useCylinder'
import { pt as content } from '../content/siteContent'
import SectionHead from './SectionHead'

const { skills } = content
const COUNT = skills.categories.length

type Category = (typeof skills.categories)[number]

function FaceBody({ category, index }: { category: Category; index: number }) {
  return (
    <>
      <div className="flex items-start justify-between font-mono text-[11px] uppercase tracking-[0.18em] opacity-70">
        <span>{String(index + 1).padStart(2, '0')} / {String(COUNT).padStart(2, '0')}</span>
        <span>{category.skills.length} itens</span>
      </div>
      <h3 className="display-type mt-[clamp(20px,4vh,40px)] text-[clamp(24px,2.6vw,40px)] leading-[0.95]">
        {category.title}
      </h3>
      <ul className="mt-auto flex flex-wrap gap-1.5 pt-6">
        {category.skills.map((skill) => (
          <li className="tag" key={skill}>
            {skill}
          </li>
        ))}
      </ul>
    </>
  )
}

/* Fallback (prefers-reduced-motion): grade aberta, sem cilindro */
function SkillsGrid() {
  return (
    <section className="relative py-[clamp(96px,16vh,180px)]" id="skills">
      <div className="wrap">
        <SectionHead index="02" label="Stack" title={skills.title} intro={skills.description} />
        <div className="grid gap-px border border-line bg-line md:grid-cols-2 lg:grid-cols-3">
          {skills.categories.map((category, i) => (
            <div className="flex min-h-[340px] flex-col bg-bg p-8" key={category.title}>
              <FaceBody category={category} index={i} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function SkillsCylinder() {
  const [active, setActive] = useState(0)
  const { track, stage, ring } = useCylinder(COUNT, setActive)

  return (
    <section className="relative pt-[clamp(96px,16vh,180px)]" id="skills">
      <div className="wrap">
        <SectionHead index="02" label="Stack" title={skills.title} intro={skills.description} className="!mb-0" />
      </div>

      {/* A altura da trilha define quanto scroll gira o cilindro inteiro */}
      <div ref={track} className="relative" style={{ height: `${COUNT * 70 + 40}svh` }}>
        <div className="sticky top-0 flex h-svh items-center overflow-hidden">
          <div className="wrap grid items-center gap-8 lg:grid-cols-[minmax(220px,0.32fr)_minmax(0,1fr)]">
            <ol className="flex flex-col gap-1 max-lg:hidden" aria-label="Categorias">
              {skills.categories.map((category, i) => (
                <li
                  key={category.title}
                  className={`flex items-baseline gap-4 py-1.5 font-mono text-[12px] uppercase tracking-[0.14em] transition-colors duration-500 ${
                    i === active ? 'text-ink' : 'text-faint'
                  }`}
                >
                  <span
                    className={`h-px bg-ink transition-[width] duration-500 ease-out-expo ${i === active ? 'w-10' : 'w-3'}`}
                  />
                  {category.title}
                </li>
              ))}
              <li className="mt-8 font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
                Role ou arraste ←→
              </li>
            </ol>

            <div
              ref={stage}
              className="relative h-[min(560px,70svh)] cursor-grab touch-pan-y select-none [perspective:1600px] [&.is-dragging]:cursor-grabbing max-[640px]:[perspective:900px]"
            >
              <div ref={ring} className="absolute inset-0 [transform-style:preserve-3d]">
                {skills.categories.map((category, i) => (
                  <article
                    key={category.title}
                    aria-roledescription="slide"
                    aria-label={`${i + 1} de ${COUNT}: ${category.title}`}
                    className="absolute left-1/2 top-1/2 flex h-[min(480px,62svh)] w-[clamp(270px,34vw,470px)] flex-col border border-line-strong bg-bg p-[clamp(20px,2.2vw,32px)] text-ink transition-[background-color,color,border-color] duration-500 [backface-visibility:hidden] cyl-face data-[active]:border-transparent"
                  >
                    <FaceBody category={category} index={i} />
                  </article>
                ))}
              </div>
            </div>
          </div>

          <span
            aria-hidden="true"
            className="absolute bottom-[clamp(16px,4vh,40px)] left-1/2 -translate-x-1/2 font-mono text-[11px] uppercase tracking-[0.2em] text-muted lg:hidden"
          >
            {String(active + 1).padStart(2, '0')} / {String(COUNT).padStart(2, '0')} · arraste
          </span>
        </div>
      </div>
    </section>
  )
}

export default function Skills() {
  const reduced = useReducedMotion()
  return reduced ? <SkillsGrid /> : <SkillsCylinder />
}
