import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configurado = Boolean(url && key)

export const supabase = configurado ? createClient(url, key) : null

// Busca todas as linhas, contornando o limite de 1000 por consulta do Supabase.
// `montar` recebe nada e devolve uma consulta nova (sem .range).
export async function buscarTudo(montar) {
  const passo = 1000
  let de = 0
  let todos = []
  while (true) {
    const { data, error } = await montar().range(de, de + passo - 1)
    if (error) throw error
    todos = todos.concat(data)
    if (data.length < passo) return todos
    de += passo
  }
}
