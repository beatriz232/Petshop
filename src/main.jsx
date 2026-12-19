import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { capturarErrosGlobais, registrarErro } from './erros'
import './styles.css'

capturarErrosGlobais()

// Se alguma tela quebrar, mostra um aviso (em vez da tela branca) e registra o erro
class ProtecaoErros extends React.Component {
  state = { quebrou: false }
  static getDerivedStateFromError() { return { quebrou: true } }
  componentDidCatch(erro) { registrarErro('geral', 'tela quebrou', erro) }
  render() {
    if (!this.state.quebrou) return this.props.children
    return (
      <div className="centro">
        <div className="cartao">
          <h2>Algo deu errado nesta tela</h2>
          <p>O erro foi registrado. Nenhum dado salvo foi perdido.</p>
          <button className="primario largo" onClick={() => location.reload()}>Recarregar</button>
        </div>
      </div>
    )
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ProtecaoErros>
      <App />
    </ProtecaoErros>
  </React.StrictMode>
)
