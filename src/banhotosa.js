import { fmtData, nomeDiaSemana, emCentavos } from './utils'

export const SERVICOS = ['Banho', 'Tosa', 'Banho e Tosa', 'Tosa higiênica', 'Hidratação', 'Outro']
export const STATUS = ['Agendado', 'Em atendimento', 'Pronto', 'Entregue', 'Cancelado']
export const CHAVE_TAXA = 'taxa_busca'

export const chavePreco = (servico, porte) => `${servico}|${porte}`

// "09:00:00" -> "09:00"
export const fmtHorario = (h) => (h ? h.slice(0, 5) : '—')

// "09:00" -> "9h"; "09:30" -> "9h30"
export function horarioFalado(h) {
  const [hh, mm] = fmtHorario(h).split(':')
  return `${Number(hh)}h${mm !== '00' ? mm : ''}`
}

// Texto dos serviços, ex.: "Banho, Hidratação" (com a descrição do "Outro")
export function textoServicos(a) {
  return (a.servicos || [])
    .map((s) => (s === 'Outro' && a.servico_outro ? a.servico_outro : s))
    .join(', ')
}

// Soma os preços padrão dos serviços marcados para o porte do animal (em centavos)
export function valorSugeridoCentavos(precos, servicos, porte) {
  if (!porte) return 0
  return servicos.reduce((s, sv) => s + emCentavos(precos[chavePreco(sv, porte)]), 0)
}

// Link do WhatsApp: https://wa.me/55<telefone>?text=...
export function linkWhatsApp(telefone, mensagem) {
  let num = String(telefone || '').replace(/\D/g, '')
  if (!num) return null
  if (!(num.startsWith('55') && num.length >= 12)) num = '55' + num
  return `https://wa.me/${num}?text=${encodeURIComponent(mensagem)}`
}

const ARTIGO = {
  'Banho': 'O banho',
  'Tosa': 'A tosa',
  'Banho e Tosa': 'O banho e tosa',
  'Tosa higiênica': 'A tosa higiênica',
  'Hidratação': 'A hidratação',
}

// "O banho do Thor está confirmado para sábado, 21/12, às 9h."
export function mensagemConfirmacao(a, nomeAnimal) {
  const so = a.servicos?.length === 1 ? ARTIGO[a.servicos[0]] : null
  const inicio = so ? `${so} do ${nomeAnimal}` : `O atendimento do ${nomeAnimal} (${textoServicos(a).toLowerCase()})`
  const dia = `${nomeDiaSemana(a.data)}, ${fmtData(a.data).slice(0, 5)}`
  return `${inicio} está confirmado para ${dia}, às ${horarioFalado(a.horario)}.`
}

// "O Thor está pronto para buscar!"
export function mensagemPronto(nomeAnimal) {
  return `O ${nomeAnimal} está pronto para buscar!`
}

// Classe CSS da etiqueta de status
export function classeStatus(status) {
  return {
    'Agendado': '',
    'Em atendimento': 'prazo',
    'Pronto': 'ok-etq',
    'Entregue': 'neutro-etq',
    'Cancelado': 'perigo-etq',
  }[status] || ''
}
