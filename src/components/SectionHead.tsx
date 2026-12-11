import { useReveal } from '../hooks/useReveal'

/* Cabeçalho editorial comum a todas as seções: índice, rótulo e título que
   sobe por trás de uma máscara (clip-path, ver .reveal-head no CSS). */
export default function SectionHead({
  index,
  label,
  title,
  intro,
  className = '',
}: {
  index: string
  label: string
  title: string
  intro?: string
  className?: string
}) {
  const head = useReveal<HTMLDivElement>()
  const lead = useReveal<HTMLParagraphElement>()

  return (
    <div className={`mb-[clamp(40px,7vh,88px)] ${className}`}>
      <div
        ref={head}
        className="reveal-head grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-6 gap-y-4 border-t border-line pt-5"
      >
        <span className="col-span-2 row-start-1 flex justify-between font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
          <span>({index})</span>
          <span>{label}</span>
        </span>
        <h2 className="display-type col-span-2 -ml-[0.04em] text-[clamp(26px,8vw,140px)] [hyphens:manual]">{title}</h2>
      </div>
      {intro && (
        <p
          ref={lead}
          className="reveal mt-6 max-w-[560px] text-[clamp(16px,1.6vw,19px)] leading-[1.55] text-muted"
        >
          {intro}
        </p>
      )}
    </div>
  )
}
