// O que as planilhas .xlsx têm em comum: formatos, datas e o download.

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const FMT_MOEDA = '"R$" #,##0.00'
export const FMT_DATA = 'dd/mm/yyyy'

// "2026-12-19" -> Date em UTC (o Excel mostra exatamente esse dia)
export function dataExcel(iso) {
  if (!iso) return null
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}

// Faz o navegador baixar o arquivo
export function baixarArquivo(nome, blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
