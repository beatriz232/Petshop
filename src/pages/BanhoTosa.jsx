import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { brl, hoje, fmtData, nomeDiaSemana, somarDias, somarReais } from '../utils'
import { falha } from '../erros'
import { gravar } from '../salvamento'
import { useAtualizacao } from '../realtime'
import {
  STATUS, fmtHorario, textoServicos, linkWhatsApp, mensagemConfirmacao, mensagemPronto, classeStatus,
  estornarPagamento,
} from '../banhotosa'
import AgendamentoForm from '../components/AgendamentoForm'
import PagamentoAgendamento from '../components/PagamentoAgendamento'
import PrecosBanhoTosa from '../components/PrecosBanhoTosa'
import { useSeguirHoje } from '../hoje'

const CAMPOS = `id, data, horario, cliente_id, animal_id, servicos, servico_outro, valor, busca_entrega, taxa_busca,
  total, observacoes, status, forma_pagamento, data_pagamento, created_at,
  clientes(nome, telefone, endereco, bairro, ponto_referencia), animais(nome, porte, raca, observacoes)`

// segunda-feira da semana do dia
function inicioSemana(dia) {
  const [a, m, d] = dia.split('-').map(Number)
  const ds = new Date(a, m - 1, d).getDay() // 0 = domingo
  return somarDias(dia, -((ds + 6) % 7))
}

const ordenar = (a, b) => a.data.localeCompare(b.data) || a.horario.localeCompare(b.horario) || a.created_at.localeCompare(b.created_at)

export default function BanhoTosa() {
  const [visao, setVisao] = useState('dia') // dia | semana | naopagos | precos
  const [dia, setDia] = useState(hoje())
  const [lista, setLista] = useState([])
  const [qtdNaoPagos, setQtdNaoPagos] = useState(0)
  const [erroNaoPagos, setErroNaoPagos] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState(null) // null | {} (novo) | agendamento
  const [pagando, setPagando] = useState(null)
  const [mudando, setMudando] = useState(null) // id do agendamento com status sendo salvo
  const [pedeEstorno, setPedeEstorno] = useState(null) // atendimento pago que tentaram cancelar
  const diaDeHoje = useSeguirHoje(setDia) // a agenda acompanha a virada do dia

  const semanaIni = inicioSemana(dia)
  const pedido = useRef(0)

  const carregar = useCallback(async (silencioso = false) => {
    if (visao === 'precos') return
    const meu = ++pedido.current
    if (!silencioso) setCarregando(true)
    setErro('')
    let q = supabase.from('agendamentos').select(CAMPOS).is('excluido_em', null)
    if (visao === 'dia') q = q.eq('data', dia)
    else if (visao === 'semana') q = q.gte('data', semanaIni).lte('data', somarDias(semanaIni, 6))
    else q = q.eq('status', 'Entregue').is('forma_pagamento', null)
    const [r, np] = await Promise.all([
      q.order('data').order('horario').order('created_at'),
      supabase.from('agendamentos').select('id', { count: 'exact', head: true })
        .eq('status', 'Entregue').is('forma_pagamento', null).is('excluido_em', null),
    ])
    if (meu !== pedido.current) return
    setCarregando(false)
    if (np.error) falha(np.error, { tela: 'Banho e Tosa', acao: 'contar não pagos', tipo: 'carregar' })
    else setQtdNaoPagos(np.count || 0)
    setErroNaoPagos(Boolean(np.error))
    if (r.error) return setErro(falha(r.error, { tela: 'Banho e Tosa', acao: `carregar ${visao}`, tipo: 'carregar' }))
    setLista(r.data.sort(ordenar))
  }, [visao, dia, semanaIni])

  useEffect(() => { carregar() }, [carregar])
  useAtualizacao(['agendamentos', 'clientes', 'animais'], () => carregar(true))

  // horários com mais de um agendamento (sem contar cancelados)
  const repetidos = useMemo(() => {
    const cont = new Map()
    lista.filter((a) => a.status !== 'Cancelado').forEach((a) => {
      const k = `${a.data}|${fmtHorario(a.horario)}`
      cont.set(k, (cont.get(k) || 0) + 1)
    })
    return new Set([...cont].filter(([, n]) => n > 1).map(([k]) => k))
  }, [lista])

  async function mudarStatus(a, status) {
    if (status === a.status) return
    // já pago: não cancela direto, pede o estorno antes
    if (status === 'Cancelado' && a.forma_pagamento) return setPedeEstorno(a)
    if (status === 'Cancelado' && !confirm(
      `Cancelar o atendimento do ${a.animais?.nome} (${fmtData(a.data)} às ${fmtHorario(a.horario)})?`
    )) return
    setMudando(a.id)
    await gravar({
      chave: `status-agendamento:${a.id}`,
      tela: 'Banho e Tosa',
      acao: `mudar status para ${status}`,
      executar: () => supabase.from('agendamentos').update({ status }).eq('id', a.id),
      aviso: `✓ ${a.animais?.nome || 'Atendimento'} marcado como ${status}`,
      aoConcluir: () => {
        setLista((l) => l.map((x) => (x.id === a.id ? { ...x, status } : x)))
        // entregou e ainda não pagou: já abre o pagamento
        if (status === 'Entregue' && !a.forma_pagamento) setPagando({ ...a, status })
        carregar(true)
      },
    })
    setMudando(null)
  }

  async function excluir(a) {
    if (!confirm(`Mover para a Lixeira o agendamento do ${a.animais?.nome} (${a.clientes?.nome}) de ${fmtData(a.data)} às ${fmtHorario(a.horario)}?\n\nVocê pode restaurá-lo depois na aba Lixeira.`)) return
    const r = await gravar({
      chave: `excluir-agendamento:${a.id}`,
      tela: 'Banho e Tosa',
      acao: 'excluir agendamento',
      executar: () => supabase.from('agendamentos').update({ excluido_em: new Date().toISOString() }).eq('id', a.id),
      aviso: `✓ Agendamento do ${a.animais?.nome || 'animal'} movido para a Lixeira`,
      aoConcluir: () => carregar(true),
    })
    if (!r.ok) alert(r.mensagem)
  }

  if (editando) {
    return (
      <AgendamentoForm
        agendamento={editando.id ? editando : null}
        dataInicial={visao === 'dia' ? dia : diaDeHoje}
        onCancelar={() => setEditando(null)}
        onSalvo={(salvo) => {
          setEditando(null)
          setDia(salvo.data)
          setVisao('dia')
          carregar(true)
        }}
      />
    )
  }

  const ativos = lista.filter((a) => a.status !== 'Cancelado')
  const totalLista = somarReais(ativos, (a) => a.total)

  function cartao(a) {
    const tel = a.clientes?.telefone
    const nome = a.animais?.nome || 'animal'
    const wppConfirma = linkWhatsApp(tel, mensagemConfirmacao(a, nome))
    const wppPronto = linkWhatsApp(tel, mensagemPronto(nome))
    const repetido = repetidos.has(`${a.data}|${fmtHorario(a.horario)}`) && a.status !== 'Cancelado'
    return (
      <li key={a.id} className={`agendamento ${a.status === 'Cancelado' ? 'cancelado' : ''}`}>
        <div className="venda-topo">
          <span className="hora-grande">{fmtHorario(a.horario)}</span>
          {visao !== 'dia' && <span className="sub">{nomeDiaSemana(a.data)}, {fmtData(a.data)}</span>}
          {repetido && <span className="etiqueta prazo">⚠️ mesmo horário</span>}
          <span className={`etiqueta ${classeStatus(a.status)} status-dir`}>{a.status}</span>
        </div>
        <div className="ag-animal">
          🐶 <strong>{nome}</strong> <span className="etiqueta">{a.animais?.porte}</span>
          {a.animais?.raca && <span className="sub"> · {a.animais.raca}</span>}
        </div>
        <div>✂️ {textoServicos(a)}{a.busca_entrega && <> · <b>🚗 Busca e entrega</b></>}</div>
        <div className="cliente">👤 {a.clientes?.nome} · {tel || 'sem telefone'}</div>
        {a.busca_entrega && (
          <div className="cliente">
            📍 {a.clientes?.endereco || 'sem endereço cadastrado'}{a.clientes?.bairro ? ` — ${a.clientes.bairro}` : ''}
            {a.clientes?.ponto_referencia && <> · ref.: {a.clientes.ponto_referencia}</>}
          </div>
        )}
        {a.animais?.observacoes && <p className="obs-animal">⚠️ {a.animais.observacoes}</p>}
        {a.observacoes && <p className="sub">📝 {a.observacoes}</p>}
        <div className="ag-valor">
          <strong>{brl(a.total)}</strong>
          {Number(a.taxa_busca) > 0 && <small className="sub"> (serviços {brl(a.valor)} + taxa {brl(a.taxa_busca)})</small>}
          {' · '}
          {a.forma_pagamento
            ? <span className={`etiqueta ${a.forma_pagamento === 'A prazo' ? 'prazo' : 'ok-etq'}`}>Pago: {a.forma_pagamento}</span>
            : <span className="etiqueta perigo-etq">Não pago</span>}
        </div>

        <>
            <div className="botoes-status">
              {STATUS.map((s) => (
                <button
                  key={s}
                  className={a.status === s ? `sel st-${classeStatus(s) || 'agendado'}` : ''}
                  disabled={mudando === a.id}
                  onClick={() => mudarStatus(a, s)}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="botoes-acao">
              <a className={`botao wpp ${wppConfirma ? '' : 'desativado'}`} href={wppConfirma || undefined} target="_blank" rel="noreferrer">
                💬 Confirmar
              </a>
              <a className={`botao wpp ${wppPronto ? '' : 'desativado'}`} href={wppPronto || undefined} target="_blank" rel="noreferrer">
                💬 Está pronto
              </a>
              <button className="secundario" onClick={() => setPagando(a)} disabled={a.status === 'Cancelado'}>
                💰 Pagamento
              </button>
              <button className="secundario" onClick={() => setEditando(a)}>✏️ Editar</button>
            </div>
            <button className="link perigo" onClick={() => excluir(a)}>Excluir agendamento</button>
        </>
      </li>
    )
  }

  return (
    <div className="pilha">
      <div className="cartao">
        <button className="primario largo grande sem-margem" onClick={() => setEditando({})}>+ Novo agendamento</button>
        <div className="opcoes-forma sub-abas">
          <button className={visao === 'dia' ? 'sel' : ''} onClick={() => setVisao('dia')}>Agenda do dia</button>
          <button className={visao === 'semana' ? 'sel' : ''} onClick={() => setVisao('semana')}>Semana</button>
          <button className={visao === 'naopagos' ? 'sel' : ''} onClick={() => setVisao('naopagos')}>
            Não pagos{erroNaoPagos ? ' (?)' : qtdNaoPagos > 0 ? ` (${qtdNaoPagos})` : ''}
          </button>
          <button className={visao === 'precos' ? 'sel' : ''} onClick={() => setVisao('precos')}>Preços</button>
        </div>
      </div>

      {erroNaoPagos && visao !== 'precos' && (
        <p className="erro">
          Não foi possível contar os atendimentos não pagos (verifique a internet).{' '}
          <button className="link" onClick={() => carregar()}>Tentar de novo</button>
        </p>
      )}

      {visao === 'precos' && <PrecosBanhoTosa />}

      {visao === 'dia' && (
        <div className="cartao">
          <div className="navegar-dia">
            <button onClick={() => setDia(somarDias(dia, -1))} aria-label="Dia anterior">◀</button>
            <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
            <button onClick={() => setDia(somarDias(dia, 1))} aria-label="Próximo dia">▶</button>
          </div>
          <p className="sub centralizado">
            {nomeDiaSemana(dia)}, {fmtData(dia)}
            {dia !== diaDeHoje && <> · <button className="link" onClick={() => setDia(diaDeHoje)}>voltar para hoje</button></>}
          </p>
          <p className="centralizado">
            <b>{ativos.length}</b> atendimento{ativos.length === 1 ? '' : 's'} · Total {brl(totalLista)}
          </p>
        </div>
      )}

      {visao === 'semana' && (
        <div className="cartao">
          <div className="navegar-dia">
            <button onClick={() => setDia(somarDias(semanaIni, -7))} aria-label="Semana anterior">◀</button>
            <strong className="centralizado semana-titulo">{fmtData(semanaIni)} a {fmtData(somarDias(semanaIni, 6))}</strong>
            <button onClick={() => setDia(somarDias(semanaIni, 7))} aria-label="Próxima semana">▶</button>
          </div>
          <p className="centralizado">
            <b>{ativos.length}</b> atendimento{ativos.length === 1 ? '' : 's'} na semana · Total {brl(totalLista)}
          </p>
        </div>
      )}

      {erro && <p className="erro">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}

      {visao !== 'precos' && (carregando ? (
        <p className="sub centralizado">Carregando…</p>
      ) : visao === 'semana' ? (
        Array.from({ length: 7 }, (_, i) => somarDias(semanaIni, i)).map((d) => {
          const doDia = lista.filter((a) => a.data === d)
          return (
            <div className={`cartao dia-semana ${d === diaDeHoje ? 'hoje' : ''}`} key={d}>
              <button className="dia-semana-topo" onClick={() => { setDia(d); setVisao('dia') }}>
                <span><b>{nomeDiaSemana(d)}</b>, {fmtData(d)}</span>
                <span className="sub">{doDia.filter((a) => a.status !== 'Cancelado').length} · ver dia ›</span>
              </button>
              {doDia.length > 0 && (
                <ul className="semana-lista">
                  {doDia.map((a) => (
                    <li key={a.id} className={a.status === 'Cancelado' ? 'cancelado' : ''}>
                      <b>{fmtHorario(a.horario)}</b>
                      {repetidos.has(`${a.data}|${fmtHorario(a.horario)}`) && a.status !== 'Cancelado' && ' ⚠️'}
                      {' '}🐶 {a.animais?.nome} <small className="sub">({a.animais?.porte})</small> · {textoServicos(a)} · {a.clientes?.nome}
                      {' '}<span className={`etiqueta ${classeStatus(a.status)}`}>{a.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })
      ) : lista.length === 0 ? (
        <div className="cartao">
          <p className="sub">{visao === 'dia' ? 'Nenhum agendamento neste dia.' : 'Nenhum atendimento entregue sem pagamento. 🎉'}</p>
        </div>
      ) : (
        <div className="cartao">
          {visao === 'naopagos' && <h3>Entregues e ainda não pagos ({lista.length}) · {brl(totalLista)}</h3>}
          <ul className="lista-vendas">
            {lista.map(cartao)}
          </ul>
        </div>
      ))}

      {pedeEstorno && (
        <AvisoEstorno
          agendamento={pedeEstorno}
          onFechar={() => setPedeEstorno(null)}
          onEstornado={() => { setPedeEstorno(null); carregar(true) }}
        />
      )}

      {pagando && (
        <PagamentoAgendamento
          agendamento={pagando}
          onCancelar={() => setPagando(null)}
          onSalvo={() => { setPagando(null); carregar(true) }}
        />
      )}
    </div>
  )
}

// "Estorne o pagamento antes de cancelar" + botão de estornar
function AvisoEstorno({ agendamento: a, onFechar, onEstornado }) {
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const nome = a.animais?.nome || 'animal'

  async function estornar() {
    setSalvando(true)
    setErro('')
    const r = await estornarPagamento(a, onEstornado)
    setSalvando(false)
    if (!r.ok) setErro(r.mensagem)
  }

  return (
    <div className="modal-fundo" onClick={onFechar}>
      <div className="cartao modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Estorne o pagamento antes de cancelar">
        <h3>Estorne o pagamento antes de cancelar</h3>
        <p>
          O atendimento do <b>{nome}</b> já está pago ({a.forma_pagamento}, {brl(a.total)}, em {fmtData(a.data_pagamento)}).
          Para cancelar, primeiro estorne o pagamento.
        </p>
        <p className="sub">
          {a.forma_pagamento === 'A prazo' ? 'O valor sai das Contas a receber do cliente. ' : ''}
          O estorno vai para a Lixeira (dá para restaurar) e fica no Histórico. Depois, marque o atendimento como Cancelado.
        </p>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <div className="acoes">
          <button type="button" onClick={onFechar} disabled={salvando}>Voltar</button>
          <button type="button" className="primario" onClick={estornar} disabled={salvando}>
            {salvando ? 'Estornando…' : 'Estornar pagamento'}
          </button>
        </div>
      </div>
    </div>
  )
}
