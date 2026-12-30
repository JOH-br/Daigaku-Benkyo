# 📜 Contrato de Projeto — Daigaku no Benkyō (大学の勉強)

> **Significado:** *Daigaku* (大学 = Faculdade/Universidade) + *no* (の = da) + *Benkyō* (勉強 = Estudo) → **"Estudo da Faculdade"** em japonês romanizado.
> **Diretório do projeto:** `personal/Daigaku-Benkyo`
> **Versão deste contrato:** 1.0 (rascunho para aprovação)
> **Data:** 30/12/2026

---

## 1. Objetivo do Produto

Criar um aplicativo desktop para PC (começando como app web local e evoluindo para instalador **`.exe` no Windows**) inspirado na experiência gamificada do **Duolingo**, porém alimentado pelos **PDFs da sua faculdade**:

- Cada PDF enviado é analisado e convertido automaticamente em um **PATH (trilha) de ensino** estruturado em unidades, missões e lições progressivas.
- Cada lição entrega um **ensinamento curto** (resumo didático do trecho do PDF) seguido de **exercícios interativos**.
- Gamificação completa: **XP**, **níveis**, **sequência de estudo (streak/ofensiva)**, **badges (medalhas 3D)**, progresso por disciplina/PDF e celebrações animadas.
- **Gestão de tempo de estudo:** definição de meta diária de estudo e contador ativo que soma o tempo real dedicado às lições.
- **Temporizador por questão:** cronômetro regressivo configurável para responder cada pergunta, com feedback visual de urgência, bônus de acerto rápido e tratamento ao zerar o tempo.

---

## 2. Arquitetura e Stack Tecnológica (Decisão Transparente)

Você citou `HTML5`, `CSS3`, `React`, `Three.js ("TREE")`, `Vue` e `Node.js`.

> **Nota técnica importante:** Misturar **React e Vue** no mesmo front-end duplica o gerenciamento de estado, dobra o tamanho final do `.exe` e dificulta a manutenção sem trazer nenhum ganho visual. A recomendação é escolher **uma** dessas bibliotecas principais e combiná-la com o melhor ecossistema 3D/animação:

| Camada | Tecnologia Recomendada | Papel no Projeto |
| :--- | :--- | :--- |
| Estrutura & Estilo | **HTML5 + CSS3** (design system com tokens, glassmorphism, microinterações, tema escuro/claro) | Interface fluida, responsiva ao desktop e acessível |
| Interface (UI) | **React 19 + Vite + TypeScript** *(alternativa: Vue 3 se preferir)* | Componentes reativos, rotas e estado da trilha/sessão |
| 3D & Animações | **Three.js** (`@react-three/fiber` + `@react-three/drei`) + **Framer Motion** + **GSAP** (se necessário) | Elementos 3D interativos (mascote/cristal, badges 3D giratórias, mapa/ilha da trilha, confetes/partículas) |
| Backend Local | **Node.js + Express/Fastify** | Upload e leitura de PDF (`pdf-parse` / `pdfjs-dist`), geração de trilhas/lições/questões via IA, persistência local |
| Banco de Dados Local | **SQLite** (ou JSON no protótipo MVP → SQLite na Fase 2) | Histórico offline de PDFs, trilhas, XP, badges, streaks e tempo de estudo |
| Empacotamento Final | **Tauri 2** (`.exe` leve, ~15 MB) ou **Electron** (caso prefira embutir Node.js diretamente sem sidecar) | Aplicativo nativo instalável no Windows |

---

## 3. Etapas de Execução (Escopo e Entregáveis)

### Etapa 0 — Alinhamento e Fundação
- **Ações:** Confirmar decisões em aberto (Seção 4), inicializar repositório Git, configurar estrutura `client/` (React + Three.js) e `server/` (Node.js), design system base e scripts de execução.
- **Critério de aceite:** App sobe localmente no navegador do PC com tela inicial animada e comunicação cliente ↔ servidor funcionando.

### Etapa 1 — Protótipo Testável (MVP com seu PDF real)
- **Ações:**
  - Upload real de um arquivo `.pdf` da faculdade.
  - Extração de texto e divisão inteligente por tópicos/seções/páginas no Node.js.
  - Geração automática de **1 PATH de ensino** (unidades → lições → mini-ensinamento + questões de múltipla escolha e V/F com justificativa baseada no PDF).
  - Tela de **Trilha (PATH)** em estilo Duolingo com nós animados, progresso visual e cena **Three.js** interativa de fundo/destaque.
  - **Temporizador regressivo por questão** (com barra/anel animado e aviso nos segundos finais).
  - **Meta diária de tempo de estudo** + **cronômetro de sessão** rodando enquanto estuda.
  - **Streak diário**, **XP** e **primeiras Badges** desbloqueáveis, salvos localmente (não perde ao fechar a página).
- **Critério de aceite:** Você envia o seu PDF, navega pela trilha gerada, conclui ao menos 1 lição com timer, ganha XP/badge e vê o tempo de estudo contabilizado.

### Etapa 2 — Motor de Estudo Avançado & PDFs Complexos
- **Ações:**
  - Suporte a múltiplos PDFs organizados por **Disciplina/Matéria**.
  - Tratamento de PDFs longos (chunking inteligente + cache para não gastar IA repetindo leitura) e suporte a **slides/PDFs escaneados** (OCR opcional).
  - Novos tipos de questão estilo Duolingo: completar lacuna, associar pares, ordenar passos, flashcard rápido e revisão de erros.
  - **Modo Revisão Espaçada** para reforçar questões que você errou ou estourou o tempo.
  - Referência de **página de origem** em cada ensinamento/questão ("Ver no PDF original").
- **Critério de aceite:** Subir 2+ PDFs diferentes, manter trilhas separadas e revisar erros anteriores.

### Etapa 3 — Imersão Visual 3D & Gamificação Completa
- **Ações:**
  - Cena 3D enriquecida em **Three.js**: badges/troféus 3D colecionáveis inspecionáveis, feedback de acerto/erro/subida de nível com partículas, mascote ou totem reativo ao streak.
  - **Missões diárias e semanais** (ex.: "Estude 20 min", "Acerte 5 seguidas sem estourar o timer", "Conclua 2 lições").
  - Sistema de **vidas/corações** (opcional/configurável para não travar estudo em véspera de prova) e **bônus de combo**.
  - Painel de **Estatísticas de Estudo**: gráfico de horas/minutos por dia, taxa de acerto por disciplina, tempo médio por questão e histórico de ofensiva.
  - Efeitos sonoros leves (com botão de mutar) e microanimações polidas em CSS3.
- **Critério de aceite:** Experiência visual rica, fluida (60 fps em PC comum) e controles de som/animação configuráveis.

### Etapa 4 — Qualidade, Persistência e Backup
- **Ações:**
  - Migração/consolidação no **SQLite local**.
  - Exportar/importar backup do progresso (`.json`/`.zip`).
  - Testes automatizados das regras críticas (cálculo de streak, timer, pontuação, parser de PDF e validação de esquema das questões geradas).
- **Critério de aceite:** Reabrir o app preserva todo o histórico e o backup restaura fielmente em outra pasta/máquina.

### Etapa 5 — Empacotamento Windows (`.exe`)
- **Ações:**
  - Empacotamento desktop (Tauri 2 ou Electron) com ícone próprio do *Daigaku no Benkyō*, janela nativa e armazenamento local em `%APPDATA%`.
  - Script de build e geração do instalador `.exe` (NSIS/MSI).
  - Testes em execução limpa fora do ambiente de desenvolvimento.
- **Critério de aceite:** Um único arquivo instalador/executável `.exe` rodando no seu Windows sem precisar abrir terminal.

---

## 4. O que Você Precisa Fornecer para Eu Executar

Para começar a Etapa 0 e entregar o Protótipo (Etapa 1), preciso de:

1. **O PDF de teste** (copiado para uma pasta do projeto ou o caminho completo dele no seu PC) — de preferência um material típico da sua faculdade (apostila, capítulo ou slides).
2. **Motor de geração das lições/questões (escolha 1):**
   - **API do Gemini** (chave `GEMINI_API_KEY` — excelente custo/benefício e camada gratuita para começar); **ou**
   - **OpenAI API** (`OPENAI_API_KEY`); **ou**
   - **IA 100% Local via Ollama** (vi que você possui `.ollama` no perfil — custo zero e offline, depende dos modelos instalados e da placa de vídeo/RAM).
   - *(Para o protótipo inicial, se ainda não quiser configurar chave, posso criar um extrator local heurístico + adaptador pronto para plugar a chave depois, mas a qualidade pedagógica fica muito superior com IA.)*
3. **Confirmação da stack de UI:**
   - **React + Three.js** (recomendado) **ou** **Vue 3 + Three.js (TresJS)**?
4. **Identidade visual / preferências:**
   - Tema preferido: **escuro cyberpunk/moderno**, **claro limpo estilo Duolingo**, ou **inspirado em estética japonesa (washi/indigo/torii)** com alternância claro/escuro?
   - Se quiser um **nome/conceito de mascote** (ex.: raposa/kitsune, coruja, daruma, espírito de estudo).
5. **Regras de estudo padrão (pode mudar depois dentro do app):**
   - Meta diária inicial de estudo (ex.: `30 min/dia`).
   - Tempo padrão por questão (ex.: `45 segundos` por questão).
   - Deseja sistema de vidas/corações ou prefere estudo livre sem limite de erros?
6. **Hardware aproximado (opcional):** Apenas para calibrar efeitos 3D/Ollama (se usa GPU dedicada ou notebook integrado).

---

## 5. Prazos Estimados

> *Estimativas considerando sessões contínuas de desenvolvimento assistido (tempo ativo de execução e validação).*

| Marco | Prazo Estimado | O que você recebe |
| :--- | :--- | :--- |
| **Protótipo MVP (Etapas 0 + 1)** | **1 sessão (~30 a 60 min ativos)** após receber os itens da Seção 4 | App rodando no navegador do PC para testar **o seu PDF real**, com trilha animada, cena 3D inicial, ensinamentos, questões com temporizador, meta/contador de tempo, XP, streak e primeiras badges |
| **Versão Beta (Etapas 2 + 3)** | **2 a 4 sessões (~1 a 2 dias úteis)** | Múltiplos PDFs/disciplinas, revisão espaçada, novos tipos de questão, badges/cenários 3D completos, missões e painel de estatísticas |
| **Versão Final `.exe` (Etapas 4 + 5)** | **1 a 2 sessões (~1 dia útil)** | SQLite consolidado, backup/restauração, testes automatizados e instalador **`.exe` para Windows** |

**Total estimado até o `.exe` completo:** cerca de **3 a 5 dias de trabalho iterativo** (com você testando já **na primeira hora**).

---

## 6. Fora de Escopo (por enquanto)

Para manter o foco e entregar rápido ("começando de baixo"):
- Aplicativo mobile (Android/iOS) — planejado apenas para uma versão futura.
- Sincronização em nuvem / login multiusuário / ranking online.
- Pagamentos ou monetização.

---

## 7. Próximo Passo para Assinar / Iniciar

Responda às **6 perguntas da Seção 4** (pode ser curto, ex.: *"1. caminho do PDF, 2. Gemini, 3. React, 4. tema escuro japonês..."*) e diga **"pode começar o protótipo"** que eu inicio imediatamente a Etapa 0 e a Etapa 1.
