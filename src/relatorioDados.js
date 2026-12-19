import { supabase, buscarTudo } from './supabase'

// Lê do banco tudo o que o relatório de um período precisa.
// Usado pelas abas Relatórios e Mês: os números sempre batem.
// Devolve { vendas, agendamentos, pagamentos, saldos, naoPagos } (lança o erro se falhar).

const SEL_VENDAS = `id, data, forma_pagamento, total, created_at, clientes(nome),
  itens_venda(produto, quantidade, unidade, preco_unitario, subtotal, created_at),
  entregas(id, telefone, endereco, bairro, ponto_referencia, taxa, horario_desejado, observacoes,
    troco_para, status, saiu_em, entregue_em, cancelada_em, created_at)`
const SEL_AGEND = `id, data, horario, servicos, servico_outro, valor, taxa_busca, total, status,
  forma_pagamento, data_pagamento, created_at, clientes(nome, telefone), animais(nome, porte)`

// Tabelas que, se mudarem, mudam o relatório (atualização automática)
export const TABELAS_RELATORIO = ['vendas', 'itens_venda', 'pagamentos', 'agendamentos', 'entregas', 'clientes', 'animais']

export async function carregarDadosRelatorio(de, ate) {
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
  vendas.forEach((v) => v.itens_venda.sort((a, b) => a.created_at.localeCompare(b.created_at)))
  return { vendas, agendamentos, pagamentos, saldos, naoPagos }
}
