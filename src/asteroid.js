import { V } from "./math.js";

// Unit directions and chord radii keep craters seamless around the whole rock.
export const craters = [
  [[0.48, 0.48, 0.74], 0.32], [[-0.58, 0.22, 0.79], 0.21],
  [[0.20, -0.62, 0.74], 0.23], [[-0.16, 0.87, 0.47], 0.28],
  [[0.89, -0.22, 0.40], 0.18], [[-0.80, -0.53, -0.28], 0.28],
  [[0.64, 0.55, -0.54], 0.24], [[0.12, -0.24, -0.96], 0.37],
  [[-0.84, 0.40, 0.42], 0.13], [[0.29, 0.17, 0.94], 0.12],
].map(([center, radius]) => [...V.unit(center), radius]);

export const smooth = (min, max, value) => {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
};

export function rockRelief(p) {
  let relief = 0;
  for (const [x, y, z, radius] of craters) {
    const d = Math.hypot(p[0] - x, p[1] - y, p[2] - z) / radius;
    const bowl = 1 - smooth(0.34, 0.98, d);
    const rim = smooth(0.72, 0.96, d) * (1 - smooth(0.96, 1.18, d));
    relief += radius * (0.34 * rim - bowl);
  }
  return relief;
}

export function rockWidth([x, y, z]) {
  return 1 + 0.14 * x * x - 0.13 * z * z +
    0.05 * Math.sin(x * 6 + y * 3) * Math.sin(z * 5 - y * 4);
}
