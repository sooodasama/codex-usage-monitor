export const num = (x) => (Number.isFinite(x) && x >= 0 ? x : 0);
export const ratio = (a, b) => (b > 0 ? (a / b) * 100 : null);
