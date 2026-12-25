export function solve(A) {
  const R = A.length, C = A[0].length, x = Array(R).fill(0), y = Array(C).fill(0), u = Array(R).fill(0), v = Array(C).fill(0); let i = 0, j = 0;
  const T = 20000; for (let t = 0; t < T; t++) { x[i]++; y[j]++; for (let r = 0; r < R; r++) u[r] += A[r][j]; for (let c = 0; c < C; c++) v[c] += A[i][c]; i = u.indexOf(Math.max(...u)); j = v.indexOf(Math.min(...v)); }
  return { x: x.map(k => k / T), y: y.map(k => k / T), v: Math.max(...u) / T };
}
