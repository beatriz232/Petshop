import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import ClienteForm from '../components/ClienteForm'
import AnimalForm from '../components/AnimalForm'
import {
  FORMAS_PAGAMENTO, brl, hoje, fmtData, fmtQtd, lerCentavos, emCentavos, reais, novoId,
} from '../utils'
import { falha } from '../erros'
import { gravar, useRepetirComDadosAtuais } from '../salvamento'
import { useAtualizacao } from '../realtime'
import { textoServicos } from '../banhotosa'
import { entregaDe, taxaCobrada } from '../entregas'
import { useSeguirHoje } from '../hoje'

export default function ClienteDetalhe({ clienteId, onVoltar }) {
  const [cliente, setCliente] = useState(null)
  const [vendas, setVendas] = useState([])
  const [pagamentos, setPagamentos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erroCarga, setErroCarga] = useState('')
  const [editando, setEditando] = useState(false)
  const [dados, setDados] = useState(null) // telefone e endereço (tabela clientes)
  const [animais, setAnimais] = useState([])
  const [atendimentos, setAtendimentos] = useState([]) // banho e tosa com pagamento registrado
  const [animalAberto, setAnimalAberto] = useState(null) // {} = novo, objeto = editar

  // formulário de pagamento
  const [idPag, setIdPag] = useState(novoId())
  const [valor, setValor] = useState('')
  const [forma, setForma] = useState('Dinheiro')
  const [dataPag, setDataPag] = useState(hoje())
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState('')
  const [salvando, setSalvando] = useState(false)
  useSeguirHoje(setDataPag) // a data do pagamento acompanha a virada do dia

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErroCarga('')
    const [c, d, a, v, p, ag] = await Promise.all([
      supabase.from('saldo_clientes').select('*').eq('id', clienteId).single(),
      supabase.from('clientes').select('*').eq('id', clienteId).single(),
      supabase
        .from('animais')
        .select('id, nome, porte, raca, observacoes, created_at')
        .eq('cliente_id', clienteId)
        .is('excluido_em', null)
        .order('nome'),
      supabase
        .from('vendas')
        .select('id, data, forma_pagamento, total, created_at, itens_venda(id, produto, quantidade, unidade, subtotal, created_at), entregas(taxa, status)')
        .eq('cliente_id', clienteId)
        .is('excluido_em', null),
      supabase
        .from('pagamentos')
        .select('id, data, valor, forma_pagamento, created_at')
        .eq('cliente_id', clienteId)
        .is('excluido_em', null),
      supabase
        .from('agendamentos')
        .select('id, data, data_pagamento, forma_pagamento, total, servicos, servico_outro, status, created_at, animais(nome)')
        .eq('cliente_id', clienteId)
        .not('forma_pagamento', 'is', null)
        .neq('status', 'Cancelado')
        .is('excluido_em', null),
    ])
    setCarregando(false)
    const falhou = c.error || d.error || a.error || v.error || p.error || ag.error
    if (falhou) return setErroCarga(falha(falhou, { tela: 'Cliente', acao: 'carregar cliente', tipo: 'carregar' }))
    setCliente(c.data)
    setDados(d.data)
    setAnimais(a.data)
    setAtendimentos(ag.data)
    setVendas(v.data)
    setPagamentos(p.data)
  }, [clienteId])

  useEffect(() => { carregar() }, [carregar])
  // só recarrega os dados da tela; o formulário de pagamento continua como está
  useAtualizacao(['clientes', 'animais', 'vendas', 'itens_venda', 'pagamentos', 'agendamentos'], carregar)

  const saldoCent = emCentavos(cliente?.saldo)
  const saldo = reais(saldoCent)
  const ordenar = (a, b) => b.data.localeCompare(a.data) || b.created_at.localeCompare(a.created_at)
  const ultimoPag = [...pagamentos].sort(ordenar)[0]

  const historico = [
    ...vendas.map((v) => ({ tipo: 'compra', ...v })),
    ...atendimentos.map((t) => ({ tipo: 'banho', ...t, data: t.data_pagamento, data_atendimento: t.data })),
    ...pagamentos.map((p) => ({ tipo: 'pagamento', ...p })),
  ].sort(ordenar)

  // valorCent: valor em centavos
  // "Tentar de novo" (rodapé) usa o formulário como está agora
  // (ou o saldo atual, se o pedido foi "Quitar tudo")
  const ultimoPedido = useRef('valor') // 'valor' | 'quitar'
  const repetirComDadosAtuais = useRepetirComDadosAtuais(() =>
    ultimoPedido.current === 'quitar' ? registrar(saldoCent, 'quitar') : registrar(lerCentavos(valor))
  )

  async function registrar(valorCent, modo = 'valor') {
    ultimoPedido.current = modo
    setErro('')
    setSucesso('')
    if (!isFinite(valorCent) || valorCent <= 0) return setErro('Informe um valor válido.')
    if (!dataPag) return setErro('Informe a data do pagamento.')
    if (valorCent > saldoCent &&
        !confirm(`O valor (${brl(reais(valorCent))}) é maior que o saldo devedor (${brl(saldo)}). Registrar mesmo assim?`)) return

    const linha = { id: idPag, cliente_id: clienteId, data: dataPag, valor: reais(valorCent), forma_pagamento: forma }
    setSalvando(true)
    const r = await gravar({
      chave: `pagamento:${idPag}`,
      tela: 'Cliente',
      acao: 'registrar pagamento',
      repetir: repetirComDadosAtuais,
      executar: async () => {
        const r = await supabase.from('pagamentos').insert(linha)
        // já gravado numa tentativa anterior (a resposta se perdeu): não duplica,
        // e grava por cima os dados atuais do formulário
        if (r.error?.code === '23505') {
          return supabase.from('pagamentos')
            .update({ data: linha.data, valor: linha.valor, forma_pagamento: linha.forma_pagamento })
            .eq('id', linha.id)
        }
        return r
      },
      aviso: `✓ Pagamento de ${brl(linha.valor)} registrado`,
      aoConcluir: () => {
        setErro('')
        setSucesso(`✓ Pagamento de ${brl(linha.valor)} registrado.`)
        setIdPag(novoId())
        setValor('')
        setDataPag(hoje())
        carregar()
      },
    })
    setSalvando(false)
    if (!r.ok) setErro(r.mensagem)
  }

  function quitarTudo() {
    if (saldoCent <= 0) return
    if (!confirm(`Quitar tudo: registrar pagamento de ${brl(saldo)} em ${forma} na data ${fmtData(dataPag)}?`)) return
    registrar(saldoCent, 'quitar')
  }

  async function excluirPagamento(p) {
    if (!confirm(`Mover para a Lixeira o pagamento de ${brl(p.valor)} (${p.forma_pagamento}) de ${fmtData(p.data)}?\n\nVocê pode restaurá-lo depois na aba Lixeira.`)) return
    const r = await gravar({
      chave: `excluir-pagamento:${p.id}`,
      tela: 'Cliente',
      acao: 'excluir pagamento',
      executar: () => supabase.from('pagamentos').update({ excluido_em: new Date().toISOString() }).eq('id', p.id),
      aviso: `✓ Pagamento de ${brl(p.valor)} movido para a Lixeira`,
      aoConcluir: () => carregar(),
    })
    if (!r.ok) alert(r.mensagem)
  }

  async function excluirAnimal(an) {
    if (!confirm(`Mover para a Lixeira o animal "${an.nome}"?\n\nVocê pode restaurá-lo depois na aba Lixeira.`)) return
    const r = await gravar({
      chave: `excluir-animal:${an.id}`,
      tela: 'Cliente',
      acao: 'excluir animal',
      executar: () => supabase.from('animais').update({ excluido_em: new Date().toISOString() }).eq('id', an.id),
      aviso: `✓ ${an.nome} movido para a Lixeira`,
      aoConcluir: () => carregar(),
    })
    if (!r.ok) alert(r.mensagem)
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
              </div>
              <button className="secundario" onClick={() => setEditando(true)}>Editar</button>
            </div>
            <dl className="dados-cliente">
              <dt>Telefone</dt>
              <dd>{dados?.telefone || <span className="sub">não informado</span>}</dd>
              <dt>Endereço</dt>
              <dd>{dados?.endereco || <span className="sub">não informado</span>}</dd>
              <dt>Bairro</dt>
              <dd>{dados?.bairro || <span className="sub">não informado</span>}</dd>
              <dt>Ponto de referência</dt>
              <dd>{dados?.ponto_referencia || <span className="sub">não informado</span>}</dd>
            </dl>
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
            <div className="cliente-cab">
              <h3>Animais ({animais.length})</h3>
              <button className="primario" onClick={() => setAnimalAberto({})}>+ Animal</button>
            </div>
            {animais.length === 0 ? (
              <p className="sub">Nenhum animal cadastrado.</p>
            ) : (
              <ul className="historico">
                {animais.map((an) => (
                  <li key={an.id}>
                    <div className="hist-topo">
                      <span>
                        <strong>🐶 {an.nome}</strong> <span className="etiqueta">{an.porte}</span>
                        {an.raca && <span className="sub"> · {an.raca}</span>}
                      </span>
                    </div>
                    {an.observacoes && <p className="obs-animal">⚠️ {an.observacoes}</p>}
                    <div className="hist-rodape">
                      <button className="secundario" onClick={() => setAnimalAberto(an)}>Editar</button>
                      <button className="link perigo" onClick={() => excluirAnimal(an)}>Excluir</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="cartao">
            <h3>Registrar pagamento</h3>
            <form onSubmit={(e) => { e.preventDefault(); registrar(lerCentavos(valor)) }} noValidate>
              <fieldset className="campos" disabled={salvando}>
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
              </fieldset>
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
                        {entregaDe(h) && ` · 🚚 entrega${taxaCobrada(entregaDe(h)) > 0 ? ` ${brl(entregaDe(h).taxa)}` : entregaDe(h).status === 'Cancelada' ? ' cancelada' : ''}`}
                      </small>
                    </li>
                  ) : h.tipo === 'banho' ? (
                    <li key={'b' + h.id} className="compra">
                      <div className="hist-topo">
                        <span>{fmtData(h.data)} · Banho e tosa - {h.animais?.nome} <span className={`etiqueta ${h.forma_pagamento === 'A prazo' ? 'prazo' : ''}`}>{h.forma_pagamento}</span></span>
                        <strong>{brl(h.total)}</strong>
                      </div>
                      <small className="sub">{textoServicos(h)} · atendimento de {fmtData(h.data_atendimento)}</small>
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
            <p className="sub dica">Só as compras e os banhos e tosas &quot;A prazo&quot; entram no saldo devedor.</p>
          </div>
        </>
      )}

      {editando && (
        <ClienteForm
          cliente={dados || cliente}
          onCancelar={() => setEditando(false)}
          onSalvo={() => { setEditando(false); carregar() }}
        />
      )}

      {animalAberto && (
        <AnimalForm
          clienteId={clienteId}
          animal={animalAberto}
          onCancelar={() => setAnimalAberto(null)}
          onSalvo={() => { setAnimalAberto(null); carregar() }}
        />
      )}
    </div>
  )
}
