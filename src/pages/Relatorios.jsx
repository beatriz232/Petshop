import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase, buscarTudo } from '../supabase'
import { brl, hoje, mesAtual, fmtData, fmtDataHora, fmtQtd, nomeDiaSemana } from '../utils'
import { falha } from '../erros'
import { useAtualizacao } from '../realtime'
import { marcarRelatorioBaixado } from '../lembrete'
import { NOME_LOJA, PERIODOS, intervaloDo, mesesInteiros, calcularResumo } from '../relatorio'
import AbrirNoPlanilhas from '../components/AbrirNoPlanilhas'

const CHAVE = 'petshop-relatorio-periodo'

const SEL_VENDAS = `id, data, forma_pagamento, total, created_at, clientes(nome),
  itens_venda(produto, quantidade, unidade, preco_unitario, subtotal, created_at),
  entregas(id, telefone, endereco, bairro, ponto_referencia, taxa, horario_desejado, observacoes,
    troco_para, status, saiu_em, entregue_em, cancelada_em, created_at)`
const SEL_AGEND = `id, data, horario, servicos, servico_outro, valor, taxa_busca, total, status,
  forma_pagamento, data_pagamento, created_at, clientes(nome, telefone), animais(nome, porte)`

function escolhaInicial(mesInicial) {
  if (mesInicial) {
    const tipo = mesInicial === mesAtual() ? 'mes' : 'mes_anterior'
    return { tipo, de: hoje(), ate: hoje() }
  }
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE))
    if (salvo && PERIODOS.some((p) => p.id === salvo.tipo)) return { de: hoje(), ate: hoje(), ...salvo }
  } catch { /* ignora */ }
  return { tipo: 'mes', de: hoje(), ate: hoje() }
}

export default function Relatorios({ mesInicial }) {
  const [escolha, setEscolha] = useState(() => escolhaInicial(mesInicial))
  const [dados, setDados] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [baixando, setBaixando] = useState('')
  const [baixado, setBaixado] = useState('') // nome do arquivo baixado
  const pedido = useRef(0)

  // lembra a última escolha
  useEffect(() => { localStorage.setItem(CHAVE, JSON.stringify(escolha)) }, [escolha])

  const { de, ate } = intervaloDo(escolha.tipo, escolha)
  const invalido = !de || !ate || de > ate

  async function carregar(silencioso = false) {
    if (invalido) return
    const meu = ++pedido.current
    if (!silencioso) setCarregando(true)
    setErro('')
    try {
      const [vendas, agendamentos, pagamentos, saldos, naoPagos] = await Promise.all([
        buscarTudo(() => supabase.from('vendas').select(SEL_VENDAS)
          .gte('data', de).lte('data', ate).is('excluido_em', null)
          .order('data').order('created_at').order('id')),
        buscarTudo(() => supabase.from('agendamentos').select(SEL_AGEND)
          .or(`and(data.gte.${de},data.lte.${ate}),and(data_pagamento.gte.${de},data_pagamento.lte.${ate})`)
          .is('excluido_em', null)
          .order('data').order('horario').order('id')),
        buscarTudo(() => supabase.from('pagamentos').select('id, data, valor, forma_pagamento, created_at, clientes(nome)')
          .gte('data', de).lte('data', ate).is('excluido_em', null)
          .order('data').order('created_at').order('id')),
        buscarTudo(() => supabase.from('saldo_clientes').select('*').order('nome').order('id')),
        buscarTudo(() => supabase.from('agendamentos').select('id, total')
          .eq('status', 'Entregue').is('forma_pagamento', null).is('excluido_em', null).order('id')),
      ])
      if (meu !== pedido.current) return
      setDados({ vendas, agendamentos, pagamentos, saldos, naoPagos })
    } catch (e) {
      if (meu !== pedido.current) return
      setErro(falha(e, { tela: 'Relatórios', acao: 'carregar relatório', tipo: 'carregar' }))
    }
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [de, ate])
  useAtualizacao(
    ['vendas', 'itens_venda', 'pagamentos', 'agendamentos', 'entregas', 'clientes', 'animais'],
    () => carregar(true)
  )

  const r = useMemo(() => (dados && !invalido ? calcularResumo({ ...dados, de, ate }) : null), [dados, de, ate])

  // o lembrete do topo some para os meses inteiros cobertos pelo relatório
  function marcarBaixado() {
    mesesInteiros(de, ate).filter((m) => m <= mesAtual()).forEach((m) => marcarRelatorioBaixado(m, 'baixou'))
  }

  async function baixarExcel() {
    setBaixando('excel')
    try {
      const { gerarExcel } = await import('../relatorioExcel')
      setBaixado(await gerarExcel(dados, r))
      marcarBaixado()
    } catch (e) {
      alert(falha(e, { tela: 'Relatórios', acao: 'gerar planilha' }).replace('salvar', 'gerar a planilha'))
    }
    setBaixando('')
  }

  function baixarPDF() {
    marcarBaixado()
    window.print()
  }

  return (
    <div className="pilha">
      <p className="sucesso centralizado">✓ Todos os registros são salvos automaticamente.</p>

      <div className="cartao">
        <h2>Relatórios</h2>
        <div className="opcoes-forma">
          {PERIODOS.map((p) => (
            <button key={p.id} className={escolha.tipo === p.id ? 'sel' : ''} onClick={() => setEscolha((e) => ({ ...e, tipo: p.id }))}>
              {p.nome}
            </button>
          ))}
        </div>
        {escolha.tipo === 'personalizado' && (
          <div className="grade-filtros">
            <label>
              Data inicial
              <input type="date" value={escolha.de} onChange={(e) => e.target.value && setEscolha((x) => ({ ...x, de: e.target.value }))} />
            </label>
            <label>
              Data final
              <input type="date" value={escolha.ate} onChange={(e) => e.target.value && setEscolha((x) => ({ ...x, ate: e.target.value }))} />
            </label>
          </div>
        )}
        {invalido ? (
          <p className="erro">A data inicial é depois da data final.</p>
        ) : (
          <p className="centralizado periodo">
            {de === ate ? `${nomeDiaSemana(de)}, ${fmtData(de)}` : `De ${fmtData(de)} a ${fmtData(ate)}`}
          </p>
        )}
        <div className="botoes-acao">
          <button className="primario grande" onClick={baixarExcel} disabled={!r || carregando || baixando}>
            {baixando === 'excel' ? 'Gerando…' : '📗 Baixar planilha (Google Planilhas)'}
          </button>
          <button className="secundario grande" onClick={baixarPDF} disabled={!r || carregando}>
            🖨️ Baixar PDF
          </button>
        </div>
        <p className="sub dica-valor centralizado">No PDF, escolha "Salvar como PDF" como impressora.</p>
        {baixado && <AbrirNoPlanilhas nomeArquivo={baixado} onFechar={() => setBaixado('')} />}
      </div>

      {erro && <p className="erro">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}

      {carregando && !r ? <p className="sub centralizado">Carregando…</p> : r && <Resumo r={r} />}

      {r && createPortal(
        <div className="folha-impressao">
          <header>
            <h1>🐾 {NOME_LOJA} — Acompanhamento</h1>
            <p>Período: <b>{fmtData(r.de)} a {fmtData(r.ate)}</b> · Gerado em {fmtDataHora(new Date().toISOString())}</p>
            <p>Todos os registros são salvos automaticamente.</p>
          </header>
          <Resumo r={r} impressao />
        </div>,
        document.getElementById('area-impressao') || document.body
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Resumo (usado na tela e na impressão)
// ---------------------------------------------------------------------------
function Resumo({ r, impressao = false }) {
  return (
    <>
      <div className="numeros">
        <div className="cartao numero destaque-num">
          <span>Total geral</span>
          <strong>{brl(r.totalGeral)}</strong>
        </div>
        <div className="cartao numero">
          <span>Vendas de produtos</span>
          <strong>{brl(r.vendasValor)}</strong>
          <small>{r.qtdVendas} venda{r.qtdVendas === 1 ? '' : 's'}</small>
        </div>
        <div className="cartao numero">
          <span>Banho e Tosa</span>
          <strong>{brl(r.banhoValor)}</strong>
          <small>
            {r.qtdAtendimentos} atendimento{r.qtdAtendimentos === 1 ? '' : 's'}
            {r.banhoBusca > 0 && ` · inclui ${brl(r.banhoBusca)} de busca`}
          </small>
        </div>
        <div className="cartao numero">
          <span>Taxas de entrega</span>
          <strong>{brl(r.taxas)}</strong>
          <small>{r.qtdEntregas} entrega{r.qtdEntregas === 1 ? '' : 's'}</small>
        </div>
      </div>

      <div className="numeros">
        <div className="cartao numero destaque-num">
          <span>Entrou no caixa</span>
          <strong>{brl(r.caixa)}</strong>
          <small>à vista + pagamentos recebidos</small>
        </div>
        <div className="cartao numero">
          <span>Ficou a prazo</span>
          <strong>{brl(r.aPrazo)}</strong>
        </div>
        <div className="cartao numero">
          <span>Pagamentos recebidos</span>
          <strong>{brl(r.recebido)}</strong>
        </div>
        <div className="cartao numero">
          <span>Total a receber hoje</span>
          <strong>{brl(r.aReceberAtual)}</strong>
          <small>todos os clientes</small>
        </div>
        <div className="cartao numero">
          <span>Ticket médio</span>
          <strong>{brl(r.ticket)}</strong>
          <small>por venda ou atendimento</small>
        </div>
      </div>

      {r.naoPagos.qtd > 0 && (
        <p className="dica">
          ⚠️ {r.naoPagos.qtd} banho{r.naoPagos.qtd === 1 ? '' : 's'} e tosa entregue{r.naoPagos.qtd === 1 ? '' : 's'} sem
          pagamento registrado ({brl(r.naoPagos.total)}) — não entram nos totais até registrar o pagamento.
        </p>
      )}

      <div className="cartao">
        <h3>Por forma de pagamento</h3>
        <table className="tabela">
          <thead>
            <tr><th></th><th className="dir">Vendas</th><th className="dir">Banho e Tosa</th><th className="dir">Total</th></tr>
          </thead>
          <tbody>
            {r.porForma.map((f) => (
              <tr key={f.forma}>
                <td>{f.forma}</td>
                <td className="dir">{brl(f.vendas)}</td>
                <td className="dir">{brl(f.banho)}</td>
                <td className="dir"><b>{brl(f.total)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {r.porDia.length > 1 && (
        <div className="cartao">
          <h3>Total de cada dia</h3>
          {!impressao && <GraficoDias dias={r.porDia} />}
          <details className="tecnico" open={impressao}>
            <summary>Ver em tabela</summary>
            <table className="tabela">
              <thead>
                <tr><th>Dia</th><th className="dir">Vendas</th><th className="dir">Banho e Tosa</th><th className="dir">Total</th></tr>
              </thead>
              <tbody>
                {r.porDia.filter((d) => !impressao || d.total > 0).map((d) => (
                  <tr key={d.dia}>
                    <td>{fmtData(d.dia)}</td>
                    <td className="dir">{brl(d.vendas)}</td>
                    <td className="dir">{brl(d.banho)}</td>
                    <td className="dir"><b>{brl(d.total)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}

      <div className="grade-2">
        <div className="cartao">
          <h3>Produtos mais vendidos</h3>
          {r.topProdutos.length === 0 ? <p className="sub">Nenhuma venda no período.</p> : (
            <table className="tabela">
              <tbody>
                {r.topProdutos.map((p, i) => (
                  <tr key={p.produto + p.unidade}>
                    <td>{i + 1}. {p.produto}<br /><small className="sub">{fmtQtd(p.quantidade, p.unidade)}</small></td>
                    <td className="dir">{brl(p.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="cartao">
          <h3>Serviços mais feitos</h3>
          {r.servicos.length === 0 ? <p className="sub">Nenhum atendimento pago no período.</p> : (
            <table className="tabela">
              <tbody>
                {r.servicos.map((s) => (
                  <tr key={s.servico}>
                    <td>{s.servico}</td>
                    <td className="dir">{s.qtd} vez{s.qtd === 1 ? '' : 'es'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  )
}

// Barras empilhadas por dia: Vendas (inclui taxas de entrega) + Banho e Tosa
function GraficoDias({ dias }) {
  const [foco, setFoco] = useState(null)
  const max = Math.max(...dias.map((d) => d.total), 0)
  const passo = dias.length > 31 ? 7 : 1
  const atual = foco !== null ? dias[foco] : null

  return (
    <div className="grafico-bloco">
      <div className="legenda">
        <span><i className="amostra cor-vendas" /> Vendas (com taxas de entrega)</span>
        <span><i className="amostra cor-banho" /> Banho e Tosa</span>
      </div>
      <div className="dica-grafico" aria-live="polite">
        {atual ? (
          <>
            <b>{nomeDiaSemana(atual.dia)}, {fmtData(atual.dia)}</b> · Vendas {brl(atual.vendas)} · Banho e Tosa {brl(atual.banho)} · <b>Total {brl(atual.total)}</b>
          </>
        ) : <span className="sub">Toque numa barra para ver os valores do dia.</span>}
      </div>
      <div className="grafico" onMouseLeave={() => setFoco(null)}>
        {dias.map((d, i) => {
          const hB = max ? (d.banho / max) * 100 : 0
          const hV = max ? (d.vendas / max) * 100 : 0
          return (
            <div
              key={d.dia}
              className={`barra-col ${foco === i ? 'focada' : ''}`}
              onMouseEnter={() => setFoco(i)}
              onClick={() => setFoco(i)}
              onFocus={() => setFoco(i)}
              tabIndex={0}
              aria-label={`${fmtData(d.dia)}: total ${brl(d.total)}`}
            >
              <div className="barra-area empilhada">
                {d.banho > 0 && <div className="seg cor-banho" style={{ height: `${hB}%` }} />}
                {d.vendas > 0 && <div className="seg cor-vendas" style={{ height: `${hV}%` }} />}
              </div>
              <span className="barra-dia">{i % passo === 0 ? (dias.length > 31 ? fmtData(d.dia).slice(0, 5) : Number(d.dia.slice(8))) : ''}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
