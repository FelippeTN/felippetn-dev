import Navbar from './components/Navbar'
import Hero from './components/Hero'
import Marquee from './components/Marquee'
import About from './components/About'
import Skills from './components/Skills'
import Experience from './components/Experience'
import Education from './components/Education'
import Projects from './components/Projects'
import Tcc from './components/Tcc'
import Contact from './components/Contact'
import Footer from './components/Footer'
import ClipZone from './effects/ClipZone'

export default function App() {
  return (
    <>
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <Navbar />
      <main id="conteudo">
        <Hero />
        <Marquee />
        <About />
        <Skills />
        <Experience />
        <Education />
        {/* Bloco escuro: abre por clip-path circular ao entrar na tela */}
        <ClipZone>
          <Projects />
          <Tcc />
        </ClipZone>
        <Contact />
      </main>
      <Footer />
    </>
  )
}
