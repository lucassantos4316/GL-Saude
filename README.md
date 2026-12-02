# GGL saude

Sistema de agendamento de consultas para clínicas: o paciente encontra o
profissional e reserva o horário, a recepção confirma e acompanha a agenda, o
médico vê os próprios atendimentos e a administração gerencia equipe, horários
e convênios.

## Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, componentes shadcn/ui
  (`client/src/components/ui`), wouter e TanStack Query.
- **Backend:** Node.js + Express com tRPC (`server/`).
- **Banco e autenticação:** Supabase (Postgres + Auth). As regras de negócio e de
  acesso ficam no banco: políticas RLS e funções SQL em `supabase/migrations`.
- **Testes:** Vitest (`server/**/*.test.ts`).

O servidor nunca usa a chave `service_role`: ele repassa o token do usuário ao
Supabase com a chave pública, então o RLS vale em todas as consultas.

## Como rodar

Pré-requisitos: Node.js 20+ e pnpm 10.

```bash
pnpm install
cp .env.example .env   # preencha as variáveis do Supabase
pnpm dev               # http://localhost:3000
```

| Script | O que faz |
|---|---|
| `pnpm dev` | Servidor com Vite em modo desenvolvimento |
| `pnpm check` | Verificação de tipos (`tsc --noEmit`) |
| `pnpm test` | Todos os testes (unitários e de integração) |
| `pnpm test:integration` | Só os testes de integração do banco |
| `pnpm build` | Build do cliente e do servidor em `dist/` |
| `pnpm start` | Executa o build de produção |
| `pnpm seed:demo-doctors` | Cria os médicos de demonstração (exige `SUPABASE_SERVICE_ROLE_KEY` no ambiente do terminal, nunca no `.env`) |

## Banco de dados

As migrations ficam em `supabase/migrations` e são aplicadas com a CLI do
Supabase no projeto vinculado:

```bash
npx supabase migration list --linked   # compara local e remoto
npx supabase db push --dry-run --linked
npx supabase db push --linked
```

Depois de mudar o esquema, atualize `client/src/lib/database.types.ts`.

### Testes de integração

`server/integration/` testa o banco de verdade sem Docker: cada arquivo sobe um
Postgres em memória ([PGlite](https://pglite.dev)), recria o que o Supabase
oferece (papéis `anon`/`authenticated`, `auth.users`, `auth.uid()`, privilégios
padrão) e aplica **todas** as migrations em ordem. Os testes executam como
visitante, paciente, médico, recepção e administradores para verificar RLS e
funções SQL: cadastro, dependentes, disponibilidade, ciclo do agendamento,
expiração, cancelamentos, agendamento pela recepção, relatórios e equipe.

Eles não cobrem a camada HTTP do Supabase (PostgREST/GoTrue). Toda migration
nova é validada automaticamente: se ela quebrar ao ser aplicada do zero, os
testes falham.

### Ciclo de um agendamento

```
held (reserva de 10 min) ──paciente envia──▶ pending_payment ──clínica confirma──▶ confirmed ──▶ completed
   └──vence──▶ expired                       └──────────── clínica ou paciente cancelam ──────▶ cancelled
```

A recepção também pode agendar em nome do paciente; nesse caso o agendamento
já nasce `confirmed`. Não há pagamento online: particular é pago na clínica e
convênio é confirmado pela clínica.

## Perfis de acesso

| Papel | Painel |
|---|---|
| `patient` | Agendar, acompanhar e cancelar/remarcar; gerenciar dependentes |
| `doctor`, `health_professional` | Agenda própria, pacientes, relatórios próprios, concluir atendimento |
| `receptionist` | Agenda da clínica, confirmar/cancelar/concluir, agendar para paciente, relatórios, solicitações |
| `clinic_admin` | Tudo da recepção + equipe, horários, modalidades e convênios da clínica |
| `global_admin` | Tudo acima em qualquer clínica + criar clínicas e verificar dependentes adultos |

Novos membros da equipe criam a própria conta e depois são vinculados pela
administração em **Equipe**, pelo e-mail.

## Estrutura

```
client/src/
  components/         telas e componentes (staff/ = painéis da equipe)
  components/ui/      biblioteca shadcn/ui
  lib/                cliente Supabase, tRPC, tipos do banco
  pages/              Home (roteamento por perfil), landing, recuperação de senha
server/
  _core/              Express, contexto tRPC, segurança, Vite
  routers.ts          rotas de paciente, médico e operação
  staffRouter.ts      rotas dos painéis da equipe
  db.ts, staffDb.ts   acesso ao Supabase
shared/               regras compartilhadas (validação de CPF, papéis…)
supabase/migrations/  esquema, RLS e funções SQL
scripts/              seed dos médicos de demonstração
```

## Configuração no painel do Supabase

Algumas proteções só podem ser ligadas no painel (Authentication → Settings):
proteção contra senhas vazadas e CAPTCHA no login/cadastro. Para expirar
reservas automaticamente a cada minuto, habilite a extensão `pg_cron`
(Database → Extensions); sem ela, o servidor expira as reservas ao listar
agendas.
