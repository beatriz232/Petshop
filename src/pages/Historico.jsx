import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase, buscarTudo } from '../supabase'
import { brl, hoje, fmtData, fmtDataHora, somarDias, inicioDoDiaISO } from '../utils'
import { falha } from '../erros'
import { useAtualizacao } from '../realtime'

const TABELAS = {
  vendas: 'Venda',
  pagamentos: 'Pagamento',
  clientes: 'Cliente',
  animais: 'Animal',
  agendamentos: 'Banho e tosa',
  precos_banho_tosa: 'Preço de banho e tosa',
  entregas: 'Entrega',
}

const ACOES = {
  'criação': { nome: 'Criação', classe: '' },
  'edição': { nome: 'Edição', classe: 'prazo' },
  'exclusão': { nome: 'Exclusão (foi para a Lixeira)', classe: 'perigo-etq' },
  'restauração': { nome: 'Restauração (saiu da Lixeira)', classe: 'ok-etq' },
  'apagado': { nome: 'Apagado pelo painel do Supabase', classe: 'perigo-etq' },
}

const CAMPOS = {
  nome: 'Nome',
  telefone: 'Telefone',
  endereco: 'Endereço',
  bairro: 'Bairro',
  ponto_referencia: 'Ponto de referência',
  data: 'Data',
  forma_pagamento: 'Forma de pagamento',
  total: 'Total',
  valor: 'Valor',
  cliente_id: 'Cliente',
  porte: 'Porte',
  raca: 'Raça',
  observacoes: 'Observações',
  excluido_em: 'Excluído em',
  animal_id: 'Animal',
  horario: 'Horário',
  servicos: 'Serviços',
  servico_outro: 'Outro serviço',
  busca_entrega: 'Busca e entrega',
  taxa_busca: 'Taxa de busca e entrega',
  status: 'Status',
  data_pagamento: 'Data do pagamento',
  chave: 'Preço de',
  venda_id: 'Venda',
  taxa: 'Taxa de entrega',
  horario_desejado: 'Horário desejado',
  troco_para: 'Troco para',
  saiu_em: 'Saiu para entrega às',
  entregue_em: 'Entregue às',
  cancelada_em: 'Cancelada às',
  estorno_forma: 'Pagamento estornado (forma)',
  estorno_data: 'Pagamento estornado (data)',
  estornado_em: 'Estornado em',
}

// Estorno de banho e tosa aparece como "edição" no banco: dá um nome claro
function acaoDe(h) {
  if (h.tabela === 'agendamentos' && h.acao === 'edição') {
    if (h.antes?.forma_pagamento && !h.depois?.forma_pagamento && h.depois?.estornado_em)
      return { nome: 'Estorno de pagamento (foi para a Lixeira)', classe: 'perigo-etq' }
    if (h.antes?.estornado_em && !h.depois?.estornado_em && h.depois?.forma_pagamento)
      return { nome: 'Pagamento restaurado (saiu da Lixeira)', classe: 'ok-etq' }
  }
  return ACOES[h.acao] || { nome: h.acao, classe: '' }
}

const OCULTOS = new Set(['id', 'created_at', 'itens'])

const rotulo = (campo) => CAMPOS[campo] || campo.replace(/_id$/, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())


export default function Historico() {
  const [visao, setVisao] = useState('alteracoes')
  const [de, setDe] = useState(hoje())
  const [ate, setAte] = useState(hoje())
  const [clienteId, setClienteId] = useState('')
  const [clientes, setClientes] = useState([])
  const [linhas, setLinhas] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  const nomesClientes = useMemo(() => new Map(clientes.map((c) => [c.id, c.nome])), [clientes])
  const [nomesAnimais, setNomesAnimais] = useState(new Map())
  const [erroNomes, setErroNomes] = useState('')

  // nomes de clientes e animais (para mostrar no lugar dos códigos)
  const carregarNomes = useCallback(async () => {
    setErroNomes('')
    const [c, a] = await Promise.allSettled([
      buscarTudo(() => supabase.from('clientes').select('id, nome, telefone').order('nome').order('id')),
      buscarTudo(() => supabase.from('animais').select('id, nome').order('id')),
    ])
    if (c.status === 'fulfilled') setClientes(c.value)
    else falha(c.reason, { tela: 'Histórico', acao: 'carregar clientes', tipo: 'carregar' })
    if (a.status === 'fulfilled') setNomesAnimais(new Map(a.value.map((x) => [x.id, x.nome])))
    else falha(a.reason, { tela: 'Histórico', acao: 'carregar animais', tipo: 'carregar' })
    if (c.status === 'rejected' || a.status === 'rejected') {
      setErroNomes('Não foi possível carregar os nomes de clientes e animais (verifique a internet).')
    }
  }, [])
  useEffect(() => { carregarNomes() }, [carregarNomes])

  const pedido = useRef(0)

  const carregar = useCallback(async (silencioso = false) => {
    if (!de || !ate) return
    if (de > ate) return setErro('A data inicial é depois da data final.')
    const meu = ++pedido.current
    if (!silencioso) setCarregando(true)
    setErro('')
    const inicio = inicioDoDiaISO(de) // dias de São Paulo
    const fim = inicioDoDiaISO(somarDias(ate, 1))
    try {
      let novas
      if (visao === 'alteracoes') {
        novas = await buscarTudo(() => {
          let q = supabase
            .from('historico')
            .select('id, created_at, usuario_email, tabela, registro_id, acao, cliente_id, antes, depois')
            .gte('created_at', inicio).lt('created_at', fim)
          if (clienteId) q = q.eq('cliente_id', clienteId)
          return q.order('created_at', { ascending: false }).order('id')
        })
      } else {
        novas = await buscarTudo(() =>
          supabase
            .from('erros')
            .select('*')
            .gte('ocorrido_em', inicio).lt('ocorrido_em', fim)
            .order('ocorrido_em', { ascending: false }).order('id')
        )
      }
      if (meu !== pedido.current) return
      setLinhas(novas)
    } catch (e) {
      if (meu !== pedido.current) return
      setLinhas([])
      setErro(falha(e, { tela: 'Histórico', acao: `carregar ${visao}`, tipo: 'carregar' }))
    }
    setCarregando(false)
  }, [visao, de, ate, clienteId])

  useEffect(() => { carregar() }, [carregar])
  // qualquer mudança gera um registro novo no histórico
  useAtualizacao(null, () => { if (visao === 'alteracoes') carregar(true) })

  function valor(campo, v) {
    if (v === null || v === undefined || v === '') return '—'
    if (campo === 'cliente_id') return nomesClientes.get(v) || '(cliente não encontrado)'
    if (campo === 'venda_id') return `nº ${String(v).slice(0, 8)}`
    if (campo === 'animal_id') return nomesAnimais.get(v) || '(animal não encontrado)'
    if (campo === 'chave') return v === 'taxa_busca' ? 'Taxa de busca e entrega' : v.replace('|', ' — ')
    if (campo === 'horario') return String(v).slice(0, 5)
    if (typeof v === 'boolean') return v ? 'Sim' : 'Não'
    if (/^(total|valor|preco|subtotal|taxa|troco)/.test(campo) && isFinite(Number(v))) return brl(v)
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtData(v)
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return fmtDataHora(v)
    if (Array.isArray(v)) return v.join(', ')
    if (typeof v === 'object') return JSON.stringify(v)
    return String(v)
  }

  function campos(linha) {
    return Object.keys(linha || {}).filter((k) => !OCULTOS.has(k))
  }

  function Itens({ itens }) {
    if (!itens?.length) return null
    return (
      <ul className="itens-venda">
        {itens.map((i, n) => (
          <li key={n}>
            <span>{Number(i.quantidade).toLocaleString('pt-BR')} {i.unidade} {i.produto} <small>× {brl(i.preco_unitario)}</small></span>
            <span>{brl(i.subtotal)}</span>
          </li>
        ))}
      </ul>
    )
  }

  function Detalhe({ h }) {
    if (h.acao === 'edição') {
      const mudou = campos(h.depois).filter((k) => JSON.stringify(h.antes?.[k]) !== JSON.stringify(h.depois?.[k]))
      return (
        <table className="tabela mudancas">
          <thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
          <tbody>
            {mudou.map((k) => (
              <tr key={k}>
                <td>{rotulo(k)}</td>
                <td className="antes">{valor(k, h.antes?.[k])}</td>
                <td className="depois">{valor(k, h.depois?.[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )
    }
    const linha = h.depois || h.antes
    return (
      <>
        <dl className="dados-cliente">
          {campos(linha).filter((k) => linha[k] !== null && linha[k] !== '').map((k) => (
            <FragmentoCampo key={k} titulo={rotulo(k)} texto={valor(k, linha[k])} />
          ))}
        </dl>
        <Itens itens={linha?.itens} />
      </>
    )
  }

  return (
    <div className="pilha">
      <div className="cartao">
        <h2>Histórico</h2>
        <div className="opcoes-forma">
          <button className={visao === 'alteracoes' ? 'sel' : ''} onClick={() => setVisao('alteracoes')}>Alterações</button>
          <button className={visao === 'erros' ? 'sel' : ''} onClick={() => setVisao('erros')}>Erros registrados</button>
        </div>
        <div className="grade-filtros">
          <label>
            De
            <input type="date" value={de} onChange={(e) => e.target.value && setDe(e.target.value)} />
          </label>
          <label>
            Até
            <input type="date" value={ate} onChange={(e) => e.target.value && setAte(e.target.value)} />
          </label>
        </div>
        <div className="atalhos">
          <button className="secundario" onClick={() => { setDe(hoje()); setAte(hoje()) }}>Hoje</button>
          <button className="secundario" onClick={() => { setDe(somarDias(hoje(), -6)); setAte(hoje()) }}>Últimos 7 dias</button>
          <button className="secundario" onClick={() => { setDe(somarDias(hoje(), -29)); setAte(hoje()) }}>Últimos 30 dias</button>
        </div>
        {visao === 'alteracoes' && (
          <label>
            Cliente
            <select value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              <option value="">Todos os clientes</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>{c.nome}{c.telefone ? ` · ${c.telefone}` : ''}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {erro && <p className="erro">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}
      {erroNomes && <p className="erro">{erroNomes} <button className="link" onClick={carregarNomes}>Tentar de novo</button></p>}

      <div className="cartao">
        <h3>
          {visao === 'alteracoes' ? 'Alterações' : 'Erros'} de {fmtData(de)}{de !== ate ? ` a ${fmtData(ate)}` : ''}
          {!carregando && ` (${linhas.length})`}
        </h3>
        {carregando ? (
          <p className="sub">Carregando…</p>
        ) : linhas.length === 0 ? (
          <p className="sub">{visao === 'alteracoes' ? 'Nenhuma alteração neste período.' : 'Nenhum erro neste período. 🎉'}</p>
        ) : visao === 'alteracoes' ? (
          <ul className="historico">
            {linhas.map((h) => (
              <li key={h.id}>
                <div className="hist-topo">
                  <span>
                    <strong>{TABELAS[h.tabela] || h.tabela}</strong>{' '}
                    <span className={`etiqueta ${acaoDe(h).classe}`}>{acaoDe(h).nome}</span>
                  </span>
                  <small className="sub">{fmtDataHora(h.created_at)}</small>
                </div>
                <small className="sub">
                  por {h.usuario_email || 'painel do Supabase'}
                  {h.cliente_id && h.tabela !== 'clientes' && <> · cliente: {nomesClientes.get(h.cliente_id) || '—'}</>}
                </small>
                <div className="hist-corpo"><Detalhe h={h} /></div>
                <details className="tecnico">
                  <summary>Dados completos</summary>
                  <pre>{JSON.stringify({ registro_id: h.registro_id, antes: h.antes, depois: h.depois }, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="historico">
            {linhas.map((e) => (
              <li key={e.id}>
                <div className="hist-topo">
                  <span><strong>{e.tela || '—'}</strong>{e.acao && <> · {e.acao}</>}</span>
                  <small className="sub">{fmtDataHora(e.ocorrido_em)}</small>
                </div>
                <small className="sub">usuário: {e.usuario_email || '—'}</small>
                <p className="msg-tecnica">{e.mensagem}</p>
                <details className="tecnico">
                  <summary>Detalhes técnicos</summary>
                  <pre>{JSON.stringify(e.detalhes, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function FragmentoCampo({ titulo, texto }) {
  return (
    <>
      <dt>{titulo}</dt>
      <dd>{texto}</dd>
    </>
  )
}
