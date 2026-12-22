export const fmtNumber = (n: number, digits = 1) =>
  n.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: digits })

export const fmtPercent = (fraction: number, digits = 1) => `${fmtNumber(fraction * 100, digits)} %`
