import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import {
  FORMAS, brl, hoje, fmtData, fmtHora, fmtQtd, nomeDiaSemana, somarDias, somarReais, horaAgora,
} from '../utils'
import { falha } from '../erros'
import { gravar } from '../salvamento'
import { linhasVendas, linhasTotais, baixarPlanilha } from '../planilha'
import { avisarPlanilhaBaixada } from '../avisos'
import { entregaDe, classeStatusEntrega, trocoDe, taxaCobrada } from '../entregas'

// Lista "Vendas do dia" da aba Vendas: escolher o dia, totais, resumo do dia
// e excluir venda. As vendas vêm da página (pages/Vendas.jsx).
// onRecarregar(silencioso): pede para a página buscar de novo as vendas do dia.
export default function VendasDoDia({ dia, setDia, diaDeHoje, vendas, carregando, erroLista, onRecarregar }) {
  // a partir das 18h aparece o botão "Baixar resumo de hoje"
  const [fimDoDia, setFimDoDia] = useState(() => horaAgora() >= 18)
  useEffect(() => {
    const t = setInterval(() => setFimDoDia(horaAgora() >= 18), 60000)
    return () => clearInterval(t)
  }, [])
  const [baixandoResumo, setBaixandoResumo] = useState(false)

  async function baixarResumoHoje() {
    const d = hoje()
    setBaixandoResumo(true)
    const { data, error } = await supabase
      .from('vendas')
      .select('id, data, forma_pagamento, total, created_at, clientes(nome), itens_venda(produto, quantidade, unidade, preco_unitario, subtotal, created_at), entregas(taxa, status)')
      .eq('data', d)
      .is('excluido_em', null)
      .order('created_at')
    if (error) {
      setBaixandoResumo(false)
      return alert(falha(error, { tela: 'Vendas', acao: 'baixar resumo de hoje', tipo: 'carregar' }))
    }
    data.forEach((v) => v.itens_venda.sort((a, b) => a.created_at.localeCompare(b.created_at)))
    const nome = `resumo-${d}.xlsx`
    try {
      await baixarPlanilha(nome, [...linhasVendas(data), ...linhasTotais(data)], 'Resumo do dia')
      avisarPlanilhaBaixada(nome)
    } catch (e) {
      alert(falha(e, { tela: 'Vendas', acao: 'gerar resumo de hoje', verbo: 'gerar a planilha' }))
    }
    setBaixandoResumo(false)
  }

  async function excluir(v) {
    const resumo = v.itens_venda.map((i) => `${fmtQtd(i.quantidade, i.unidade)} ${i.produto}`).join('\n')
    const comEnt = entregaDe(v) ? '\n\nA entrega desta venda também sai da lista de Entregas.' : ''
    if (!confirm(`Mover para a Lixeira a venda de ${brl(v.total)}?\n\n${resumo}${comEnt}\n\nVocê pode restaurá-la depois na aba Lixeira.`)) return
    const r = await gravar({
      chave: `excluir-venda:${v.id}`,
      tela: 'Vendas',
      acao: 'excluir venda',
      executar: () => supabase.from('vendas').update({ excluido_em: new Date().toISOString() }).eq('id', v.id),
      aviso: `✓ Venda de ${brl(v.total)} movida para a Lixeira`,
      aoConcluir: () => onRecarregar(true),
    })
    if (!r.ok) alert(r.mensagem)
  }

  const totalDia = somarReais(vendas, (v) => v.total)
  const porForma = FORMAS.map((f) => {
    const doTipo = vendas.filter((v) => v.forma_pagamento === f)
    return { forma: f, qtd: doTipo.length, total: somarReais(doTipo, (v) => v.total) }
  })

  return (
    <section>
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
        {fimDoDia && (
          <p className="centralizado">
            <button className="link" onClick={baixarResumoHoje} disabled={baixandoResumo}>
              {baixandoResumo ? 'Preparando…' : '📗 Baixar resumo de hoje'}
            </button>
          </p>
        )}

        <div className="destaque">
          <span>Total do dia</span>
          <strong>{brl(totalDia)}</strong>
          <small>{vendas.length} venda{vendas.length === 1 ? '' : 's'}</small>
        </div>

        <div className="formas">
          {porForma.map((f) => (
            <div key={f.forma} className="forma">
              <span>{f.forma}</span>
              <strong>{brl(f.total)}</strong>
              <small>{f.qtd} venda{f.qtd === 1 ? '' : 's'}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="cartao">
        <h3>Vendas de {fmtData(dia)}</h3>
        {erroLista && <p className="erro">{erroLista} <button className="link" onClick={() => onRecarregar()}>Tentar de novo</button></p>}
        {carregando ? (
          <p className="sub">Carregando…</p>
        ) : vendas.length === 0 ? (
          <p className="sub">Nenhuma venda neste dia.</p>
        ) : (
          <ul className="lista-vendas">
            {vendas.map((v) => (
              <li key={v.id}>
                <div className="venda-topo">
                  <span className="hora">{fmtHora(v.created_at)}</span>
                  <span className={`etiqueta ${v.forma_pagamento === 'A prazo' ? 'prazo' : ''}`}>{v.forma_pagamento}</span>
                  <strong className="valor">{brl(v.total)}</strong>
                </div>
                {v.clientes?.nome && <div className="cliente">👤 {v.clientes.nome}</div>}
                {entregaDe(v) && (
                  <div className="cliente">
                    🚚 Entrega{Number(entregaDe(v).taxa) > 0 && (
                      taxaCobrada(entregaDe(v)) > 0
                        ? <> · taxa {brl(entregaDe(v).taxa)}</>
                        : <> · <s>taxa {brl(entregaDe(v).taxa)}</s> não cobrada</>
                    )}
                    {trocoDe(entregaDe(v), v.total) !== null && <> · troco p/ {brl(entregaDe(v).troco_para)}</>}
                    {' '}<span className={`etiqueta ${classeStatusEntrega(entregaDe(v).status)}`}>{entregaDe(v).status}</span>
                  </div>
                )}
                <ul className="itens-venda">
                  {v.itens_venda.map((i) => (
                    <li key={i.id}>
                      <span>{fmtQtd(i.quantidade, i.unidade)} {i.produto} <small>× {brl(i.preco_unitario)}</small></span>
                      <span>{brl(i.subtotal)}</span>
                    </li>
                  ))}
                </ul>
                <button className="link perigo" onClick={() => excluir(v)}>Excluir venda</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
