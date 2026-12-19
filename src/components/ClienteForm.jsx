import { useRef, useState } from 'react'
import { supabase } from '../supabase'
import { novoId } from '../utils'
import { gravar, useRepetirComDadosAtuais } from '../salvamento'
import { aoClicarFora } from '../janela'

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

  // algo foi digitado / alterado?
  const sujo =
    nome !== (cliente?.nome || '') || telefone !== (cliente?.telefone || '') ||
    endereco !== (cliente?.endereco || '') || bairro !== (cliente?.bairro || '') ||
    referencia !== (cliente?.ponto_referencia || '')

  // "Tentar de novo" (rodapé) grava o formulário como está agora
  const repetirComDadosAtuais = useRepetirComDadosAtuais(() => salvar())

  async function salvar(e) {
    e?.preventDefault()
    e?.stopPropagation() // não envia o formulário da tela que abriu esta janela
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
      repetir: repetirComDadosAtuais,
      executar: async () => {
        const res = editando
          ? await supabase.from('clientes').update(dados).eq('id', id).select().single()
          : await supabase.from('clientes').insert({ id, ...dados }).select().single()
        // já gravado numa tentativa anterior: não duplica, grava por cima os dados atuais
        if (res.error?.code === '23505') return supabase.from('clientes').update(dados).eq('id', id).select().single()
        return res
      },
      aviso: editando ? `✓ Cadastro de ${dados.nome} atualizado` : `✓ Cliente ${dados.nome} cadastrado`,
      aoConcluir: (data) => onSalvo(data),
    })
    setSalvando(false)
    if (!r.ok) setErro(r.mensagem)
  }

  return (
    <div className="modal-fundo" onClick={aoClicarFora(sujo, onCancelar)}>
      <form className="cartao modal" onSubmit={salvar} onClick={(e) => e.stopPropagation()}>
        <fieldset className="campos" disabled={salvando}>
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
        </fieldset>
      </form>
    </div>
  )
}
