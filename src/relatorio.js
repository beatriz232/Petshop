import { FORMAS, hoje, somarDias, limitesMes, arred, somarReais } from './utils'
import { entregaDe, taxaCobrada } from './entregas'
import { SERVICOS } from './banhotosa'

export const NOME_LOJA = 'Pet Shop'

export const PERIODOS = [
  { id: 'hoje', nome: 'Hoje' },
  { id: 'semana', nome: 'Esta semana' },
  { id: 'mes', nome: 'Este mês' },
  { id: 'mes_anterior', nome: 'Mês anterior' },
  { id: 'personalizado', nome: 'Personalizado' },
]

const mesDe = (dia) => dia.slice(0, 7)
function mesAnteriorDe(mes) {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// { de, ate } (AAAA-MM-DD) do período escolhido
export function intervaloDo(tipo, personalizado = {}, dia = hoje()) {
  if (tipo === 'hoje') return { de: dia, ate: dia }
  if (tipo === 'semana') {
    const [a, m, d] = dia.split('-').map(Number)
    const seg = somarDias(dia, -((new Date(a, m - 1, d).getDay() + 6) % 7)) // segunda a domingo
    return { de: seg, ate: somarDias(seg, 6) }
  }
  if (tipo === 'mes') {
    const { inicio, fim } = limitesMes(mesDe(dia))
    return { de: inicio, ate: fim }
  }
  if (tipo === 'mes_anterior') {
    const { inicio, fim } = limitesMes(mesAnteriorDe(mesDe(dia)))
    return { de: inicio, ate: fim }
  }
  return { de: personalizado.de || dia, ate: personalizado.ate || dia }
}

// Meses (AAAA-MM) cobertos POR INTEIRO pelo período — usados no lembrete
export function mesesInteiros(de, ate) {
  const meses = []
  let mes = mesDe(de)
  while (mes <= mesDe(ate)) {
    const { inicio, fim } = limitesMes(mes)
    if (inicio >= de && fim <= ate) meses.push(mes)
    const [a, m] = mes.split('-').map(Number)
    mes = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`
  }
  return meses
}

export function diasDoPeriodo(de, ate) {
  const dias = []
  for (let d = de; d <= ate; d = somarDias(d, 1)) dias.push(d)
  return dias
}

// soma em centavos (inteiros): sem erro de arredondamento
const soma = (lista, fn) => somarReais(lista, fn)
// taxa de entrega que está no total da venda (entrega cancelada não cobra)
export const taxaDaVenda = (v) => taxaCobrada(entregaDe(v))

// Banho e tosa que conta no faturamento do período: com pagamento
// registrado (dinheiro, pix, cartão ou a prazo) dentro do período.
export const atendimentoNoPeriodo = (a, de, ate) =>
  a.forma_pagamento && a.status !== 'Cancelado' && a.data_pagamento >= de && a.data_pagamento <= ate

// Calcula todos os números do resumo
export function calcularResumo({ vendas, agendamentos, pagamentos, saldos, naoPagos, de, ate }) {
  const banho = agendamentos.filter((a) => atendimentoNoPeriodo(a, de, ate))

  const taxas = soma(vendas, taxaDaVenda)
  const totalVendasBruto = soma(vendas, (v) => v.total)
  const vendasValor = arred(totalVendasBruto - taxas)
  const banhoValor = soma(banho, (a) => a.total)
  const banhoBusca = soma(banho, (a) => a.taxa_busca)
  const totalGeral = arred(totalVendasBruto + banhoValor)

  const entregas = vendas.filter((v) => entregaDe(v) && entregaDe(v).status !== 'Cancelada')
  const qtdVendas = vendas.length
  const qtdAtendimentos = banho.length

  const porForma = FORMAS.map((f) => {
    const v = soma(vendas.filter((x) => x.forma_pagamento === f), (x) => x.total)
    const b = soma(banho.filter((x) => x.forma_pagamento === f), (x) => x.total)
    return { forma: f, vendas: v, banho: b, total: arred(v + b) }
  })
  const aPrazo = porForma.find((f) => f.forma === 'A prazo').total
  const recebido = soma(pagamentos, (p) => p.valor)

  // produtos mais vendidos (por valor)
  const mapa = new Map()
  vendas.forEach((v) => v.itens_venda.forEach((i) => {
    const k = `${i.produto.trim().toLowerCase()}|${i.unidade}`
    const atual = mapa.get(k) || { produto: i.produto.trim(), unidade: i.unidade, quantidade: 0, valor: 0 }
    atual.quantidade += Number(i.quantidade)
    atual.valor = arred(atual.valor + Number(i.subtotal))
    mapa.set(k, atual)
  }))
  const topProdutos = [...mapa.values()].sort((a, b) => b.valor - a.valor).slice(0, 10)

  // serviços mais feitos
  const servicos = SERVICOS
    .map((s) => ({ servico: s, qtd: banho.filter((a) => a.servicos?.includes(s)).length }))
    .filter((s) => s.qtd > 0)
    .sort((a, b) => b.qtd - a.qtd)

  // total de cada dia (vendas pela data da venda; banho pela data do pagamento)
  const porDia = diasDoPeriodo(de, ate).map((dia) => {
    const v = soma(vendas.filter((x) => x.data === dia), (x) => x.total)
    const b = soma(banho.filter((x) => x.data_pagamento === dia), (x) => x.total)
    return { dia, vendas: v, banho: b, total: arred(v + b) }
  })

  return {
    de, ate,
    totalGeral, vendasValor, taxas, banhoValor, banhoBusca,
    qtdVendas, qtdAtendimentos, qtdEntregas: entregas.length,
    ticket: qtdVendas + qtdAtendimentos ? arred(totalGeral / (qtdVendas + qtdAtendimentos)) : 0,
    porForma,
    aPrazo,
    recebido,
    caixa: arred(totalGeral - aPrazo + recebido),
    aReceberAtual: soma(saldos.filter((s) => Number(s.saldo) > 0.004), (s) => s.saldo),
    topProdutos,
    servicos,
    porDia,
    banho,
    naoPagos: { qtd: naoPagos.length, total: soma(naoPagos, (a) => a.total) },
  }
}
