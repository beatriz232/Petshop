import { useState } from 'react'
import { brl, fmtData, fmtQtd, nomeDiaSemana } from '../utils'

// ---------------------------------------------------------------------------
// Resumo do relatório (abas Relatórios e Mês; na tela e na impressão)
// ---------------------------------------------------------------------------
export default function ResumoRelatorio({ r, impressao = false }) {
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
