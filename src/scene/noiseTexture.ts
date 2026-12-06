import { DataTexture, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType } from 'three'

/**
 * fbm de 3 oitavas pré-calculado numa textura que repete nas bordas.
 *
 * No shader, uma leitura de textura troca 12 hashes + interpolações por
 * pixel. A textura cobre 8 unidades de ruído (o mesmo `fbm3` do glsl.ts:
 * oitavas 1, 2 e 4 com pesos 0.5, 0.25 e 0.125), então `tfbm(p)` lê em
 * `p / 8` e devolve a mesma faixa de valores (0..0.875).
 */
export function createNoiseTexture(size = 256): DataTexture {
  const octaves: [number, number][] = [
    [8, 0.5],
    [16, 0.25],
    [32, 0.125],
  ]

  // Grade de cada oitava, com hash inteiro determinístico
  const grids = octaves.map(([n], o) => {
    const g = new Float32Array(n * n)
    for (let i = 0; i < g.length; i++) {
      let h = Math.imul(i ^ (o * 0x9e3779b9), 0x85ebca6b)
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
      h ^= h >>> 16
      g[i] = (h >>> 0) / 4294967296
    }
    return g
  })

  const data = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0
      for (let o = 0; o < octaves.length; o++) {
        const [n, a] = octaves[o]
        const g = grids[o]
        const fx = (x / size) * n
        const fy = (y / size) * n
        const ix = Math.floor(fx)
        const iy = Math.floor(fy)
        let ux = fx - ix
        let uy = fy - iy
        ux = ux * ux * (3 - 2 * ux)
        uy = uy * uy * (3 - 2 * uy)
        const x1 = (ix + 1) % n
        const y1 = (iy + 1) % n
        const top = g[iy * n + ix] + (g[iy * n + x1] - g[iy * n + ix]) * ux
        const bot = g[y1 * n + ix] + (g[y1 * n + x1] - g[y1 * n + ix]) * ux
        v += a * (top + (bot - top) * uy)
      }
      data[y * size + x] = Math.round((v / 0.875) * 255)
    }
  }

  const texture = new DataTexture(data, size, size, RedFormat, UnsignedByteType)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}
