import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import ClienteForm from '../components/ClienteForm'
import {
  FORMAS_PAGAMENTO, brl, hoje, fmtData, fmtQtd, lerNumero, arred, mensagemErro, novoId,
} from '../utils'

export default function ClienteDetalhe({ clienteId, onVoltar }) {
  const [cliente, setCliente] = useState(null)
  const [vendas, setVendas] = useState([])
  const [pagamentos, setPagamentos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erroCarga, setErroCarga] = useState('')
  const [editando, setEditando] = useState(false)

  // formulário de pagamento
  const [idPag, setIdPag] = useState(novoId())
  const [valor, setValor] = useState('')
  const [forma, setForma] = useState('Dinheiro')
  const [dataPag, setDataPag] = useState(hoje())
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function carregar() {
    setCarregando(true)
    setErroCarga('')
    const [c, v, p] = await Promise.all([
      supabase.from('saldo_clientes').select('*').eq('id', clienteId).single(),
      supabase
        .from('vendas')
        .select('id, data, forma_pagamento, total, created_at, itens_venda(id, produto, quantidade, unidade, subtotal, created_at)')
        .eq('cliente_id', clienteId)
        .is('excluido_em', null),
      supabase
        .from('pagamentos')
        .select('id, data, valor, forma_pagamento, created_at')
        .eq('cliente_id', clienteId)
        .is('excluido_em', null),
    ])
    setCarregando(false)
    const falha = c.error || v.error || p.error
    if (falha) return setErroCarga(mensagemErro(falha))
    setCliente(c.data)
    setVendas(v.data)
    setPagamentos(p.data)
  }

  useEffect(() => { carregar() }, [clienteId])

  const saldo = arred(cliente?.saldo)
  const ordenar = (a, b) => b.data.localeCompare(a.data) || b.created_at.localeCompare(a.created_at)
  const ultimoPag = [...pagamentos].sort(ordenar)[0]

  const historico = [
    ...vendas.map((v) => ({ tipo: 'compra', ...v })),
    ...pagamentos.map((p) => ({ tipo: 'pagamento', ...p })),
  ].sort(ordenar)

  async function registrar(valorNum) {
    setErro('')
    setSucesso('')
    if (!isFinite(valorNum) || valorNum <= 0) return setErro('Informe um valor válido.')
    if (!dataPag) return setErro('Informe a data do pagamento.')
    if (valorNum > saldo + 0.004 &&
        !confirm(`O valor (${brl(valorNum)}) é maior que o saldo devedor (${brl(saldo)}). Registrar mesmo assim?`)) return

    setSalvando(true)
    const { error } = await supabase.from('pagamentos').insert({
      id: idPag,
      cliente_id: clienteId,
      data: dataPag,
      valor: arred(valorNum),
      forma_pagamento: forma,
    })
    setSalvando(false)
    // código 23505 = já gravado numa tentativa anterior (não duplica)
    if (error && error.code !== '23505') return setErro(mensagemErro(error))

    setSucesso(`✓ Pagamento de ${brl(valorNum)} registrado.`)
    setIdPag(novoId())
    setValor('')
    carregar()
  }

  function quitarTudo() {
    if (saldo <= 0) return
    if (!confirm(`Quitar tudo: registrar pagamento de ${brl(saldo)} em ${forma} na data ${fmtData(dataPag)}?`)) return
    registrar(saldo)
  }

  async function excluirPagamento(p) {
    if (!confirm(`Mover para a Lixeira o pagamento de ${brl(p.valor)} (${p.forma_pagamento}) de ${fmtData(p.data)}?\n\nVocê pode restaurá-lo depois na aba Lixeira.`)) return
    const { error } = await supabase.from('pagamentos').update({ excluido_em: new Date().toISOString() }).eq('id', p.id)
    if (error) return alert(mensagemErro(error))
    carregar()
  }

  if (carregando && !cliente) return <p className="sub centralizado">Carregando…</p>

  return (
    <div className="pilha">
      <button className="link voltar" onClick={onVoltar}>← Voltar para a lista</button>

      {erroCarga && <p className="erro">{erroCarga} <button className="link" onClick={carregar}>Tentar de novo</button></p>}

      {cliente && (
        <>
          <div className="cartao">
            <div className="cliente-cab">
              <div>
                <h2>{cliente.nome}</h2>
                <p className="sub">{cliente.telefone || 'sem telefone'}</p>
              </div>
              <button className="secundario" onClick={() => setEditando(true)}>Editar</button>
            </div>
            <div className="numeros">
              <div className={`numero ${saldo > 0 ? 'destaque-num' : ''}`}>
                <span>Saldo devedor</span>
                <strong>{brl(saldo)}</strong>
              </div>
              <div className="numero">
                <span>Último pagamento</span>
                {ultimoPag ? (
                  <>
                    <strong>{brl(ultimoPag.valor)}</strong>
                    <small>{fmtData(ultimoPag.data)} · {ultimoPag.forma_pagamento}</small>
                  </>
                ) : (
                  <strong className="sub">nenhum</strong>
                )}
              </div>
            </div>
          </div>

          <div className="cartao">
            <h3>Registrar pagamento</h3>
            <form onSubmit={(e) => { e.preventDefault(); registrar(lerNumero(valor)) }} noValidate>
              <label>
                Valor recebido
                <input inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
              </label>
              <label>Forma</label>
              <div className="opcoes-forma">
                {FORMAS_PAGAMENTO.map((f) => (
                  <button type="button" key={f} className={forma === f ? 'sel' : ''} onClick={() => setForma(f)}>{f}</button>
                ))}
              </div>
              <label>
                Data
                <input type="date" value={dataPag} onChange={(e) => setDataPag(e.target.value)} />
              </label>
              {erro && <p className="erro" role="alert">{erro}</p>}
              {sucesso && <p className="sucesso" role="status">{sucesso}</p>}
              <div className="acoes">
                <button type="button" className="secundario" disabled={salvando || saldo <= 0} onClick={quitarTudo}>
                  Quitar tudo ({brl(Math.max(saldo, 0))})
                </button>
                <button className="primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Registrar pagamento'}</button>
              </div>
            </form>
          </div>

          <div className="cartao">
            <h3>Histórico</h3>
            {historico.length === 0 ? (
              <p className="sub">Nenhuma compra ou pagamento.</p>
            ) : (
              <ul className="historico">
                {historico.map((h) =>
                  h.tipo === 'compra' ? (
                    <li key={'v' + h.id} className="compra">
                      <div className="hist-topo">
                        <span>{fmtData(h.data)} · Compra <span className={`etiqueta ${h.forma_pagamento === 'A prazo' ? 'prazo' : ''}`}>{h.forma_pagamento}</span></span>
                        <strong>{brl(h.total)}</strong>
                      </div>
                      <small className="sub">
                        {[...h.itens_venda]
                          .sort((a, b) => a.created_at.localeCompare(b.created_at))
                          .map((i) => `${fmtQtd(i.quantidade, i.unidade)} ${i.produto}`).join(' · ')}
                      </small>
                    </li>
                  ) : (
                    <li key={'p' + h.id} className="pagamento">
                      <div className="hist-topo">
                        <span>{fmtData(h.data)} · Pagamento ({h.forma_pagamento})</span>
                        <strong className="positivo">− {brl(h.valor)}</strong>
                      </div>
                      <button className="link perigo" onClick={() => excluirPagamento(h)}>Excluir pagamento</button>
                    </li>
                  )
                )}
              </ul>
            )}
            <p className="sub dica">Só as compras "A prazo" entram no saldo devedor.</p>
          </div>
        </>
      )}

      {editando && (
        <ClienteForm
          cliente={cliente}
          onCancelar={() => setEditando(false)}
          onSalvo={() => { setEditando(false); carregar() }}
        />
      )}
    </div>
  )
}
