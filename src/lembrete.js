import { supabase } from './supabase'
import { agora, limitesMes } from './utils'
import { falha } from './erros'

// Qual mês o lembrete deve cobrar hoje (ou null):
// último dia do mês → mês atual; dias 1 a 5 → mês anterior.
export function mesDoLembrete() {
  const a = agora()
  const dia = `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, '0')}-${String(a.getDate()).padStart(2, '0')}`
  const mes = dia.slice(0, 7)
  const d = Number(dia.slice(8, 10))
  if (dia === limitesMes(mes).fim) return mes
  if (d <= 5) {
    const [a, m] = mes.split('-').map(Number)
    const ant = new Date(a, m - 2, 1)
    return `${ant.getFullYear()}-${String(ant.getMonth() + 1).padStart(2, '0')}`
  }
  return null
}

export function nomeDoMes(mes) {
  const [a, m] = mes.split('-').map(Number)
  return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' })
}

// true se este usuário já baixou (ou disse que baixou) o relatório do mês
export async function jaBaixou(mes) {
  const { data, error } = await supabase.from('relatorios_baixados').select('id').eq('mes', mes).limit(1)
  if (error) {
    falha(error, { tela: 'Lembrete de relatório', acao: 'verificar lembrete', tipo: 'carregar' })
    return true // na dúvida, não incomoda
  }
  return data.length > 0
}

// Grava no banco e avisa a faixa do topo para sumir
export async function marcarRelatorioBaixado(mes, como) {
  window.dispatchEvent(new CustomEvent('relatorio-baixado', { detail: mes }))
  const { error } = await supabase.from('relatorios_baixados').insert({ mes, como })
  // 23505 = já estava marcado (ex.: em outro aparelho): tudo certo
  if (error && error.code !== '23505') falha(error, { tela: 'Lembrete de relatório', acao: 'marcar relatório baixado' })
}
