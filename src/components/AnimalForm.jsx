import { useState } from 'react'
import { supabase } from '../supabase'
import { PORTES } from '../utils'
import { falha } from '../erros'

// Cadastro/edição de animal de um cliente, exibido em um modal.
export default function AnimalForm({ clienteId, animal, onSalvo, onCancelar }) {
  const [nome, setNome] = useState(animal?.nome || '')
  const [porte, setPorte] = useState(animal?.porte || '')
  const [raca, setRaca] = useState(animal?.raca || '')
  const [observacoes, setObservacoes] = useState(animal?.observacoes || '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar(e) {
    e.preventDefault()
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
    const q = animal?.id
      ? supabase.from('animais').update(dados).eq('id', animal.id)
      : supabase.from('animais').insert({ ...dados, cliente_id: clienteId })
    const { data, error } = await q.select().single()
    setSalvando(false)
    if (error) return setErro(falha(error, { tela: 'Cadastro de animal', acao: animal?.id ? 'editar animal' : 'cadastrar animal' }))
    onSalvo(data)
  }

  return (
    <div className="modal-fundo" onClick={onCancelar}>
      <form className="cartao modal" onSubmit={salvar} onClick={(e) => e.stopPropagation()} noValidate>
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
      </form>
    </div>
  )
}
