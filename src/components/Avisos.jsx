import { useState } from 'react'
import { useAvisos, fecharAviso } from '../avisos'

// Avisos pequenos no canto da tela + janelinha "Como abrir no Planilhas?"
export default function Avisos() {
  const avisos = useAvisos()
  const [comoAbrir, setComoAbrir] = useState(false)

  return (
    <>
      <div className="avisos" aria-live="polite">
        {avisos.map((a) => (
          <div key={a.id} className="aviso">
            <div className="aviso-texto">
              <strong>{a.texto}</strong>
              {a.detalhe && <small>{a.detalhe}</small>}
              {a.comoAbrirPlanilhas && (
                <button className="link-aviso" onClick={() => { setComoAbrir(true); fecharAviso(a.id) }}>
                  Como abrir no Planilhas?
                </button>
              )}
            </div>
            <button className="aviso-fechar" aria-label="Fechar aviso" onClick={() => fecharAviso(a.id)}>×</button>
          </div>
        ))}
      </div>

      {comoAbrir && (
        <div className="modal-fundo" onClick={() => setComoAbrir(false)}>
          <div className="cartao modal como-abrir" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Como abrir no Google Planilhas">
            <div className="cliente-cab">
              <h3>Como abrir no Google Planilhas</h3>
              <button className="aviso-fechar" aria-label="Fechar" onClick={() => setComoAbrir(false)}>×</button>
            </div>
            <p><b>📱 No celular:</b> toque no arquivo baixado (na notificação ou em &quot;Downloads&quot;) e escolha <b>Planilhas</b>.</p>
            <p><b>💻 No computador:</b></p>
            <ol>
              <li>Abra o <a href="https://docs.google.com/spreadsheets/" target="_blank" rel="noreferrer">Google Planilhas</a>.</li>
              <li>Clique no ícone de pasta 📁 <i>(&quot;Abrir seletor de arquivos&quot;)</i>.</li>
              <li>Vá em <b>Fazer upload</b> → <b>Procurar</b> e escolha o arquivo na pasta <b>Downloads</b>.</li>
            </ol>
          </div>
        </div>
      )}
    </>
  )
}
