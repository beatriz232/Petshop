import { supabase } from './supabase'
import { novoId } from './utils'

// Erros que ainda não chegaram ao banco (ex.: estava sem internet) ficam
// guardados no navegador e são enviados assim que der.
const CHAVE = 'petshop-erros-pendentes'
const MAXIMO = 200

const MSG_SALVAR = 'Não foi possível salvar. Verifique a internet e tente de novo.'
const MSG_CARREGAR = 'Não foi possível carregar os dados. Verifique a internet e tente de novo.'

function lerFila() {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || [] } catch { return [] }
}
function gravarFila(fila) {
  try { localStorage.setItem(CHAVE, JSON.stringify(fila.slice(-MAXIMO))) } catch { /* sem espaço: ignora */ }
}

let enviando = false

export async function enviarErrosPendentes() {
  if (enviando || !supabase) return
  const fila = lerFila()
  if (fila.length === 0) return
  enviando = true
  try {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    // ignoreDuplicates: se um envio anterior chegou mas a resposta se perdeu, não duplica
    const { error } = await supabase.from('erros').upsert(fila, { onConflict: 'id', ignoreDuplicates: true })
    if (!error) {
      const enviados = new Set(fila.map((e) => e.id))
      gravarFila(lerFila().filter((e) => !enviados.has(e.id)))
    }
  } catch {
    // continua na fila; tenta de novo depois
  } finally {
    enviando = false
  }
}

// Grava um erro técnico (nunca lança exceção).
export async function registrarErro(tela, acao, erro) {
  try {
    let email = null
    try { email = (await supabase?.auth.getSession())?.data.session?.user.email ?? null } catch { /* ignora */ }
    const e = erro || {}
    gravarFila([
      ...lerFila(),
      {
        id: novoId(),
        ocorrido_em: new Date().toISOString(),
        usuario_email: email,
        tela: tela || null,
        acao: acao || null,
        mensagem: String(e.message || e).slice(0, 4000),
        detalhes: {
          codigo: e.code ?? null,
          detalhe: e.details ?? null,
          dica: e.hint ?? null,
          pilha: e.stack ? String(e.stack).slice(0, 2000) : null,
          online: typeof navigator !== 'undefined' ? navigator.onLine : null,
          endereco: typeof location !== 'undefined' ? location.href : null,
          navegador: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        },
      },
    ])
    enviarErrosPendentes()
  } catch {
    // registrar o erro nunca pode quebrar a tela
  }
}

// Registra o erro e devolve a mensagem clara para mostrar ao usuário.
// tipo: 'salvar' (gravar, excluir, restaurar) ou 'carregar' (ler dados)
export function falha(erro, { tela, acao, tipo = 'salvar' } = {}) {
  registrarErro(tela, acao, erro)
  const msg = erro?.message || String(erro)
  if (msg.includes('prazo_exige_cliente')) return 'Venda a prazo precisa de um cliente.'
  if (msg.includes('estorne_antes_de_cancelar')) return 'Estorne o pagamento antes de cancelar o atendimento.'
  if (msg.includes('JWT') || msg.includes('not authenticated')) return 'Sua sessão expirou. Saia e entre de novo.'
  return tipo === 'carregar' ? MSG_CARREGAR : MSG_SALVAR
}

// Erros inesperados do navegador (fora das telas)
export function capturarErrosGlobais() {
  window.addEventListener('online', enviarErrosPendentes)
  window.addEventListener('error', (ev) => registrarErro('geral', 'erro inesperado', ev.error || ev.message))
  window.addEventListener('unhandledrejection', (ev) => registrarErro('geral', 'erro inesperado', ev.reason))
}
