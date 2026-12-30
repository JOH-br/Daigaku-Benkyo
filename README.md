# Daigaku no Benkyō (大学の勉強)

> Plataforma gamificada de estudos estilo **Duolingo** alimentada pelos **PDFs da sua faculdade**, com **Professor 3D expressivo (Three.js)**, trilhas progressivas geradas por IA (**Gemini**), temporizador dinâmico por dificuldade e controle de tempo diário.

---

## Principais Recursos

- **PDF → PATH de Ensino (estilo Duolingo):** envie qualquer PDF universitário (inclusive **PDFs em imagem/escaneados**, lidos via **Gemini Files API / Vision**) e receba automaticamente unidades, lições progressivas, mini-ensinamentos didáticos e questões com referência de página.
- **Professor 3D Expressivo (Three.js / React Three Fiber):** personagem acadêmico estilizado que acompanha o mouse, pisca, segura livro e reage com **expressões faciais distintas**:
  - `idle` — calmo e atento
  - `thinking` — analisando o PDF / questão difícil
  - `correct` — sorriso satisfeito
  - `correct_hard` — comemoração épica + partículas douradas ao acertar questão difícil (**1m30**)
  - `wrong` — incentivo cuidadoso
  - `wrong_silly` — **sobrancelha erguida, boca torta e óculos descendo no nariz** para erros bobos em questões básicas!
  - `timeout` — susto quando o cronômetro zera
  - `celebrating` — celebração ao concluir lição ou desbloquear badge
- **Temporizador por Dificuldade:**
  - **Básica:** `30s`
  - **Mediana:** `60s`
  - **Difícil:** `90s (1m30)`
- **Meta e Contador de Tempo de Estudo:** escolha sua meta diária (`10 min`, `20 min`, `30 min`, `1h`, `2h`, `3h`) e acompanhe o cronômetro em tempo real.
- **Modo Vidas ou Estudo Livre:** alterne em um clique entre **5 corações** ou **Estudo Livre (∞)** para testes e revisão sem bloqueios.
- **Gamificação Completa:** XP, níveis, sequência diária (streak), combo, missões diárias e **12 Badges 3D interativas** (gire as medalhas com o mouse!).
- **Estatísticas & Caderno de Revisão:** gráfico dos últimos 7 dias, precisão e tempo médio por dificuldade, contagem de erros bobos/timeouts e revisão dos últimos erros.
- **Temas Escuro / Claro** (estética Dark Academic moderna + modo claro editorial) e efeitos sonoros sintetizados via Web Audio API.

---

## Stack Tecnológica

| Camada | Tecnologia |
| :--- | :--- |
| Interface | **React 19 + TypeScript + Vite + HTML5/CSS3** |
| 3D & Animações | **Three.js (`@react-three/fiber` + `@react-three/drei`) + Framer Motion** |
| Backend | **Node.js + Express 5 + Multer + `pdfjs-dist`** |
| IA Generativa | **Google Gemini API** (`gemini-3-flash-preview` + fallback + **Files API Vision** para PDFs escaneados) |
| Dados (MVP) | JSON local atômico em `server/data/db.json` (preparado para SQLite) |
| Próxima Etapa | Empacotamento **`.exe` para Windows** (Tauri 2) |

---

## Como Executar Localmente

### Pré-requisitos
- **Node.js 20+**
- Chave da API do Gemini (`GEMINI_API_KEY`)

### 1. Instalar dependências
```bash
npm run install:all
```

### 2. Configurar a chave da IA
Copie `server/.env.example` para `server/.env` e adicione sua chave:
```env
PORT=3001
GEMINI_API_KEY=sua_chave_aqui
GEMINI_MODELS=gemini-3-flash-preview,gemini-3.1-flash-lite,gemini-3.1-flash-lite-preview,gemini-2.5-flash
```

> ⚠️ **Segurança:** o arquivo `server/.env` e os PDFs locais (`*.pdf`) estão protegidos no `.gitignore` e nunca vão para o repositório.

### 3. Iniciar em desenvolvimento
```bash
npm run dev
```
- Front-end: `http://localhost:5173`
- Back-end API: `http://localhost:3001`

Ou para rodar em modo build único:
```bash
npm run build
npm start
```
E acesse `http://localhost:3001`.

---

## Roadmap

Consulte [CONTRATO.md](./CONTRATO.md) para ver todas as etapas acordadas até o instalador `.exe` para Windows.
