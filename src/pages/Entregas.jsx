import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { brl, hoje, fmtData, fmtHora, fmtQtd, nomeDiaSemana, somarDias, somarReais } from '../utils'
import { falha } from '../erros'
import { gravar } from '../salvamento'
import { useAtualizacao } from '../realtime'
import { linkWhatsApp } from '../banhotosa'
import { useHoje } from '../hoje'
import {
  STATUS_ENTREGA, enderecoCompleto, linkMapa, mensagemSaiu, trocoDe, classeStatusEntrega,
  textoParaEntregador, copiarTexto,
} from '../entregas'

const CAMPOS = `id, venda_id, cliente_id, telefone, endereco, bairro, ponto_referencia, taxa, horario_desejado,
  observacoes, troco_para, status, saiu_em, entregue_em, cancelada_em, created_at,
  clientes(nome),
  vendas!inner(id, data, forma_pagamento, total, created_at, excluido_em,
    itens_venda(id, produto, quantidade, unidade, subtotal, created_at))`

const ORDEM = Object.fromEntries(STATUS_ENTREGA.map((s, i) => [s, i]))
const ordenar = (a, b) =>
  ORDEM[a.status] - ORDEM[b.status] ||
  a.vendas.data.localeCompare(b.vendas.data) ||
  a.created_at.localeCompare(b.created_at)

export default function Entregas() {
  const [filtro, setFiltro] = useState('hoje') // hoje | dia | pendentes
  const [dia, setDia] = useState(hoje())
  const [lista, setLista] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [mudando, setMudando] = useState(null)
  const [copiado, setCopiado] = useState(null)
  const pedido = useRef(0)

  const diaDeHoje = useHoje() // acompanha a virada do dia
  const diaFiltro = filtro === 'hoje' ? diaDeHoje : dia

  const carregar = useCallback(async (silencioso = false) => {
    const meu = ++pedido.current
    if (!silencioso) setCarregando(true)
    setErro('')
    let q = supabase.from('entregas').select(CAMPOS).is('vendas.excluido_em', null)
    if (filtro === 'pendentes') q = q.in('status', ['Pendente', 'Saiu para entrega'])
    else q = q.eq('vendas.data', diaFiltro)
    const { data, error } = await q.order('created_at')
    if (meu !== pedido.current) return
    setCarregando(false)
    if (error) return setErro(falha(error, { tela: 'Entregas', acao: `carregar (${filtro})`, tipo: 'carregar' }))
    setLista(data.sort(ordenar))
  }, [filtro, diaFiltro])

  useEffect(() => { carregar() }, [carregar])
  useAtualizacao(['entregas', 'vendas', 'itens_venda', 'clientes'], () => carregar(true))

  async function mudarStatus(e, status) {
    if (status === e.status) return
    if (status === 'Cancelada' && !confirm(
      `Cancelar a entrega de ${e.clientes?.nome}?\n\n` +
      (Number(e.taxa) > 0 ? `A taxa de entrega (${brl(e.taxa)}) sai do total da venda.\n\n` : '') +
      'Isso cancela só a ENTREGA. Se a venda também não aconteceu, exclua a venda na aba Vendas.'
    )) return
    setMudando(e.id)
    await gravar({
      chave: `status-entrega:${e.id}`,
      tela: 'Entregas',
      acao: `mudar status para ${status}`,
      executar: () => supabase.from('entregas').update({ status }).eq('id', e.id),
      aviso: `✓ Entrega de ${e.clientes?.nome || 'cliente'}: ${status}`,
      aoConcluir: () => carregar(true),
    })
    setMudando(null)
  }

  async function copiar(e) {
    const ok = await copiarTexto(textoParaEntregador(e, e.vendas, e.clientes?.nome))
    if (!ok) return alert('Não foi possível copiar. Selecione e copie o texto manualmente.')
    setCopiado(e.id)
    setTimeout(() => setCopiado((c) => (c === e.id ? null : c)), 2500)
  }

  const ativas = lista.filter((e) => e.status !== 'Cancelada')
  const contagem = Object.fromEntries(STATUS_ENTREGA.map((s) => [s, lista.filter((e) => e.status === s).length]))
  const totalAtivas = somarReais(ativas, (e) => e.vendas.total)

  function cartao(e) {
    const v = e.vendas
    const troco = trocoDe(e, v.total)
    const mapa = linkMapa(e)
    const wpp = linkWhatsApp(e.telefone, mensagemSaiu(e.clientes?.nome))
    const itens = [...v.itens_venda].sort((a, b) => a.created_at.localeCompare(b.created_at))
    return (
      <li key={e.id} className={`agendamento ${e.status === 'Cancelada' ? 'cancelado' : ''}`}>
        <div className="venda-topo">
          <span className="hora-grande">{e.horario_desejado || fmtHora(v.created_at)}</span>
          {!e.horario_desejado && <small className="sub">pedido</small>}
          {filtro === 'pendentes' && <span className="sub">{fmtData(v.data)}</span>}
          <span className={`etiqueta ${classeStatusEntrega(e.status)} status-dir`}>{e.status}</span>
        </div>
        <div className="ag-animal">👤 <strong>{e.clientes?.nome}</strong> · {e.telefone || 'sem telefone'}</div>
        <div>📍 {enderecoCompleto(e)}</div>
        {e.ponto_referencia && <div className="cliente">Referência: {e.ponto_referencia}</div>}

        <ul className="itens-venda">
          {itens.map((i) => (
            <li key={i.id}><span>{fmtQtd(i.quantidade, i.unidade)} {i.produto}</span><span>{brl(i.subtotal)}</span></li>
          ))}
          {Number(e.taxa) > 0 && (e.status === 'Cancelada'
            ? <li><span>🚚 Taxa de entrega <small className="sub">(não cobrada: entrega cancelada)</small></span><span><s>{brl(e.taxa)}</s></span></li>
            : <li><span>🚚 Taxa de entrega</span><span>{brl(e.taxa)}</span></li>)}
        </ul>

        <div className="ag-valor">
          <strong>{brl(v.total)}</strong> ·{' '}
          <span className={`etiqueta ${v.forma_pagamento === 'A prazo' ? 'prazo' : ''}`}>{v.forma_pagamento}</span>
          {troco !== null && (
            <div className="troco">💵 Troco para {brl(e.troco_para)} → levar <b>{brl(Math.max(troco, 0))}</b></div>
          )}
          {v.forma_pagamento === 'A prazo' && <div className="sub">Não cobrar na entrega (vai para a conta do cliente).</div>}
        </div>
        {e.observacoes && <p className="sub">📝 {e.observacoes}</p>}

        <div className="linha-tempo">
          <span>Pedido {fmtHora(e.created_at)}</span>
          {e.saiu_em && <span>· Saiu {fmtHora(e.saiu_em)}</span>}
          {e.entregue_em && <span>· Entregue {fmtHora(e.entregue_em)}</span>}
          {e.cancelada_em && <span>· Cancelada {fmtHora(e.cancelada_em)}</span>}
        </div>

        <div className="botoes-status">
          {STATUS_ENTREGA.map((s) => (
            <button
              key={s}
              className={e.status === s ? `sel st-${classeStatusEntrega(s) || 'agendado'}` : ''}
              disabled={mudando === e.id}
              onClick={() => mudarStatus(e, s)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="botoes-acao">
          <a className={`botao mapa ${mapa ? '' : 'desativado'}`} href={mapa || undefined} target="_blank" rel="noreferrer">🗺️ Mapa</a>
          <a className={`botao wpp ${wpp ? '' : 'desativado'}`} href={wpp || undefined} target="_blank" rel="noreferrer">💬 Saiu para entrega</a>
          <button className="secundario" onClick={() => copiar(e)}>
            {copiado === e.id ? '✓ Copiado!' : '📋 Copiar dados da entrega'}
          </button>
        </div>
      </li>
    )
  }

  return (
    <div className="pilha">
      <div className="cartao">
        <h2>Entregas</h2>
        <div className="opcoes-forma">
          <button className={filtro === 'hoje' ? 'sel' : ''} onClick={() => setFiltro('hoje')}>Hoje</button>
          <button className={filtro === 'dia' ? 'sel' : ''} onClick={() => setFiltro('dia')}>Outro dia</button>
          <button className={filtro === 'pendentes' ? 'sel' : ''} onClick={() => setFiltro('pendentes')}>Pendentes</button>
        </div>

        {filtro === 'dia' && (
          <>
            <div className="navegar-dia sub-abas">
              <button onClick={() => setDia(somarDias(dia, -1))} aria-label="Dia anterior">◀</button>
              <input type="date" value={dia} onChange={(ev) => ev.target.value && setDia(ev.target.value)} />
              <button onClick={() => setDia(somarDias(dia, 1))} aria-label="Próximo dia">▶</button>
            </div>
            <p className="sub centralizado">{nomeDiaSemana(dia)}, {fmtData(dia)}</p>
          </>
        )}

        <div className="formas resumo-entregas">
          {STATUS_ENTREGA.map((s) => (
            <div className="forma" key={s}>
              <span>{s}</span>
              <strong>{contagem[s]}</strong>
            </div>
          ))}
        </div>
        <p className="centralizado">
          {filtro === 'pendentes' ? 'Pendentes e em rota' : `Entregas de ${fmtData(diaFiltro)}`}: <b>{ativas.length}</b> · {brl(totalAtivas)}
        </p>
        <p className="sub centralizado">Para criar uma entrega, marque &quot;🚚 Entrega&quot; ao registrar a venda.</p>
      </div>

      {erro && <p className="erro">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}

      {carregando ? (
        <p className="sub centralizado">Carregando…</p>
      ) : lista.length === 0 ? (
        <div className="cartao">
          <p className="sub">{filtro === 'pendentes' ? 'Nenhuma entrega pendente. 🎉' : 'Nenhuma entrega neste dia.'}</p>
        </div>
      ) : (
        <div className="cartao">
          <ul className="lista-vendas">{lista.map(cartao)}</ul>
        </div>
      )}
    </div>
  )
}
