import { FORMAS, fmtHora, somarReais } from './utils'
import { entregaDe, taxaCobrada } from './entregas'

// Planilhas simples (.xlsx) que abrem no Google Planilhas (e no Excel).
// Cada célula pode ser texto, número ou um destes marcadores:
const moeda = (n) => ({ moeda: Number(n) || 0 })
const data = (iso) => ({ data: iso })
const negrito = (t) => ({ negrito: t })

const FMT_MOEDA = '"R$" #,##0.00'
const FMT_DATA = 'dd/mm/yyyy'

// Uma linha por item vendido (+ uma linha para a taxa de entrega)
export function linhasVendas(vendas) {
  const linhas = [
    ['Data', 'Hora', 'Produto', 'Quantidade', 'Unidade', 'Preço unitário', 'Subtotal', 'Forma de pagamento', 'Cliente'].map(negrito),
  ]
  vendas.forEach((v) => {
    v.itens_venda.forEach((i) => {
      linhas.push([
        data(v.data),
        fmtHora(v.created_at),
        i.produto,
        Number(i.quantidade),
        i.unidade,
        moeda(i.preco_unitario),
        moeda(i.subtotal),
        v.forma_pagamento,
        v.clientes?.nome || '',
      ])
    })
    // taxa de entrega numa linha própria (assim a soma bate com o total)
    const taxa = taxaCobrada(entregaDe(v)) // entrega cancelada não cobra
    if (taxa > 0) {
      linhas.push([data(v.data), fmtHora(v.created_at), 'Taxa de entrega', 1, 'un', moeda(taxa), moeda(taxa), v.forma_pagamento, v.clientes?.nome || ''])
    }
  })
  return linhas
}

// Totais (geral e por forma de pagamento), para colocar no fim do resumo
export function linhasTotais(vendas) {
  const soma = (l) => somarReais(l, (v) => v.total)
  return [
    [],
    [negrito('Resumo')],
    [negrito('Total'), moeda(soma(vendas)), `${vendas.length} venda(s)`],
    ...FORMAS.map((f) => {
      const l = vendas.filter((v) => v.forma_pagamento === f)
      return [f, moeda(soma(l)), `${l.length} venda(s)`]
    }),
  ]
}

// Gera o .xlsx e baixa
export async function baixarPlanilha(nomeArquivo, linhas, nomeAba = 'Vendas') {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(nomeAba, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = [12, 8, 30, 11, 9, 14, 14, 18, 24].map((width) => ({ width }))

  linhas.forEach((linha) => {
    const r = ws.addRow([])
    linha.forEach((v, i) => {
      const c = r.getCell(i + 1)
      if (v && typeof v === 'object') {
        if ('moeda' in v) { c.value = v.moeda; c.numFmt = FMT_MOEDA }
        else if ('data' in v) {
          const [a, m, d] = v.data.slice(0, 10).split('-').map(Number)
          c.value = new Date(Date.UTC(a, m - 1, d))
          c.numFmt = FMT_DATA
          c.alignment = { horizontal: 'left' }
        } else if ('negrito' in v) { c.value = v.negrito; c.font = { bold: true } }
      } else {
        c.value = v ?? ''
      }
    })
  })

  const buffer = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }))
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
