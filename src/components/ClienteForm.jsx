import { useRef, useState } from 'react'
import { supabase } from '../supabase'
import { novoId } from '../utils'
import { gravar } from '../salvamento'

// Formulário de cadastro/edição de cliente, exibido em um modal.
export default function ClienteForm({ cliente, onSalvo, onCancelar }) {
  const [nome, setNome] = useState(cliente?.nome || '')
  const [telefone, setTelefone] = useState(cliente?.telefone || '')
  const [endereco, setEndereco] = useState(cliente?.endereco || '')
  const [bairro, setBairro] = useState(cliente?.bairro || '')
  const [referencia, setReferencia] = useState(cliente?.ponto_referencia || '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const idRef = useRef(cliente?.id || novoId()) // id gerado aqui: repetir não duplica

  async function salvar(e) {
    e.preventDefault()
    if (!nome.trim()) return setErro('Informe o nome.')
    setSalvando(true)
    setErro('')
    const dados = {
      nome: nome.trim(),
      telefone: telefone.trim() || null,
      endereco: endereco.trim() || null,
      bairro: bairro.trim() || null,
      ponto_referencia: referencia.trim() || null,
    }
    const id = idRef.current
    const editando = Boolean(cliente?.id)
    const r = await gravar({
      chave: `cliente:${id}`,
      tela: 'Cadastro de cliente',
      acao: editando ? 'editar cliente' : 'cadastrar cliente',
      executar: async () => {
        const res = editando
          ? await supabase.from('clientes').update(dados).eq('id', id).select().single()
          : await supabase.from('clientes').insert({ id, ...dados }).select().single()
        // já gravado numa tentativa anterior: busca o que está salvo
        if (res.error?.code === '23505') return supabase.from('clientes').select().eq('id', id).single()
        return res
      },
      aviso: editando ? `✓ Cadastro de ${dados.nome} atualizado` : `✓ Cliente ${dados.nome} cadastrado`,
      aoConcluir: (data) => onSalvo(data),
    })
    setSalvando(false)
    if (!r.ok) setErro(r.mensagem)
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
          <input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(00) 00000-0000" inputMode="tel" />
        </label>
        <label>
          Endereço
          <input value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Rua, número, complemento" />
        </label>
        <label>
          Bairro
          <input value={bairro} onChange={(e) => setBairro(e.target.value)} />
        </label>
        <label>
          Ponto de referência
          <input value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Ex.: perto da padaria" />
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
