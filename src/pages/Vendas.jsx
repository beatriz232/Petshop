import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, buscarTudo } from '../supabase'
import { hoje } from '../utils'
import { falha } from '../erros'
import { useAtualizacao } from '../realtime'
import { useSeguirHoje } from '../hoje'
import VendaForm from '../components/VendaForm'
import VendasDoDia from '../components/VendasDoDia'

// Aba Vendas: formulário "Registrar venda" (components/VendaForm.jsx) e lista
// "Vendas do dia" (components/VendasDoDia.jsx). Esta página carrega os dados
// que os dois usam e mantém tudo atualizado.
export default function Vendas() {
  // ---- cadastros auxiliares ----
  const [produtos, setProdutos] = useState([])
  const [clientes, setClientes] = useState([])
  const [erroCadastros, setErroCadastros] = useState('')

  // ---- vendas do dia ----
  const [dia, setDia] = useState(hoje())
  const [vendas, setVendas] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erroLista, setErroLista] = useState('')

  // o dia da lista acompanha a virada do dia
  const diaDeHoje = useSeguirHoje(setDia)

  async function carregarCadastros() {
    const [p, c] = await Promise.all([
      supabase.from('produtos_usados').select('produto, ultimo_preco, ultima_unidade').order('produto'),
      buscarTudo(() => supabase.from('clientes').select('id, nome, telefone, endereco, bairro, ponto_referencia').order('nome').order('id'))
        .then((data) => ({ data }), (error) => ({ error })),
    ])
    if (!p.error) setProdutos(p.data)
    else falha(p.error, { tela: 'Vendas', acao: 'carregar produtos', tipo: 'carregar' })
    if (!c.error) setClientes(c.data)
    else falha(c.error, { tela: 'Vendas', acao: 'carregar clientes', tipo: 'carregar' })
    const faltou = [p.error && 'as sugestões de produtos', c.error && 'a lista de clientes'].filter(Boolean)
    setErroCadastros(faltou.length ? `Não foi possível carregar ${faltou.join(' e ')}. Verifique a internet.` : '')
  }

  const pedido = useRef(0)

  // silencioso = atualização automática: não mostra "Carregando…"
  const carregarVendas = useCallback(async (d, silencioso = false) => {
    const meu = ++pedido.current
    if (!silencioso) setCarregando(true)
    setErroLista('')
    const { data, error } = await supabase
      .from('vendas')
      .select('id, data, forma_pagamento, total, created_at, clientes(nome), itens_venda(id, produto, quantidade, unidade, preco_unitario, subtotal, created_at), entregas(taxa, status, troco_para)')
      .eq('data', d)
      .is('excluido_em', null)
      .order('created_at', { ascending: false })
    if (meu !== pedido.current) return // já pediram outro dia
    setCarregando(false)
    if (error) return setErroLista(falha(error, { tela: 'Vendas', acao: 'carregar vendas do dia', tipo: 'carregar' }))
    data.forEach((v) => v.itens_venda.sort((a, b) => a.created_at.localeCompare(b.created_at)))
    setVendas(data)
  }, [])

  useEffect(() => { carregarCadastros() }, [])
  useEffect(() => { carregarVendas(dia) }, [dia, carregarVendas])

  // atualização automática (outro aparelho registrou/excluiu algo)
  useAtualizacao(['vendas', 'itens_venda', 'clientes', 'entregas'], () => carregarVendas(dia, true))
  useAtualizacao(['itens_venda', 'clientes'], carregarCadastros)

  return (
    <div className="grade-vendas">
      {/* ================= REGISTRAR VENDA ================= */}
      <VendaForm
        produtos={produtos}
        clientes={clientes}
        erroCadastros={erroCadastros}
        onRecarregarCadastros={carregarCadastros}
        onClienteCadastrado={(c) => setClientes((l) => [...l, c])}
        onVendaSalva={(dataVenda) => {
          carregarCadastros()
          setDia(dataVenda)
          carregarVendas(dataVenda, true)
        }}
        onAtualizarLista={() => carregarVendas(dia, true)}
      />

      {/* ================= VENDAS DO DIA ================= */}
      <VendasDoDia
        dia={dia}
        setDia={setDia}
        diaDeHoje={diaDeHoje}
        vendas={vendas}
        carregando={carregando}
        erroLista={erroLista}
        onRecarregar={(silencioso) => carregarVendas(dia, silencioso)}
      />
    </div>
  )
}
