import { useEffect, useRef, useState } from 'react'
import { hoje } from './utils'

// Data de hoje (AAAA-MM-DD, São Paulo) que se atualiza sozinha quando o dia
// vira — mesmo com a tela aberta a noite toda ou o celular com a tela apagada.
export function useHoje() {
  const [dia, setDia] = useState(hoje)
  useEffect(() => {
    const conferir = () => setDia(hoje())
    const timer = setInterval(conferir, 30000)
    document.addEventListener('visibilitychange', conferir)
    window.addEventListener('focus', conferir)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', conferir)
      window.removeEventListener('focus', conferir)
    }
  }, [])
  return dia
}

// Para um campo de data que começa em "hoje": quando o dia vira, se o campo
// ainda estava no dia que acabou, passa para o novo dia. Se a pessoa escolheu
// outra data de propósito, não mexe. Devolve a data de hoje.
export function useSeguirHoje(setValor) {
  const dia = useHoje()
  const anterior = useRef(dia)
  useEffect(() => {
    if (anterior.current === dia) return
    const velho = anterior.current
    anterior.current = dia
    setValor((v) => (v === velho ? dia : v))
  }, [dia, setValor])
  return dia
}
