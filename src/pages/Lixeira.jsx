import { useEffect, useState } from 'react'
import { supabase, buscarTudo } from '../supabase'
import { brl, fmtData, fmtDataHora, fmtQtd } from '../utils'
import { falha } from '../erros'
import { gravar } from '../salvamento'
import { useAtualizacao } from '../realtime'
import { fmtHorario, textoServicos, restaurarPagamento } from '../banhotosa'
import { entregaDe } from '../entregas'

export default function Lixeira() {
  const [vendas, setVendas] = useState([])
  const [pagamentos, setPagamentos] = useState([])
  const [animais, setAnimais] = useState([])
  const [agendamentos, setAgendamentos] = useState([])
  const [estornos, setEstornos] = useState([]) // pagamentos de banho e tosa estornados
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  async function carregar(silencioso = false) {
    if (!silencioso) setCarregando(true)
    setErro('')
    try {
      const [v, p, a, ag, es] = await Promise.all([
        buscarTudo(() =>
          supabase
            .from('vendas')
            .select('id, data, forma_pagamento, total, excluido_em, clientes(nome), itens_venda(id, produto, quantidade, unidade), entregas(id)')
            .not('excluido_em', 'is', null)
            .order('excluido_em', { ascending: false }).order('id')
        ),
        buscarTudo(() =>
          supabase
            .from('pagamentos')
            .select('id, data, valor, forma_pagamento, excluido_em, clientes(nome)')
            .not('excluido_em', 'is', null)
            .order('excluido_em', { ascending: false }).order('id')
        ),
        buscarTudo(() =>
          supabase
            .from('animais')
            .select('id, nome, porte, excluido_em, clientes(nome)')
            .not('excluido_em', 'is', null)
            .order('excluido_em', { ascending: false }).order('id')
        ),
        buscarTudo(() =>
          supabase
            .from('agendamentos')
            .select('id, data, horario, servicos, servico_outro, total, status, excluido_em, clientes(nome), animais(nome)')
            .not('excluido_em', 'is', null)
            .order('excluido_em', { ascending: false }).order('id')
        ),
        buscarTudo(() =>
          supabase
            .from('agendamentos')
            .select('id, data, horario, servicos, servico_outro, total, status, forma_pagamento, estorno_forma, estorno_data, estornado_em, clientes(nome), animais(nome)')
            .not('estornado_em', 'is', null)
            .order('estornado_em', { ascending: false }).order('id')
        ).catch((e) => {
          if (e?.code === '42703') return [] // sql/09 ainda não rodado: ainda não há estornos
          throw e
        }),
      ])
      setVendas(v)
      setPagamentos(p)
      setAnimais(a)
      setAgendamentos(ag)
      setEstornos(es)
    } catch (e) {
      setErro(falha(e, { tela: 'Lixeira', acao: 'carregar lixeira', tipo: 'carregar' }))
    }
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [])
  useAtualizacao(['vendas', 'pagamentos', 'animais', 'clientes', 'agendamentos', 'entregas'], () => carregar(true))

  async function restaurar(tabela, id, descricao) {
    if (!confirm(`Restaurar ${descricao}?`)) return
    const r = await gravar({
      chave: `restaurar:${tabela}:${id}`,
      tela: 'Lixeira',
      acao: `restaurar (${tabela})`,
      executar: () => supabase.from(tabela).update({ excluido_em: null }).eq('id', id),
      aviso: '✓ Restaurado',
      aoConcluir: () => carregar(true),
    })
    if (!r.ok) alert(r.mensagem)
  }

  async function restaurarEstorno(ag) {
    if (ag.forma_pagamento) return alert('Este atendimento já tem outro pagamento registrado. Estorne esse pagamento antes de restaurar o antigo.')
    if (ag.status === 'Cancelado') return alert('Este atendimento está cancelado. Mude o status em Banho e Tosa antes de restaurar o pagamento.')
    if (!confirm(`Restaurar o pagamento (${ag.estorno_forma}) de ${brl(ag.total)} do ${ag.animais?.nome}?`)) return
    const r = await restaurarPagamento(ag, () => carregar(true))
    if (!r.ok) alert(r.mensagem)
  }

  return (
    <div className="pilha">
      <div className="cartao">
        <h2>Lixeira</h2>
        <p className="sub">
          Vendas, pagamentos, animais, agendamentos excluídos e pagamentos de banho e tosa estornados ficam guardados aqui e não entram nos totais.
          Nada é apagado de verdade — você pode restaurar a qualquer momento.
        </p>
      </div>

      {erro && <p className="erro">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}
      {carregando ? (
        <p className="sub centralizado">Carregando…</p>
      ) : (
        <>
          <div className="cartao">
            <h3>Vendas excluídas ({vendas.length})</h3>
            {vendas.length === 0 ? (
              <p className="sub">Nenhuma venda na lixeira.</p>
            ) : (
              <ul className="historico">
                {vendas.map((v) => (
                  <li key={v.id}>
                    <div className="hist-topo">
                      <span>
                        Venda de {fmtData(v.data)} · {v.forma_pagamento}
                        {entregaDe(v) && ' · 🚚 com entrega'}
                        {v.clientes?.nome ? ` · ${v.clientes.nome}` : ''}
                      </span>
                      <strong>{brl(v.total)}</strong>
                    </div>
                    <small className="sub">
                      {v.itens_venda.map((i) => `${fmtQtd(i.quantidade, i.unidade)} ${i.produto}`).join(' · ')}
                    </small>
                    <div className="hist-rodape">
                      <small className="sub">Excluída em {fmtDataHora(v.excluido_em)}</small>
                      <button className="secundario" onClick={() => restaurar('vendas', v.id, `a venda de ${brl(v.total)} de ${fmtData(v.data)}`)}>
                        ↺ Restaurar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="cartao">
            <h3>Pagamentos excluídos ({pagamentos.length})</h3>
            {pagamentos.length === 0 ? (
              <p className="sub">Nenhum pagamento na lixeira.</p>
            ) : (
              <ul className="historico">
                {pagamentos.map((p) => (
                  <li key={p.id}>
                    <div className="hist-topo">
                      <span>{fmtData(p.data)} · {p.clientes?.nome} · {p.forma_pagamento}</span>
                      <strong>{brl(p.valor)}</strong>
                    </div>
                    <div className="hist-rodape">
                      <small className="sub">Excluído em {fmtDataHora(p.excluido_em)}</small>
                      <button className="secundario" onClick={() => restaurar('pagamentos', p.id, `o pagamento de ${brl(p.valor)} de ${p.clientes?.nome}`)}>
                        ↺ Restaurar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="cartao">
            <h3>Agendamentos de banho e tosa excluídos ({agendamentos.length})</h3>
            {agendamentos.length === 0 ? (
              <p className="sub">Nenhum agendamento na lixeira.</p>
            ) : (
              <ul className="historico">
                {agendamentos.map((ag) => (
                  <li key={ag.id}>
                    <div className="hist-topo">
                      <span>{fmtData(ag.data)} {fmtHorario(ag.horario)} · 🐶 {ag.animais?.nome} · {ag.clientes?.nome} · {textoServicos(ag)} · {ag.status}</span>
                      <strong>{brl(ag.total)}</strong>
                    </div>
                    <div className="hist-rodape">
                      <small className="sub">Excluído em {fmtDataHora(ag.excluido_em)}</small>
                      <button className="secundario" onClick={() => restaurar('agendamentos', ag.id, `o agendamento do ${ag.animais?.nome} de ${fmtData(ag.data)}`)}>
                        ↺ Restaurar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="cartao">
            <h3>Pagamentos de banho e tosa estornados ({estornos.length})</h3>
            {estornos.length === 0 ? (
              <p className="sub">Nenhum pagamento estornado.</p>
            ) : (
              <ul className="historico">
                {estornos.map((ag) => (
                  <li key={ag.id}>
                    <div className="hist-topo">
                      <span>{fmtData(ag.data)} {fmtHorario(ag.horario)} · 🐶 {ag.animais?.nome} · {ag.clientes?.nome} · {textoServicos(ag)} · pago em {ag.estorno_forma} ({fmtData(ag.estorno_data)})</span>
                      <strong>{brl(ag.total)}</strong>
                    </div>
                    <div className="hist-rodape">
                      <small className="sub">Estornado em {fmtDataHora(ag.estornado_em)}</small>
                      <button className="secundario" onClick={() => restaurarEstorno(ag)}>↺ Restaurar pagamento</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="cartao">
            <h3>Animais excluídos ({animais.length})</h3>
            {animais.length === 0 ? (
              <p className="sub">Nenhum animal na lixeira.</p>
            ) : (
              <ul className="historico">
                {animais.map((an) => (
                  <li key={an.id}>
                    <div className="hist-topo">
                      <span>🐶 {an.nome} · {an.porte} · dono: {an.clientes?.nome}</span>
                    </div>
                    <div className="hist-rodape">
                      <small className="sub">Excluído em {fmtDataHora(an.excluido_em)}</small>
                      <button className="secundario" onClick={() => restaurar('animais', an.id, `o animal ${an.nome} (${an.clientes?.nome})`)}>
                        ↺ Restaurar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
