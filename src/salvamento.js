import { useCallback, useEffect, useRef, useState } from 'react'
import { falha } from './erros'
import { avisar } from './avisos'

// Acompanha TODAS as gravações no banco, para o indicador real de salvamento:
// "⏳ Salvando…" → "✓ Salvo às HH:MM" (só depois da confirmação do banco)
// ou "⚠️ Não foi salvo — Tentar de novo".

let estado = {
  pendentes: 0,         // gravações em andamento
  ultimoSalvo: null,    // Date da última gravação CONFIRMADA pelo banco
  falhas: [],           // [{ chave, mensagem, repetir }]
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
}
const ouvintes = new Set()

function mudar(parcial) {
  estado = { ...estado, ...parcial }
  ouvintes.forEach((fn) => fn(estado))
}

/**
 * Faz uma gravação no Supabase passando pelo indicador.
 * - executar: () => Promise com o resultado do Supabase ({ data, error })
 * - aoConcluir(data): o que fazer depois que o banco confirmou (limpar formulário etc.)
 * - aviso: texto (ou função que recebe data) do aviso de confirmação
 * - chave: identifica a operação (uma nova tentativa com a mesma chave substitui a falha)
 * - ignorarCodigos: erros que significam "já estava salvo" (ex.: '23505')
 * - repetir(op): o que o "Tentar de novo" faz. Formulários passam a função de
 *   useRepetirComDadosAtuais, para gravar os dados ATUAIS da tela (e não os da
 *   tentativa que falhou). Sem repetir, repete a mesma gravação (ex.: excluir).
 * Nunca limpa nada em caso de erro: devolve { ok: false, mensagem } para a tela mostrar.
 */
export async function gravar(op) {
  const { executar, aoConcluir, aviso, tela, acao, ignorarCodigos = [] } = op
  const chave = op.chave || `${tela}:${acao}`

  mudar({ pendentes: estado.pendentes + 1 })
  let resultado
  try {
    resultado = await executar()
  } catch (e) {
    resultado = { error: e }
  }
  const erro = resultado?.error && !ignorarCodigos.includes(resultado.error.code) ? resultado.error : null
  mudar({ pendentes: Math.max(0, estado.pendentes - 1) })

  if (erro) {
    const mensagem = falha(erro, { tela, acao })
    mudar({
      falhas: [
        ...estado.falhas.filter((f) => f.chave !== chave),
        { chave, mensagem, repetir: op.repetir ? () => op.repetir(op) : () => gravar(op) },
      ],
    })
    return { ok: false, erro, mensagem }
  }

  mudar({ ultimoSalvo: new Date(), falhas: estado.falhas.filter((f) => f.chave !== chave) })
  const texto = typeof aviso === 'function' ? aviso(resultado?.data) : aviso
  if (texto) avisar(texto)
  try { aoConcluir?.(resultado?.data) } catch { /* a tela pode ter sido fechada */ }
  return { ok: true, data: resultado?.data }
}

// "Tentar de novo": repete todas as gravações que falharam, com os mesmos dados
export function tentarDeNovo() {
  estado.falhas.forEach((f) => f.repetir())
}

// Para formulários: devolve a função a passar em gravar({ repetir }).
// "Tentar de novo" chama de novo o salvar da tela, que lê o formulário como
// está AGORA. Se a tela já foi fechada, repete a última tentativa (que era o
// último conteúdo do formulário).
export function useRepetirComDadosAtuais(salvar) {
  const salvarAtual = useRef(salvar)
  useEffect(() => { salvarAtual.current = salvar })
  const montado = useRef(false)
  useEffect(() => {
    montado.current = true
    return () => { montado.current = false }
  }, [])
  return useCallback((op) => (montado.current ? salvarAtual.current() : gravar(op)), [])
}

export function useSalvamento() {
  const [s, setS] = useState(estado)
  useEffect(() => {
    ouvintes.add(setS)
    setS(estado)
    return () => ouvintes.delete(setS)
  }, [])
  return s
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => mudar({ online: true }))
  window.addEventListener('offline', () => mudar({ online: false }))

  // Aviso do navegador ao sair com gravação em andamento ou que falhou
  window.addEventListener('beforeunload', (ev) => {
    if (estado.pendentes > 0 || estado.falhas.length > 0) {
      ev.preventDefault()
      ev.returnValue = ''
    }
  })
}
