import { useMemo, useState } from 'react'
import { supabase } from '../supabase'
import {
  FORMAS, brl, hoje, fmtData,
  lerEscala, lerCentavos, reais, emCentavos, subtotalCentavos, novoId, campoDeReais,
} from '../utils'
import { gravar, useRepetirComDadosAtuais } from '../salvamento'
import { entregaDe } from '../entregas'
import { useSeguirHoje } from '../hoje'
import EscolherCliente from './EscolherCliente'

const CHAVE_TAXA = 'petshop-ultima-taxa-entrega'
const CAMPOS_ENTREGA = ['telefone', 'endereco', 'bairro', 'ponto_referencia']
const entregaVazia = () => ({
  telefone: '', endereco: '', bairro: '', ponto_referencia: '',
  taxa: '', horario_desejado: '', observacoes: '', troco_para: '',
})

// " · levar R$ X de troco" (entrega em dinheiro), com o total confirmado pelo banco
function textoTroco(v) {
  const troco = entregaDe(v)?.troco_para
  if (!troco) return ''
  return ` · levar ${brl(reais(emCentavos(troco) - emCentavos(v.total)))} de troco`
}

const itemVazio = () => ({ chave: novoId(), produto: '', quantidade: '1', unidade: 'un', preco: '' })

// Formulário "Registrar venda" da aba Vendas.
// A página (pages/Vendas.jsx) carrega os produtos e clientes e recarrega a
// lista do dia quando a venda é gravada.
export default function VendaForm({
  produtos, clientes, erroCadastros, onRecarregarCadastros, onClienteCadastrado,
  onVendaSalva, onAtualizarLista,
}) {
  // ---- formulário ----
  const [idVenda, setIdVenda] = useState(novoId())
  const [itens, setItens] = useState([itemVazio()])
  const [forma, setForma] = useState('Dinheiro')
  const [cliente, setCliente] = useState(null) // escolhido na lista (nunca pelo nome digitado)
  const [dataVenda, setDataVenda] = useState(hoje())
  const [comEntrega, setComEntrega] = useState(false)
  const [ent, setEnt] = useState(entregaVazia())
  const [atualizarCadastro, setAtualizarCadastro] = useState(true)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState('')
  const [salvando, setSalvando] = useState(false)

  // a data da venda acompanha a virada do dia
  useSeguirHoje(setDataVenda)

  const mapaProdutos = useMemo(() => {
    const m = new Map()
    produtos.forEach((p) => m.set(p.produto.trim().toLowerCase(), p))
    return m
  }, [produtos])

  function alterarItem(i, campo, valor) {
    setSucesso('')
    setItens((lista) => {
      const nova = [...lista]
      const item = { ...nova[i], [campo]: valor }
      if (campo === 'produto') {
        const p = mapaProdutos.get(valor.trim().toLowerCase())
        if (p) {
          item.preco = campoDeReais(p.ultimo_preco)
          item.unidade = p.ultima_unidade
        }
      }
      nova[i] = item
      return nova
    })
  }

  // Tudo em CENTAVOS (inteiros), calculado igual ao banco:
  // cada subtotal = round(quantidade × preço, 2), e o total é a soma deles.
  const subtotalDe = (it) => {
    const q = lerEscala(it.quantidade, 3) // milésimos
    const p = lerCentavos(it.preco)
    return isFinite(q) && isFinite(p) && q >= 0 && p >= 0 ? subtotalCentavos(q, p) : 0
  }
  const totalItens = itens.reduce((s, it) => s + subtotalDe(it), 0)
  const taxaCent = comEntrega && ent.taxa.trim() ? lerCentavos(ent.taxa) : 0
  const totalForm = totalItens + (isFinite(taxaCent) && taxaCent > 0 ? taxaCent : 0)
  const trocoCent = comEntrega && forma === 'Dinheiro' && ent.troco_para.trim() ? lerCentavos(ent.troco_para) : null

  // cliente escolhido, com os dados mais recentes da lista (atualização automática)
  const clienteSel = (cliente && clientes.find((c) => c.id === cliente.id)) || cliente

  // ---- entrega: preenche com os dados do cadastro do cliente ----
  const dadosEntregaDe = (c) => Object.fromEntries(CAMPOS_ENTREGA.map((k) => [k, c?.[k] || '']))

  function escolherCliente(c) {
    setCliente(c)
    setSucesso('')
    if (comEntrega) setEnt((e) => ({ ...e, ...dadosEntregaDe(c) }))
  }

  function ligarEntrega(ligar) {
    setComEntrega(ligar)
    setSucesso('')
    if (ligar) {
      setAtualizarCadastro(true)
      setEnt((e) => ({ ...e, ...dadosEntregaDe(clienteSel), taxa: e.taxa || localStorage.getItem(CHAVE_TAXA) || '' }))
    }
  }
  const alterarEnt = (campo, valor) => setEnt((e) => ({ ...e, [campo]: valor }))
  const difereDoCadastro = !clienteSel || CAMPOS_ENTREGA.some((k) => ent[k].trim() !== (clienteSel[k] || '').trim())

  // "Tentar de novo" (rodapé) grava o formulário como está agora
  const repetirComDadosAtuais = useRepetirComDadosAtuais(() => salvar())

  async function salvar(e) {
    e?.preventDefault()
    if (salvando) return
    setErro('')
    setSucesso('')

    const preenchidos = itens.filter((it) => it.produto.trim() || it.preco.trim())
    if (preenchidos.length === 0) return setErro('Adicione pelo menos um item.')

    const payload = []
    for (const [n, it] of preenchidos.entries()) {
      const q = lerEscala(it.quantidade, 3) // milésimos
      const p = lerCentavos(it.preco)
      const rotulo = `Item ${n + 1}`
      if (!it.produto.trim()) return setErro(`${rotulo}: digite o nome do produto.`)
      if (!isFinite(q) || q <= 0) return setErro(`${rotulo}: quantidade inválida.`)
      if (it.unidade === 'un' && q % 1000 !== 0)
        return setErro(`${rotulo}: em "un" a quantidade deve ser um número inteiro. Para fração use "kg".`)
      if (!isFinite(p) || p < 0) return setErro(`${rotulo}: preço inválido.`)
      // usa a grafia já usada antes, para não criar "ração" e "Ração"
      const existente = mapaProdutos.get(it.produto.trim().toLowerCase())
      payload.push({
        produto: existente ? existente.produto : it.produto.trim(),
        quantidade: q / 1000,
        unidade: it.unidade,
        preco: reais(p),
      })
    }

    const nome = clienteSel?.nome || ''
    if (forma === 'A prazo' && !clienteSel) return setErro('Venda "A prazo": escolha o cliente.')
    if (!dataVenda) return setErro('Informe a data da venda.')

    if (comEntrega) {
      if (!clienteSel) return setErro('Entrega: escolha o cliente.')
      if (!ent.endereco.trim()) return setErro('Entrega: informe o endereço.')
      if (!isFinite(taxaCent) || taxaCent < 0) return setErro('Entrega: taxa inválida (deixe em branco se não cobrar).')
      if (trocoCent !== null) {
        if (!isFinite(trocoCent) || trocoCent <= 0) return setErro('Troco: valor inválido.')
        if (trocoCent < totalForm) return setErro(`Troco: o valor (${brl(reais(trocoCent))}) é menor que o total (${brl(reais(totalForm))}).`)
      }
    }

    const base = {
      p_id: idVenda,
      p_data: dataVenda,
      p_forma: forma,
      p_cliente_id: clienteSel?.id ?? null,
      p_cliente_nome: null, // nunca escolher/criar cliente pelo nome digitado
      p_itens: payload,
    }
    // dados congelados: "Tentar de novo" repete exatamente esta venda
    const rpc = comEntrega ? 'registrar_venda_com_entrega' : 'registrar_venda'
    const args = comEntrega
      ? {
          ...base,
          p_entrega: {
            ...Object.fromEntries(CAMPOS_ENTREGA.map((k) => [k, ent[k].trim()])),
            taxa: reais(taxaCent),
            horario_desejado: ent.horario_desejado.trim(),
            observacoes: ent.observacoes.trim(),
            troco_para: trocoCent !== null ? reais(trocoCent) : null,
            atualizar_cadastro: difereDoCadastro && atualizarCadastro,
          },
        }
      : base
    const taxaTxt = ent.taxa.trim()
    const entrega = comEntrega
    const id = idVenda
    const totalEsperado = totalForm // centavos, para conferir com o banco

    setSalvando(true)
    const r = await gravar({
      chave: `venda:${id}`,
      tela: 'Vendas',
      acao: 'salvar venda',
      repetir: repetirComDadosAtuais,
      // grava e depois lê a venda: o aviso e o troco usam o total CONFIRMADO pelo banco
      executar: async () => {
        const gravada = await supabase.rpc(rpc, args)
        if (gravada.error) return gravada
        return supabase.from('vendas').select('id, total, entregas(troco_para)').eq('id', id).single()
      },
      aviso: (v) => `✓ Venda de ${brl(v.total)} salva${entrega ? ' · entrega criada' : ''}${textoTroco(v)}`,
      aoConcluir: (v) => {
        // A venda com este número já existia (gravada numa tentativa anterior cuja
        // resposta se perdeu) e com outro total: o formulário foi alterado depois.
        // Não limpa nada: as alterações continuam na tela para salvar como venda nova.
        if (emCentavos(v.total) !== totalEsperado) {
          setIdVenda(novoId())
          setErro(
            `Esta venda já tinha sido gravada antes (a internet caiu na resposta) com ${brl(v.total)}, ` +
            `diferente do formulário (${brl(reais(totalEsperado))}). As alterações NÃO foram gravadas: confira a venda na lista. ` +
            'O formulário continua preenchido: se precisar, exclua a venda da lista e salve de novo.'
          )
          onAtualizarLista()
          return
        }
        setErro('')
        setSucesso(
          `✓ Venda de ${brl(v.total)} salva com sucesso (${fmtData(dataVenda)}${nome ? ` · ${nome}` : ''}).` +
          textoTroco(v) +
          (entrega ? ' 🚚 Entrega criada (veja na aba Entregas).' : '')
        )
        if (entrega && taxaTxt) localStorage.setItem(CHAVE_TAXA, taxaTxt)
        setComEntrega(false)
        setEnt(entregaVazia())
        setIdVenda(novoId())
        setItens([itemVazio()])
        setCliente(null)
        setForma('Dinheiro')
        setDataVenda(hoje()) // a próxima venda volta para hoje
        onVendaSalva(dataVenda)
      },
    })
    setSalvando(false)
    // em caso de erro NÃO limpa o formulário: o dono pode tentar de novo
    if (!r.ok) setErro(r.mensagem)
  }

  return (
    <section className="cartao">
      <h2>Registrar venda</h2>
      {erroCadastros && (
        <p className="erro">{erroCadastros} <button type="button" className="link" onClick={onRecarregarCadastros}>Tentar de novo</button></p>
      )}
      <form onSubmit={salvar} noValidate>
        <fieldset className="campos" disabled={salvando}>
        <datalist id="lista-produtos">
          {produtos.map((p) => <option key={p.produto} value={p.produto} />)}
        </datalist>

        <div className="itens">
          {itens.map((it, i) => (
            <div className="item" key={it.chave}>
              <div className="item-topo">
                <span className="item-num">Item {i + 1}</span>
                {itens.length > 1 && (
                  <button
                    type="button"
                    className="remover"
                    onClick={() => setItens(itens.filter((_, j) => j !== i))}
                  >
                    ✕ Remover
                  </button>
                )}
              </div>
              <input
                className="campo-produto"
                list="lista-produtos"
                placeholder="Nome do produto"
                autoComplete="off"
                value={it.produto}
                onChange={(e) => alterarItem(i, 'produto', e.target.value)}
              />
              <div className="item-linha">
                <label>
                  Quantidade
                  <input
                    inputMode="decimal"
                    value={it.quantidade}
                    onChange={(e) => alterarItem(i, 'quantidade', e.target.value)}
                    placeholder={it.unidade === 'kg' ? '0,500' : '1'}
                  />
                </label>
                <div className="unidade">
                  {['un', 'kg'].map((u) => (
                    <button
                      type="button"
                      key={u}
                      className={it.unidade === u ? 'sel' : ''}
                      onClick={() => alterarItem(i, 'unidade', u)}
                    >
                      {u}
                    </button>
                  ))}
                </div>
                <label>
                  {it.unidade === 'kg' ? 'Preço por kg' : 'Preço unit.'}
                  <input
                    inputMode="decimal"
                    placeholder="0,00"
                    value={it.preco}
                    onChange={(e) => alterarItem(i, 'preco', e.target.value)}
                  />
                </label>
              </div>
              <div className="item-subtotal">Subtotal: <strong>{brl(reais(subtotalDe(it)))}</strong></div>
            </div>
          ))}
        </div>

        <button type="button" className="secundario largo" onClick={() => setItens([...itens, itemVazio()])}>
          + Adicionar item
        </button>

        <label>Forma de pagamento</label>
        <div className="opcoes-forma">
          {FORMAS.map((f) => (
            <button
              type="button"
              key={f}
              className={forma === f ? 'sel' : ''}
              onClick={() => setForma(f)}
            >
              {f}
            </button>
          ))}
        </div>

        <label>
          Cliente {forma === 'A prazo' || comEntrega ? <b className="obrigatorio">(obrigatório)</b> : <span className="sub">(opcional)</span>}
        </label>
        <EscolherCliente
          clientes={clientes}
          cliente={clienteSel}
          onEscolher={escolherCliente}
          onCadastrado={onClienteCadastrado}
        />

        {/* ---------- entrega ---------- */}
        <label className="checagem grande-check">
          <input type="checkbox" checked={comEntrega} onChange={(e) => ligarEntrega(e.target.checked)} />
          🚚 Entrega
        </label>
        {comEntrega && (
          <div className="caixa-busca">
            {!clienteSel && <p className="dica">Escolha o cliente acima: os dados de entrega vêm do cadastro dele.</p>}
            <label>
              Telefone
              <input inputMode="tel" value={ent.telefone} onChange={(e) => alterarEnt('telefone', e.target.value)} placeholder="(00) 00000-0000" />
            </label>
            <label>
              Endereço <b className="obrigatorio">(obrigatório)</b>
              <input value={ent.endereco} onChange={(e) => alterarEnt('endereco', e.target.value)} placeholder="Rua, número, complemento" />
            </label>
            <div className="grade-filtros">
              <label>
                Bairro
                <input value={ent.bairro} onChange={(e) => alterarEnt('bairro', e.target.value)} />
              </label>
              <label>
                Ponto de referência
                <input value={ent.ponto_referencia} onChange={(e) => alterarEnt('ponto_referencia', e.target.value)} />
              </label>
            </div>
            {clienteSel && difereDoCadastro && (
              <label className="checagem">
                <input type="checkbox" checked={atualizarCadastro} onChange={(e) => setAtualizarCadastro(e.target.checked)} />
                Atualizar estes dados no cadastro do cliente
              </label>
            )}
            <div className="grade-filtros">
              <label>
                Taxa de entrega
                <input inputMode="decimal" placeholder="0,00" value={ent.taxa} onChange={(e) => alterarEnt('taxa', e.target.value)} />
              </label>
              <label>
                Horário desejado <span className="sub">(opcional)</span>
                <input value={ent.horario_desejado} onChange={(e) => alterarEnt('horario_desejado', e.target.value)} placeholder="Ex.: 14h, à tarde" />
              </label>
            </div>
            {forma === 'Dinheiro' && (
              <label>
                Troco para quanto? <span className="sub">(opcional)</span>
                <input inputMode="decimal" placeholder="Ex.: 100,00" value={ent.troco_para} onChange={(e) => alterarEnt('troco_para', e.target.value)} />
                {trocoCent !== null && isFinite(trocoCent) && trocoCent >= totalForm && (
                  <small className="sub">Levar {brl(reais(trocoCent - totalForm))} de troco.</small>
                )}
              </label>
            )}
            <label>
              Observações da entrega <span className="sub">(opcional)</span>
              <textarea rows={2} value={ent.observacoes} onChange={(e) => alterarEnt('observacoes', e.target.value)} placeholder="Ex.: interfone quebrado, ligar ao chegar" />
            </label>
          </div>
        )}

        <label>
          Data da venda
          <input type="date" value={dataVenda} onChange={(e) => setDataVenda(e.target.value)} />
        </label>

        <div className="total-form">
          <span>
            Total da venda
            {comEntrega && taxaCent > 0 && <small className="sub bloco">itens {brl(reais(totalItens))} + entrega {brl(reais(taxaCent))}</small>}
          </span>
          <strong>{brl(reais(totalForm))}</strong>
        </div>

        {erro && <p className="erro" role="alert">{erro}</p>}
        {sucesso && <p className="sucesso" role="status">{sucesso}</p>}

        <button className="primario largo grande" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar venda'}
        </button>
        </fieldset>
      </form>
    </section>
  )
}
