// Passo a passo para abrir o arquivo baixado no Google Planilhas
export default function AbrirNoPlanilhas({ nomeArquivo, onFechar }) {
  return (
    <div className="abrir-planilhas" role="status">
      <div className="abrir-topo">
        <strong>✓ Planilha baixada{nomeArquivo ? `: ${nomeArquivo}` : ''}</strong>
        {onFechar && <button className="link" onClick={onFechar}>fechar</button>}
      </div>
      <p><b>📱 No celular:</b> toque no arquivo baixado (na notificação ou em "Downloads") e escolha <b>Planilhas</b>.</p>
      <p><b>💻 No computador:</b></p>
      <ol>
        <li>Clique em <b>Abrir o Google Planilhas</b> (abaixo).</li>
        <li>Clique no ícone de pasta 📁 <i>("Abrir seletor de arquivos")</i>.</li>
        <li>Vá em <b>Fazer upload</b> → <b>Procurar</b> e escolha o arquivo na pasta <b>Downloads</b>.</li>
      </ol>
      <a className="botao planilhas" href="https://docs.google.com/spreadsheets/" target="_blank" rel="noreferrer">
        📗 Abrir o Google Planilhas
      </a>
    </div>
  )
}
