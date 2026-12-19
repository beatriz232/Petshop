import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { registrarErro } from './erros'

// Uma única conexão de tempo real para o sistema todo. Cada tela diz quais
// tabelas lhe interessam (useAtualizacao) e recarrega seus dados, em
// silêncio, quando algo muda nelas — em qualquer aparelho.

const ouvintes = new Set()       // { tabelas: Set<string> | null, disparar: () => void }
const ouvintesConexao = new Set()
let conectado = true
let canal = null
let tentativas = 0
let timerReconectar = null
let timerAviso = null
let ativo = false
let perdeu = false // houve queda desde a última conexão?

function avisarConexao(valor) {
  if (valor === conectado) return
  conectado = valor
  ouvintesConexao.forEach((fn) => fn(valor))
}

function recarregarTudo() {
  ouvintes.forEach((o) => o.disparar())
}

function aoMudar(payload) {
  const tabela = payload.table
  ouvintes.forEach((o) => { if (!o.tabelas || o.tabelas.has(tabela)) o.disparar() })
}

// Só mostra o aviso se ficar fora por mais de 3 s (evita piscar)
function marcarDesconectado() {
  perdeu = true
  if (timerAviso || !conectado) return
  timerAviso = setTimeout(() => { timerAviso = null; avisarConexao(false) }, 3000)
}

function marcarConectado() {
  clearTimeout(timerAviso)
  timerAviso = null
  avisarConexao(true)
  if (perdeu) recarregarTudo() // pega o que mudou enquanto estava fora
  perdeu = false
}

function assinar() {
  if (!ativo) return
  const meu = supabase
    .channel('petshop-mudancas')
    .on('postgres_changes', { event: '*', schema: 'public' }, aoMudar)
  canal = meu
  meu.subscribe((status, err) => {
      if (meu !== canal) return // canal antigo, já substituído
      if (status === 'SUBSCRIBED') {
        tentativas = 0
        marcarConectado()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        marcarDesconectado()
        if (err && navigator.onLine) registrarErro('tempo real', `conexão (${status})`, err)
        reconectarDepois()
      } else if (status === 'CLOSED' && ativo) {
        marcarDesconectado()
        reconectarDepois()
      }
    })
}

function reconectarDepois() {
  if (timerReconectar || !ativo) return
  const espera = Math.min(30000, 2000 * 2 ** tentativas) // 2s, 4s, 8s ... até 30s
  tentativas += 1
  timerReconectar = setTimeout(async () => {
    timerReconectar = null
    if (!ativo) return
    const velho = canal
    canal = null
    if (velho) await supabase.removeChannel(velho)
    assinar()
  }, espera)
}

const aoFicarOffline = () => marcarDesconectado()
const aoFicarOnline = () => { tentativas = 0; reconectarDepois() }
// No celular a conexão "dorme" com a tela apagada: ao voltar, atualiza tudo
const aoVoltarParaTela = () => { if (document.visibilityState === 'visible' && navigator.onLine) recarregarTudo() }

// Chamado pelo App quando o usuário entra; devolve a função para parar.
export function iniciarTempoReal() {
  ativo = true
  tentativas = 0
  perdeu = false
  if (!navigator.onLine) marcarDesconectado()
  assinar()
  window.addEventListener('offline', aoFicarOffline)
  window.addEventListener('online', aoFicarOnline)
  document.addEventListener('visibilitychange', aoVoltarParaTela)
  return () => {
    ativo = false
    clearTimeout(timerReconectar)
    clearTimeout(timerAviso)
    timerReconectar = timerAviso = null
    window.removeEventListener('offline', aoFicarOffline)
    window.removeEventListener('online', aoFicarOnline)
    document.removeEventListener('visibilitychange', aoVoltarParaTela)
    if (canal) supabase.removeChannel(canal)
    canal = null
    avisarConexao(true)
  }
}

// Tela: recarrega (em silêncio) quando alguma das tabelas mudar.
// tabelas = null → qualquer tabela. Junta várias mudanças seguidas numa só recarga.
export function useAtualizacao(tabelas, recarregar) {
  const fnRef = useRef(recarregar)
  fnRef.current = recarregar
  const chave = tabelas ? tabelas.join(',') : '*'

  useEffect(() => {
    let timer = null
    const ouvinte = {
      tabelas: chave === '*' ? null : new Set(chave.split(',')),
      disparar: () => {
        clearTimeout(timer)
        timer = setTimeout(() => fnRef.current(), 400)
      },
    }
    ouvintes.add(ouvinte)
    return () => { clearTimeout(timer); ouvintes.delete(ouvinte) }
  }, [chave])
}

export function useConexao() {
  const [ok, setOk] = useState(conectado)
  useEffect(() => {
    ouvintesConexao.add(setOk)
    setOk(conectado)
    return () => ouvintesConexao.delete(setOk)
  }, [])
  return ok
}
