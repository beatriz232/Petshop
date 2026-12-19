import { useSalvamento, tentarDeNovo } from '../salvamento'

const hhmm = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Indicador real de salvamento (rodapé e topo no celular)
export default function StatusSalvamento({ className = '' }) {
  const { pendentes, ultimoSalvo, falhas, online } = useSalvamento()

  let classe = 'ok'
  let conteudo
  if (pendentes > 0) {
    classe = 'salvando'
    conteudo = '⏳ Salvando…'
  } else if (falhas.length > 0) {
    classe = 'falhou'
    conteudo = (
      <>
        ⚠️ Não foi salvo{falhas.length > 1 ? ` (${falhas.length} alterações)` : ''}
        {!online && ' — sem conexão'} —{' '}
        <button className="link-status" onClick={tentarDeNovo}>Tentar de novo</button>
      </>
    )
  } else if (!online) {
    classe = 'offline'
    conteudo = '📡 Sem conexão — suas alterações não foram salvas'
  } else if (ultimoSalvo) {
    conteudo = `✓ Salvo às ${hhmm(ultimoSalvo)}`
  } else {
    conteudo = '✓ Nenhuma alteração pendente'
  }

  return (
    <div className={`status-salvamento ${classe} ${className}`} role="status" aria-live="polite">
      {conteudo}
    </div>
  )
}
