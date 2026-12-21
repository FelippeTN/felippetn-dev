import { fullscreenVertex, noise } from './glsl'

/**
 * Projeção compartilhada pela cena e pela poeira do disco.
 *
 * Plano de trabalho: "unidades de altura", x para a direita e y para cima.
 * Planeta (uFocus), sombra (uRing) e zoom são medidos nele, então a composição
 * não depende do tamanho da tela. O mundo 3D usa o raio de Schwarzschild como
 * unidade, com o buraco negro na origem e o disco no plano y = 0.
 */
export const projection = /* glsl */ `
  uniform vec2 uRes;      // pixels do alvo
  uniform vec2 uCenter;   // ponto do plano no centro da tela
  uniform float uScale;   // alturas de tela por unidade do plano
  uniform vec2 uRing;     // centro da sombra
  uniform float uRingR;   // raio aparente da sombra
  uniform vec2 uCam;      // azimute e elevação da câmera (rad)
  uniform float uBurn;    // 0 disco inteiro .. 1 consumido (passa de 1 para a poeira terminar)
  uniform float uTime;

  const float CAM_D = 18.0;
  // Parâmetro de impacto crítico: 3√3/2 raios de Schwarzschild
  const float B_CRIT = 2.598;
  const float DISK_IN = 2.7;
  const float DISK_OUT = 11.5;
  // Inclinação do disco na tela (~15°)
  const vec2 ROLL = vec2(0.966, 0.259);

  // Colunas: direita, cima, frente
  mat3 camBasis() {
    float ca = cos(uCam.x), sa = sin(uCam.x), ce = cos(uCam.y), se = sin(uCam.y);
    vec3 f = -vec3(sa * ce, se, ca * ce);
    vec3 r = vec3(ca, 0.0, -sa);
    return mat3(r, cross(r, f), f);
  }

  // Raio (em r) até onde o disco ainda existe
  float burnFront() { return mix(15.0, -0.5, uBurn); }
`

/**
 * Passe 1: buraco negro de Schwarzschild, planeta e mergulho.
 *
 * Cada pixel integra a trajetória de um fóton (aceleração -1.5 h² r / |r|⁵).
 * O anel de fótons e o disco dobrado por cima e por baixo da sombra saem da
 * própria integração, nada é desenhado à mão. Saída em HDR linear, sem
 * escurecimento: bloom e tonemap vêm depois, no motor.
 */
export const blackHoleFragment = /* glsl */ `
  precision highp float;

  uniform vec2 uFocus;      // centro do planeta
  uniform float uPlanetR;
  uniform float uDive;      // 0..1: mergulho na atmosfera

  varying vec2 vUv;

  ${projection}
  ${noise}

  // Value noise que fecha em y a cada 'per' células: sem emenda no ângulo
  float ringNoise(vec2 p, float per) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float y0 = mod(i.y, per), y1 = mod(i.y + 1.0, per);
    return mix(
      mix(hash12(vec2(i.x, y0)), hash12(vec2(i.x + 1.0, y0)), u.x),
      mix(hash12(vec2(i.x, y1)), hash12(vec2(i.x + 1.0, y1)), u.x),
      u.y
    );
  }

  float streaks(float r, float turn) {
    float v = 0.0, a = 0.5, per = 7.0, fr = 2.6;
    for (int i = 0; i < DISK_OCT; i++) {
      v += a * ringNoise(vec2(r * fr + float(i) * 31.7, turn * per), per);
      per *= 2.0;
      fr *= 2.1;
      a *= 0.55;
    }
    return v;
  }

  // Cor (rgb) e opacidade (a) do disco no ponto h do plano, visto na direção v
  vec4 disk(vec3 h, vec3 v) {
    float r = length(h);
    if (r < DISK_IN || r > DISK_OUT) return vec4(0.0);
    float turn = atan(h.z, h.x) / 6.2831853;

    // Rotação kepleriana. Girar cada raio na sua velocidade enrolaria o ruído
    // para sempre: duas fases defasadas em cruzamento limitam o cisalhamento.
    float w = 0.55 * pow(r, -1.5);
    float ph = fract(uTime / 7.0);
    float base = turn + uTime * 0.018;
    float n = mix(
      streaks(r, base + w * (ph - 0.5) * 7.0),
      streaks(r, base + w * (fract(ph + 0.5) - 0.5) * 7.0),
      abs(1.0 - 2.0 * ph)
    );

    // Corrosão de fora para dentro, com a borda em brasa
    float clump = ringNoise(vec2(r * 1.7, (turn + uTime * 0.02) * 24.0), 24.0) * 0.6 + n * 0.7;
    float edge = burnFront() - (r + (clump - 0.6) * 6.0);
    float keep = smoothstep(0.0, 0.5, edge);
    if (keep <= 0.0) return vec4(0.0);
    float ember = (1.0 - smoothstep(0.0, 1.6, edge)) * smoothstep(0.0, 0.05, uBurn);

    float x = (r - DISK_IN) / (DISK_OUT - DISK_IN);
    float body = smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.45, 1.0, x));
    float tex = smoothstep(0.26, 0.8, n + 0.12 * (1.0 - x));

    vec3 hot = vec3(1.0, 0.88, 0.74);
    vec3 mid = vec3(1.0, 0.59, 0.26);
    vec3 cold = vec3(0.62, 0.25, 0.08);
    vec3 c = mix(mix(hot, mid, smoothstep(0.0, 0.3, x)), cold, smoothstep(0.25, 0.9, x));

    // Doppler suavizado: o lado que vem na direção da câmera brilha mais
    vec3 orbit = normalize(vec3(h.z, 0.0, -h.x)) * sqrt(0.5 / (r - 1.0));
    float beam = pow(1.0 / (1.0 + dot(orbit, v)), 1.9);

    vec3 e = c * (0.06 + 2.6 * tex * tex) * pow(DISK_IN / r, 1.15) * 0.62 * beam;
    e += vec3(1.0, 0.42, 0.12) * ember * (0.4 + 2.4 * tex);
    float a = body * keep * mix(0.35, 0.96, tex);
    return vec4(e * body * keep, a);
  }

  // A lente distorce o céu, mas uma estrela é uma fonte pontual: a distância é
  // medida em pixels (jacobiano inverso), então ela nunca estica nem cresce.
  // Usa derivadas: chamar fora de laços e desvios.
  vec3 stars(vec3 d) {
    // Projeção em face de cubo: células quase uniformes, sem polos
    vec3 ad = abs(d);
    vec3 s = ad.x > ad.y && ad.x > ad.z ? vec3(d.yz / ad.x, sign(d.x)) :
             ad.y > ad.z ? vec3(d.xz / ad.y, 2.0 * sign(d.y)) : vec3(d.xy / ad.z, 3.0 * sign(d.z));
    vec2 jx = dFdx(s.xy), jy = dFdy(s.xy);
    float det = jx.x * jy.y - jx.y * jy.x;
    vec3 c = vec3(0.0);
    // Costura entre faces ou borda da sombra: derivada sem sentido
    if (abs(det) < 1e-12 || dot(jx, jx) + dot(jy, jy) > 0.001) return c;
    for (int i = 0; i < 2; i++) {
      float cells = i == 0 ? 46.0 : 110.0;
      vec2 g = s.xy * cells;
      vec2 id = floor(g) + s.z * 57.0 + float(i) * 211.0;
      float h = hash12(id);
      if (h < 0.72) continue;
      vec2 o = vec2(hash12(id + 7.1), hash12(id + 13.7)) * 0.8 + 0.1;
      vec2 e = (fract(g) - o) / cells;
      float dist = length(vec2(e.x * jy.y - e.y * jy.x, e.y * jx.x - e.x * jx.y) / det);
      float tw = 0.8 + 0.2 * sin(uTime * (0.6 + h) + h * 90.0);
      vec3 tint = mix(vec3(1.0, 0.78, 0.6), vec3(0.8, 0.88, 1.0), hash12(id + 3.3));
      c += tint * exp(-dist * dist * 0.9) * pow((h - 0.72) / 0.28, 4.0) * tw * (i == 0 ? 1.3 : 0.6);
    }
    return c;
  }

  // Devolve a luz do disco; 'sky' é a direção de saída e 'through' quanto do céu passa
  vec3 gargantua(vec2 q, out vec3 sky, out float through) {
    vec2 d = (q - uRing) / uRingR * B_CRIT;
    vec2 s = vec2(dot(d, ROLL), dot(d, vec2(-ROLL.y, ROLL.x)));
    mat3 cam = camBasis();
    vec3 pos = -cam[2] * CAM_D;
    vec3 vel = normalize(cam * vec3(s, CAM_D));
    float b = length(s);

    // Longe da sombra não há disco nem curvatura que se veja: só o desvio fraco
    if (b > 16.0 || (uBurn >= 1.0 && b > 4.5)) {
      vec3 toHole = cam * vec3(-s / b, 0.0);
      sky = normalize(vel + toHole * 2.0 / b);
      through = 1.0;
      return vec3(0.0);
    }

    vec3 hv = cross(pos, vel);
    float h2 = dot(hv, hv);
    vec3 col = vec3(0.0);
    through = 1.0;
    float haze = 0.0;
    float ring = 0.0;
    // Meio passo sorteado por pixel: troca faixas por grão fino
    float jit = 0.85 + 0.3 * hash12(gl_FragCoord.xy);

    for (int i = 0; i < STEPS; i++) {
      float r2 = dot(pos, pos);
      float r = sqrt(r2);
      if (r < 1.02) { through = 0.0; break; }
      if (r > CAM_D + 0.5) break;
      float dt = STEP_K * r * (i == 0 ? jit : 1.0);
      vel += -1.5 * h2 * pos / (r2 * r2 * r) * dt;
      vec3 next = pos + vel * dt;

      // Gás fino em volta do plano do disco, e o brilho da esfera de fótons
      float fade = smoothstep(DISK_OUT, 3.0, r) * smoothstep(2.0, 3.2, r);
      haze += through * dt * fade * exp(-abs(pos.y) * 4.5) / (1.0 + r) * smoothstep(-1.0, 1.0, burnFront() - r);
      ring += through * dt / (1.0 + 60.0 * (r - 1.5) * (r - 1.5));

      if (pos.y * next.y < 0.0) {
        vec3 hit = mix(pos, next, pos.y / (pos.y - next.y));
        vec4 k = disk(hit, normalize(vel));
        col += through * k.rgb;
        through *= 1.0 - k.a;
        if (through < 0.02) break;
      }
      pos = next;
    }

    sky = normalize(vel);
    col += vec3(1.0, 0.5, 0.2) * haze * 0.09;
    col += vec3(1.0, 0.83, 0.66) * ring * ring * 0.1;
    return col;
  }

  void main() {
    vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
    vec2 q = uCenter + p / uScale;

    vec2 dp = (q - uFocus) / uPlanetR;
    float d = length(dp);
    float aa = 1.5 / (uPlanetR * uScale * uRes.y);

    // Atrás do planeta não há o que integrar
    vec3 sky = vec3(0.0, 0.0, 1.0);
    float through = 0.0;
    vec3 col = d < 1.0 - aa ? vec3(0.0) : gargantua(q, sky, through);
    col += through * stars(sky);

    // ---- Planeta: alvo do zoom, na frente do buraco negro ----
    {
      // Luz vem da direita e de trás (o disco)
      vec3 L = normalize(vec3(0.95, 0.18, -0.25));
      // Halo de atmosfera fora do disco, mais forte do lado iluminado
      float outer = exp(-max(d - 1.0, 0.0) * 7.0) * step(1.0, d);
      float litSide = clamp(dot(dp / max(d, 1e-4), L.xy) * 0.8 + 0.5, 0.0, 1.0);
      vec3 halo = vec3(1.0, 0.78, 0.52) * outer * pow(litSide, 3.0) * 0.9;

      vec3 planet = col;
      if (d < 1.0 + aa) {
        float dz = sqrt(max(1.0 - d * d, 0.0));
        vec3 n = vec3(dp, dz);

        // Oceano raso: azul-acinzentado, com faixas de nuvem lentas
        vec2 sph = vec2(atan(n.x, n.z), n.y);
        float clouds = fbm3(sph * vec2(3.2, 5.0) + vec2(uTime * 0.02, 0.0));
        clouds = smoothstep(0.45, 0.8, clouds);

        float diff = max(dot(n, L), 0.0);
        float fres = pow(1.0 - dz, 3.0);
        vec3 ocean = mix(vec3(0.05, 0.075, 0.09), vec3(0.42, 0.47, 0.5), clouds * 0.7);
        vec3 lit = ocean * (0.04 + 1.25 * diff);
        // Reflexo especular do disco no oceano
        vec3 h = normalize(L + vec3(0.0, 0.0, 1.0));
        lit += vec3(1.0, 0.82, 0.6) * pow(max(dot(n, h), 0.0), 60.0) * 0.9 * (1.0 - clouds);
        // Atmosfera na borda iluminada
        lit += vec3(1.0, 0.8, 0.58) * fres * pow(diff, 0.6) * 1.2;
        // Lado noturno recebe um pouco do brilho alaranjado do disco
        lit += vec3(0.35, 0.18, 0.08) * 0.05 * (1.0 - diff);

        planet = mix(col, lit, smoothstep(1.0 + aa, 1.0 - aa, d));
      }
      planet += halo;
      col = planet;
    }

    // ---- Mergulho: nuvens passando rápido e um clarão quente ----
    if (uDive > 0.0) {
      vec2 c = p;
      float r = length(c);
      float ang = atan(c.y, c.x);
      float streak = fbm3(vec2(ang * 3.0, 1.0 / (r + 0.15) * 2.0 - uTime * 2.4));
      vec3 cloud = mix(vec3(0.55, 0.58, 0.6), vec3(0.95, 0.88, 0.78), streak);
      float k = smoothstep(0.0, 0.65, uDive);
      col = mix(col, cloud * (0.3 + 0.3 * streak), k);
      col += vec3(1.0, 0.75, 0.5) * 0.2 * sin(3.14159 * clamp(uDive, 0.0, 1.0));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`

/** Passe final: tonemap só nas altas luzes, escurecimento e dithering. */
export const compositeFragment = /* glsl */ `
  precision highp float;

  uniform sampler2D uTex;
  uniform float uDim;    // legibilidade do conteúdo
  uniform float uScrim;  // 0..1: base escura à esquerda, sob o texto do hero

  varying vec2 vUv;

  ${noise}

  void main() {
    vec3 col = max(texture2D(uTex, vUv).rgb, 0.0);
    // Ombro acima de 0.65 pelo canal mais forte: preserva o âmbar, que por
    // canal viraria amarelo. Só o que é quente demais clareia para o branco.
    float m = max(col.r, max(col.g, col.b));
    if (m > 0.65) {
      float top = 0.65 + 0.35 * (1.0 - exp(-(m - 0.65) / 0.8));
      col = mix(col * top / m, vec3(1.0, 0.95, 0.88) * top, 0.75 * smoothstep(0.9, 3.0, m));
    }

    col *= 1.0 - uScrim * 0.72 * (1.0 - smoothstep(0.0, 0.62, vUv.x));
    vec2 c = vUv - 0.5;
    col *= (1.0 - 0.77 * dot(c, c)) * uDim;
    // Sem isto os degradês quase pretos mostram faixas
    col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;

    gl_FragColor = vec4(col, 1.0);
  }
`

export { fullscreenVertex }
