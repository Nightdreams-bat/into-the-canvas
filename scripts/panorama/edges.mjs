// Faces are viewed from within. Coordinates run right and down.
export const edges = [
  ['nz', 'R', 'px', 'L'],
  ['px', 'R', 'pz', 'L'],
  ['pz', 'R', 'nx', 'L'],
  ['nx', 'R', 'nz', 'L'],
  ['nz', 'T', 'py', 'B'],
  ['px', 'T', 'py', 'R', true],
  ['pz', 'T', 'py', 'T', true],
  ['nx', 'T', 'py', 'L'],
  ['nz', 'B', 'ny', 'T'],
  ['px', 'B', 'ny', 'R'],
  ['pz', 'B', 'ny', 'B', true],
  ['nx', 'B', 'ny', 'L', true],
];
export function pixel(side, i, d, N) {
  switch (side) {
    case 'T':
      return 3 * (d * N + i);
    case 'B':
      return 3 * ((N - 1 - d) * N + i);
    case 'L':
      return 3 * (i * N + d);
    case 'R':
      return 3 * (i * N + N - 1 - d);
  }
}
