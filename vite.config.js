import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // exceljs só é carregada ao clicar em "Baixar planilha"; avisando aqui,
  // o servidor de testes já a prepara ao iniciar (senão recarrega a página no clique)
  optimizeDeps: { include: ['exceljs'] },
})
