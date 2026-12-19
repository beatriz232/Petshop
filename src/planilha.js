import { FORMAS, fmtData, fmtHora, arred } from './utils'
import { entregaDe } from './entregas'

const num = (n, casas = 2) =>
  Number(n).toLocaleString('pt-BR', { minimumFractionDigits: casas === 3 ? 0 : 2, maximumFractionDigits: casas, useGrouping: false })

const cel = (t) => {
  const s = String(t ?? '')
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

// Uma linha por item vendido
export function linhasVendas(vendas) {
  const linhas = [
    ['Data', 'Hora', 'Produto', 'Quantidade', 'Unidade', 'Preço unitário', 'Subtotal', 'Forma de pagamento', 'Cliente'],
  ]
  vendas.forEach((v) => {
    v.itens_venda.forEach((i) => {
      linhas.push([
        fmtData(v.data),
        fmtHora(v.created_at),
        i.produto,
        num(i.quantidade, 3),
        i.unidade,
        num(i.preco_unitario),
        num(i.subtotal),
        v.forma_pagamento,
        v.clientes?.nome || '',
      ])
    })
    // taxa de entrega numa linha própria (assim a soma bate com o total)
    const taxa = Number(entregaDe(v)?.taxa) || 0
    if (taxa > 0) {
      linhas.push([fmtData(v.data), fmtHora(v.created_at), 'Taxa de entrega', '1', 'un', num(taxa), num(taxa), v.forma_pagamento, v.clientes?.nome || ''])
    }
  })
  return linhas
}

// Totais (geral e por forma de pagamento), para colocar no fim do resumo
export function linhasTotais(vendas) {
  const soma = (l) => arred(l.reduce((s, v) => s + Number(v.total), 0))
  return [
    [],
    ['Resumo'],
    ['Total', num(soma(vendas)), `${vendas.length} venda(s)`],
    ...FORMAS.map((f) => {
      const l = vendas.filter((v) => v.forma_pagamento === f)
      return [f, num(soma(l)), `${l.length} venda(s)`]
    }),
  ]
}

// Gera o .csv (abre no Excel) e baixa
export function baixarCSV(nomeArquivo, linhas) {
  const csv = '﻿' + linhas.map((l) => l.map(cel).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
