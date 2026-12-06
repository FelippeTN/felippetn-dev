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
  // Modelo 2D barato de um disco fino visto quase de lado, no plano da tela
  // do buraco negro (s, raio da sombra R):
  //   - metade de trás do disco: elipse acima da linha central;
  //   - imagem dobrada pela lente: a metade de trás reaparece como um arco
  //     por cima da sombra (e, mais fraca, por baixo);
  //   - metade da frente: elipse abaixo da linha, opaca, cobre a sombra;
  //   - anel de fótons fino na borda da sombra.
  // Doppler: o lado que vem na nossa direção (esquerda) brilha mais.
  const float BH_R = 0.075;
  const float BH_INC = 0.13;           // seno da inclinação do disco
  const float BH_RIN = BH_R * 1.6;     // borda interna (órbita estável)
  const float BH_ROUT = BH_R * 3.6;
  const vec3 DISK_HOT = vec3(1.0, 0.93, 0.8);
  const vec3 DISK_WARM = vec3(1.0, 0.56, 0.26);

  // q: coordenadas no plano do disco; devolve emissão (rgb) e opacidade (a)
  vec4 disk(vec2 q) {
    float rho = max(length(q), 1e-4);
    float edge = smoothstep(BH_RIN * 0.96, BH_RIN * 1.12, rho) * (1.0 - smoothstep(BH_ROUT * 0.55, BH_ROUT, rho));
    if (edge <= 0.0) return vec4(0.0);
    float k = BH_RIN / rho;
    // Rotação diferencial (Kepler): o gás de dentro gira mais rápido
    float ang = uTime * 0.6 * k * sqrt(k);
    vec2 d = q / rho;
    vec2 dr = vec2(d.x * cos(ang) - d.y * sin(ang), d.x * sin(ang) + d.y * cos(ang));
    float lr = log(rho) * 16.0;
    // Faixas finas em raio, alongadas na direção da órbita; sem costura no ângulo
    float gas = fbm3(vec2(lr, dr.x * 2.2 + 3.0)) * fbm3(vec2(lr + 5.3, dr.y * 2.2));
    gas = 0.45 + 2.0 * gas;
    float dop = 1.0 - 0.4 * d.x;
    dop *= dop;
    float heat = pow(k, 1.7);
    vec3 tint = mix(DISK_WARM, DISK_HOT, clamp(heat * 0.9 + 0.25 * (dop - 1.0), 0.0, 1.0));
    return vec4(tint * edge * heat * gas * dop * 1.7, edge);
  }

  // rgb: luz somada ao céu; a: quanto do céu atrás fica escondido
  vec4 blackHole(vec3 rd) {
    vec3 bh = normalize(BH_DIR);
    float fwd = dot(rd, bh);
    if (fwd <= 0.0) return vec4(0.0);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), bh));
    vec3 up = cross(bh, right);
    vec2 s = vec2(dot(rd, right), dot(rd, up)) / max(fwd, 0.05);
    // Disco levemente girado na tela: menos "Saturno de livro"
    s = vec2(s.x * 0.996 + s.y * 0.09, s.y * 0.996 - s.x * 0.09);
    float r = length(s);

    // Brilho difuso: espalhamento da luz do disco na atmosfera
    float shadow = smoothstep(BH_R * 1.004, BH_R * 0.985, r);
    vec3 glow = DISK_WARM * (0.2 * exp(-max(r - BH_R, 0.0) * 9.0) + 0.06 * exp(-r * 2.5)) * (1.0 - shadow);
    if (r > BH_ROUT * 1.25 && abs(s.y) > BH_INC * BH_ROUT * 1.2) return vec4(glow, 0.0);

    vec2 q = vec2(s.x, s.y / BH_INC);

    // Metade de trás, vista direto dos lados da sombra
    // Transição suave na linha central, sem degrau entre as duas metades
    float half_ = smoothstep(-0.004, 0.004, s.y);
    vec4 dq = disk(q);
    vec4 back = dq * half_ * (1.0 - shadow);

    // Imagem da lente: o arco que contorna a sombra
    float lrho = BH_RIN + (r - BH_R * 1.05) / (BH_R * 0.65) * (BH_ROUT - BH_RIN);
    float side = s.y / max(r, 1e-4);
    float lw = mix(0.32, 1.0, smoothstep(-0.25, 0.45, side)) * smoothstep(BH_R * 1.03, BH_R * 1.09, r);
    vec4 lens = disk(s / max(r, 1e-4) * lrho) * lw;

    // Anel de fótons: luz que deu voltas no buraco negro antes de escapar
    float ring = exp(-pow((r - BH_R * 1.03) / (BH_R * 0.022), 2.0));

    // Metade da frente: opaca, passa por cima de tudo
    vec4 front = dq * (1.0 - half_);
    float fa = clamp(front.a * 1.4, 0.0, 1.0);

    vec3 light = glow + (back.rgb + lens.rgb + DISK_HOT * ring * 1.3) * (1.0 - fa) + front.rgb;
    return vec4(light, shadow * (1.0 - fa));
  }

  vec3 skyBase(vec3 rd) {
    float y = max(rd.y, 0.0);
    return mix(SKY_HZN, SKY_TOP, pow(y, 0.55));
  }

  vec3 sky(vec3 rd) {
    vec4 b = blackHole(rd);
    return skyBase(rd) * (1.0 - b.a) + b.rgb;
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
      vec3 refl = mix(sky(rr), SKY_HZN * 0.9, 0.25);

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
