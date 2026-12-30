# 🏋️ Ginasticlube Academia — Sistema de Gestão de Alunos e Matrículas

Sistema web responsivo desenvolvido em **HTML5**, **CSS3** e **JavaScript puro (Vanilla JS)** integrado ao **Supabase (PostgreSQL + Auth + RLS)** para gerenciamento de alunos, controle de matrículas, registro de pagamentos e identificação automática de alunos **adimplentes** e **inadimplentes**.

---

## ✨ Funcionalidades

- **Dashboard em Tempo Real:** Indicadores automáticos de total de alunos, adimplentes, inadimplentes, matrículas ativas e inativas, barra de resumo financeiro, lista de próximos vencimentos (7 dias), lista de inadimplentes e últimos cadastros.
- **Cadastro e Edição de Alunos:** Matrícula personalizada (com validação contra duplicidade no frontend e no banco via `UNIQUE`), dados cadastrais, status da matrícula (`Ativa` / `Inativa`) e dia de pagamento (1 a 31).
- **Controle Financeiro Automático:**
  - Considera o **fuso horário de Brasília (`America/Sao_Paulo`)**.
  - Considera **sábados, domingos e feriados nacionais brasileiros** (fixos e móveis: Carnaval, Sexta-Feira Santa e Corpus Christi).
  - Se o vencimento cair em fim de semana ou feriado, ajusta automaticamente para o próximo dia útil.
  - O aluno permanece **ADIMPLENTE** durante o vencimento e até o encerramento do próximo dia útil seguinte; após esse prazo sem pagamento registrado, passa automaticamente para **INADIMPLENTE**.
  - Matrículas **inativas** não entram nos indicadores de inadimplência.
- **Registro e Histórico de Pagamentos:** Registro de mensalidades com mês de referência, vencimento ajustado, data do pagamento, valor, forma de pagamento (Pix, Dinheiro, Cartão, Outro) e observações, com atualização automática do status para `ADIMPLENTE`.
- **Pesquisa e Filtros Rápidos:** Busca por nome ou matrícula e filtros por *Todos*, *Adimplentes*, *Inadimplentes*, *Ativos* e *Inativos*.
- **Perfil Completo do Aluno:** Visualização detalhada de dados cadastrais, vencimento do mês, limite de pagamento e histórico individual de mensalidades.
- **Tema Claro e Escuro:** Alternância disponível em todo o sistema (login e painel), com preferência salva no `localStorage`.
- **Segurança:** Autenticação via **Supabase Auth** e proteção de dados com **Row Level Security (RLS)**.

---

## 🛠️ Tecnologias Utilizadas

- **Frontend:** HTML5, CSS3 (Grid/Flexbox, variáveis CSS para temas) e JavaScript ES Modules (Vanilla JS)
- **Ícones:** [Lucide Icons](https://lucide.dev/)
- **Backend / Banco de Dados:** [Supabase](https://supabase.com/) (PostgreSQL, Auth e RLS)

---

## 📁 Estrutura do Projeto

```text
/Matricula_academia
├── index.html          # Interface principal (Login, Dashboard, Alunos, Cadastro, Pagamentos, Perfil)
├── /assets
│   └── logo.jpg        # Logo da Ginasticlube Academia
├── /css
│   ├── style.css       # Identidade visual, temas claro/escuro, cards, tabelas e modais
│   └── responsive.css  # Responsividade para tablets e celulares
├── /js
│   ├── supabase.js     # Configuração de conexão com o Supabase
│   ├── auth.js         # Autenticação (Login, Logout e Sessão)
│   ├── financeiro.js   # Lógica de datas (Brasília, feriados nacionais e adimplência)
│   ├── utils.js        # Formatação, notificações (toast) e modal de confirmação
│   └── app.js          # Controlador geral da aplicação e CRUD no Supabase
└── /database
    └── schema.sql      # Criação das tabelas, índices, trigger e políticas RLS
```

---

## 🚀 Como Configurar e Executar

### 1. Banco de Dados no Supabase
1. Crie um novo projeto no [Supabase](https://supabase.com/).
2. Acesse **SQL Editor → New query**, cole o conteúdo do arquivo `database/schema.sql` e clique em **Run**.
3. Acesse **Authentication → Users → Add user → Create new user** e crie o usuário administrador (com *Auto Confirm User* marcado).

### 2. Conectar o Frontend
No arquivo `js/supabase.js`, insira a **Project URL** (sem `/rest/v1/`) e a **Publishable key (`anon` / `sb_publishable_...`)** do seu projeto:

```js
import { createClient } from '[https://esm.sh/@supabase/supabase-js@2](https://esm.sh/@supabase/supabase-js@2)';

const SUPABASE_URL = '[https://SEU-PROJETO.supabase.co](https://SEU-PROJETO.supabase.co)';
const SUPABASE_ANON_KEY = 'SUA_PUBLISHABLE_KEY';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
```

> **Segurança:** Nunca utilize chaves secretas (`service_role` / `sb_secret_...`) no código do frontend.

### 3. Executar Localmente
Abra a pasta do projeto no **VS Code** e inicie o `index.html` usando a extensão **Live Server** (necessário para o carregamento correto dos módulos JavaScript `type="module"`).

---

## 👤 Autor

Desenvolvido por **Bruno Borjes** — [BBS Desenvolvimentos](https://bbsdesenvolvimentos.com.br) • [GitHub](https://github.com/brunoborjes)
