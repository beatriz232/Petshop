import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase, buscarTudo } from '../supabase'
import { brl, hoje, fmtData, lerCentavos, emCentavos, reais, novoId } from '../utils'
import { falha } from '../erros'
import { gravar } from '../salvamento'
import { SERVICOS, CHAVE_TAXA, valorSugeridoCentavos, fmtHorario, textoServicos } from '../banhotosa'
import ClienteForm from './ClienteForm'
import AnimalForm from './AnimalForm'

// centavos -> texto do campo (ex.: 12,50)
const campoDeCentavos = (c) => (c / 100).toFixed(2).replace('.', ',')

// Novo agendamento ou edição de um existente (tela cheia, com "Voltar").
export default function AgendamentoForm({ agendamento, dataInicial, onSalvo, onCancelar }) {
  const editando = Boolean(agendamento?.id)
  const idRef = useRef(agendamento?.id || novoId())

  // ---- cadastros ----
  const [clientes, setClientes] = useState([])
  const [precos, setPrecos] = useState({})
  const [animais, setAnimais] = useState([])

  // ---- campos ----
  const [data, setData] = useState(agendamento?.data || dataInicial || hoje())
  const [horario, setHorario] = useState(agendamento?.horario ? fmtHorario(agendamento.horario) : '')
  const [cliente, setCliente] = useState(null)
  const [busca, setBusca] = useState('')
  const [animalId, setAnimalId] = useState(agendamento?.animal_id || '')
  const [servicos, setServicos] = useState(agendamento?.servicos || [])
  const [servicoOutro, setServicoOutro] = useState(agendamento?.servico_outro || '')
  const [valor, setValor] = useState(editando ? campoDeCentavos(emCentavos(agendamento.valor)) : '')
  const [valorManual, setValorManual] = useState(editando)
  const [busca_entrega, setBuscaEntrega] = useState(agendamento?.busca_entrega || false)
  const [taxa, setTaxa] = useState(editando && agendamento.busca_entrega ? campoDeCentavos(emCentavos(agendamento.taxa_busca)) : '')
  const [taxaManual, setTaxaManual] = useState(editando && agendamento.busca_entrega)
  const [observacoes, setObservacoes] = useState(agendamento?.observacoes || '')

  const [conflitos, setConflitos] = useState([])
  const [modal, setModal] = useState(null) // 'novo-cliente' | 'editar-cliente' | 'novo-animal'
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  // carrega clientes e preços
  useEffect(() => {
    buscarTudo(() =>
      supabase.from('clientes').select('id, nome, telefone, endereco, bairro, ponto_referencia').order('nome').order('id')
    )
      .then((lista) => {
        setClientes(lista)
        if (agendamento?.cliente_id) setCliente(lista.find((c) => c.id === agendamento.cliente_id) || null)
      })
      .catch((e) => setErro(falha(e, { tela: 'Banho e Tosa', acao: 'carregar clientes', tipo: 'carregar' })))
    supabase.from('precos_banho_tosa').select('chave, valor').then(({ data: linhas, error }) => {
      if (error) return falha(error, { tela: 'Banho e Tosa', acao: 'carregar preços', tipo: 'carregar' })
      setPrecos(Object.fromEntries(linhas.map((l) => [l.chave, Number(l.valor)])))
    })
  }, [])

  // animais do cliente escolhido
  async function carregarAnimais(clienteId) {
    const { data: lista, error } = await supabase
      .from('animais')
      .select('id, nome, porte, raca, observacoes')
      .eq('cliente_id', clienteId)
      .is('excluido_em', null)
      .order('nome')
    if (error) return setErro(falha(error, { tela: 'Banho e Tosa', acao: 'carregar animais', tipo: 'carregar' }))
    setAnimais(lista)
    if (lista.length === 1 && !animalId) setAnimalId(lista[0].id)
  }
  useEffect(() => { if (cliente?.id) carregarAnimais(cliente.id); else setAnimais([]) }, [cliente?.id])

  const animal = animais.find((a) => a.id === animalId)

  // preço automático (até a pessoa digitar um valor diferente)
  const sugerido = valorSugeridoCentavos(precos, servicos, animal?.porte) // centavos
  useEffect(() => {
    if (!valorManual) setValor(sugerido ? campoDeCentavos(sugerido) : '')
  }, [sugerido, valorManual])
  useEffect(() => {
    if (busca_entrega && !taxaManual) setTaxa(precos[CHAVE_TAXA] ? campoDeCentavos(emCentavos(precos[CHAVE_TAXA])) : '')
  }, [busca_entrega, taxaManual, precos])

  // aviso de horário repetido (não bloqueia)
  useEffect(() => {
    if (!data || !horario) return setConflitos([])
    let cancelado = false
    const t = setTimeout(async () => {
      const { data: lista, error } = await supabase
        .from('agendamentos')
        .select('id, horario, servicos, servico_outro, animais(nome), clientes(nome)')
        .eq('data', data)
        .eq('horario', horario)
        .neq('status', 'Cancelado')
        .is('excluido_em', null)
      if (cancelado) return
      if (error) return falha(error, { tela: 'Banho e Tosa', acao: 'verificar horário', tipo: 'carregar' })
      setConflitos(lista.filter((a) => a.id !== idRef.current))
    }, 300)
    return () => { cancelado = true; clearTimeout(t) }
  }, [data, horario])

  // busca de cliente por nome ou telefone
  const encontrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return []
    const digitos = termo.replace(/\D/g, '')
    return clientes
      .filter((c) =>
        c.nome.toLowerCase().includes(termo) ||
        (digitos.length >= 3 && (c.telefone || '').replace(/\D/g, '').includes(digitos))
      )
      .slice(0, 8)
  }, [busca, clientes])

  function escolherCliente(c) {
    setCliente(c)
    setBusca('')
    setAnimalId('')
    setErro('')
  }

  function alternarServico(s) {
    setServicos((lista) => (lista.includes(s) ? lista.filter((x) => x !== s) : [...lista, s]))
  }

  // em centavos, igual ao banco
  const valorCent = lerCentavos(valor)
  const taxaCent = busca_entrega ? lerCentavos(taxa) : 0
  const total = reais((isFinite(valorCent) ? valorCent : 0) + (isFinite(taxaCent) ? taxaCent : 0))

  async function salvar(e) {
    e.preventDefault()
    if (salvando) return
    setErro('')
    if (!data) return setErro('Informe a data.')
    if (!horario) return setErro('Informe o horário.')
    if (!cliente) return setErro('Escolha o cliente.')
    if (!animalId) return setErro('Escolha o animal.')
    if (servicos.length === 0) return setErro('Marque pelo menos um serviço.')
    if (!isFinite(valorCent) || valorCent < 0) return setErro('Informe um valor válido.')
    if (busca_entrega && (!isFinite(taxaCent) || taxaCent < 0)) return setErro('Informe uma taxa de busca e entrega válida (ou 0).')

    const dados = {
      data,
      horario,
      cliente_id: cliente.id,
      animal_id: animalId,
      servicos: SERVICOS.filter((s) => servicos.includes(s)),
      servico_outro: servicos.includes('Outro') ? servicoOutro.trim() || null : null,
      valor: reais(valorCent),
      busca_entrega,
      taxa_busca: busca_entrega ? reais(taxaCent) : 0,
      observacoes: observacoes.trim() || null,
    }

    const id = idRef.current
    const nomeAnimal = animal?.nome || 'animal'
    setSalvando(true)
    const r = await gravar({
      chave: `agendamento:${id}`,
      tela: 'Banho e Tosa',
      acao: editando ? 'editar agendamento' : 'novo agendamento',
      executar: () => editando
        ? supabase.from('agendamentos').update(dados).eq('id', id)
        : supabase.from('agendamentos').insert({ id, ...dados }),
      ignorarCodigos: ['23505'], // já gravado numa tentativa anterior (não duplica)
      aviso: `✓ Agendamento do ${nomeAnimal} salvo (${fmtData(dados.data).slice(0, 5)} às ${dados.horario})`,
      aoConcluir: () => onSalvo({ id, ...dados }),
    })
    setSalvando(false)
    // NÃO limpa o formulário em caso de erro
    if (!r.ok) setErro(r.mensagem)
  }

  const semEndereco = cliente && !cliente.endereco

  return (
    <div className="pilha">
      <button className="link voltar" onClick={onCancelar}>← Voltar para a agenda</button>
      <form className="cartao" onSubmit={salvar} noValidate>
        <h2>{editando ? 'Editar agendamento' : 'Novo agendamento'}</h2>

        <div className="grade-filtros">
          <label>
            Data
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </label>
          <label>
            Horário
            <input type="time" value={horario} onChange={(e) => setHorario(e.target.value)} step="300" />
          </label>
        </div>
        {conflitos.length > 0 && (
          <p className="dica">
            ⚠️ Já existe agendamento em {fmtData(data)} às {horario}:{' '}
            {conflitos.map((c) => `${c.animais?.nome} (${c.clientes?.nome} · ${textoServicos(c)})`).join('; ')}.
            Você pode salvar mesmo assim.
          </p>
        )}

        {/* ---------- cliente ---------- */}
        <label>Cliente</label>
        {cliente ? (
          <div className="escolhido">
            <div>
              <strong>👤 {cliente.nome}</strong>
              <small>{cliente.telefone || 'sem telefone'}</small>
            </div>
            <button type="button" className="secundario" onClick={() => { setCliente(null); setAnimalId('') }}>Trocar</button>
          </div>
        ) : (
          <>
            <div className="com-botao">
              <input
                type="search"
                placeholder="Buscar por nome ou telefone"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                autoComplete="off"
              />
              <button type="button" className="primario" onClick={() => setModal('novo-cliente')}>+ Novo</button>
            </div>
            {busca.trim() && (
              <ul className="lista-clientes resultados">
                {encontrados.length === 0 ? (
                  <li className="sub nenhum">Nenhum cliente encontrado. Use "+ Novo" para cadastrar.</li>
                ) : encontrados.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => escolherCliente(c)}>
                      <div><strong>{c.nome}</strong><small>{c.telefone || 'sem telefone'}</small></div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {/* ---------- animal ---------- */}
        {cliente && (
          <>
            <label>Animal</label>
            <div className="opcoes-forma">
              {animais.map((a) => (
                <button type="button" key={a.id} className={animalId === a.id ? 'sel' : ''} onClick={() => setAnimalId(a.id)}>
                  🐶 {a.nome} <small>· {a.porte}</small>
                </button>
              ))}
              <button type="button" className="secundario" onClick={() => setModal('novo-animal')}>+ Novo animal</button>
            </div>
            {animal?.observacoes && <p className="obs-animal">⚠️ {animal.nome}: {animal.observacoes}</p>}
          </>
        )}

        {/* ---------- serviços ---------- */}
        <label>Serviços <span className="sub">(pode marcar mais de um)</span></label>
        <div className="opcoes-forma">
          {SERVICOS.map((s) => (
            <button type="button" key={s} className={servicos.includes(s) ? 'sel' : ''} onClick={() => alternarServico(s)}>
              {servicos.includes(s) ? '✓ ' : ''}{s}
            </button>
          ))}
        </div>
        {servicos.includes('Outro') && (
          <label>
            Qual serviço?
            <input value={servicoOutro} onChange={(e) => setServicoOutro(e.target.value)} placeholder="Ex.: corte de unhas" />
          </label>
        )}

        <label>
          Valor dos serviços
          <input
            inputMode="decimal"
            placeholder="0,00"
            value={valor}
            onChange={(e) => { setValor(e.target.value); setValorManual(true) }}
          />
        </label>
        {animal && sugerido > 0 && (
          <p className="sub dica-valor">
            Preço padrão para porte {animal.porte}: {brl(reais(sugerido))}
            {valorManual && valorCent !== sugerido && (
              <> · <button type="button" className="link" onClick={() => setValorManual(false)}>usar o padrão</button></>
            )}
          </p>
        )}
        {animal && sugerido === 0 && servicos.length > 0 && !valorManual && (
          <p className="sub dica-valor">Sem preço padrão cadastrado para isso — digite o valor (ou configure em "Preços").</p>
        )}

        {/* ---------- busca e entrega ---------- */}
        <label className="checagem grande-check">
          <input type="checkbox" checked={busca_entrega} onChange={(e) => setBuscaEntrega(e.target.checked)} />
          🚗 Busca e entrega
        </label>
        {busca_entrega && (
          <div className="caixa-busca">
            {cliente ? (
              semEndereco ? (
                <p className="dica">Este cliente está sem endereço cadastrado.{' '}
                  <button type="button" className="link" onClick={() => setModal('editar-cliente')}>Cadastrar endereço</button>
                </p>
              ) : (
                <p>
                  📍 {cliente.endereco}{cliente.bairro ? ` — ${cliente.bairro}` : ''}
                  {cliente.ponto_referencia && <><br /><small className="sub">Referência: {cliente.ponto_referencia}</small></>}
                  <br /><button type="button" className="link" onClick={() => setModal('editar-cliente')}>Alterar endereço</button>
                </p>
              )
            ) : (
              <p className="sub">Escolha o cliente para ver o endereço.</p>
            )}
            <label>
              Taxa de busca e entrega
              <input inputMode="decimal" placeholder="0,00" value={taxa} onChange={(e) => { setTaxa(e.target.value); setTaxaManual(true) }} />
            </label>
          </div>
        )}

        <label>
          Observações <span className="sub">(opcional)</span>
          <textarea rows={2} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Ex.: deixar o laço azul" />
        </label>

        <div className="total-form">
          <span>Total</span>
          <strong>{brl(total)}</strong>
        </div>

        {erro && <p className="erro" role="alert">{erro}</p>}

        <button className="primario largo grande" disabled={salvando}>
          {salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Salvar agendamento'}
        </button>
      </form>

      {modal === 'novo-cliente' && (
        <ClienteForm
          cliente={/\d{3,}/.test(busca) ? { telefone: busca.trim() } : { nome: busca.trim() }}
          onCancelar={() => setModal(null)}
          onSalvo={(c) => { setModal(null); setClientes((l) => [...l, c]); escolherCliente(c) }}
        />
      )}
      {modal === 'editar-cliente' && cliente && (
        <ClienteForm
          cliente={cliente}
          onCancelar={() => setModal(null)}
          onSalvo={(c) => { setModal(null); setCliente(c); setClientes((l) => l.map((x) => (x.id === c.id ? c : x))) }}
        />
      )}
      {modal === 'novo-animal' && cliente && (
        <AnimalForm
          clienteId={cliente.id}
          onCancelar={() => setModal(null)}
          onSalvo={(a) => { setModal(null); setAnimais((l) => [...l, a]); setAnimalId(a.id) }}
        />
      )}
    </div>
  )
}
