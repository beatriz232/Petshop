import { useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo } from '../supabase'
import ClienteForm from '../components/ClienteForm'
import ClienteDetalhe from './ClienteDetalhe'
import { brl, fmtData, somarReais } from '../utils'
import { falha } from '../erros'
import { useAtualizacao } from '../realtime'

export default function Receber() {
  const [clientes, setClientes] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [todos, setTodos] = useState(false)
  const [aberto, setAberto] = useState(null)
  const [novo, setNovo] = useState(false)

  async function carregar(silencioso = false) {
    if (!silencioso) setCarregando(true)
    setErro('')
    try {
      const linhas = await buscarTudo(() =>
        supabase.from('saldo_clientes').select('*').order('nome').order('id')
      )
      setClientes(linhas)
    } catch (e) {
      setErro(falha(e, { tela: 'A receber', acao: 'carregar clientes', tipo: 'carregar' }))
    }
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [])
  useAtualizacao(['clientes', 'vendas', 'pagamentos', 'agendamentos'], () => carregar(true))

  const devendo = useMemo(() => clientes.filter((c) => Number(c.saldo) > 0.004), [clientes])
  const totalReceber = somarReais(devendo, (c) => c.saldo)

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    const digitos = termo.replace(/\D/g, '')
    const base = todos || termo ? clientes : devendo
    const filtrada = !termo
      ? base
      : base.filter((c) =>
          c.nome.toLowerCase().includes(termo) ||
          (digitos && (c.telefone || '').replace(/\D/g, '').includes(digitos))
        )
    return [...filtrada].sort((a, b) => Number(b.saldo) - Number(a.saldo) || a.nome.localeCompare(b.nome))
  }, [clientes, devendo, busca, todos])

  if (aberto) {
    return (
      <ClienteDetalhe
        clienteId={aberto}
        onVoltar={() => { setAberto(null); carregar() }}
      />
    )
  }

  return (
    <div className="pilha">
      <div className="numeros">
        <div className="cartao numero destaque-num">
          <span>Total a receber</span>
          <strong>{brl(totalReceber)}</strong>
        </div>
        <div className="cartao numero">
          <span>Clientes devendo</span>
          <strong>{devendo.length}</strong>
        </div>
      </div>

      <div className="cartao">
        <div className="com-botao">
          <input
            type="search"
            placeholder="Buscar por nome ou telefone"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <button className="primario" onClick={() => setNovo(true)}>+ Cliente</button>
        </div>
        <label className="checagem">
          <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
          Mostrar também clientes sem dívida
        </label>

        {erro && <p className="erro">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}
        {carregando ? (
          <p className="sub">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="sub">{busca ? 'Nenhum cliente encontrado.' : 'Nenhum cliente devendo. 🎉'}</p>
        ) : (
          <ul className="lista-clientes">
            {lista.map((c) => (
              <li key={c.id}>
                <button onClick={() => setAberto(c.id)}>
                  <div>
                    <strong>{c.nome}</strong>
                    <small>{c.telefone || 'sem telefone'}</small>
                    <small>Último pagamento: {c.ultimo_pagamento ? fmtData(c.ultimo_pagamento) : 'nenhum'}</small>
                  </div>
                  <span className={Number(c.saldo) > 0.004 ? 'saldo devendo' : 'saldo ok'}>{brl(c.saldo)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {novo && (
        <ClienteForm
          onCancelar={() => setNovo(false)}
          onSalvo={(c) => { setNovo(false); carregar(); setAberto(c.id) }}
        />
      )}
    </div>
  )
}
