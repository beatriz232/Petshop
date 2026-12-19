# 🐾 Sistema do Pet Shop

Sistema simples para registrar as vendas, o banho e tosa e as entregas do pet shop, acompanhar o fechamento do mês e controlar as contas a receber ("A prazo"). Funciona no computador e no celular.

**O que ele faz:**

- **Vendas**: registrar uma venda com vários itens (em "un" ou em "kg"), forma de pagamento, cliente e, se quiser, entrega. Ao lado aparecem o total do dia, o total por forma de pagamento e a lista das vendas. Dá para ver qualquer outro dia.
- **Banho e Tosa**: agenda do dia e da semana, cadastro dos animais, preços padrão por porte, pagamento de cada atendimento.
- **Entregas**: entregas do dia e pendentes, com mapa, WhatsApp e texto para o entregador.
- **Relatórios** e **Mês**: totais do período (vendas, banho e tosa, entregas, caixa, a prazo), gráfico por dia, produtos e serviços mais vendidos, planilha completa (.xlsx) e PDF.
- **A receber**: mostra quem está devendo e quanto, e permite registrar pagamentos (parciais ou "quitar tudo").
- **Lixeira**: o que for excluído vai para cá e pode ser restaurado. **Nada é apagado de verdade.**
- **Histórico**: quem alterou o quê, e quando; e os erros registrados pelo sistema.

Não tem controle de estoque nem cadastro de produtos: você digita o nome do produto na hora, e o sistema sugere os nomes que já usou antes, com o último preço.

---

## O que você vai precisar

1. Uma conta gratuita no **Supabase** (o banco de dados): https://supabase.com
2. Uma conta gratuita na **Vercel** (para colocar o site no ar): https://vercel.com
3. Uma conta gratuita no **GitHub** (a Vercel puxa o código de lá): https://github.com
4. O **Node.js** instalado no computador (versão 18 ou mais nova): https://nodejs.org — baixe a versão "LTS" e instale clicando em "Avançar".

---

## Passo 1 — Criar o projeto no Supabase

1. Entre em https://supabase.com e faça login.
2. Clique em **New project**.
3. Dê um nome (ex.: `petshop`), crie uma **senha do banco** (anote em lugar seguro) e escolha a região **South America (São Paulo)**.
4. Clique em **Create new project** e espere uns 2 minutos até ele ficar pronto.

## Passo 2 — Criar as tabelas (rodar o SQL)

Os arquivos ficam na pasta **`sql/`** e são numerados na ordem em que devem ser rodados:

| Ordem | Arquivo | O que faz |
|---|---|---|
| 1 | `01_banco_inicial.sql` | clientes, vendas, itens, pagamentos |
| 2 | `02_clientes_animais.sql` | endereço dos clientes e animais |
| 3 | `03_historico_erros.sql` | histórico de alterações e registro de erros |
| 4 | `04_tempo_real_lembrete.sql` | atualização automática e lembrete do relatório |
| 5 | `05_banho_tosa.sql` | banho e tosa |
| 6 | `06_entregas.sql` | entregas |
| 7 | `07_usuarios_autorizados.sql` | lista de e-mails com acesso ao sistema |
| 8 | `08_entrega_cancelada_sem_taxa.sql` | entrega cancelada não cobra a taxa |
| 9 | `09_desfazer_estorno_banho_tosa.sql` | tira o bloqueio de cancelar atendimento pago |
| 10 | `10_indice_data_pagamento.sql` | deixa mais rápida a busca de banhos e tosas pagos |
| … | os próximos números | correções e melhorias (rode sempre em ordem) |

Para cada arquivo, **na ordem**:

1. No menu da esquerda do Supabase, clique em **SQL Editor**.
2. Clique em **New query** (nova consulta).
3. Abra o arquivo num editor de texto, copie **todo** o conteúdo e cole na tela do Supabase.
4. Clique em **Run** (ou aperte Ctrl+Enter).
5. Deve aparecer **"Success. No rows returned"**.

> Se aparecer **"FALTA RODAR ANTES: sql/…"**, rode primeiro o arquivo indicado. Nada foi alterado.

> Qualquer arquivo pode ser rodado de novo sem problema: nenhum apaga dados, nenhum volta uma parte do banco para uma versão antiga e nenhum afrouxa as regras de acesso.

## Passo 3 — Criar o usuário do dono da loja

O sistema só funciona com login. Você cria o usuário pelo painel do Supabase:

1. No menu da esquerda, clique em **Authentication** → **Users**.
2. Clique em **Add user** → **Create new user**.
3. Digite o **e-mail** e uma **senha** para o dono da loja.
4. Marque a opção **Auto Confirm User** (para não precisar confirmar por e-mail).
5. Clique em **Create user**.

**Importante (segurança):** impeça que estranhos criem conta sozinhos:

1. Vá em **Authentication** → **Sign In / Providers** (em algumas versões: **Providers** ou **Settings**).
2. **Desligue** a opção **Allow new users to sign up** e salve.

Assim, só quem você cadastrar no passo acima consegue entrar.

**Liberar o acesso (lista de usuários autorizados):** além de ter login, o e-mail precisa estar na lista `usuarios_autorizados` (criada pelo `07_usuarios_autorizados.sql`; na primeira vez ele já coloca na lista todos os usuários que existem). Para cada usuário **novo**, depois de criá-lo, rode no **SQL Editor**:

```
insert into usuarios_autorizados (email) values ('email-da-pessoa@exemplo.com');
```

Para tirar o acesso de alguém: `delete from usuarios_autorizados where email = 'email-da-pessoa@exemplo.com';`. Quem não está na lista consegue entrar, mas vê a mensagem **"Acesso não liberado"** e nenhum dado.

## Passo 4 — Pegar as chaves e colocar no arquivo `.env`

1. No Supabase, clique em **Project Settings** (engrenagem) → **API** (ou **Data API** / **API Keys**).
2. Copie:
   - a **Project URL** (algo como `https://abcdefgh.supabase.co`)
   - a chave **anon public** (ou **publishable key**, que começa com `sb_publishable_`).
   - ⚠️ **Nunca** use a chave `service_role` / `secret` no site.
3. Nesta pasta do projeto, faça uma cópia do arquivo **`.env.example`** e renomeie a cópia para **`.env`**.
4. Abra o `.env` e preencha:

```
VITE_SUPABASE_URL=https://abcdefgh.supabase.co
VITE_SUPABASE_ANON_KEY=cole-aqui-a-chave-anon
```

5. Salve o arquivo.

## Passo 5 — Rodar no seu computador

1. Abra o terminal nesta pasta (no Windows: abra a pasta no Explorador, clique na barra de endereço, digite `cmd` e aperte Enter).
2. Na primeira vez, instale as dependências:

```
npm install
```

3. Para abrir o sistema:

```
npm run dev
```

4. Abra no navegador o endereço que aparecer (normalmente **http://localhost:5173**) e entre com o e-mail e senha do Passo 3.

Para parar, volte ao terminal e aperte **Ctrl+C**.

## Passo 6 — Publicar na Vercel (colocar na internet)

### 6.1 — Enviar o código para o GitHub

1. Entre em https://github.com e crie um repositório novo (botão **New**), por exemplo `petshop`. Pode deixar como **Private**.
2. No terminal, dentro da pasta do projeto, rode (troque `SEU-USUARIO`):

```
git init
git add .
git commit -m "Primeira versão"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/petshop.git
git push -u origin main
```

> O arquivo `.env` **não** vai para o GitHub (ele está no `.gitignore`), e isso é o correto.

### 6.2 — Criar o site na Vercel

1. Entre em https://vercel.com com sua conta do GitHub.
2. Clique em **Add New…** → **Project** e escolha o repositório `petshop` → **Import**.
3. A Vercel reconhece sozinha que é um projeto **Vite**. Não precisa mudar nada no build.
4. Abra **Environment Variables** e adicione as mesmas duas variáveis do `.env`:
   - `VITE_SUPABASE_URL` = sua Project URL
   - `VITE_SUPABASE_ANON_KEY` = sua chave anon
5. Clique em **Deploy** e espere 1 minuto.
6. Pronto! A Vercel mostra o endereço do site (ex.: `https://petshop-xyz.vercel.app`). Abra no celular e, se quiser, use **"Adicionar à tela inicial"** no navegador para virar um atalho.

Sempre que você fizer `git push` com alterações, a Vercel atualiza o site sozinha.

> Se mudar as variáveis na Vercel depois, vá em **Deployments** → **⋯** → **Redeploy** para elas valerem.

---

## Como usar no dia a dia

**Registrar uma venda**
1. Na aba **Vendas**, digite o nome do produto. Se já vendeu antes, o sistema sugere o nome e preenche o último preço e a unidade.
2. Escolha **un** (unidade) ou **kg**. Em kg, use vírgula: `0,5` ou `2,350`.
3. Use **+ Adicionar item** para mais produtos.
4. Escolha a forma de pagamento e, se quiser, o cliente: digite parte do nome ou do telefone e **toque no cliente certo na lista** (ela mostra nome, telefone e bairro, para não confundir clientes com o mesmo nome). Cliente novo: botão **+ Novo cliente**. Em **A prazo** e com **Entrega**, o cliente é obrigatório.
5. Confira o **Total da venda** e toque em **Salvar venda**.
6. Só aparece a mensagem verde **"✓ Venda … salva com sucesso"** quando o banco confirmar. Se aparecer um aviso vermelho (ex.: sem internet), **o formulário continua preenchido** — é só tentar de novo. O sistema não duplica a venda se você tocar em salvar duas vezes.

**Excluir algo lançado errado**
- Toque em **Excluir venda** (ou **Excluir pagamento** dentro do cliente) e confirme. O registro vai para a **Lixeira**, sai dos totais e pode ser restaurado quando quiser.

**Receber de um cliente**
- Aba **A receber** → toque no cliente → digite o valor → escolha a forma → **Registrar pagamento**. Ou use **Quitar tudo** para pagar o saldo inteiro.

**Banho e tosa**
- Aba **Banho e Tosa** → **+ Novo agendamento**: escolha o cliente na lista (ou **+ Novo cliente**), o animal, os serviços, a data e o horário. O valor vem dos **Preços** padrão (por serviço e porte), e pode ser mudado.
- Veja a **Agenda do dia** ou a **Semana**. Em cada atendimento, toque no status (Agendado, Em atendimento, Pronto, Entregue), use os botões de WhatsApp (**Confirmar** e **Está pronto**) e registre o pagamento em **💰 Pagamento**. Se foi registrado errado, use **Desfazer pagamento** na mesma janela.
- Pagamento **A prazo** vai para as Contas a receber do cliente. **Não pagos** lista os atendimentos já entregues que ainda não foram pagos.

**Entregas**
- Marque **🚚 Entrega** ao registrar a venda: os dados vêm do cadastro do cliente, e dá para informar a taxa, o horário e o troco.
- Na aba **Entregas** (Hoje, Outro dia ou Pendentes), mude o status (Pendente, Saiu para entrega, Entregue, Cancelada), abra o **🗺️ Mapa**, avise o cliente pelo WhatsApp ou use **📋 Copiar dados da entrega** para mandar ao entregador.
- Entrega **Cancelada** não cobra a taxa: ela sai do total da venda e da soma "Taxas de entrega". Se a entrega voltar a ficar ativa, a taxa volta.

**Relatórios e planilha do mês**
- Aba **Relatórios** → escolha o período (Hoje, Esta semana, Este mês, Mês anterior ou Personalizado). Aparecem os totais, o gráfico por dia e os produtos e serviços mais vendidos.
- **📗 Baixar planilha** gera um arquivo `.xlsx` (abre no Google Planilhas e no Excel) com as abas: resumo, vendas, banho e tosa, entregas, pagamentos e contas a receber. **🖨️ Baixar PDF** abre a impressão: escolha "Salvar como PDF".
- Aba **Mês** → escolha o mês e baixe a planilha. Os números e a planilha são os mesmos da aba Relatórios para aquele mês.
- No último dia do mês e nos 5 primeiros dias do mês seguinte aparece no topo o aviso **"Já baixou o relatório?"**. Baixe a planilha e guarde: é a sua cópia de segurança.
- Na aba **Vendas**, a partir das 18h aparece **📗 Baixar resumo de hoje**, com as vendas do dia em `.xlsx`.

---

## Segurança dos dados

- Só usuários logados **e** com o e-mail na lista `usuarios_autorizados` conseguem ler ou gravar (RLS ativado no Supabase).
- O banco **não permite apagar** vendas, itens, pagamentos nem clientes — "excluir" só marca o registro com a data em `excluido_em`.
- Todas as tabelas guardam a data e hora de criação (`created_at`).
- Para ter uma cópia extra, baixe a planilha de cada mês e guarde no seu computador ou no Google Drive.

## Problemas comuns

| Problema | Solução |
|---|---|
| Aparece "Configuração pendente" | O arquivo `.env` não existe ou está com nome errado (não pode ser `.env.txt`). Depois de corrigir, pare (Ctrl+C) e rode `npm run dev` de novo. Na Vercel, confira as variáveis e faça Redeploy. |
| "E-mail ou senha incorretos" | Confira o usuário em Authentication → Users e se ele está confirmado. |
| Erro dizendo que uma tabela ou função não existe | Falta rodar algum arquivo da pasta `sql/`. Rode os arquivos em ordem (Passo 2); os que já foram rodados podem ser rodados de novo sem problema. |
| `npm` não é reconhecido | Instale o Node.js e feche/abra o terminal. |

## Estrutura do projeto (para quem for mexer no código)

```
sql/                       → banco de dados, em ordem (01_, 02_, ...)
src/App.jsx                → login e abas
src/pages/                 → uma tela por aba (Vendas, BanhoTosa, Entregas, Relatorios, Mes, Receber, Lixeira, Historico)
src/components/            → formulários e partes reutilizadas pelas telas (ex.: VendaForm e VendasDoDia formam a aba Vendas)
src/relatorio.js           → cálculo de todos os totais (usado por Relatórios e Mês)
src/relatorioDados.js      → busca no banco os dados dos relatórios
src/relatorioExcel.js      → planilha completa (.xlsx)
src/planilha.js            → planilha simples do resumo de hoje (.xlsx)
src/arquivo.js             → formatos das planilhas e download de arquivos
src/salvamento.js          → toda gravação no banco passa por aqui (indicador "Salvo", "Tentar de novo")
src/erros.js               → mensagens de erro e registro dos erros no banco
src/realtime.js            → atualização automática das telas
src/utils.js               → dinheiro (em centavos), datas (fuso de São Paulo) e formatação
src/hoje.js                → data de hoje que se atualiza sozinha quando o dia vira
```

Para conferir o código: `npm run lint` (regras de React) e `npm run build`.
