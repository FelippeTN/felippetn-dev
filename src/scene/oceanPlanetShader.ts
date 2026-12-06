import { fullscreenVertex, noise } from './glsl'

/**
 * Passe 2: a chegada. Um mundo oceânico raso, original e 100% procedural.
 *
 * - Mar: soma de ondas direcionais de seno exponencial (cristas pontudas,
 *   cavados largos), cada uma na velocidade da dispersão de águas profundas
 *   (ω = √(g·k)), com o domínio arrastado pela onda anterior para as cristas
 *   se agruparem como no mar de verdade. Poucas oitavas na geometria,
 *   muitas na normal, que sai analítica (sem diferenças finitas).
 * - Céu: névoa quente + buraco negro estilizado sobre o horizonte.
 *
 * Custo: interseção com o plano + 4 passos de Newton (5 oitavas cada) e o
 * detalhe fino (até 32 oitavas) só na normal, menos com a distância. Roda num
 * render target cuja escala cai sozinha se os frames ficarem lentos.
 */
export const oceanFragment = /* glsl */ `
  precision highp float;

  uniform vec2 uRes;
  uniform float uTime;
  uniform vec2 uMouse;
  uniform float uAlpha;

  varying vec2 vUv;

  ${noise}

  const vec3 SKY_TOP = vec3(0.16, 0.15, 0.15);
  const vec3 SKY_HZN = vec3(0.62, 0.58, 0.54);
  const vec3 WATER = vec3(0.06, 0.09, 0.1);
  const vec3 BH_DIR = vec3(0.34, 0.16, 0.925);

  // Gravidade de Miller: ~130% da Terra
  const float G = 12.7;
  const float SEA_AMP = 0.9;
  const vec3 SSS_COL = vec3(0.1, 0.26, 0.22);
  const vec3 SUN_COL = vec3(1.0, 0.82, 0.58);

  // x: altura normalizada (0..1), yz: gradiente. 'count' oitavas.
  vec3 waves(vec2 p, int count) {
    float freq = 0.16;
    float amp = 1.0;
    float seed = 0.0;
    float wsum = 0.0;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 32; i++) {
      if (i >= count) break;
      vec2 d = vec2(sin(seed), cos(seed));
      float x = dot(d, p) * freq - sqrt(G * freq) * uTime;
      float w = exp(sin(x) - 1.0);
      float dw = w * cos(x);
      acc.x += w * amp;
      acc.yz += d * (dw * freq * amp);
      // Arrasto: as ondas menores escorregam para as cristas das maiores
      p -= d * (dw * amp * 0.22 / freq * 0.16);
      wsum += amp;
      freq *= 1.19;
      amp *= 0.82;
      seed += 1232.4;
    }
    return acc / wsum;
  }

  float height(vec2 xz) {
    return SEA_AMP * waves(xz, 5).x;
  }

  // ---- Buraco negro ----
  // Traçado de raios de verdade, em unidades do raio de Schwarzschild (rs = 1).
  // A partir da câmera, cada raio curva com a aceleração -1.5·h²·r̂/r⁴, que
  // reproduz a geodésica nula de Schwarzschild. Onde ele cruza o plano do
  // disco de acreção, soma a luz do gás. Assim o arco por cima da sombra,
  // a imagem secundária por baixo e o anel de fótons saem da física, sem
  // nenhuma forma desenhada à mão.
  const float BH_D = 34.6;      // câmera: sombra com ~0.075 de raio na tela
  const float BH_RB = 15.0;     // fora daqui o raio é praticamente reto
  // Borda interna: girando rápido (Kerr), a órbita estável chega bem perto
  // do horizonte e o disco encosta na sombra
  const float DISK_IN = 1.9;
  const float DISK_OUT = 13.0;
  // Normal do disco: inclinado ~4.6° para a câmera e girado um pouco na tela
  const vec3 DISK_N = vec3(-0.0893, 0.9928, -0.08);
  const vec3 DISK_E1 = vec3(0.9960, 0.0895, 0.0);
  const vec3 DISK_HOT = vec3(1.0, 0.93, 0.82);
  const vec3 DISK_WARM = vec3(1.0, 0.5, 0.2);

  // P: ponto no disco; k: direção em que o fóton sai rumo à câmera
  vec4 diskLight(vec3 P, vec3 k) {
    float rho = length(P);
    float edge = smoothstep(DISK_IN, DISK_IN * 1.2, rho) * (1.0 - smoothstep(DISK_OUT * 0.45, DISK_OUT, rho));
    if (edge <= 0.0) return vec4(0.0);

    // Órbita kepleriana (M = 0.5): Doppler relativístico + redshift gravitacional
    vec3 v = normalize(cross(P, DISK_N)) * sqrt(0.5 / rho);
    float b2 = dot(v, v);
    float dop = sqrt(1.0 - b2) / (1.0 - dot(v, k));
    float g = dop * sqrt(1.0 - 1.0 / rho);

    // Gás: filamentos finos que giram mais rápido por dentro, sem anéis regulares
    vec3 e2 = cross(DISK_N, DISK_E1);
    vec2 q = vec2(dot(P, DISK_E1), dot(P, e2)) / rho;
    float kk = DISK_IN / rho;
    float ang = uTime * 0.9 * kk * sqrt(kk);
    vec2 d = vec2(q.x * cos(ang) - q.y * sin(ang), q.x * sin(ang) + q.y * cos(ang));
    float lr = log(rho);
    float fil = fbm3(vec2(lr * 18.0 + d.y * 0.8, d.x * 3.0 + d.y * 1.3 + 7.0));
    float clump = fbm3(vec2(lr * 6.0 + d.y * 2.0, d.x * 2.0 - 3.0));
    float gas = 0.7 + 0.45 * fil * (0.5 + clump);

    float temp = pow(kk, 0.6) * g * 1.1;
    vec3 tint = mix(DISK_WARM, DISK_HOT, clamp(temp * 1.05 - 0.05, 0.0, 1.0));
    // Doppler suavizado (g^1.8 em vez de g^3), como no filme: o lado que se
    // afasta continua visível
    // Perto do horizonte a luz perde energia saindo do poço gravitacional
    float well = 1.0 - 1.0 / rho;
    float I = edge * pow(kk, 1.15) * (0.55 + 2.2 * kk * kk * kk) * gas * pow(g, 1.8) * well;
    // Opacidade acompanha a densidade: a borda rarefeita não vira silhueta escura
    return vec4(tint * I * 3.4, min(I * 2.5, 0.92));
  }

  // Bloom analítico: o brilho que a lente da câmera espalha em volta do disco
  vec3 bhGlow(vec2 s) {
    float r = length(s);
    vec2 sd = vec2(s.x * 0.996 + s.y * 0.0893, s.y * 0.996 - s.x * 0.0893);
    float band = exp(-abs(sd.y) * 55.0) * exp(-abs(sd.x) * 4.0);
    return DISK_WARM * (0.14 * exp(-max(r - 0.075, 0.0) * 14.0) + 0.05 * exp(-r * 3.0) + 0.1 * band);
  }

  // rgb: luz somada ao céu; a: quanto do céu atrás fica escondido (sombra)
  vec4 blackHole(vec3 rd) {
    vec3 bh = normalize(BH_DIR);
    float fwd = dot(rd, bh);
    if (fwd <= 0.0) return vec4(0.0);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), bh));
    vec3 up = cross(bh, right);
    vec3 dir = vec3(dot(rd, right), dot(rd, up), fwd);
    vec3 glow = bhGlow(dir.xy / fwd);

    // Esfera de influência: raios que não passam por ela seguem retos
    vec3 pos = vec3(0.0, 0.0, -BH_D);
    float pb = dot(pos, dir);
    float disc = pb * pb - (dot(pos, pos) - BH_RB * BH_RB);
    if (disc < 0.0) return vec4(glow, 0.0);
    pos += dir * (-pb - sqrt(disc));

    vec3 vel = dir;
    vec3 hv = cross(pos, vel);
    float h2 = dot(hv, hv);
    vec3 light = vec3(0.0);
    float trans = 1.0;
    float captured = 0.0;
    for (int i = 0; i < 120; i++) {
      float r = length(pos);
      float dt = clamp(0.07 * r, 0.015, 1.0);
      vec3 prev = pos;
      vel += -1.5 * h2 * pos / (r * r * r * r * r) * dt;
      pos += vel * dt;
      float s0 = dot(prev, DISK_N);
      float s1 = dot(pos, DISK_N);
      if (s0 * s1 < 0.0) {
        vec4 dl = diskLight(mix(prev, pos, s0 / (s0 - s1)), -normalize(vel));
        light += trans * dl.rgb;
        trans *= 1.0 - dl.a;
      }
      float rn = length(pos);
      if (rn < 1.0) { captured = 1.0; break; }
      if (rn > BH_RB && dot(pos, vel) > 0.0) break;
      if (trans < 0.03) break;
    }
    // a: o que esconde o céu atrás (gás opaco ou horizonte de eventos)
    float hide = 1.0 - trans * (1.0 - captured);
    return vec4(light + glow * (1.0 - hide), hide);
  }

  vec3 skyBase(vec3 rd) {
    float y = max(rd.y, 0.0);
    return mix(SKY_HZN, SKY_TOP, pow(y, 0.55));
  }

  // Para os reflexos: só o brilho, sem traçar raios (a água borra de todo jeito)
  vec3 skyRefl(vec3 rd) {
    vec3 bh = normalize(BH_DIR);
    float fwd = dot(rd, bh);
    vec3 col = skyBase(rd);
    if (fwd <= 0.0) return col;
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), bh));
    vec3 up = cross(bh, right);
    return col + bhGlow(vec2(dot(rd, right), dot(rd, up)) / fwd) * 2.5;
  }

  void main() {
    float aspect = uRes.x / uRes.y;
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);

    // Câmera rente à água, balançando devagar
    float bob = 0.18 * sin(uTime * 0.55);
    vec3 ro = vec3(uMouse.x * 0.6, 1.6 + bob, 0.0);
    vec3 rd = normalize(vec3(p.x + uMouse.x * 0.05, p.y - 0.06 + uMouse.y * 0.03 + bob * 0.02, 1.35));

    // ---- Interseção ----
    // O mar é quase um plano (ondas de ~0.8): plano + passos de Newton.
    // Rente ao horizonte a névoa já cobre tudo, e o Newton divergiria.
    float t = rd.y < 0.0 ? ro.y / -rd.y : 1e5;
    bool hit = t < 1200.0;
    if (hit && t < 400.0) {
      for (int i = 0; i < 4; i++) {
        vec3 pos = ro + rd * t;
        t += (pos.y - height(pos.xz)) / -rd.y * 0.8;
      }
    }

    vec3 col;
    float fogT = t;
    if (hit) {
      vec3 pos = ro + rd * t;
      vec3 L = normalize(BH_DIR);
      // Pegada do pixel: cresce com a distância e com o ângulo rasante.
      // Controla oitavas, achatamento da normal e rugosidade (anti-serrilhado).
      float far = clamp(t / 450.0 + 0.012 / max(-rd.y, 0.012), 0.0, 1.0);

      // Normal analítica: menos oitavas longe, para não serrilhar.
      // Ganho só na normal: inclinações de mar real com amplitude baixa.
      int oct = int(mix(32.0, 9.0, sqrt(far)));
      vec3 wv = waves(pos.xz, oct);
      vec2 gw = SEA_AMP * 2.2 * wv.yz;
      vec3 n = normalize(vec3(-gw.x, 1.0, -gw.y));
      // Longe, a média das microfacetas tende ao plano
      n = normalize(mix(n, vec3(0.0, 1.0, 0.0), far * 0.5));

      float ndv = max(dot(n, -rd), 0.0);
      float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
      vec3 rr = reflect(rd, n);
      rr.y = abs(rr.y);
      // Reflexo um pouco lavado: a água rasa e agitada não espelha a sombra
      // do buraco negro com contraste total.
      vec3 refl = mix(skyRefl(rr), SKY_HZN * 0.9, 0.25);

      // Corpo da água: mais claro e esverdeado nas cristas finas
      float crest = wv.x;
      float diff = 0.5 + 0.5 * dot(n, L);
      vec3 body = WATER * (0.6 + 0.6 * diff);
      // Luz do céu nas facetas voltadas para cima
      body += SKY_HZN * 0.1 * pow(max(n.y, 0.0), 2.0);
      float back = pow(max(dot(rd, L), 0.0), 4.0);
      float thin = 0.35 * smoothstep(0.35, 0.9, crest) * (1.0 - far);
      body += SSS_COL * thin * (0.35 + 1.2 * back) * (0.4 + 0.6 * ndv);

      col = mix(body, refl, fres);

      // Brilho do disco na água: especular normalizado; a rugosidade cresce
      // com a distância para o rastro de luz alargar em vez de piscar
      vec3 hv = normalize(L - rd);
      float rough = mix(0.06, 0.22, far);
      float shin = 2.0 / (rough * rough);
      float spec = pow(max(dot(n, hv), 0.0), shin) * (shin + 8.0) / 25.0;
      col += SUN_COL * min(spec * fres, 3.0) * 0.55;

      // Espuma: carneirinhos nas cristas
      float foamN = fbm3(pos.xz * vec2(1.1, 2.6) + vec2(0.0, uTime * 0.9));
      float foam = smoothstep(0.82, 0.98, crest) * smoothstep(0.45, 0.8, foamN) * 0.6 * (1.0 - far);
      col = mix(col, vec3(0.86, 0.86, 0.84) * (0.75 + 0.25 * diff), clamp(foam, 0.0, 1.0));
    } else {
      col = skyBase(rd);
      fogT = 1200.0;
    }

    // Névoa espessa no horizonte
    float fog = 1.0 - exp(-fogT * 0.0042);
    col = mix(col, SKY_HZN * 0.92, fog * 0.85);

    // O buraco negro fica acima da névoa: só um véu leve por cima dele
    if (!hit) {
      // A atmosfera rareia na direção do buraco negro: o espaço escuro aparece
      vec3 bhd = normalize(BH_DIR);
      float ang = length(cross(rd, bhd)) / max(dot(rd, bhd), 0.05);
      col *= 1.0 - 0.6 * exp(-ang * ang / 0.05);
      vec4 b = blackHole(rd);
      col = mix(col, vec3(0.008, 0.007, 0.006), b.a * 0.94) + b.rgb * 0.85;
    }

    // Tonemap leve + grão de cor quente
    col = col / (1.0 + col * 0.35);
    col = pow(col, vec3(0.95, 1.0, 1.04));

    col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;

    gl_FragColor = vec4(col, uAlpha);
  }
`

export { fullscreenVertex }
