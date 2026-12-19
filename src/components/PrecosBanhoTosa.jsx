import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { PORTES, lerCentavos, emCentavos, reais } from '../utils'
import { falha } from '../erros'
import { gravar, useRepetirComDadosAtuais } from '../salvamento'
import { SERVICOS, CHAVE_TAXA, chavePreco } from '../banhotosa'

const numParaCampo = (n) => (n === undefined || n === null ? '' : (emCentavos(n) / 100).toFixed(2).replace('.', ','))

// Valores padrão por serviço e porte (preenchem o agendamento automaticamente)
export default function PrecosBanhoTosa() {
  const [campos, setCampos] = useState({}) // chave -> texto digitado
  const [carregando, setCarregando] = useState(true)
  const [alterado, setAlterado] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function carregar() {
    setCarregando(true)
    setErro('')
    const { data, error } = await supabase.from('precos_banho_tosa').select('chave, valor')
    setCarregando(false)
    if (error) return setErro(falha(error, { tela: 'Banho e Tosa', acao: 'carregar preços', tipo: 'carregar' }))
    setCampos(Object.fromEntries(data.map((l) => [l.chave, numParaCampo(l.valor)])))
    setAlterado(false)
  }

  useEffect(() => { carregar() }, [])

  function alterar(chave, valor) {
    setCampos((c) => ({ ...c, [chave]: valor }))
    setAlterado(true)
    setSucesso('')
  }

  // "Tentar de novo" (rodapé) grava os preços como estão agora na tela
  const repetirComDadosAtuais = useRepetirComDadosAtuais(() => salvar())

  async function salvar(e) {
    e?.preventDefault()
    setErro('')
    setSucesso('')
    const linhas = []
    for (const [chave, txt] of Object.entries(campos)) {
      if (!String(txt).trim()) { linhas.push({ chave, valor: 0 }); continue }
      const n = lerCentavos(txt)
      if (!isFinite(n) || n < 0) {
        const [s, p] = chave.split('|')
        return setErro(`Valor inválido em ${p ? `${s} (${p})` : 'Taxa de busca e entrega'}.`)
      }
      linhas.push({ chave, valor: reais(n) })
    }
    if (linhas.length === 0) return
    setSalvando(true)
    const r = await gravar({
      chave: 'precos-banho-tosa',
      tela: 'Banho e Tosa',
      acao: 'salvar preços',
      repetir: repetirComDadosAtuais,
      executar: () => supabase.from('precos_banho_tosa').upsert(linhas, { onConflict: 'chave' }),
      aviso: '✓ Preços salvos',
      aoConcluir: () => { setErro(''); setSucesso('✓ Preços salvos.'); setAlterado(false) },
    })
    setSalvando(false)
    if (!r.ok) setErro(r.mensagem)
  }

  if (carregando) return <p className="sub centralizado">Carregando…</p>

  return (
    <form onSubmit={salvar} noValidate>
      <fieldset className="campos" disabled={salvando}>
      <div className="cartao">
        <h3>Preços padrão</h3>
        <p className="sub">
          Ao agendar, o valor é preenchido sozinho somando os serviços marcados, conforme o porte do animal.
          Você sempre pode mudar o valor no agendamento.
        </p>
      </div>

      {SERVICOS.map((s) => (
        <div className="cartao" key={s}>
          <h3>{s}</h3>
          <div className="grade-portes">
            {PORTES.map((p) => (
              <label key={p}>
                {p}
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={campos[chavePreco(s, p)] ?? ''}
                  onChange={(e) => alterar(chavePreco(s, p), e.target.value)}
                />
              </label>
            ))}
          </div>
        </div>
      ))}

      <div className="cartao">
        <h3>🚗 Busca e entrega</h3>
        <label>
          Taxa padrão
          <input
            inputMode="decimal"
            placeholder="0,00"
            value={campos[CHAVE_TAXA] ?? ''}
            onChange={(e) => alterar(CHAVE_TAXA, e.target.value)}
          />
        </label>
      </div>

      <div className="cartao barra-salvar">
        {erro && <p className="erro" role="alert">{erro}</p>}
        {sucesso && <p className="sucesso" role="status">{sucesso}</p>}
        <button className="primario largo grande" disabled={salvando || !alterado}>
          {salvando ? 'Salvando…' : alterado ? 'Salvar preços' : 'Preços salvos'}
        </button>
      </div>
      </fieldset>
    </form>
  )
}
