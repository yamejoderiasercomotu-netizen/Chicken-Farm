export type Row = Record<string, string | number | null>

function escapeCsv(v: string | number | null): string {
  if (v == null) return ''
  const s = String(v)
  // Evita inyección de fórmulas al abrir el CSV en hojas de cálculo.
  const safe = /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s
  return /[",;\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(rows: Row[]): string {
  if (rows.length === 0) return ''
  const headers = Object.keys(rows[0]!)
  const lines = [headers.join(';'), ...rows.map((r) => headers.map((h) => escapeCsv(r[h] ?? null)).join(';'))]
  return '\uFEFF' + lines.join('\r\n') // BOM para que Excel respete UTF-8
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadCsv(rows: Row[], filename: string) {
  download(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), filename)
}

export async function downloadExcel(rows: Row[], filename: string, sheetName = 'Datos') {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const headers = Object.keys(rows[0] ?? {})
  const data = [
    headers.map((h) => ({ value: h, fontWeight: 'bold' as const })),
    ...rows.map((r) => headers.map((h) => ({ value: r[h] ?? '' }))),
  ]
  const blob = await writeXlsxFile(data as never, { sheet: sheetName }).toBlob()
  download(blob, filename)
}
