import { useState } from 'react'
import { supabase } from '../supabase'
import { FORMAS, brl, hoje, fmtData } from '../utils'
import { gravar, useRepetirComDadosAtuais } from '../salvamento'
import { aoClicarFora } from '../janela'

// Registrar (ou desfazer) o pagamento de um atendimento de banho e tosa.
export default function PagamentoAgendamento({ agendamento: a, onSalvo, onCancelar }) {
  const [forma, setForma] = useState(a.forma_pagamento || '')
  const [data, setData] = useState(a.data_pagamento || hoje())
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const nomeAnimal = a.animais?.nome || 'animal'
  const sujo = forma !== (a.forma_pagamento || '') || data !== (a.data_pagamento || hoje())

  // "Tentar de novo" (rodapé) usa a forma e a data escolhidas agora
  const repetirComDadosAtuais = useRepetirComDadosAtuais(() => salvar())

  // repetir: só o registrar usa os dados atuais; o desfazer repete o próprio desfazer
  async function salvarNoBanco(dados, acao, aviso, repetir) {
    setSalvando(true)
    setErro('')
    const r = await gravar({
      chave: `pagamento-agendamento:${a.id}`,
      tela: 'Banho e Tosa',
      acao,
      repetir,
      executar: () => supabase.from('agendamentos').update(dados).eq('id', a.id),
      aviso,
      aoConcluir: () => onSalvo(),
    })
    setSalvando(false)
    if (!r.ok) setErro(r.mensagem)
  }

  function salvar(e) {
    e?.preventDefault()
    e?.stopPropagation()
    if (!forma) return setErro('Escolha a forma de pagamento.')
    if (!data) return setErro('Informe a data.')
    salvarNoBanco({ forma_pagamento: forma, data_pagamento: data }, 'registrar pagamento do banho e tosa',
      `✓ Pagamento do ${nomeAnimal} registrado (${forma})`, repetirComDadosAtuais)
  }

  function desfazer() {
    if (!confirm(`Desfazer o pagamento (${a.forma_pagamento}) de ${brl(a.total)} do ${nomeAnimal}?` +
      (a.forma_pagamento === 'A prazo' ? '\n\nO valor sai das Contas a receber do cliente.' : ''))) return
    salvarNoBanco({ forma_pagamento: null, data_pagamento: null }, 'desfazer pagamento do banho e tosa',
      `✓ Pagamento do ${nomeAnimal} desfeito`)
  }

  return (
    <div className="modal-fundo" onClick={aoClicarFora(sujo, onCancelar)}>
      <form className="cartao modal" onSubmit={salvar} onClick={(e) => e.stopPropagation()} noValidate>
        <fieldset className="campos" disabled={salvando}>
        <h3>Pagamento — Banho e tosa - {nomeAnimal}</h3>
        <div className="total-form">
          <span>Total</span>
          <strong>{brl(a.total)}</strong>
        </div>
        {a.forma_pagamento && (
          <p className="sucesso">Já registrado: {a.forma_pagamento} em {fmtData(a.data_pagamento)}.</p>
        )}
        <label>Forma de pagamento</label>
        <div className="opcoes-forma">
          {FORMAS.map((f) => (
            <button type="button" key={f} className={forma === f ? 'sel' : ''} onClick={() => setForma(f)}>{f}</button>
          ))}
        </div>
        {forma === 'A prazo' && (
          <p className="dica">Vai para as Contas a receber de <b>{a.clientes?.nome}</b>, como &quot;Banho e tosa - {nomeAnimal}&quot;.</p>
        )}
        <label>
          Data
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </label>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <div className="acoes">
          <button type="button" onClick={onCancelar}>Cancelar</button>
          <button className="primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Confirmar pagamento'}</button>
        </div>
        {a.forma_pagamento && (
          <p className="centralizado">
            <button type="button" className="link perigo" onClick={desfazer} disabled={salvando}>Desfazer pagamento</button>
          </p>
        )}
        </fieldset>
      </form>
    </div>
  )
}
