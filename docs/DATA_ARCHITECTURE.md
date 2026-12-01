# Iron Track — arquitetura de dados e auditoria de integração

Atualizado na auditoria de integração (dez/2026). Descreve como os dados são guardados, as regras únicas de cálculo e as inconsistências encontradas e corrigidas.

## 1. Princípio: local-first

- **Fonte da verdade**: IndexedDB no aparelho, via Dexie (`src/data/db.ts`), schema versionado (v6). Nenhuma função depende de internet.
- **Escrita**: sempre por repositórios (`src/data/repos/*`), nunca direto das telas. Operações compostas usam transações (tudo ou nada).
- **Leitura reativa**: `useLiveQuery` em `src/hooks/*` — qualquer gravação atualiza imediatamente as telas que dependem dela (Início, Progresso etc.).
- **Abertura**: o banco é aberto e migrado antes da renderização (`src/main.tsx`). Falha → tela explicativa (`StorageErrorScreen`), sem apagar nada.
- **Armazenamento persistente**: solicitado ao navegador/WebView (`navigator.storage.persist`).
- **Supabase**: não configurado. O app é 100% utilizável sem ele (ver §7).

## 2. Modelo de dados e relações

| Domínio | Tabelas | Relações / regras |
| --- | --- | --- |
| Perfil | `profile` (1 registro), `settings` (1 registro) | `settings`: início da semana, virada do dia, semana padrão, flags de seed. |
| Metas diárias | `nutritionTargets` | **Versionadas** por `effectiveFrom`; o dia usa a meta vigente na data. Inclui a meta de água. |
| Objetivos | `goals` | Valor atual **derivado** do registro mais recente (peso, composição, medidas, sessões); manual só em desempenho/condicionamento. Um único principal ativo. |
| Corpo | `bodyWeights`, `measurements`, `bodyComposition` | Uma pesagem por dia; medidas e composição por dia; histórico preservado. Peso inicial = início do objetivo de peso (regra única). |
| Exercícios | `exercises` | Catálogo seed removível; exercícios usados são **arquivados**, não apagados. |
| Rotinas | `workoutTemplates` → `templateExercises` | Ordem por `sortOrder`; ativas formam a sequência rotativa. |
| Treinos | `workoutSessions` → `sessionExercises` → `sets` | Sessão **copia** nomes e prescrições da rotina (snapshot). Editar/excluir rotina ou exercício não altera o histórico. |
| Alimentos | `foods`, `meals` (categorias), `mealTemplates` | Alimento usado em modelo é arquivado. Modelo guarda nome do alimento (snapshot). |
| Registros | `foodEntries`, `waterEntries` | Alimentação guarda **snapshot dos nutrientes**; totais do dia sempre calculados (nunca armazenados). |
| Planejamento | `dayPlans` (ajustes por dia), `reminders` | Semana padrão em `settings.trainingDays`; plano nunca bloqueia treinos. |
| Fotos | `progressPhotos` | Só no aparelho; **fora** do backup JSON; apagadas em "Apagar todos os dados". |

### Redundâncias intencionais (e por quê)

- **Snapshots** (`FoodEntry.nutrients`, `SessionExercise.exerciseName`, `WorkoutSession.name`, `MealTemplateItem.foodName`): preservam o histórico quando o catálogo/rotina muda. Não são recalculados.
- Nenhum total diário, semanal ou de progresso é armazenado — tudo é derivado dos registros, então não existe cache a invalidar.

## 3. Camada de cálculo (fonte única)

| Cálculo | Função | Usado por |
| --- | --- | --- |
| Calorias/macros do dia, por refeição, proporcional | `domain/calc/nutrition.ts` (`scaleNutrients`, `sumNutrients`, `totalsByMeal`, `dailyNutritionProgress`, `templateNutrients`) | Início, Nutrição, modelos |
| Água | `domain/calc/water.ts` | Início, Hidratação, relatórios |
| Peso: diário, média móvel, ritmo, **peso inicial** | `domain/calc/weight.ts` | Início, Perfil, Pesagens, Progresso |
| Progresso de objetivos | `domain/calc/goals.ts` + `goalCurrent.ts` | Início, Objetivos, Progresso, relatório |
| Volume, 1RM, estatísticas de sessão | `domain/calc/workout.ts` | Treino, histórico, Progresso |
| **Recordes** | `domain/calc/records.ts` (`recordEvents`) | Resumo do treino, Progresso, relatório semanal |
| Semana (Início) | `domain/calc/weekly.ts` → delega a `analytics.ts` | Início |
| Análises (períodos, semanas, médias) | `domain/calc/analytics.ts` | Progresso, relatório semanal |
| Planejamento e lembretes | `domain/calc/planning.ts` | Planejamento, Início, notificações |

## 4. Datas e horários

- Todo registro diário usa `day` = data **local** (`YYYY-MM-DD`), calculada por `toDayKey` com a **virada do dia** configurável (ex.: refeição à 01:30 com virada às 03:00 conta no dia anterior). Só `useToday` gera o "hoje".
- Horários reais ficam em ISO (`loggedAt`, `measuredAt`, `startedAt`).
- Treino que atravessa a meia-noite pertence ao dia em que começou.
- Mudar a virada do dia não reescreve registros antigos.
- Semanas seguem `weekStartsOn` (segunda/domingo) em Início, Progresso, relatório, planejamento e tendência semanal da Nutrição.
- Lembretes usam horário local do aparelho, repetição semanal por dia da semana.

## 5. Backup, importação e recuperação

- **Exportar**: JSON portátil com todas as tabelas (exceto fotos), via menu de compartilhar no Android (Drive, Arquivos…), sem serviço pago.
- **Importar**: valida formato, versão, IDs (ausentes/duplicados) e cada registro por tabela (datas, quantidades, nutrientes, referências). Backups de versões antigas passam pelas **mesmas migrações** do banco (`src/data/migrations.ts`). Qualquer problema → importação recusada com mensagem, **nada é alterado**.
- **Restaurar**: substituição atômica; falha → dados atuais intactos. Botão para exportar os dados atuais antes.
- **Integridade** (`src/data/integrity.ts`, em Dados e backup): detecta séries/exercícios órfãos, pesagens duplicadas, múltiplos objetivos principais, principal inativo, múltiplos treinos em andamento, datas inválidas e registros de alimentação inválidos. Correções só com confirmação, em transação; o que não é seguro corrigir é apenas reportado.

## 6. Erros

- Banco não abre (versão mais nova, espaço cheio, migração) → tela explicativa, nenhum dado apagado.
- Erros de gravação não tratados pela tela → aviso visível (nunca silencioso).
- Migrações do Dexie são transacionais: se falham, o banco volta ao estado anterior.

## 7. Supabase (opcional, futuro)

Não configurado e não necessário. Para uma sincronização futura, o modelo já usa UUIDs e `createdAt/updatedAt` em todos os registros. **Pendência conhecida**: exclusões são definitivas (sem "tombstones"); uma sincronização bidirecional precisará registrar exclusões. Regras: chave `anon` apenas, RLS por usuário, nenhuma chave `service_role` no app, apenas recursos do plano gratuito.

## 8. Inconsistências encontradas e resolvidas

| # | Problema | Correção |
| --- | --- | --- |
| 1 | Duas definições de recorde (resumo do treino: carga/1RM/reps; Progresso: só 1RM, código na tela) | `recordEvents` no domínio, usado pelos três lugares |
| 2 | Dois cálculos de semana (Início × relatório), constante duplicada, campo `workoutsPlanned` nunca preenchido | `summarizeWeek` delega a `analytics`; constante única; campo removido |
| 3 | Regra do peso inicial copiada em 3 telas | `initialWeight()` no domínio |
| 4 | Soma de nutrientes de modelos escrita na tela (2×) | `templateNutrients()` no domínio |
| 5 | Tendência semanal da Nutrição em blocos corridos de 7 dias | Semanas de calendário com o início configurado |
| 6 | Backup antigo recebia só a migração v2 | Migrações compartilhadas banco/backup (`migrations.ts`) |
| 7 | Validação de backup só checava IDs | Validação por tabela + IDs duplicados, com mensagens |
| 8 | Sem detecção de órfãos/duplicados | Verificação e correção de integridade |
| 9 | Falha ao abrir o banco = carregamento infinito | Abertura antes da renderização + tela de erro |
| 10 | Restaurar sem oferecer backup do estado atual | Botão "Exportar dados atuais antes" |
| 11 | Hooks sem uso (`usePrimaryGoal`, `useDaySessions`) | Removidos |
