/**
 * Gera os pôsteres do fundo (primeiro quadro da cena) e serve de teste dela:
 * sai com erro se um shader não compilar ou se o console acusar problema.
 *
 * Refaça sempre que a composição da cena mudar (src/scene/engine.ts), senão a
 * imagem pula quando o canvas entra por cima do pôster.
 *
 * Uso: npm run preview, e em outro terminal: node scripts/poster.mjs [url]
 * Usa o Firefox do sistema (FIREFOX=/caminho para outro).
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const url = process.argv[2] ?? 'http://localhost:4173/'

const POSTERS = [
  { name: 'buraco-negro-longe', width: 1600, height: 900 },
  { name: 'buraco-negro-longe-retrato', width: 780, height: 1688 },
]

const browser = await puppeteer.launch({
  browser: 'firefox',
  executablePath: process.env.FIREFOX ?? '/usr/bin/firefox',
  extraPrefsFirefox: { 'webgl.force-enabled': true },
})

try {
  for (const { name, width, height } of POSTERS) {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))

    await page.setViewport({ width, height })
    await page.goto(url, { waitUntil: 'load' })
    await page.waitForSelector('.space-bg.is-live', { timeout: 20000 })
    // Só o fundo; a base escura do texto é aplicada em CSS sobre o pôster
    await page.addStyleTag({
      content: '#root > :not(.space-bg), body::after { display: none !important } .space-bg__canvas { transition: none !important }',
    })
    const shot = await page.screenshot()
    if (errors.length) throw new Error(`${name}: ${errors.join('\n')}`)

    await sharp(shot).jpeg({ quality: 92 }).toFile(path.join(root, 'src/assets', `${name}.jpg`))
    console.log(`${name}: ok`)
    await page.close()
  }
} finally {
  await browser.close()
}
