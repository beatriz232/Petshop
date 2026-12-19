import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { hoje, mesAtual, fmtData, fmtDataHora, nomeDiaSemana } from '../utils'
import { falha } from '../erros'
import { useAtualizacao } from '../realtime'
import { marcarRelatorioBaixado } from '../lembrete'
import { NOME_LOJA, PERIODOS, intervaloDo, mesesInteiros, calcularResumo } from '../relatorio'
import { avisarPlanilhaBaixada } from '../avisos'
import { carregarDadosRelatorio, TABELAS_RELATORIO } from '../relatorioDados'
import ResumoRelatorio from '../components/ResumoRelatorio'

const CHAVE = 'petshop-relatorio-periodo'

function escolhaInicial(mesInicial) {
  if (mesInicial) {
    const tipo = mesInicial === mesAtual() ? 'mes' : 'mes_anterior'
    return { tipo, de: hoje(), ate: hoje() }
  }
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE))
    if (salvo && PERIODOS.some((p) => p.id === salvo.tipo)) return { de: hoje(), ate: hoje(), ...salvo }
  } catch { /* ignora */ }
  return { tipo: 'mes', de: hoje(), ate: hoje() }
}

export default function Relatorios({ mesInicial }) {
  const [escolha, setEscolha] = useState(() => escolhaInicial(mesInicial))
  const [dados, setDados] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [baixando, setBaixando] = useState('')
  const pedido = useRef(0)

  // lembra a última escolha
  useEffect(() => { localStorage.setItem(CHAVE, JSON.stringify(escolha)) }, [escolha])

  const { de, ate } = intervaloDo(escolha.tipo, escolha)
  const invalido = !de || !ate || de > ate

  const carregar = useCallback(async (silencioso = false) => {
    if (invalido) return
    const meu = ++pedido.current
    if (!silencioso) setCarregando(true)
    setErro('')
    try {
      const novos = await carregarDadosRelatorio(de, ate)
      if (meu !== pedido.current) return
      setDados(novos)
    } catch (e) {
      if (meu !== pedido.current) return
      setErro(falha(e, { tela: 'Relatórios', acao: 'carregar relatório', tipo: 'carregar' }))
    }
    setCarregando(false)
  }, [invalido, de, ate])

  useEffect(() => { carregar() }, [carregar])
  useAtualizacao(TABELAS_RELATORIO, () => carregar(true))

  const r = useMemo(() => (dados && !invalido ? calcularResumo({ ...dados, de, ate }) : null), [dados, invalido, de, ate])

  // o lembrete do topo some para os meses inteiros cobertos pelo relatório
  function marcarBaixado() {
    mesesInteiros(de, ate).filter((m) => m <= mesAtual()).forEach((m) => marcarRelatorioBaixado(m, 'baixou'))
  }

  async function baixarExcel() {
    setBaixando('excel')
    try {
      const { gerarExcel } = await import('../relatorioExcel')
      avisarPlanilhaBaixada(await gerarExcel(dados, r))
      marcarBaixado()
    } catch (e) {
      alert(falha(e, { tela: 'Relatórios', acao: 'gerar planilha' }).replace('salvar', 'gerar a planilha'))
    }
    setBaixando('')
  }

  function baixarPDF() {
    marcarBaixado()
    window.print()
  }

  return (
    <div className="pilha">
      <p className="sucesso centralizado">✓ Todos os registros são salvos automaticamente.</p>

      <div className="cartao">
        <h2>Relatórios</h2>
        <div className="opcoes-forma">
          {PERIODOS.map((p) => (
            <button key={p.id} className={escolha.tipo === p.id ? 'sel' : ''} onClick={() => setEscolha((e) => ({ ...e, tipo: p.id }))}>
              {p.nome}
            </button>
          ))}
        </div>
        {escolha.tipo === 'personalizado' && (
          <div className="grade-filtros">
            <label>
              Data inicial
              <input type="date" value={escolha.de} onChange={(e) => e.target.value && setEscolha((x) => ({ ...x, de: e.target.value }))} />
            </label>
            <label>
              Data final
              <input type="date" value={escolha.ate} onChange={(e) => e.target.value && setEscolha((x) => ({ ...x, ate: e.target.value }))} />
            </label>
          </div>
        )}
        {invalido ? (
          <p className="erro">A data inicial é depois da data final.</p>
        ) : (
          <p className="centralizado periodo">
            {de === ate ? `${nomeDiaSemana(de)}, ${fmtData(de)}` : `De ${fmtData(de)} a ${fmtData(ate)}`}
          </p>
        )}
        <div className="botoes-acao">
          <button className="primario grande" onClick={baixarExcel} disabled={!r || carregando || baixando}>
            {baixando === 'excel' ? 'Gerando…' : '📗 Baixar planilha (Google Planilhas)'}
          </button>
          <button className="secundario grande" onClick={baixarPDF} disabled={!r || carregando}>
            🖨️ Baixar PDF
          </button>
        </div>
        <p className="sub dica-valor centralizado">No PDF, escolha "Salvar como PDF" como impressora.</p>
      </div>

      {erro && <p className="erro">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}

      {carregando && !r ? <p className="sub centralizado">Carregando…</p> : r && <ResumoRelatorio r={r} />}

      {r && createPortal(
        <div className="folha-impressao">
          <header>
            <h1>🐾 {NOME_LOJA} — Acompanhamento</h1>
            <p>Período: <b>{fmtData(r.de)} a {fmtData(r.ate)}</b> · Gerado em {fmtDataHora(new Date().toISOString())}</p>
            <p>Todos os registros são salvos automaticamente.</p>
          </header>
          <ResumoRelatorio r={r} impressao />
        </div>,
        document.getElementById('area-impressao') || document.body
      )}
    </div>
  )
}
