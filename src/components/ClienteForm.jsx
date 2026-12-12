import { useState } from 'react'
import { supabase } from '../supabase'
import { mensagemErro } from '../utils'

// Formulário de cadastro/edição de cliente, exibido em um modal.
export default function ClienteForm({ cliente, onSalvo, onCancelar }) {
  const [nome, setNome] = useState(cliente?.nome || '')
  const [telefone, setTelefone] = useState(cliente?.telefone || '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar(e) {
    e.preventDefault()
    if (!nome.trim()) return setErro('Informe o nome.')
    setSalvando(true)
    setErro('')
    const dados = { nome: nome.trim(), telefone: telefone.trim() || null }
    const q = cliente?.id
      ? supabase.from('clientes').update(dados).eq('id', cliente.id)
      : supabase.from('clientes').insert(dados)
    const { data, error } = await q.select().single()
    setSalvando(false)
    if (error) return setErro(mensagemErro(error))
    onSalvo(data)
  }

  return (
    <div className="modal-fundo" onClick={onCancelar}>
      <form className="cartao modal" onSubmit={salvar} onClick={(e) => e.stopPropagation()}>
        <h3>{cliente?.id ? 'Editar cliente' : 'Novo cliente'}</h3>
        <label>
          Nome
          <input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
        </label>
        <label>
          Telefone
          <input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(00) 00000-0000" />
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
