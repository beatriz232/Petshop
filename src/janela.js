// Clique fora de uma janela (no fundo escuro): fecha. Se algo foi digitado,
// pergunta antes, para não perder o que a pessoa escreveu.
export function aoClicarFora(sujo, fechar) {
  return () => {
    if (!sujo || confirm('Descartar o que foi digitado?')) fechar()
  }
}
