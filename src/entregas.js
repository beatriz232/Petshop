import { brl, fmtQtd, fmtHora, emCentavos, reais } from './utils'

export const STATUS_ENTREGA = ['Pendente', 'Saiu para entrega', 'Entregue', 'Cancelada']

// O Supabase pode devolver a entrega da venda como objeto ou como lista
export const entregaDe = (venda) =>
  (Array.isArray(venda?.entregas) ? venda.entregas[0] : venda?.entregas) || null

// Taxa que é cobrada: entrega cancelada não cobra a taxa (sql/08_...)
export const taxaCobrada = (e) => (e && e.status !== 'Cancelada' ? Number(e.taxa) || 0 : 0)

export function enderecoCompleto(e) {
  return [e.endereco, e.bairro].filter(Boolean).join(' — ')
}

// https://www.google.com/maps/search/?api=1&query=<endereço codificado>
export function linkMapa(e) {
  const q = [e.endereco, e.bairro].filter(Boolean).join(', ')
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null
}

export function mensagemSaiu(nomeCliente) {
  const primeiro = (nomeCliente || '').trim().split(/\s+/)[0]
  return `${primeiro ? `Olá, ${primeiro}! ` : ''}Seu pedido saiu para entrega.`
}

// Quanto levar de troco (ou null)
export function trocoDe(e, total) {
  if (!e?.troco_para) return null
  return reais(emCentavos(e.troco_para) - emCentavos(total))
}

export function classeStatusEntrega(status) {
  return {
    'Pendente': 'prazo',
    'Saiu para entrega': '',
    'Entregue': 'ok-etq',
    'Cancelada': 'perigo-etq',
  }[status] || ''
}

// Texto para mandar ao entregador ("Copiar dados da entrega")
export function textoParaEntregador(e, venda, nomeCliente) {
  const linhas = [
    '🚚 ENTREGA — Pet Shop',
    `Cliente: ${nomeCliente || '—'}`,
    `Telefone: ${e.telefone || '—'}`,
    `Endereço: ${enderecoCompleto(e)}`,
  ]
  if (e.ponto_referencia) linhas.push(`Referência: ${e.ponto_referencia}`)
  if (e.horario_desejado) linhas.push(`Horário: ${e.horario_desejado}`)
  linhas.push('Itens:')
  ;[...(venda.itens_venda || [])]
    .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''))
    .forEach((i) => linhas.push(`- ${fmtQtd(i.quantidade, i.unidade)} ${i.produto}`))
  linhas.push(`Total: ${brl(venda.total)}${Number(e.taxa) > 0 ? ` (inclui entrega ${brl(e.taxa)})` : ''}`)
  let pag = `Pagamento: ${venda.forma_pagamento}`
  const troco = trocoDe(e, venda.total)
  if (troco !== null) pag += ` — troco para ${brl(e.troco_para)} (levar ${brl(Math.max(troco, 0))} de troco)`
  if (venda.forma_pagamento === 'A prazo') pag += ' (não cobrar na entrega)'
  linhas.push(pag)
  if (e.observacoes) linhas.push(`Obs.: ${e.observacoes}`)
  linhas.push(`Pedido às ${fmtHora(venda.created_at)}`)
  return linhas.join('\n')
}

// Copia texto (com reserva para navegadores antigos)
export async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    const t = document.createElement('textarea')
    t.value = texto
    t.style.position = 'fixed'
    t.style.opacity = '0'
    document.body.appendChild(t)
    t.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    t.remove()
    return ok
  }
}
