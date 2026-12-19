export const FORMAS = ['Dinheiro', 'Pix', 'Cartão', 'A prazo']
export const FORMAS_PAGAMENTO = ['Dinheiro', 'Pix', 'Cartão']
export const PORTES = ['Pequeno', 'Médio', 'Grande', 'Gigante']

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const brl = (v) => moeda.format(Number(v) || 0)

const pad = (n) => String(n).padStart(2, '0')

// ---------------------------------------------------------------------------
// DATAS: sempre no fuso de São Paulo, qualquer que seja o fuso do aparelho.
// ---------------------------------------------------------------------------
export const FUSO = 'America/Sao_Paulo'

const partesFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

// Data/hora (Date) -> { ano, mes, dia, hora, minuto } no horário de São Paulo
export function partesSP(d) {
  const p = Object.fromEntries(partesFmt.formatToParts(d).map((x) => [x.type, x.value]))
  return { ano: +p.year, mes: +p.month, dia: +p.day, hora: +p.hour, minuto: +p.minute }
}

// Date -> AAAA-MM-DD no dia de São Paulo
export function diaSP(d) {
  const p = partesSP(d)
  return `${p.ano}-${pad(p.mes)}-${pad(p.dia)}`
}

// Data/hora atual. SÓ no ambiente de testes (npm run dev) dá para simular
// outra com ?simular=2027-01-03T18:30 no endereço (horário de São Paulo) —
// para testar os lembretes e a virada do dia. No site publicado isso não existe.
export function agora() {
  if (import.meta.env.DEV) {
    const s = new URLSearchParams(location.search).get('simular')
    const d = s ? new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}-03:00`) : null
    if (d && !isNaN(d)) return d
  }
  return new Date()
}

// Data de hoje em São Paulo, no formato AAAA-MM-DD
export function hoje() {
  return diaSP(agora())
}

// Hora atual (0 a 23) em São Paulo
export const horaAgora = () => partesSP(agora()).hora

// Instante (ISO) em que começa o dia AAAA-MM-DD em São Paulo — para filtrar created_at
export function inicioDoDiaISO(dia) {
  const [a, m, d] = dia.split('-').map(Number)
  const deslocamento = partesSP(new Date(Date.UTC(a, m - 1, d, 12))).hora - 12 // ex.: -3
  return new Date(Date.UTC(a, m - 1, d, -deslocamento)).toISOString()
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

// "2026-12", -1 -> "2026-11";  "2026-12", 1 -> "2027-01"
export function somarMeses(mes, delta) {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 1 + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

// Segunda-feira da semana do dia (semana de segunda a domingo)
export function inicioDaSemana(dia) {
  const [a, m, d] = dia.split('-').map(Number)
  const ds = new Date(a, m - 1, d).getDay() // 0 = domingo
  return somarDias(dia, -((ds + 6) % 7))
}

const primeiroDia = (mes) => {
  const [a, m] = mes.split('-').map(Number)
  return new Date(a, m - 1, 1)
}

// "2026-12" -> "Dezembro de 2026"
export function nomeMes(mes) {
  const s = primeiroDia(mes).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// "2026-12" -> "dezembro"
export const nomeDoMes = (mes) => primeiroDia(mes).toLocaleDateString('pt-BR', { month: 'long' })

export const arred = (v) => Math.round((Number(v) || 0) * 100) / 100

// ---------------------------------------------------------------------------
// DINHEIRO EM CENTAVOS (inteiros), para a tela calcular exatamente como o banco.
// Números decimais do JavaScript erram no meio centavo (0,5 × 2,01 = 1,00499…),
// então o que o usuário digita é lido como texto direto para inteiro.
// ---------------------------------------------------------------------------

// Lê um número digitado como inteiro na escala pedida (casas=2 → centavos,
// casas=3 → milésimos), arredondando "meio para cima" como o round() do banco.
// Aceita "12,50", "12.50", "1.234,56". NaN se não for um número.
export function lerEscala(txt, casas) {
  const s = String(txt ?? '').trim().replace(/\s/g, '')
  if (!s) return NaN
  const normal = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(normal)
  if (!m || (!m[2] && !m[3])) return NaN
  const [, sinal, inteiro, frac = ''] = m
  const digitos = (frac + '0'.repeat(casas + 1)).slice(0, casas + 1)
  let n = Number(inteiro || '0') * 10 ** casas + Number(digitos.slice(0, casas) || '0')
  if (Number(digitos[casas]) >= 5) n += 1
  return sinal ? -n : n
}

// "12,50" → 1250
export const lerCentavos = (txt) => lerEscala(txt, 2)

// Valor que veio do banco (ex.: 25.9 ou "25.90") → 2590. Exato: o banco guarda 2 casas.
export const emCentavos = (v) => Math.round((Number(v) || 0) * 100)

// 1250 → 12.5 (para gravar no banco ou mostrar com brl)
export const reais = (centavos) => centavos / 100

// Texto para um campo de valor: 1250 → "12,50"
export const campoDeCentavos = (c) => (c / 100).toFixed(2).replace('.', ',')

// Valor que veio do banco → texto do campo: 12.5 → "12,50" (vazio se não houver)
export const campoDeReais = (v) => (v === undefined || v === null ? '' : campoDeCentavos(emCentavos(v)))

// Subtotal igual ao do banco: round(quantidade × preço, 2).
// quantidade em milésimos (0,5 kg = 500), preço em centavos.
export function subtotalCentavos(milesimos, centavos) {
  const p = milesimos * centavos // em 1/100.000 de real (inteiro exato)
  const q = Math.floor(p / 1000)
  return p - q * 1000 >= 500 ? q + 1 : q
}

// Soma valores do banco em centavos e devolve em reais (sem erro de arredondamento)
export const somarReais = (lista, valorDe = (x) => x) =>
  reais(lista.reduce((s, x) => s + emCentavos(valorDe(x)), 0))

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

// Hora (HH:MM) de um instante, no horário de São Paulo
export function fmtHora(ts) {
  return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO })
}

// DD/MM/AAAA HH:MM no horário de São Paulo
export function fmtDataHora(ts) {
  return `${fmtData(diaSP(new Date(ts)))} ${fmtHora(ts)}`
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
