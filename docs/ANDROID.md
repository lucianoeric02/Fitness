# Iron Track no Android — build e instalação privada

App pessoal, instalado por APK (sem Google Play). Empacotado com **Capacitor 8** sobre a mesma base React/Vite: nenhuma migração de framework.

## 1. Como o APK é gerado

O GitHub Actions (`.github/workflows/android.yml`) roda a cada envio e pode ser disparado manualmente:

1. `npm ci` → `npm run typecheck` → `npm test` → `npm run build`
2. `npx cap sync android` (copia o app para o projeto Android)
3. `./gradlew assembleRelease` com a chave de assinatura dos secrets
4. `apksigner verify` (falha o build se a assinatura não for válida)
5. Publica `iron-track.apk` na release **apk-latest** (manual ou `main`) e como artefato (30 dias)

Custo: zero (repositório público = minutos ilimitados de Actions).

**Link fixo de download:**

```
https://github.com/lucianoeric02/Fitness/releases/download/apk-latest/iron-track.apk
```

**Gerar manualmente:** GitHub → Actions → *Android APK* → *Run workflow* → escolha a branch.

### Assinatura (configuração única, já feita)

Secrets do repositório: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`, `ANDROID_KEY_ALIAS`. Guarde uma cópia da chave fora do GitHub (gerenciador de senhas): sem ela, uma atualização exigiria desinstalar.

### Build local (opcional)

Requer Android Studio (SDK 36) e JDK 21:

```bash
npm ci
npm run cap:sync
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

⚠️ Um APK de debug local tem **outra assinatura**: não instala por cima do APK do GitHub (seria preciso desinstalar, o que apaga os dados). Para uso diário, use sempre o APK do GitHub.

## 2. Instalar

1. Abra o link acima no navegador do celular e baixe `iron-track.apk`.
2. Toque no arquivo. Na primeira vez, permita **instalar apps desconhecidos** para o navegador (permissão só para essa origem).
3. Se o HyperOS mostrar a verificação de segurança, confirme a instalação. Não é preciso desativar nenhuma proteção do sistema.

## 3. Atualizar sem perder dados

- Baixe o novo APK no mesmo link e instale **por cima**. Mesmo `applicationId` (`com.irontrack.app`) + mesma assinatura + `versionCode` sempre maior (número do build) = atualização normal, dados preservados.
- O banco local é migrado automaticamente ao abrir (com transação: se algo falhar, nada é perdido e o app mostra uma tela explicando).
- **Nunca desinstale para atualizar.** Desinstalar ou "Limpar dados" apaga tudo.
- Rotina recomendada: **Mais → Dados e backup → Exportar backup** de vez em quando (pode salvar direto no Google Drive pelo menu de compartilhar). Fotos de progresso não entram no backup (privacidade).

## 4. Permissões

| Permissão | Por quê | Quando |
| --- | --- | --- |
| Notificações (`POST_NOTIFICATIONS`) | Fim do descanso e lembretes | Pedida no 1º treino (timer) ou ao ativar um lembrete, com explicação antes. Nunca repetida se negada. |
| Alarme exato (`USE_EXACT_ALARM`; `SCHEDULE_EXACT_ALARM` só até Android 12) | Disparar o fim do descanso no segundo certo com a tela apagada | Concedida na instalação; sem pop-up |
| `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK` | Reagendar lembretes após reiniciar o celular | Automática |
| Vibração | Aviso tátil do fim do descanso | Automática |
| Internet | Padrão do Capacitor; o app **não** envia dados (sem analytics, sem servidor) | — |

**Não pedimos** câmera, galeria/armazenamento, localização ou contatos: fotos são escolhidas pelo seletor do próprio Android, que não exige permissão.

## 5. Experiência Android

- **Retrato fixo** (`screenOrientation="portrait"`), tela cheia edge-to-edge com áreas seguras (`SystemBars` → variáveis CSS `--safe-area-inset-*`), barra de status com ícones claros.
- **Ícone adaptativo** (halter lime sobre fundo escuro, com versão monocromática para ícones temáticos) e **splash** escura sem logo do Capacitor.
- **Teclado**: `adjustResize`; campos numéricos usam teclado numérico com vírgula; o campo em foco rola para ficar visível; a barra inferior se esconde enquanto você digita.
- **Botão/gesto voltar**: fecha janelas abertas antes de sair da tela; formulários com alterações pedem confirmação.
- **Offline**: tudo empacotado no APK; banco local (IndexedDB) persistente.
- **Canais de notificação**: *Timer de descanso* (alta prioridade, aparece na tela e vibra) e *Lembretes* (prioridade normal). Ajustáveis em Configurações → Apps → Iron Track → Notificações.

## 6. Xiaomi / HyperOS (Note 15 Pro)

O comportamento muda entre versões do HyperOS/Android, então ajuste só se notar problema:

- **Timer e lembretes atrasando com a tela apagada** → Configurações → Apps → Iron Track → **Economia de bateria → Sem restrições**. (Não é preciso desativar a economia de bateria do sistema todo.)
- **Notificação sem som/sem aparecer na tela** → Configurações → Apps → Iron Track → Notificações → *Timer de descanso* → permitir pop-up/som.
- **Lembretes param após reiniciar** → em algumas versões, ativar **Início automático** para o app.
- **App fechado ao alternar** → o estado do treino e do timer é salvo no banco a cada ação e o timer usa horário absoluto: ao reabrir, tudo continua de onde parou. Opcional: "travar" o app na tela de recentes.
- **Tela apaga durante o treino** → o app ainda não mantém a tela ligada; ajuste o tempo de bloqueio do sistema se preferir.

## 7. Widget "Hoje" na tela inicial

**Adicionar:** pressione e segure um espaço vazio da tela inicial → *Widgets* → **Iron Track · Hoje** → arraste (tamanho padrão 4×2, redimensionável).

**Mostra**, nesta ordem de prioridade: treino de hoje (em andamento / concluído / planejado / próximo da sequência / descanso) → calorias consumidas/meta → água consumida/meta → objetivo principal (%). Em alturas pequenas o objetivo é ocultado primeiro.

**Toques:** treino → aba Treino; calorias → Nutrição; água → Hidratação; objetivo → Objetivos; resto → Início.

**Como os dados chegam (arquitetura):**

- O widget **não lê o banco**: o banco fica dentro do WebView (IndexedDB), inacessível ao código nativo. O app calcula um pequeno resumo com as mesmas funções do Início (`src/domain/calc/widget.ts`) e o entrega a um plugin local (`IronWidgetPlugin.java`), que o guarda em `SharedPreferences` privadas e redesenha o widget (`TodayWidgetProvider.java`).
- O resumo só é reenviado quando o conteúdo muda (registrar água, refeição, série, objetivo…).
- Java + `RemoteViews` clássicos: **sem Kotlin, Compose/Glance ou dependências novas**. Nada sai do aparelho.

**Limitações (do próprio Android, não um defeito):**

- **Não é tempo real.** O widget só reflete o que o app enviou. Registrou algo? Atualiza na hora, porque o app estava aberto. Fora do app, nada muda até a próxima abertura.
- **Virada do dia:** um alarme inexato e sem despertar o aparelho redesenha o widget no início do dia (respeitando a "virada do dia" configurada). Como ele não acorda o celular, pode chegar alguns minutos depois. Até você abrir o app no novo dia, calorias/água aparecem zeradas e o treino pede "Abra o app para atualizar o treino" (a sequência pode ter mudado).
- **Bateria:** sem atualização periódica (`updatePeriodMillis = 0`), sem serviço em segundo plano, sem rede.
- **Primeira vez:** logo após instalar, o widget mostra "Abra o Iron Track…" até o app ser aberto uma vez.
- **HyperOS:** o tamanho de célula e o arredondamento variam por launcher; se o widget não aparecer na lista, reinicie o launcher (ou o aparelho) após atualizar o APK.

## 8. Checklist após instalar uma atualização

1. Abre direto no Início, com seus dados.
2. Navegação pelas 5 abas e o gesto voltar.
3. Registrar água (+300) e desfazer.
4. Iniciar um treino, concluir uma série, bloquear a tela e esperar o fim do descanso → notificação.
5. Modo avião ligado: app abre e registra normalmente.
6. Fechar o app (tirar dos recentes) e reabrir: dados e treino em andamento preservados.
7. Widget: registrar +300 ml no app e ver a água mudar no widget; tocar em cada linha abre a tela certa.
