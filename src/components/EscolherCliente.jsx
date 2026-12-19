import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import ClienteForm from './ClienteForm'

// Escolha do cliente numa lista (nome + telefone + bairro), para não confundir
// clientes com o mesmo nome. NUNCA escolhe pelo nome digitado: cliente novo
// só pelo botão "+ Novo cliente".
// - clientes: lista carregada pela tela
// - cliente: o escolhido (ou null)
// - onEscolher(cliente | null)
// - onCadastrado(cliente): avisa a tela de um cliente novo (para pôr na lista)
export default function EscolherCliente({ clientes, cliente, onEscolher, onCadastrado }) {
  const [busca, setBusca] = useState('')
  const [novo, setNovo] = useState(false)

  const encontrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return []
    const digitos = termo.replace(/\D/g, '')
    return clientes
      .filter((c) =>
        c.nome.toLowerCase().includes(termo) ||
        (digitos.length >= 3 && (c.telefone || '').replace(/\D/g, '').includes(digitos))
      )
      .slice(0, 10)
  }, [busca, clientes])

  if (cliente) {
    return (
      <div className="escolhido">
        <div>
          <strong>👤 {cliente.nome}</strong>
          <small>{[cliente.telefone || 'sem telefone', cliente.bairro].filter(Boolean).join(' · ')}</small>
        </div>
        <button type="button" className="secundario" onClick={() => onEscolher(null)}>Trocar</button>
      </div>
    )
  }

  return (
    <>
      <div className="com-botao">
        <input
          type="search"
          placeholder="Buscar por nome ou telefone"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          autoComplete="off"
        />
        <button type="button" className="primario" onClick={() => setNovo(true)}>+ Novo cliente</button>
      </div>
      {busca.trim() && (
        <ul className="lista-clientes resultados">
          {encontrados.length === 0 ? (
            <li className="sub nenhum">Nenhum cliente encontrado. Use &quot;+ Novo cliente&quot; para cadastrar.</li>
          ) : encontrados.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => { setBusca(''); onEscolher(c) }}>
                <div>
                  <strong>{c.nome}</strong>
                  <small>{[c.telefone || 'sem telefone', c.bairro].filter(Boolean).join(' · ')}</small>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* fora do formulário da tela (um <form> não pode ficar dentro de outro) */}
      {novo && createPortal(
        <ClienteForm
          cliente={/\d{3,}/.test(busca) ? { telefone: busca.trim() } : { nome: busca.trim() }}
          onCancelar={() => setNovo(false)}
          onSalvo={(c) => { setNovo(false); setBusca(''); onCadastrado?.(c); onEscolher(c) }}
        />,
        document.body
      )}
    </>
  )
}
