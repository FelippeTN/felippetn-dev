import { useReveal } from '../hooks/useReveal'
import { useScrollProgress } from '../hooks/useScrollProgress'
import { tccMeta, tccNumeros } from '../content/tccContent'

/* Chamada compacta na home. O trabalho inteiro mora em /tcc/ — aqui fica só
   o suficiente para alguém decidir se quer entrar: o que é, o tamanho do
   experimento e uma frase do achado principal. */

export default function Tcc() {
  const section = useScrollProgress<HTMLElement>()
  const head = useReveal<HTMLDivElement>()
  const card = useReveal<HTMLAnchorElement>()

  return (
    <section className="relative overflow-hidden pb-[clamp(72px,12vh,140px)] pt-[max(120px,20vh)]" id="tcc" ref={section}>
      <div className="wrap">
        <div
          className="reveal-head mb-[clamp(32px,5vh,52px)]"
          ref={head}
        >
          <h2 data-dust className="display-type -ml-[0.03em] text-[clamp(26px,5vw,64px)]">
            {tccMeta.titulo}
          </h2>
        </div>

        <a
          ref={card}
          href="/tcc/"
          className="reveal group grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-x-[clamp(32px,7vw,140px)] gap-y-12 max-[900px]:grid-cols-1"
        >
          <div>
            <p className="max-w-[34em] text-[clamp(17px,1.6vw,23px)] leading-[1.5] text-ink">
              Experimento controlado sobre agentes LLM: como o tamanho do toolset exposto, a
              estratégia de recuperação e o mecanismo de invocação afetam acurácia, alucinação e
              custo, com um modelo principal e um segundo como verificação de robustez.
            </p>
            <p className="mt-5 text-[15px] leading-[1.6] text-ink-soft">{tccMeta.programa}</p>
            <span data-dust className="mt-9 inline-block border-b-2 border-accent pb-1.5 text-lg font-semibold text-ink transition-colors duration-300 group-hover:text-ember-hot">
              Ler os resultados
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-x-8 gap-y-10 self-start">
            {tccNumeros.map((item) => (
              <div className="flex flex-col-reverse justify-end" key={item.label}>
                <dt className="mt-2 text-[15px] leading-tight text-ink-soft">{item.label}</dt>
                <dd className="display-type text-[clamp(32px,4.2vw,68px)] tabular-nums">{item.valor}</dd>
              </div>
            ))}
          </dl>
        </a>
      </div>
    </section>
  )
}
