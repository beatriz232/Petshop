import { useEffect, useState } from 'react'
import { supabase, configurado } from './supabase'
import Login from './pages/Login'
import Vendas from './pages/Vendas'
import Mes from './pages/Mes'
import Receber from './pages/Receber'
import Lixeira from './pages/Lixeira'
import Historico from './pages/Historico'
import { enviarErrosPendentes } from './erros'

const ABAS = [
  { id: 'vendas', nome: 'Vendas' },
  { id: 'mes', nome: 'Mês' },
  { id: 'receber', nome: 'A receber' },
  { id: 'lixeira', nome: 'Lixeira' },
  { id: 'historico', nome: 'Histórico' },
]

export default function App() {
  const [sessao, setSessao] = useState(undefined)
  const [aba, setAba] = useState('vendas')

  useEffect(() => {
    if (!configurado) return
    supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((_ev, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  // erros guardados no navegador (ex.: sem internet) vão para o banco ao entrar
  useEffect(() => { if (sessao) enviarErrosPendentes() }, [sessao])

  if (!configurado) {
    return (
      <div className="centro">
        <div className="cartao">
          <h2>Configuração pendente</h2>
          <p>
            Defina <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> no arquivo{' '}
            <code>.env</code> (ou nas variáveis de ambiente da Vercel) e reinicie o sistema.
          </p>
        </div>
      </div>
    )
  }

  if (sessao === undefined) return <div className="centro">Carregando…</div>
  if (!sessao) return <Login />

  return (
    <div className="app">
      <header className="topo">
        <div className="marca">🐾 Pet Shop</div>
        <nav className="abas">
          {ABAS.map((a) => (
            <button
              key={a.id}
              className={aba === a.id ? 'aba ativa' : 'aba'}
              onClick={() => setAba(a.id)}
            >
              {a.nome}
            </button>
          ))}
        </nav>
        <button className="sair" onClick={() => supabase.auth.signOut()} title={sessao.user.email}>
          Sair
        </button>
      </header>
      <main className="conteudo">
        {aba === 'vendas' && <Vendas />}
        {aba === 'mes' && <Mes />}
        {aba === 'receber' && <Receber />}
        {aba === 'lixeira' && <Lixeira />}
        {aba === 'historico' && <Historico />}
      </main>
    </div>
  )
}
