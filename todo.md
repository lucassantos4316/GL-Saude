# GGL saude — pendências

Estado atualizado após as fases 1–5 de melhorias (dezembro/2026).

## Concluído

- [x] Autenticação com Supabase Auth (e-mail/senha, Google, recuperação de senha).
- [x] Perfis de paciente e dependentes, com autorização de dependentes adultos.
- [x] Papéis: paciente, médico, profissional de saúde, recepção, administração da clínica e administração geral.
- [x] Agenda do profissional com modalidades (presencial/teleconsulta) e convênios.
- [x] Reserva temporária de 10 minutos, envio à clínica, confirmação, conclusão, cancelamento e expiração.
- [x] Remarcação e cancelamento com solicitação analisada pela recepção.
- [x] Painel do médico: agenda por período, pacientes e relatórios próprios.
- [x] Painel da recepção: agenda da clínica, agendamento em nome do paciente (busca por CPF auditada), relatórios.
- [x] Administração: equipe, cadastro profissional, horários, convênios e criação de clínicas.
- [x] Segurança: RLS revisado, funções expostas reduzidas, dados mínimos de pacientes para a equipe, cabeçalhos e limite de requisições.

## Pendente

- [ ] Pagamento online (Pix/cartão) com confirmação por webhook do provedor.
- [ ] Agendamento de exames (catálogo de exames e unidades).
- [ ] Notificações por e-mail: confirmação, cancelamento e lembretes de 24 h e 1 h (`server/notificationService.ts` já monta a fila).
- [ ] Marcar falta (no-show) e política de reembolso.
- [ ] Documentos clínicos criados pelo médico (o RLS já permite; falta a tela).
- [x] Testes de integração do banco (RLS e funções SQL) com PGlite, rodando na CI.
- [ ] No painel do Supabase: proteção contra senhas vazadas, CAPTCHA e `pg_cron`.
- [ ] Dividir componentes grandes (`AppointmentBooking`, `OverviewDashboard`, `SupabaseLogin`).
