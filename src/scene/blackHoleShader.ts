import { fullscreenVertex, noise } from './glsl'

/**
 * Passe 1: buraco negro 100% procedural (sem imagem externa).
 *
 * Um modelo simplificado em espaço de tela, não um raytracer:
 *   - sombra circular e anel de fótons fino na borda;
 *   - disco de acreção fino visto ~12° acima do plano, levemente inclinado;
 *   - a metade de trás do disco aparece dobrada por cima da sombra (lente)
 *     e uma imagem secundária fininha por baixo;
 *   - efeito Doppler: o lado que vem em direção à câmera (esquerda) é mais
 *     claro e mais branco, o que se afasta é mais fraco e mais vermelho;
 *   - estrelas de fundo deformadas pela lente perto da sombra.
 *
 * Espaço de trabalho: "mundo", em que a altura da tela vale 1 com zoom 1.
 * O planeta (alvo do zoom) é uma esfera analítica, nítida em qualquer zoom.
 */
export const blackHoleFragment = /* glsl */ `
  precision highp float;

  uniform vec2 uRes;        // pixels do canvas
  uniform vec2 uFocus;      // centro do planeta (mundo)
  uniform float uPlanetR;   // raio do planeta (mundo)
  uniform vec2 uHole;       // centro da sombra (mundo)
  uniform float uHoleR;     // raio da sombra (mundo)
  uniform float uZoom;      // ~0.7 .. ~70
  uniform float uFar;       // 1 longe (zoom < 1) .. 0 a partir de zoom 1
  uniform float uDive;      // 0..1: mergulho na atmosfera
  uniform float uDim;       // escurecimento para legibilidade do conteúdo
  uniform float uTime;
  uniform vec2 uMouse;      // -1..1
  uniform sampler2D uNoise; // fbm pré-calculado (noiseTexture.ts)

  varying vec2 vUv;

  ${noise}

  // fbm por leitura de textura: bem mais barato que calcular por pixel
  float tfbm(vec2 p) { return texture2D(uNoise, p * 0.125).r * 0.875; }

  // De longe, em tela larga, a sombra fica este tanto à direita do centro
  const float FAR_SHIFT = 0.6;
  // ...e este tanto abaixo (em qualquer tela)
  const float FAR_DROP = 0.15;

  const float TILT = -0.12;  // giro do plano do disco na tela (rad)
  const float FLAT = 0.21;   // achatamento do disco (seno da elevação da câmera)
  const float R_IN = 1.55;   // borda interna do disco, em raios da sombra
  const float R_OUT = 6.2;   // borda externa
  const float FLOW_T = 3.0;  // ciclo do flow map do disco (s)

  // Perfil radial de brilho do disco: acende na borda interna, cai para fora
  float diskProfile(float r) {
    return smoothstep(R_IN - 0.05, R_IN + 0.35, r)
      * (1.0 - smoothstep(R_OUT * 0.55, R_OUT, r))
      * pow(R_IN / max(r, R_IN), 1.15);
  }

  // Textura do gás girando: rotação kepleriana (mais rápida por dentro).
  // Duas fases defasadas em cruzamento, para o cisalhamento nunca acumular.
  float gas1(float r, float phi, float t) {
    float a = phi + 1.6 * pow(r, -1.5) * t;
    vec2 pr = r * vec2(cos(a), sin(a));
    return tfbm(pr * 1.15 + vec2(r * 2.6, 0.0));
  }
  float gas(float r, float phi) {
    float p0 = fract(uTime / FLOW_T);
    float p1 = fract(uTime / FLOW_T + 0.5);
    float a = gas1(r, phi, (p0 - 0.5) * FLOW_T);
    float b = gas1(r, phi, (p1 - 0.5) * FLOW_T + 11.0);
    return mix(a, b, abs(1.0 - 2.0 * p0));
  }

  // Cor por temperatura: branco-dourado por dentro, cobre por fora
  vec3 diskColor(float r, float dop) {
    float t = clamp((r - R_IN) / (R_OUT - R_IN), 0.0, 1.0);
    vec3 c = mix(vec3(1.0, 0.9, 0.74), vec3(1.0, 0.56, 0.24), smoothstep(0.0, 0.35, t));
    c = mix(c, vec3(0.55, 0.22, 0.09), smoothstep(0.35, 1.0, t));
    // Lado que se aproxima puxa para o branco, o que se afasta para o vermelho
    c = mix(c, vec3(1.0, 0.95, 0.88), clamp(dop - 1.0, 0.0, 0.6));
    c *= mix(vec3(1.0), vec3(1.0, 0.7, 0.55), clamp(1.0 - dop, 0.0, 0.6));
    return c;
  }

  // Fator Doppler pelo lado da tela: esquerda vem em direção à câmera
  float doppler(float x, float r) {
    float d = 1.0 + 0.3 * clamp(-x / max(r, 1e-3), -1.0, 1.0);
    return d * d;
  }

  float star(vec2 g, float density) {
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = hash12(id);
    vec2 o = vec2(hash12(id + 7.1), hash12(id + 3.3)) - 0.5;
    float d = length(f - o * 0.7);
    return step(1.0 - density, h) * smoothstep(0.09, 0.0, d) * (0.35 + 0.65 * hash12(id + 1.7));
  }

  void main() {
    float aspect = uRes.x / uRes.y;
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);

    // Tela estreita (celular em pé): um pouco mais longe, para o disco caber
    // quase inteiro na largura
    float narrow = 1.0 - smoothstep(0.6, 0.95, aspect);
    float k = mix(1.0, 0.9, narrow);

    // Zoom com o planeta migrando para o centro da tela
    float z = uZoom;
    float w = 1.0 - pow(max(z, 1.0), -1.5);
    // Longe (uFar = 1): a câmera recua e enquadra o buraco negro inteiro, à
    // direita e abaixo do centro; em tela estreita, centralizado
    // Em tela estreita desce mais, para preencher a parte de baixo, livre do texto
    vec2 farCenter = uHole + vec2(-FAR_SHIFT * smoothstep(0.75, 1.3, aspect), FAR_DROP + 0.13 * narrow);
    vec2 cam = uFocus * w + farCenter * uFar + uMouse * vec2(0.012, 0.008) / z;
    float scale = z * k;
    vec2 q = cam + p / scale;

    // ---- Coordenadas do buraco negro, em raios da sombra ----
    vec2 d = (q - uHole) / uHoleR;
    float cs = cos(TILT), sn = sin(TILT);
    vec2 s = mat2(cs, sn, -sn, cs) * d;
    float rho = length(s);
    float outside = smoothstep(0.985, 1.015, rho);

    // ---- Fundo: estrelas com lente gravitacional ----
    // Fonte = imagem - θE²/θ (lente pontual); estrelas em escala de tela,
    // para não virarem bolhas no zoom
    vec2 rel = q - uHole;
    float thetaE = 2.2 * uHoleR;
    vec2 src = q - rel * min(thetaE * thetaE / max(dot(rel, rel), 1e-6), 3.0);
    vec2 sp = (src - cam) * scale + cam * 0.35;
    vec3 col = vec3(0.0);
    col += vec3(1.0, 0.93, 0.86) * star(sp * 70.0, 0.035);
    col += vec3(0.85, 0.88, 1.0) * star(sp * 140.0 + 31.0, 0.05) * 0.55;
    // Poeira quente bem fraca, para o céu não ser preto chapado
    col += vec3(0.07, 0.045, 0.035) * smoothstep(0.35, 0.85, tfbm(sp * 1.6 + 4.0));
    // Brilho difuso do disco espalhado em volta
    col += vec3(1.0, 0.55, 0.25) * 0.2 * exp(-max(rho - 1.0, 0.0) * 0.6);
    col *= outside;

    // ---- Metade de trás do disco, dobrada por cima da sombra ----
    if (rho > 0.98 && rho < 6.0) {
      float up = s.y / rho;
      float rl = R_IN + (rho - 1.04) * 4.6;
      float prof = diskProfile(rl);
      if (prof > 0.0) {
        float psi = atan(s.y, s.x);
        float top = smoothstep(-0.2, 0.3, up);
        float g = gas(rl, 3.14159 - psi);
        float dop = doppler(s.x, rho);
        col += diskColor(rl, dop) * prof * top * dop * (0.4 + 0.9 * g) * 1.1;
      }
      // Imagem secundária: arco fino por baixo da sombra
      float bot = exp(-pow((rho - 1.1) / 0.03, 2.0)) * smoothstep(0.1, -0.4, up);
      col += vec3(1.0, 0.7, 0.42) * bot * 0.35 * doppler(s.x, rho);
    }

    // ---- Anel de fótons ----
    float ring = exp(-pow((rho - 1.025) / 0.022, 2.0)) * 0.6;
    col += vec3(1.0, 0.86, 0.68) * ring * (0.5 + 0.5 * doppler(s.x, rho));

    // ---- Disco visto de frente (achatado) ----
    vec2 dd = vec2(s.x, s.y / FLAT);
    float r = length(dd);
    float prof = diskProfile(r);
    if (prof > 0.0) {
      // A metade de trás, vista direto, fica atrás da sombra
      float front = dd.y < 0.0 ? 1.0 : outside;
      float phi = atan(dd.y, dd.x);
      float g = gas(r, phi);
      float dop = doppler(dd.x, r);
      col += diskColor(r, dop) * prof * dop * (0.35 + 1.0 * g) * front * 1.5;
    }

    // Tonemap suave: o centro quente estoura sem virar branco chapado
    col = 1.0 - exp(-col * 1.35);

    // ---- Planeta: esfera procedural, o alvo do zoom ----
    {
      vec2 dp = (q - uFocus) / uPlanetR;
      float dl = length(dp);
      float aa = fwidth(dl) * 1.5;

      // Luz vem do buraco negro, à direita
      vec3 L = normalize(vec3(0.95, 0.12, -0.25));
      float outer = exp(-max(dl - 1.0, 0.0) * 7.0) * step(1.0, dl);
      float litSide = clamp(dot(dp / max(dl, 1e-4), L.xy) * 0.8 + 0.5, 0.0, 1.0);
      col += vec3(1.0, 0.78, 0.52) * outer * pow(litSide, 3.0) * 0.8;

      if (dl < 1.0 + aa) {
        float dz = sqrt(max(1.0 - dl * dl, 0.0));
        vec3 n = vec3(dp, dz);

        // Oceano raso: azul-acinzentado, com faixas de nuvem lentas
        vec2 sph = vec2(atan(n.x, n.z), n.y);
        float clouds = smoothstep(0.45, 0.8, tfbm(sph * vec2(3.2, 5.0) + vec2(uTime * 0.02, 0.0)));

        float diff = max(dot(n, L), 0.0);
        float fres = pow(1.0 - dz, 3.0);
        vec3 ocean = mix(vec3(0.05, 0.075, 0.09), vec3(0.42, 0.47, 0.5), clouds * 0.7);
        vec3 lit = ocean * (0.04 + 1.25 * diff);
        vec3 h = normalize(L + vec3(0.0, 0.0, 1.0));
        lit += vec3(1.0, 0.82, 0.6) * pow(max(dot(n, h), 0.0), 60.0) * 0.9 * (1.0 - clouds);
        lit += vec3(1.0, 0.8, 0.58) * fres * pow(diff, 0.6) * 1.2;
        lit += vec3(0.35, 0.18, 0.08) * 0.05 * (1.0 - diff);

        col = mix(col, lit, smoothstep(1.0 + aa, 1.0 - aa, dl));
      }
    }

    // ---- Mergulho: nuvens passando rápido e um clarão quente ----
    if (uDive > 0.0) {
      float rr = length(p);
      float ang = atan(p.y, p.x);
      float streak = tfbm(vec2(ang * 3.0, 1.0 / (rr + 0.15) * 2.0 - uTime * 2.4));
      vec3 cloud = mix(vec3(0.55, 0.58, 0.6), vec3(0.95, 0.88, 0.78), streak);
      col = mix(col, cloud * (0.7 + 0.5 * streak), smoothstep(0.0, 0.65, uDive));
      col += vec3(1.0, 0.75, 0.5) * 0.35 * sin(3.14159 * clamp(uDive, 0.0, 1.0));
    }

    // Vinheta + escurecimento para o conteúdo por cima
    float vig = 1.0 - 0.35 * dot(vUv - 0.5, vUv - 0.5) * 2.2;
    col *= vig * uDim;

    gl_FragColor = vec4(col, 1.0);
  }
`

export { fullscreenVertex }
