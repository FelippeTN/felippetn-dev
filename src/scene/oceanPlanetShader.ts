import { fullscreenVertex, noise } from './glsl'

/**
 * Passe 2: a chegada. Um mundo oceânico raso, original e 100% procedural.
 *
 * - Mar: heightfield analítico (poucas senoides direcionais), sem textura.
 * - Onda gigante: crista gaussiana assimétrica que avança até a câmera.
 *   Posição e altura vêm prontas do JS (uWaveZ, uWaveH), o shader não
 *   precisa saber do ciclo.
 * - Céu: névoa quente + buraco negro estilizado sobre o horizonte.
 *
 * Custo: um raymarch curto (no máximo 48 passos, cada um com uma exp e três
 * senos) e o detalhe fino só na normal. Roda num render target de resolução
 * reduzida e é ampliado por cima do passe 1.
 */
export const oceanFragment = /* glsl */ `
  precision highp float;

  uniform vec2 uRes;
  uniform float uTime;
  uniform float uWaveZ;   // distância da crista até a câmera
  uniform float uWaveH;   // altura da crista
  uniform float uMist;    // véu de spray (reinício do ciclo)
  uniform vec2 uMouse;
  uniform float uAlpha;

  varying vec2 vUv;

  ${noise}

  const vec3 SKY_TOP = vec3(0.16, 0.15, 0.15);
  const vec3 SKY_HZN = vec3(0.62, 0.58, 0.54);
  const vec3 WATER = vec3(0.06, 0.09, 0.1);
  const vec3 BH_DIR = vec3(0.34, 0.16, 0.925);

  float swell(vec2 xz) {
    float t = uTime;
    float h = 0.0;
    h += 0.08 * sin(dot(xz, vec2(0.11, 0.21)) + t * 0.8);
    h += 0.045 * sin(dot(xz, vec2(-0.27, 0.17)) + t * 1.15);
    h += 0.025 * sin(dot(xz, vec2(0.46, -0.33)) + t * 1.7);
    return h;
  }

  float bigWave(vec2 xz) {
    float d = xz.y - uWaveZ;
    // Face frontal (voltada para a câmera) bem mais íngreme que as costas
    float w = d < 0.0 ? 7.0 : 26.0;
    float bend = 0.86 + 0.14 * sin(xz.x * 0.018 + 1.3);
    return uWaveH * bend * exp(-d * d / (w * w));
  }

  float height(vec2 xz) {
    return bigWave(xz) + swell(xz);
  }

  vec3 sky(vec3 rd) {
    float y = max(rd.y, 0.0);
    vec3 col = mix(SKY_HZN, SKY_TOP, pow(y, 0.55));

    // Buraco negro estilizado: sombra, anel fino e o disco visto quase de lado
    vec3 bh = normalize(BH_DIR);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), bh));
    vec3 up = cross(bh, right);
    vec2 s = vec2(dot(rd, right), dot(rd, up)) / max(dot(rd, bh), 0.05);
    float r = length(s);
    const float R = 0.075;

    vec3 hot = vec3(1.0, 0.84, 0.62);
    // Brilho difuso que esquenta o céu em volta
    col += hot * 0.22 * exp(-max(r - R, 0.0) * 6.0);
    // Disco frontal: faixa fina que atravessa a sombra, mais clara à esquerda
    float flow = fbm3(vec2(s.x * 26.0 - uTime * 0.5, s.y * 60.0));
    float band = exp(-pow(s.y / (0.006 + 0.01 * abs(s.x)), 2.0)) * smoothstep(0.55, 0.05, abs(s.x));
    band *= (0.65 + 0.5 * flow) * (1.0 + 0.7 * smoothstep(0.0, 0.3, -s.x));
    // Parte de trás do disco, dobrada por cima e por baixo da sombra
    float arcTop = exp(-pow((r - R * 1.32) / 0.012, 2.0)) * smoothstep(-0.03, 0.05, s.y);
    float arcBot = exp(-pow((r - R * 1.18) / 0.006, 2.0)) * smoothstep(0.03, -0.05, s.y) * 0.45;
    float ring = exp(-pow((r - R * 1.04) / 0.0025, 2.0));
    float shadow = smoothstep(R, R - 0.004, r);

    col = mix(col, vec3(0.012, 0.01, 0.01), shadow);
    col += hot * (arcTop * 1.3 + arcBot + ring * 1.2) * (0.8 + 0.3 * flow);
    col += hot * band * 1.7;

    return col;
  }

  void main() {
    float aspect = uRes.x / uRes.y;
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);

    // Câmera rente à água, balançando devagar
    float bob = 0.18 * sin(uTime * 0.55);
    vec3 ro = vec3(uMouse.x * 0.6, 1.6 + bob, 0.0);
    float maxH = uWaveH + 0.3;
    vec3 rd = normalize(vec3(p.x + uMouse.x * 0.05, p.y - 0.06 + uMouse.y * 0.03 + bob * 0.02, 1.35));

    // ---- Interseção ----
    // Fora da faixa da onda gigante o mar é praticamente um plano (swell de
    // ~0.2): resolve analiticamente. Só a faixa da onda é marchada, então os
    // passos vão todos para onde a geometria realmente muda.
    float zA = uWaveZ - 24.0;
    float zB = uWaveZ + 80.0;
    float tA = rd.z > 0.0 ? max((zA - ro.z) / rd.z, 0.0) : 1e5;
    float tB = rd.z > 0.0 ? (zB - ro.z) / rd.z : 1e5;
    float tPlane = rd.y < 0.0 ? ro.y / -rd.y : 1e5;

    float t = 1e5;
    bool hit = false;
    if (tPlane < tA) {
      // Mar raso: plano + 2 passos de Newton contra o swell
      t = tPlane;
      hit = true;
      for (int i = 0; i < 2; i++) {
        vec3 pos = ro + rd * t;
        t += (pos.y - height(pos.xz)) / -rd.y * 0.8;
      }
    } else if (tA < 1e4) {
      float tEnd = min(tB, 1200.0);
      float minStep = (tEnd - tA) / 90.0;
      float tPrev = tA;
      float tt = tA;
      for (int i = 0; i < 44; i++) {
        vec3 pos = ro + rd * tt;
        float dy = pos.y - height(pos.xz);
        if (dy < 0.0) { hit = true; break; }
        if (pos.y > maxH && rd.y > 0.0) break;
        if (tt > tEnd) break;
        tPrev = tt;
        tt += max(dy * 0.5, minStep);
      }
      if (hit) {
        // Bissecção entre o último ponto acima e o primeiro abaixo: sem
        // ela, cada passo vira uma faixa visível na face da onda.
        float lo = tPrev;
        float hi = tt;
        for (int i = 0; i < 6; i++) {
          float mid = 0.5 * (lo + hi);
          vec3 pos = ro + rd * mid;
          if (pos.y - height(pos.xz) < 0.0) hi = mid; else lo = mid;
        }
        t = hi;
      } else if (tPlane < 1e4) {
        t = max(tPlane, tB);
        hit = true;
      }
    }

    vec3 col;
    float fogT = t;
    if (hit) {
      vec3 pos = ro + rd * t;
      // Normal com detalhe fino extra (só aqui, fora do loop)
      vec2 e = vec2(0.06 + 0.002 * t, 0.0);
      float detail = 0.012 * (fbm3(pos.xz * 1.3 + uTime * 0.3) - 0.5);
      float hx = height(pos.xz + e.xy) - height(pos.xz - e.xy);
      float hz = height(pos.xz + e.yx) - height(pos.xz - e.yx);
      vec3 n = normalize(vec3(-hx, 2.0 * e.x, -hz) + vec3(detail, 0.0, detail));

      float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
      vec3 rr = reflect(rd, n);
      rr.y = abs(rr.y);
      // Reflexo um pouco lavado: a água rasa e agitada não espelha a sombra
      // do buraco negro com contraste total.
      vec3 refl = mix(sky(rr), SKY_HZN * 0.9, 0.3);
      col = mix(WATER, refl, fres);

      // Luz atravessando a face da onda (água fina e translúcida perto da crista)
      float hb = bigWave(pos.xz) / max(uWaveH, 0.001);
      col += vec3(0.08, 0.14, 0.13) * smoothstep(0.25, 0.85, hb) * max(dot(-rd, n), 0.0);

      // Face da onda: água escorrendo (estrias verticais) e a crista contra a luz
      float front = smoothstep(uWaveZ + 4.0, uWaveZ - 2.0, pos.z);
      float streak = fbm3(vec2(pos.x * 0.18, pos.y * 0.45 + uTime * 0.9));
      float face = smoothstep(0.12, 0.7, hb) * front;
      col = mix(col, col * 0.7 + vec3(0.1, 0.15, 0.14) * (0.4 + streak), face * 0.7);
      col += vec3(1.0, 0.86, 0.66) * 0.25 * smoothstep(0.88, 1.0, hb) * front;

      // Espuma na crista e na base
      float foamN = fbm3(pos.xz * vec2(0.35, 0.9) + vec2(0.0, uTime * 0.6));
      float foam = smoothstep(0.78, 0.97, hb) * smoothstep(0.35, 0.65, foamN);
      foam += smoothstep(0.08, 0.0, abs(hb - 0.06)) * 0.3 * foamN;
      col = mix(col, vec3(0.88, 0.88, 0.86), clamp(foam, 0.0, 1.0));
    } else {
      col = sky(rd);
      fogT = 1200.0;
    }

    // Névoa espessa no horizonte
    float fog = 1.0 - exp(-fogT * 0.0042);
    col = mix(col, SKY_HZN * 0.92, fog * 0.85);

    // Spray subindo da crista: véu calculado onde o raio cruza o plano da onda
    if (rd.z > 0.0 && uWaveH > 1.0) {
      float tz = (uWaveZ - ro.z) / rd.z;
      if (tz > 0.0 && (!hit || tz < t + 8.0)) {
        float yz = ro.y + rd.y * tz;
        float above = (yz - uWaveH * 0.92) / (uWaveH * 0.35);
        float sprayN = fbm3(vec2((ro.x + rd.x * tz) * 0.08, yz * 0.12 - uTime * 0.5));
        float spray = exp(-max(above, 0.0) * 2.5) * step(-0.4, above) * smoothstep(0.3, 0.7, sprayN);
        col = mix(col, vec3(0.82, 0.8, 0.77), spray * 0.65);
      }
    }

    // Véu de reinício do ciclo
    col = mix(col, SKY_HZN * 1.05, uMist);

    // Tonemap leve + grão de cor quente
    col = col / (1.0 + col * 0.35);
    col = pow(col, vec3(0.95, 1.0, 1.04));

    gl_FragColor = vec4(col, uAlpha);
  }
`

export { fullscreenVertex }
