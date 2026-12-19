import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mesAtual, limitesMes, nomeMes, fmtData } from '../utils'
import { falha } from '../erros'
import { useAtualizacao } from '../realtime'
import { avisarPlanilhaBaixada } from '../avisos'
import { marcarRelatorioBaixado } from '../lembrete'
import { calcularResumo } from '../relatorio'
import { carregarDadosRelatorio, TABELAS_RELATORIO } from '../relatorioDados'
import ResumoRelatorio from '../components/ResumoRelatorio'

function mudarMes(mes, delta) {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Fechamento do mês: os MESMOS cálculos e a MESMA planilha da aba Relatórios
// (vendas, banho e tosa, entregas, pagamentos), só que escolhendo pelo mês.
export default function Mes() {
  const [mes, setMes] = useState(mesAtual())
  const [dados, setDados] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [gerando, setGerando] = useState(false)
  const pedido = useRef(0)

  const { inicio: de, fim: ate } = limitesMes(mes)

  // silencioso = atualização automática: não mostra "Carregando…"
  const carregar = useCallback(async (silencioso = false) => {
    const meu = ++pedido.current
    if (!silencioso) setCarregando(true)
    setErro('')
    try {
      const novos = await carregarDadosRelatorio(de, ate)
      if (meu !== pedido.current) return // já pediram outro mês
      setDados(novos)
    } catch (e) {
      if (meu !== pedido.current) return
      setErro(falha(e, { tela: 'Mês', acao: 'carregar fechamento do mês', tipo: 'carregar' }))
    }
    setCarregando(false)
  }, [de, ate])

  useEffect(() => { carregar() }, [carregar])
  useAtualizacao(TABELAS_RELATORIO, () => carregar(true))

  const r = useMemo(() => (dados ? calcularResumo({ ...dados, de, ate }) : null), [dados, de, ate])
  // enquanto o mês novo carrega, não mostra os números do mês anterior
  const doMes = r && r.de === de ? r : null

  async function baixarArquivo() {
    setGerando(true)
    try {
      const { gerarExcel } = await import('../relatorioExcel')
      avisarPlanilhaBaixada(await gerarExcel(dados, doMes))
      marcarRelatorioBaixado(mes, 'baixou')
    } catch (e) {
      alert(falha(e, { tela: 'Mês', acao: 'gerar planilha do mês' }).replace('salvar', 'gerar a planilha'))
    }
    setGerando(false)
  }

  return (
    <div className="pilha">
      <div className="cartao">
        <div className="navegar-dia">
          <button onClick={() => setMes(mudarMes(mes, -1))} aria-label="Mês anterior">◀</button>
          <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
          <button onClick={() => setMes(mudarMes(mes, 1))} aria-label="Próximo mês">▶</button>
        </div>
        <h2 className="centralizado">Fechamento de {nomeMes(mes)}</h2>
        <p className="sub centralizado">De {fmtData(de)} a {fmtData(ate)}</p>
        <button className="secundario largo" onClick={baixarArquivo} disabled={!doMes || carregando || gerando}>
          {gerando ? 'Gerando…' : '📗 Baixar planilha do mês (Google Planilhas)'}
        </button>
        <p className="sub dica-valor centralizado">É a mesma planilha completa da aba Relatórios.</p>
      </div>

      {erro && <p className="erro">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}
      {!doMes ? (carregando && <p className="sub centralizado">Carregando…</p>) : <ResumoRelatorio r={doMes} />}
    </div>
  )
}
