import { useEffect, useMemo, useState } from 'react'
import { supabase, buscarTudo } from '../supabase'
import {
  FORMAS, brl, mesAtual, limitesMes, nomeMes, fmtData, fmtHora, fmtQtd, arred,
} from '../utils'
import { falha } from '../erros'

function mudarMes(mes, delta) {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function Mes() {
  const [mes, setMes] = useState(mesAtual())
  const [vendas, setVendas] = useState([])
  const [pagamentos, setPagamentos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  async function carregar() {
    setCarregando(true)
    setErro('')
    const { inicio, fim } = limitesMes(mes)
    try {
      const [v, p] = await Promise.all([
        buscarTudo(() =>
          supabase
            .from('vendas')
            .select('id, data, forma_pagamento, total, created_at, clientes(nome), itens_venda(produto, quantidade, unidade, preco_unitario, subtotal, created_at)')
            .gte('data', inicio).lte('data', fim)
            .is('excluido_em', null)
            .order('data').order('created_at').order('id')
        ),
        buscarTudo(() =>
          supabase
            .from('pagamentos')
            .select('id, valor')
            .gte('data', inicio).lte('data', fim)
            .is('excluido_em', null)
            .order('id')
        ),
      ])
      v.forEach((x) => x.itens_venda.sort((a, b) => a.created_at.localeCompare(b.created_at)))
      setVendas(v)
      setPagamentos(p)
    } catch (e) {
      setErro(falha(e, { tela: 'Mês', acao: 'carregar fechamento do mês', tipo: 'carregar' }))
    }
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [mes])

  const r = useMemo(() => {
    const { dias } = limitesMes(mes)
    const total = arred(vendas.reduce((s, v) => s + Number(v.total), 0))
    const qtd = vendas.length
    const aPrazo = arred(vendas.filter((v) => v.forma_pagamento === 'A prazo').reduce((s, v) => s + Number(v.total), 0))
    const recebido = arred(pagamentos.reduce((s, p) => s + Number(p.valor), 0))
    const aVista = arred(total - aPrazo)

    const porDia = Array.from({ length: dias }, (_, i) => ({ dia: i + 1, total: 0, qtd: 0 }))
    vendas.forEach((v) => {
      const d = porDia[Number(v.data.slice(8, 10)) - 1]
      d.total += Number(v.total)
      d.qtd += 1
    })
    porDia.forEach((d) => (d.total = arred(d.total)))
    const diasComVenda = porDia.filter((d) => d.qtd > 0).length

    const porForma = FORMAS.map((f) => {
      const l = vendas.filter((v) => v.forma_pagamento === f)
      return { forma: f, qtd: l.length, total: arred(l.reduce((s, v) => s + Number(v.total), 0)) }
    })

    const mapa = new Map()
    vendas.forEach((v) => v.itens_venda.forEach((i) => {
      const k = `${i.produto.trim().toLowerCase()}|${i.unidade}`
      const atual = mapa.get(k) || { produto: i.produto.trim(), unidade: i.unidade, quantidade: 0, valor: 0 }
      atual.quantidade += Number(i.quantidade)
      atual.valor += Number(i.subtotal)
      mapa.set(k, atual)
    }))
    const top = [...mapa.values()].sort((a, b) => b.valor - a.valor).slice(0, 10)

    return {
      total, qtd, aPrazo, recebido, aVista, porDia, diasComVenda, porForma, top,
      ticket: qtd ? arred(total / qtd) : 0,
      mediaDia: diasComVenda ? arred(total / diasComVenda) : 0,
      caixa: arred(aVista + recebido),
    }
  }, [vendas, pagamentos, mes])

  function baixarCSV() {
    const num = (n, casas = 2) =>
      Number(n).toLocaleString('pt-BR', { minimumFractionDigits: casas === 3 ? 0 : 2, maximumFractionDigits: casas, useGrouping: false })
    const cel = (t) => {
      const s = String(t ?? '')
      return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const linhas = [
      ['Data', 'Hora', 'Produto', 'Quantidade', 'Unidade', 'Preço unitário', 'Subtotal', 'Forma de pagamento', 'Cliente'],
    ]
    vendas.forEach((v) => v.itens_venda.forEach((i) => {
      linhas.push([
        fmtData(v.data),
        fmtHora(v.created_at),
        i.produto,
        num(i.quantidade, 3),
        i.unidade,
        num(i.preco_unitario),
        num(i.subtotal),
        v.forma_pagamento,
        v.clientes?.nome || '',
      ])
    }))
    const csv = '﻿' + linhas.map((l) => l.map(cel).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `vendas-${mes}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const maxDia = Math.max(...r.porDia.map((d) => d.total), 0)

  return (
    <div className="pilha">
      <div className="cartao">
        <div className="navegar-dia">
          <button onClick={() => setMes(mudarMes(mes, -1))} aria-label="Mês anterior">◀</button>
          <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
          <button onClick={() => setMes(mudarMes(mes, 1))} aria-label="Próximo mês">▶</button>
        </div>
        <h2 className="centralizado">Fechamento de {nomeMes(mes)}</h2>
        <p className="sub centralizado">
          De {fmtData(limitesMes(mes).inicio)} a {fmtData(limitesMes(mes).fim)}
        </p>
        <button className="secundario largo" onClick={baixarCSV} disabled={carregando || vendas.length === 0}>
          ⬇ Baixar planilha do mês
        </button>
      </div>

      {erro && <p className="erro">{erro} <button className="link" onClick={carregar}>Tentar de novo</button></p>}
      {carregando ? (
        <p className="sub centralizado">Carregando…</p>
      ) : (
        <>
          <div className="numeros">
            <Numero titulo="Total vendido" valor={brl(r.total)} destaque />
            <Numero titulo="Entrou no caixa" valor={brl(r.caixa)} dica={`${brl(r.aVista)} à vista + ${brl(r.recebido)} recebidos`} />
            <Numero titulo="Vendido a prazo" valor={brl(r.aPrazo)} />
            <Numero titulo="Número de vendas" valor={r.qtd} />
            <Numero titulo="Ticket médio" valor={brl(r.ticket)} />
            <Numero titulo="Média por dia com venda" valor={brl(r.mediaDia)} dica={`${r.diasComVenda} dia${r.diasComVenda === 1 ? '' : 's'} com venda`} />
          </div>

          <div className="cartao">
            <h3>Vendas por dia</h3>
            {r.total === 0 ? (
              <p className="sub">Nenhuma venda neste mês.</p>
            ) : (
              <div className="grafico" role="img" aria-label="Gráfico de barras com o total vendido em cada dia do mês">
                {r.porDia.map((d) => (
                  <div className="barra-col" key={d.dia} title={`Dia ${d.dia}: ${brl(d.total)} (${d.qtd} venda${d.qtd === 1 ? '' : 's'})`}>
                    <div className="barra-area">
                      <div className="barra" style={{ height: maxDia ? `${(d.total / maxDia) * 100}%` : 0 }} />
                    </div>
                    <span className="barra-dia">{d.dia}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grade-2">
            <div className="cartao">
              <h3>Por forma de pagamento</h3>
              <table className="tabela">
                <tbody>
                  {r.porForma.map((f) => (
                    <tr key={f.forma}>
                      <td>{f.forma}</td>
                      <td className="sub">{f.qtd} venda{f.qtd === 1 ? '' : 's'}</td>
                      <td className="dir"><strong>{brl(f.total)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="cartao">
              <h3>Produtos que mais venderam</h3>
              {r.top.length === 0 ? (
                <p className="sub">Nenhum produto vendido.</p>
              ) : (
                <table className="tabela">
                  <tbody>
                    {r.top.map((p, i) => (
                      <tr key={p.produto + p.unidade}>
                        <td className="sub">{i + 1}º</td>
                        <td>{p.produto}<br /><small className="sub">{fmtQtd(p.quantidade, p.unidade)}</small></td>
                        <td className="dir"><strong>{brl(p.valor)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function Numero({ titulo, valor, dica, destaque }) {
  return (
    <div className={`cartao numero ${destaque ? 'destaque-num' : ''}`}>
      <span>{titulo}</span>
      <strong>{valor}</strong>
      {dica && <small>{dica}</small>}
    </div>
  )
}
