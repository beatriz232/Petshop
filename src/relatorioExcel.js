import { fmtData, fmtHora, fmtDataHora, fmtQtd } from './utils'
import { entregaDe, enderecoCompleto } from './entregas'
import { fmtHorario, textoServicos } from './banhotosa'
import { NOME_LOJA, taxaDaVenda } from './relatorio'

const MOEDA = '"R$" #,##0.00'
const DATA = 'dd/mm/yyyy'
const COR_CABECALHO = 'FF0F766E'

// "2026-12-19" -> Date em UTC (o Excel mostra exatamente esse dia)
const comoData = (iso) => {
  if (!iso) return null
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}

function baixar(nome, blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

// colunas: [{ titulo, chave, largura, tipo: 'moeda' | 'data' | 'numero' | undefined }]
function aba(wb, nome, colunas, linhas, { totais = [] } = {}) {
  const ws = wb.addWorksheet(nome, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = colunas.map((c) => ({ header: c.titulo, key: c.chave, width: c.largura || 14 }))
  linhas.forEach((l) => ws.addRow(l))
  colunas.forEach((c, i) => {
    const col = ws.getColumn(i + 1)
    if (c.tipo === 'moeda') col.numFmt = MOEDA
    if (c.tipo === 'data') col.numFmt = DATA
    if (c.tipo === 'numero') col.numFmt = '#,##0.###'
  })
  const cab = ws.getRow(1)
  cab.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_CABECALHO } }
  cab.alignment = { vertical: 'middle', wrapText: true }
  cab.height = 22
  if (linhas.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colunas.length } }

  // linha de total (fórmulas de soma) nas colunas pedidas
  if (totais.length && linhas.length) {
    const r = ws.addRow({})
    r.getCell(1).value = 'TOTAL'
    r.font = { bold: true }
    totais.forEach((chave) => {
      const i = colunas.findIndex((c) => c.chave === chave) + 1
      const letra = ws.getColumn(i).letter
      r.getCell(i).value = { formula: `SUM(${letra}2:${letra}${linhas.length + 1})` }
    })
  }
  if (!linhas.length) ws.addRow({ [colunas[0].chave]: 'Nenhum registro no período.' })
  return ws
}

export async function gerarExcel(dados, r) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = NOME_LOJA
  wb.created = new Date()

  // ------------------------------------------------------------ Resumo
  const ws = wb.addWorksheet('Resumo')
  ws.columns = [{ width: 38 }, { width: 18 }, { width: 18 }, { width: 18 }]
  const titulo = (txt) => { const l = ws.addRow([txt]); l.font = { bold: true, size: 13, color: { argb: COR_CABECALHO } } }
  const linha = (rotulo, valor, fmt) => {
    const l = ws.addRow([rotulo, valor])
    if (fmt) l.getCell(2).numFmt = fmt
    return l
  }
  const t = ws.addRow([`Acompanhamento — ${NOME_LOJA}`])
  t.font = { bold: true, size: 16 }
  ws.addRow([`Período: ${fmtData(r.de)} a ${fmtData(r.ate)}`])
  ws.addRow([`Gerado em: ${fmtDataHora(new Date().toISOString())}`])
  ws.addRow([])

  titulo('Totais')
  linha('Total geral', r.totalGeral, MOEDA).font = { bold: true }
  linha('Vendas de produtos', r.vendasValor, MOEDA)
  linha('Banho e Tosa', r.banhoValor, MOEDA)
  if (r.banhoBusca > 0) linha('   (inclui busca e entrega do banho)', r.banhoBusca, MOEDA)
  linha('Taxas de entrega', r.taxas, MOEDA)
  ws.addRow([])
  linha('Quantidade de vendas', r.qtdVendas)
  linha('Atendimentos de banho e tosa', r.qtdAtendimentos)
  linha('Entregas', r.qtdEntregas)
  linha('Ticket médio', r.ticket, MOEDA)
  ws.addRow([])
  linha('Entrou no caixa', r.caixa, MOEDA).font = { bold: true }
  linha('   (à vista no período + pagamentos recebidos)', null)
  linha('Ficou a prazo no período', r.aPrazo, MOEDA)
  linha('Pagamentos recebidos no período', r.recebido, MOEDA)
  linha('Total a receber hoje (todos os clientes)', r.aReceberAtual, MOEDA)
  if (r.naoPagos.qtd > 0) linha(`Banho e tosa entregue sem pagamento (${r.naoPagos.qtd})`, r.naoPagos.total, MOEDA)
  ws.addRow([])

  titulo('Por forma de pagamento')
  const cabF = ws.addRow(['Forma', 'Vendas', 'Banho e Tosa', 'Total'])
  cabF.font = { bold: true }
  r.porForma.forEach((f) => {
    const l = ws.addRow([f.forma, f.vendas, f.banho, f.total])
    ;[2, 3, 4].forEach((c) => (l.getCell(c).numFmt = MOEDA))
  })
  ws.addRow([])

  titulo('Produtos mais vendidos')
  ws.addRow(['Produto', 'Quantidade', 'Valor']).font = { bold: true }
  r.topProdutos.forEach((p) => {
    const l = ws.addRow([p.produto, fmtQtd(p.quantidade, p.unidade), p.valor])
    l.getCell(3).numFmt = MOEDA
  })
  if (!r.topProdutos.length) ws.addRow(['—'])
  ws.addRow([])

  titulo('Serviços mais feitos')
  ws.addRow(['Serviço', 'Vezes']).font = { bold: true }
  r.servicos.forEach((s) => ws.addRow([s.servico, s.qtd]))
  if (!r.servicos.length) ws.addRow(['—'])
  ws.addRow([])

  titulo('Total de cada dia')
  ws.addRow(['Dia', 'Vendas', 'Banho e Tosa', 'Total']).font = { bold: true }
  r.porDia.forEach((d) => {
    const l = ws.addRow([comoData(d.dia), d.vendas, d.banho, d.total])
    l.getCell(1).numFmt = DATA
    l.getCell(1).alignment = { horizontal: 'left' }
    ;[2, 3, 4].forEach((c) => (l.getCell(c).numFmt = MOEDA))
  })

  // ------------------------------------------------------------ Vendas
  const linhasVendas = []
  dados.vendas.forEach((v) => {
    const ent = entregaDe(v)
    const itens = [...v.itens_venda].sort((a, b) => a.created_at.localeCompare(b.created_at))
    itens.forEach((i, n) => linhasVendas.push({
      data: comoData(v.data),
      hora: fmtHora(v.created_at),
      produto: i.produto,
      quantidade: Number(i.quantidade),
      unidade: i.unidade,
      preco: Number(i.preco_unitario),
      subtotal: Number(i.subtotal),
      pagamento: v.forma_pagamento,
      cliente: v.clientes?.nome || '',
      entrega: ent ? 'Sim' : 'Não',
      // a taxa vai só na 1ª linha da venda, para a soma da coluna bater
      taxa: n === 0 ? taxaDaVenda(v) : null,
    }))
  })
  aba(wb, 'Vendas', [
    { titulo: 'Data', chave: 'data', largura: 12, tipo: 'data' },
    { titulo: 'Hora', chave: 'hora', largura: 8 },
    { titulo: 'Produto', chave: 'produto', largura: 30 },
    { titulo: 'Quantidade', chave: 'quantidade', largura: 11, tipo: 'numero' },
    { titulo: 'Unidade', chave: 'unidade', largura: 9 },
    { titulo: 'Preço', chave: 'preco', largura: 13, tipo: 'moeda' },
    { titulo: 'Subtotal', chave: 'subtotal', largura: 13, tipo: 'moeda' },
    { titulo: 'Pagamento', chave: 'pagamento', largura: 12 },
    { titulo: 'Cliente', chave: 'cliente', largura: 24 },
    { titulo: 'Entrega', chave: 'entrega', largura: 9 },
    { titulo: 'Taxa de entrega', chave: 'taxa', largura: 14, tipo: 'moeda' },
  ], linhasVendas, { totais: ['subtotal', 'taxa'] })

  // ------------------------------------------------------------ Banho e Tosa
  aba(wb, 'Banho e Tosa', [
    { titulo: 'Data', chave: 'data', largura: 12, tipo: 'data' },
    { titulo: 'Horário', chave: 'horario', largura: 9 },
    { titulo: 'Animal', chave: 'animal', largura: 16 },
    { titulo: 'Porte', chave: 'porte', largura: 10 },
    { titulo: 'Cliente', chave: 'cliente', largura: 24 },
    { titulo: 'Telefone', chave: 'telefone', largura: 16 },
    { titulo: 'Serviços', chave: 'servicos', largura: 28 },
    { titulo: 'Valor serviços', chave: 'valor', largura: 14, tipo: 'moeda' },
    { titulo: 'Taxa busca/entrega', chave: 'taxa', largura: 14, tipo: 'moeda' },
    { titulo: 'Total', chave: 'total', largura: 13, tipo: 'moeda' },
    { titulo: 'Status', chave: 'status', largura: 15 },
    { titulo: 'Pagamento', chave: 'pagamento', largura: 12 },
    { titulo: 'Data do pagamento', chave: 'data_pag', largura: 14, tipo: 'data' },
  ], dados.agendamentos.map((a) => ({
    data: comoData(a.data),
    horario: fmtHorario(a.horario),
    animal: a.animais?.nome || '',
    porte: a.animais?.porte || '',
    cliente: a.clientes?.nome || '',
    telefone: a.clientes?.telefone || '',
    servicos: textoServicos(a),
    valor: Number(a.valor),
    taxa: Number(a.taxa_busca),
    total: Number(a.total),
    status: a.status,
    pagamento: a.forma_pagamento || 'Não pago',
    data_pag: comoData(a.data_pagamento),
  })))

  // ------------------------------------------------------------ Entregas
  aba(wb, 'Entregas', [
    { titulo: 'Data', chave: 'data', largura: 12, tipo: 'data' },
    { titulo: 'Hora do pedido', chave: 'hora', largura: 10 },
    { titulo: 'Cliente', chave: 'cliente', largura: 24 },
    { titulo: 'Telefone', chave: 'telefone', largura: 16 },
    { titulo: 'Endereço', chave: 'endereco', largura: 36 },
    { titulo: 'Referência', chave: 'referencia', largura: 22 },
    { titulo: 'Itens', chave: 'itens', largura: 40 },
    { titulo: 'Total', chave: 'total', largura: 13, tipo: 'moeda' },
    { titulo: 'Taxa', chave: 'taxa', largura: 11, tipo: 'moeda' },
    { titulo: 'Pagamento', chave: 'pagamento', largura: 12 },
    { titulo: 'Troco para', chave: 'troco', largura: 12, tipo: 'moeda' },
    { titulo: 'Status', chave: 'status', largura: 17 },
    { titulo: 'Saiu às', chave: 'saiu', largura: 17 },
    { titulo: 'Entregue às', chave: 'entregue', largura: 17 },
  ], dados.vendas.filter(entregaDe).map((v) => {
    const e = entregaDe(v)
    return {
      data: comoData(v.data),
      hora: fmtHora(v.created_at),
      cliente: v.clientes?.nome || '',
      telefone: e.telefone || '',
      endereco: enderecoCompleto(e),
      referencia: e.ponto_referencia || '',
      itens: v.itens_venda.map((i) => `${fmtQtd(i.quantidade, i.unidade)} ${i.produto}`).join('; '),
      total: Number(v.total),
      taxa: taxaDaVenda(v), // 0 se a entrega foi cancelada
      pagamento: v.forma_pagamento,
      troco: e.troco_para ? Number(e.troco_para) : null,
      status: e.status,
      saiu: e.saiu_em ? fmtDataHora(e.saiu_em) : '',
      entregue: e.entregue_em ? fmtDataHora(e.entregue_em) : '',
    }
  }))

  // ------------------------------------------------------------ Pagamentos
  aba(wb, 'Pagamentos recebidos', [
    { titulo: 'Data', chave: 'data', largura: 12, tipo: 'data' },
    { titulo: 'Cliente', chave: 'cliente', largura: 28 },
    { titulo: 'Valor', chave: 'valor', largura: 14, tipo: 'moeda' },
    { titulo: 'Forma', chave: 'forma', largura: 12 },
  ], dados.pagamentos.map((p) => ({
    data: comoData(p.data),
    cliente: p.clientes?.nome || '',
    valor: Number(p.valor),
    forma: p.forma_pagamento,
  })), { totais: ['valor'] })

  // ------------------------------------------------------------ Contas a receber
  aba(wb, 'Contas a receber', [
    { titulo: 'Cliente', chave: 'cliente', largura: 28 },
    { titulo: 'Telefone', chave: 'telefone', largura: 16 },
    { titulo: 'Total a prazo', chave: 'prazo', largura: 14, tipo: 'moeda' },
    { titulo: 'Total pago', chave: 'pago', largura: 14, tipo: 'moeda' },
    { titulo: 'Saldo devedor', chave: 'saldo', largura: 14, tipo: 'moeda' },
    { titulo: 'Último pagamento', chave: 'ultimo', largura: 16, tipo: 'data' },
  ], dados.saldos
    .filter((s) => Number(s.saldo) > 0.004)
    .sort((a, b) => Number(b.saldo) - Number(a.saldo))
    .map((s) => ({
      cliente: s.nome,
      telefone: s.telefone || '',
      prazo: Number(s.total_prazo),
      pago: Number(s.total_pago),
      saldo: Number(s.saldo),
      ultimo: comoData(s.ultimo_pagamento),
    })), { totais: ['saldo'] })

  const buffer = await wb.xlsx.writeBuffer()
  const nome = `acompanhamento-petshop-${r.de}-a-${r.ate}.xlsx`
  baixar(nome, new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  return nome
}
