import { useRef, useState } from 'react'
import { supabase } from '../supabase'
import { PORTES, novoId } from '../utils'
import { gravar, useRepetirComDadosAtuais } from '../salvamento'
import { aoClicarFora } from '../janela'

// Cadastro/edição de animal de um cliente, exibido em um modal.
export default function AnimalForm({ clienteId, animal, onSalvo, onCancelar }) {
  const [nome, setNome] = useState(animal?.nome || '')
  const [porte, setPorte] = useState(animal?.porte || '')
  const [raca, setRaca] = useState(animal?.raca || '')
  const [observacoes, setObservacoes] = useState(animal?.observacoes || '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const idRef = useRef(animal?.id || novoId()) // id gerado aqui: repetir não duplica

  // algo foi digitado / alterado?
  const sujo =
    nome !== (animal?.nome || '') || porte !== (animal?.porte || '') ||
    raca !== (animal?.raca || '') || observacoes !== (animal?.observacoes || '')

  // "Tentar de novo" (rodapé) grava o formulário como está agora
  const repetirComDadosAtuais = useRepetirComDadosAtuais(() => salvar())

  async function salvar(e) {
    e?.preventDefault()
    e?.stopPropagation() // não envia o formulário da tela que abriu esta janela
    if (!nome.trim()) return setErro('Informe o nome do animal.')
    if (!porte) return setErro('Escolha o porte.')
    setSalvando(true)
    setErro('')
    const dados = {
      nome: nome.trim(),
      porte,
      raca: raca.trim() || null,
      observacoes: observacoes.trim() || null,
    }
    const id = idRef.current
    const editando = Boolean(animal?.id)
    const r = await gravar({
      chave: `animal:${id}`,
      tela: 'Cadastro de animal',
      acao: editando ? 'editar animal' : 'cadastrar animal',
      repetir: repetirComDadosAtuais,
      executar: async () => {
        const res = editando
          ? await supabase.from('animais').update(dados).eq('id', id).select().single()
          : await supabase.from('animais').insert({ id, ...dados, cliente_id: clienteId }).select().single()
        // já gravado numa tentativa anterior: não duplica, grava por cima os dados atuais
        if (res.error?.code === '23505') return supabase.from('animais').update(dados).eq('id', id).select().single()
        return res
      },
      aviso: `✓ ${dados.nome} salvo`,
      aoConcluir: (data) => onSalvo(data),
    })
    setSalvando(false)
    if (!r.ok) setErro(r.mensagem)
  }

  return (
    <div className="modal-fundo" onClick={aoClicarFora(sujo, onCancelar)}>
      <form className="cartao modal" onSubmit={salvar} onClick={(e) => e.stopPropagation()} noValidate>
        <fieldset className="campos" disabled={salvando}>
        <h3>{animal?.id ? 'Editar animal' : 'Novo animal'}</h3>
        <label>
          Nome do animal
          <input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus placeholder="Ex.: Thor" />
        </label>
        <label>Porte</label>
        <div className="opcoes-forma">
          {PORTES.map((p) => (
            <button type="button" key={p} className={porte === p ? 'sel' : ''} onClick={() => setPorte(p)}>{p}</button>
          ))}
        </div>
        <label>
          Raça <span className="sub">(opcional)</span>
          <input value={raca} onChange={(e) => setRaca(e.target.value)} placeholder="Ex.: Shih-tzu" />
        </label>
        <label>
          Observações <span className="sub">(opcional)</span>
          <textarea
            rows={3}
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            placeholder='Ex.: "bravo", "alergia a shampoo"'
          />
        </label>
        {erro && <p className="erro">{erro}</p>}
        <div className="acoes">
          <button type="button" onClick={onCancelar}>Cancelar</button>
          <button className="primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
        </fieldset>
      </form>
    </div>
  )
}
