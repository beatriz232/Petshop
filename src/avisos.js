import { useEffect, useState } from 'react'

// Avisos pequenos no canto da tela ("✓ Venda de R$ 53,00 salva"), que somem sozinhos.
let avisos = []
let proximoId = 1
const ouvintes = new Set()
const publicar = () => ouvintes.forEach((fn) => fn(avisos))

export function fecharAviso(id) {
  avisos = avisos.filter((a) => a.id !== id)
  publicar()
}

// opcoes: { duracao (ms), detalhe (texto menor), comoAbrirPlanilhas (mostra o link) }
export function avisar(texto, opcoes = {}) {
  const id = proximoId++
  avisos = [...avisos.slice(-3), { id, texto, ...opcoes }] // no máximo 4 na tela
  publicar()
  setTimeout(() => fecharAviso(id), opcoes.duracao || 3000)
  return id
}

export function avisarPlanilhaBaixada(nomeArquivo) {
  avisar('✓ Planilha baixada', { detalhe: nomeArquivo, duracao: 4000, comoAbrirPlanilhas: true })
}

export function useAvisos() {
  const [lista, setLista] = useState(avisos)
  useEffect(() => {
    ouvintes.add(setLista)
    setLista(avisos)
    return () => ouvintes.delete(setLista)
  }, [])
  return lista
}
