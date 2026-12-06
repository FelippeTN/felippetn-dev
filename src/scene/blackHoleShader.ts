import { fullscreenVertex, noise } from './glsl'

/**
 * Passe 1: a foto do buraco negro como textura de tela cheia.
 *
 * Espaço de trabalho: "unidades de altura da imagem", com a origem no centro
 * da foto. x vai de -A/2 a A/2 (A = proporção da foto) e y de -0.5 a 0.5.
 * Tudo — foco do zoom, raio do planeta, centro do anel — é medido nesse
 * espaço, então não depende do tamanho da tela.
 *
 * O planeta pequeno da foto tem ~25px de raio no master de 1440px de altura.
 * Ampliado 60x ele viraria um borrão, então a partir de certo zoom ele é
 * trocado por uma esfera calculada analiticamente no mesmo lugar e tamanho.
 */
export const blackHoleFragment = /* glsl */ `
  precision highp float;

  uniform sampler2D uTex;
  uniform vec2 uRes;        // pixels do canvas
  uniform float uImgAspect; // largura/altura da foto
  uniform vec2 uFocus;      // centro do planeta (unidades de altura da imagem)
  uniform float uPlanetR;   // raio do planeta (idem)
  uniform vec2 uRing;       // centro da sombra do buraco negro
  uniform float uRingR;
  uniform float uZoom;      // ~0.7 .. ~70
  uniform float uFar;       // 1 longe (zoom < 1) .. 0 a partir de zoom 1
  uniform float uSphere;    // 0..1: foto -> esfera procedural
  uniform float uDive;      // 0..1: mergulho na atmosfera
  uniform float uDim;       // escurecimento para legibilidade do conteúdo
  uniform float uTime;
  uniform vec2 uMouse;      // -1..1

  varying vec2 vUv;

  ${noise}

  vec2 imgUv(vec2 q) {
    vec2 uv = q / vec2(uImgAspect, 1.0) + 0.5;
    // A textura vem de ImageBitmap sem flip: y da imagem cresce para baixo
    return vec2(uv.x, 1.0 - uv.y);
  }

  vec3 tex(vec2 q) {
    return texture2D(uTex, clamp(imgUv(q), 0.001, 0.999)).rgb;
  }

  const float FLOW_T = 2.5;
  // Faixa plana do disco na foto: um ponto sobre ela e a direção (sobe ~17°)
  const vec2 BAND_P = vec2(0.083, -0.111);
  const vec2 BAND_DIR = vec2(0.958, 0.287);
  // De longe, em tela larga, a sombra fica este tanto à direita do centro
  const float FAR_SHIFT = 0.45;

  // 1 dentro da foto, 0 fora, com borda suave
  float inside(vec2 q) {
    vec2 uv = imgUv(q);
    vec2 e = smoothstep(vec2(0.0), vec2(0.06, 0.1), uv) * smoothstep(vec2(0.0), vec2(0.06, 0.1), 1.0 - uv);
    return e.x * e.y;
  }

  // Onde buscar a cor em q (coordenadas da foto) depois de s segundos de giro.
  // Anel em volta da sombra: rotação anti-horária, mais rápida perto da borda.
  // Faixa plana: desliza em direção ao buraco, como a frente do disco passando.
  vec2 flow(vec2 q, float s) {
    vec2 dr = q - uRing;
    float rr = length(dr) / uRingR;
    float ringM = smoothstep(0.9, 1.05, rr) * (1.0 - smoothstep(2.0, 3.2, rr));
    float a = -0.18 * pow(max(rr, 1.0), -1.5) * s * ringM;
    float cs = cos(a), sn = sin(a);
    vec2 qRing = uRing + mat2(cs, sn, -sn, cs) * dr;

    vec2 rel = q - BAND_P;
    float off = rel.x * BAND_DIR.y - rel.y * BAND_DIR.x;
    float bandM = exp(-off * off / 0.0081);
    vec2 qBand = q - BAND_DIR * 0.028 * s;

    vec2 moved = mix(qRing, qBand, bandM);
    // O planetinha da foto fica parado: é o alvo do zoom
    float keep = smoothstep(uPlanetR * 2.0, uPlanetR * 5.0, length(q - uFocus));
    return mix(q, moved, keep);
  }

  // A foto corta o anel no topo e à direita. O que falta sai da própria foto:
  // - à direita do eixo perpendicular à faixa, a foto espelhada nesse eixo
  //   (a faixa e os arcos se reencaixam, como no Gargantua simétrico);
  // - acima do topo da foto, o arco do mesmo raio no ponto mais alto que ela
  //   ainda cobre, esticado ao longo do círculo: os arcos são concêntricos,
  //   então o halo fecha liso, sem emendas.
  vec3 sampleImg(vec2 q, float s) {
    vec3 c0 = tex(flow(q, s));
    float w0 = inside(q);
    if (w0 >= 0.999) return c0;

    vec2 d = q - uRing;
    float r = length(d);
    float side = dot(d, BAND_DIR);
    bool mir = side > 0.0;
    vec2 dl = mir ? d - 2.0 * side * BAND_DIR : d;
    // Altura máxima (relativa à sombra) com a foto inteira, fora da borda suave
    float topY = 0.39 - uRing.y;
    // O espelho estende a faixa até longe; o halo esticado some logo depois do anel
    float base = mir ? 1.0 - smoothstep(0.9, 1.3, r) : 1.0;
    float fade = mix(base, 1.0 - smoothstep(0.55, 0.75, r), smoothstep(topY - 0.12, topY, dl.y));
    if (dl.y > topY) {
      float ph = 3.14159265 - asin(min(topY / r, 1.0));
      dl = r * vec2(cos(ph), sin(ph));
    }
    vec2 qk = uRing + dl;
    // O espelho inverte o sentido do giro: o tempo corre ao contrário nele
    float sk = mir ? -s : s;
    vec3 c = tex(flow(qk, sk));
    // Sem cópia do planetinha no espelho: perto dela, troca pelo céu 0.25 rad
    // acima (horário) no mesmo raio, que tem o mesmo brilho do halo
    float n = 1.0 - smoothstep(uPlanetR * 4.0, uPlanetR * 7.0, length(qk - uFocus));
    if (n > 0.0) c = mix(c, tex(flow(uRing + mat2(0.9689, -0.2474, 0.2474, 0.9689) * dl, sk)), n);
    return c0 * w0 + c * inside(qk) * fade * (1.0 - w0);
  }

  void main() {
    float screenAspect = uRes.x / uRes.y;
    vec2 p = (vUv - 0.5) * vec2(screenAspect, 1.0);

    // "cover": a foto sempre preenche a tela
    float cover = max(screenAspect / uImgAspect, 1.0);

    // Zoom com o planeta migrando para o centro da tela:
    // posição na tela do planeta = cover * z * c * (1 - w) = cover * c / sqrt(z)
    float z = uZoom;
    float w = 1.0 - pow(max(z, 1.0), -1.5);
    // Longe (uFar = 1): a câmera recua, deita a faixa do disco na horizontal
    // e põe o buraco negro inteiro na tela, um pouco à direita do centro.
    float th = atan(BAND_DIR.y, BAND_DIR.x) * uFar;
    // Tela estreita (celular em pé): sem deslocamento, o buraco negro fica no centro
    vec2 farCenter = uRing - FAR_SHIFT * smoothstep(0.75, 1.3, screenAspect) * BAND_DIR;
    vec2 q = uFocus * w + farCenter * uFar + mat2(cos(th), sin(th), -sin(th), cos(th)) * p / (cover * z);

    // Parallax do mouse: some conforme o zoom aumenta
    q += uMouse * vec2(0.012, 0.008) / z;

    // Disco girando: flow map com duas fases defasadas em cruzamento, então o
    // deslocamento nunca passa de meio ciclo e a foto não se desmancha.
    float ph0 = fract(uTime / FLOW_T);
    float ph1 = fract(uTime / FLOW_T + 0.5);
    vec3 col = mix(
      sampleImg(q, (ph0 - 0.5) * FLOW_T),
      sampleImg(q, (ph1 - 0.5) * FLOW_T),
      abs(1.0 - 2.0 * ph0)
    );

    // De longe, o céu acima da faixa apaga com a distância da sombra: some a
    // borda reta do topo da foto (e do seu espelho)
    vec2 dSky = q - uRing;
    float hSky = dot(dSky, vec2(-BAND_DIR.y, BAND_DIR.x));
    col *= 1.0 - uFar * smoothstep(0.6, 0.95, length(dSky)) * smoothstep(0.05, 0.3, hSky);

    // Cintilação do disco: ruído escorrendo ao longo do disco, só onde já é claro
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec2 flowUv = vec2(q.x * 9.0 - uTime * 0.25, q.y * 26.0 + q.x * 4.0);
    float flicker = fbm3(flowUv) - 0.5;
    col *= 1.0 + 0.22 * flicker * smoothstep(0.25, 0.85, lum);
    col += vec3(1.0, 0.62, 0.32) * 0.05 * smoothstep(0.6, 1.0, lum) * (0.5 + 0.5 * sin(uTime * 0.6));

    // ---- Esfera procedural no lugar do pontinho da foto ----
    if (uSphere > 0.0) {
      vec2 dp = (q - uFocus) / uPlanetR;
      float d = length(dp);
      float aa = fwidth(d) * 1.5;

      // Luz vem da direita e de trás (o disco), igual ao recorte claro da foto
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
      col = mix(col, planet, uSphere);
    }

    // ---- Mergulho: nuvens passando rápido e um clarão quente ----
    if (uDive > 0.0) {
      vec2 c = p;
      float r = length(c);
      float ang = atan(c.y, c.x);
      float streak = fbm3(vec2(ang * 3.0, 1.0 / (r + 0.15) * 2.0 - uTime * 2.4));
      vec3 cloud = mix(vec3(0.55, 0.58, 0.6), vec3(0.95, 0.88, 0.78), streak);
      float k = smoothstep(0.0, 0.65, uDive);
      col = mix(col, cloud * (0.7 + 0.5 * streak), k);
      col += vec3(1.0, 0.75, 0.5) * 0.35 * sin(3.14159 * clamp(uDive, 0.0, 1.0));
    }

    // Vinheta + escurecimento para o conteúdo por cima
    float vig = 1.0 - 0.35 * dot(vUv - 0.5, vUv - 0.5) * 2.2;
    col *= vig * uDim;

    gl_FragColor = vec4(col, 1.0);
  }
`

export { fullscreenVertex }
