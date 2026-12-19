import { useEffect, useState } from 'react'
import { supabase, configurado } from './supabase'
import Login from './pages/Login'
import Vendas from './pages/Vendas'
import BanhoTosa from './pages/BanhoTosa'
import Entregas from './pages/Entregas'
import Mes from './pages/Mes'
import Receber from './pages/Receber'
import Lixeira from './pages/Lixeira'
import Historico from './pages/Historico'
import Relatorios from './pages/Relatorios'
import { enviarErrosPendentes } from './erros'
import { iniciarTempoReal, useConexao } from './realtime'
import StatusSalvamento from './components/StatusSalvamento'
import Avisos from './components/Avisos'
import { mesDoLembrete, nomeDoMes, jaBaixou, marcarRelatorioBaixado } from './lembrete'

const ABAS = [
  { id: 'vendas', nome: 'Vendas' },
  { id: 'banho', nome: 'Banho e Tosa' },
  { id: 'entregas', nome: 'Entregas' },
  { id: 'relatorios', nome: 'Relatórios' },
  { id: 'mes', nome: 'Mês' },
  { id: 'receber', nome: 'A receber' },
  { id: 'lixeira', nome: 'Lixeira' },
  { id: 'historico', nome: 'Histórico' },
]

export default function App() {
  const [sessao, setSessao] = useState(undefined)
  const [aba, setAba] = useState('vendas')
  const [mesAberto, setMesAberto] = useState(null) // mês pedido pelo lembrete
  const conectado = useConexao()
  const lembrete = useLembrete(sessao)

  useEffect(() => {
    if (!configurado) return
    supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((_ev, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  // erros guardados no navegador (ex.: sem internet) vão para o banco ao entrar
  useEffect(() => { if (sessao) enviarErrosPendentes() }, [sessao])

  // atualização automática enquanto estiver logado
  const logado = Boolean(sessao)
  useEffect(() => { if (logado) return iniciarTempoReal() }, [logado])

  function irPara(id) {
    setAba(id)
    if (id !== 'relatorios') setMesAberto(null)
  }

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
              onClick={() => irPara(a.id)}
            >
              {a.nome}
            </button>
          ))}
        </nav>
        <StatusSalvamento className="so-celular" />
        <button className="sair" onClick={() => supabase.auth.signOut()} title={sessao.user.email}>
          Sair
        </button>
      </header>
      {!conectado && navigator.onLine && <div className="faixa-conexao" role="status">Atualização automática reconectando…</div>}
      {lembrete.mes && (
        <div className="faixa-lembrete" role="status">
          <span>📋 Já baixou o relatório de <b>{nomeDoMes(lembrete.mes)}</b>? É sua cópia de segurança.</span>
          <div className="faixa-botoes">
            <button className="primario" onClick={() => { setMesAberto(lembrete.mes); setAba('relatorios') }}>Baixar agora</button>
            <button onClick={() => marcarRelatorioBaixado(lembrete.mes, 'ja_baixei')}>Já baixei</button>
          </div>
        </div>
      )}
      <main className="conteudo">
        {aba === 'vendas' && <Vendas />}
        {aba === 'banho' && <BanhoTosa />}
        {aba === 'entregas' && <Entregas />}
        {aba === 'mes' && <Mes />}
        {aba === 'relatorios' && <Relatorios key={mesAberto || 'padrao'} mesInicial={mesAberto} />}
        {aba === 'receber' && <Receber />}
        {aba === 'lixeira' && <Lixeira />}
        {aba === 'historico' && <Historico />}
      </main>
      <footer className="rodape"><StatusSalvamento /></footer>
      <Avisos />
    </div>
  )
}

// Faixa "Já baixou o relatório?": último dia do mês e 5 primeiros dias do seguinte
function useLembrete(sessao) {
  const [mes, setMes] = useState(null)
  const logado = Boolean(sessao)

  useEffect(() => {
    if (!logado) return setMes(null)
    let cancelado = false
    async function verificar() {
      const alvo = mesDoLembrete()
      if (!alvo) return setMes(null)
      const ok = await jaBaixou(alvo)
      if (!cancelado) setMes(ok ? null : alvo)
    }
    verificar()
    const someSe = (ev) => setMes((m) => (m === ev.detail ? null : m))
    const aoVoltar = () => { if (document.visibilityState === 'visible') verificar() }
    window.addEventListener('relatorio-baixado', someSe)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      cancelado = true
      window.removeEventListener('relatorio-baixado', someSe)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [logado])

  return { mes }
}
