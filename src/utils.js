export const FORMAS = ['Dinheiro', 'Pix', 'Cartão', 'A prazo']
export const FORMAS_PAGAMENTO = ['Dinheiro', 'Pix', 'Cartão']
export const PORTES = ['Pequeno', 'Médio', 'Grande', 'Gigante']

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const brl = (v) => moeda.format(Number(v) || 0)

const pad = (n) => String(n).padStart(2, '0')

// Data de hoje no fuso do navegador, no formato AAAA-MM-DD
export function hoje() {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Data/hora atual. SÓ no ambiente de testes (npm run dev) dá para simular
// outra com ?simular=2027-01-03T18:30 no endereço — para testar os lembretes.
// No site publicado isso não existe.
export function agora() {
  if (import.meta.env.DEV) {
    const s = new URLSearchParams(location.search).get('simular')
    const d = s ? new Date(s) : null
    if (d && !isNaN(d)) return d
  }
  return new Date()
}

export function mesAtual() {
  return hoje().slice(0, 7)
}

// AAAA-MM-DD -> DD/MM/AAAA
export function fmtData(iso) {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function nomeDiaSemana(iso) {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long' })
}

export function somarDias(iso, dias) {
  const [a, m, d] = iso.split('-').map(Number)
  const dt = new Date(a, m - 1, d + dias)
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`
}

// "2026-12" -> { inicio: "2026-12-01", fim: "2026-12-31", dias: 31 }
export function limitesMes(mes) {
  const [a, m] = mes.split('-').map(Number)
  const dias = new Date(a, m, 0).getDate()
  return { inicio: `${mes}-01`, fim: `${mes}-${pad(dias)}`, dias }
}

export function nomeMes(mes) {
  const [a, m] = mes.split('-').map(Number)
  const s = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// Aceita "12,50" ou "12.50"
export function lerNumero(txt) {
  if (typeof txt === 'number') return txt
  const s = String(txt ?? '').trim().replace(/\s/g, '')
  if (!s) return NaN
  const normal = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  return Number(normal)
}

export const arred = (v) => Math.round((Number(v) || 0) * 100) / 100

export function mensagemErro(e) {
  const msg = e?.message || String(e)
  if (msg.includes('Invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (ehErroDeConexao(e)) return 'Sem conexão com a internet — o banco NÃO confirmou o salvamento. Verifique a conexão e tente de novo (não vai duplicar).'
  if (msg.includes('prazo_exige_cliente')) return 'Venda a prazo precisa de um cliente.'
  if (msg.includes('JWT') || msg.includes('not authenticated')) return 'Sua sessão expirou. Saia e entre de novo.'
  return msg
}

// "2 un" / "0,5 kg" / "2,35 kg"
export function fmtQtd(qtd, unidade) {
  const n = Number(qtd)
  const txt = n.toLocaleString('pt-BR', { maximumFractionDigits: unidade === 'kg' ? 3 : 2 })
  return `${txt} ${unidade || 'un'}`
}

export function fmtHora(ts) {
  return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function fmtDataHora(ts) {
  const d = new Date(ts)
  return `${d.toLocaleDateString('pt-BR')} ${fmtHora(ts)}`
}

export function novoId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID()
  // reserva para navegadores antigos
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export const ehErroDeConexao = (e) => {
  const msg = (e?.message || String(e)).toLowerCase()
  return msg.includes('failed to fetch') || msg.includes('network') || msg.includes('load failed')
}
