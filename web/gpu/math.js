// Column-major 4x4 matrices, only what the renderer needs.
export const mul = (a, b, o = new Float32Array(16)) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const view = (p, r, u, f) => new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, p), -dot(u, p), dot(f, p), 1]);
/** Reversed depth with no far plane: depth = near / distance. */
export const lens = (tan, aspect, near, jx = 0, jy = 0) => new Float32Array([1 / (tan * aspect), 0, 0, 0, 0, 1 / tan, 0, 0, jx, jy, 0, -1, 0, 0, near, 0]);
export function invert(m) {
  const o = new Float32Array(16), [a, b, c, d, e, f, g, h, i, j, k, l, n, p, q, r] = m;
  const A = a * f - b * e, B = a * g - c * e, C = a * h - d * e, D = b * g - c * f, E = b * h - d * f, G = c * h - d * g, H = i * p - j * n, I = i * q - k * n, J = i * r - l * n, K = j * q - k * p, L = j * r - l * p, M = k * r - l * q;
  const t = 1 / (A * M - B * L + C * K + D * J - E * I + G * H);
  o[0] = (f * M - g * L + h * K) * t; o[1] = (c * L - b * M - d * K) * t; o[2] = (p * G - q * E + r * D) * t; o[3] = (k * E - j * G - l * D) * t;
  o[4] = (g * J - e * M - h * I) * t; o[5] = (a * M - c * J + d * I) * t; o[6] = (q * C - n * G - r * B) * t; o[7] = (i * G - k * C + l * B) * t;
  o[8] = (e * L - f * J + h * H) * t; o[9] = (b * J - a * L - d * H) * t; o[10] = (n * E - p * C + r * A) * t; o[11] = (j * C - i * E - l * A) * t;
  o[12] = (f * I - e * K - g * H) * t; o[13] = (a * K - b * I + c * H) * t; o[14] = (p * B - n * D - q * A) * t; o[15] = (i * D - j * B + k * A) * t;
  return o;
}
