# SoundMatch ♡

Aplicativo PWA mobile-first (Android + iPhone) para gerar playlists com músicas semelhantes a partir de um link do **Spotify** ou **YouTube / YouTube Music**, com prévia de 30s, curadoria rápida e exportação direta.

## Funcionalidades

- **Entrada simples por link**: aceita músicas do Spotify (`open.spotify.com/track/...`, `spotify.link/...`) e YouTube / YouTube Music (`music.youtube.com/watch?v=...`, `youtu.be/...`, `youtube.com/watch?v=...`).
- **Motor híbrido gratuito (Deezer Radio + Gemini)**: descobre músicas parecidas usando Deezer Radio / Artistas Relacionados (sem precisar de chave nem conta) combinado com curadoria da Gemini API.
- **Regra estrita Brasil vs. Internacional**:
  - Música brasileira gera uma playlist **100% brasileira**.
  - Música internacional gera uma playlist **100% internacional** coerente com o idioma/cena.
- **Seletor rápido de tamanho**: 10, **15 (padrão)** ou 20 faixas.
- **Prévia de 30s + Curadoria**: ouça trechos via Deezer / iTunes direto no app, remova ou clique em **Trocar faixa** instantaneamente.
- **Exportação completa**:
  - Salvar playlist direto na biblioteca do **Spotify** (OAuth 2.0 PKCE)
  - Salvar playlist direto no **YouTube / YouTube Music** (Google OAuth)
  - Abrir fila instantânea no **YouTube sem login** (`watch_videos`)
- **Link compartilhável sem banco de dados**: compartilhe no WhatsApp com `/share#p=...` (compactado na URL, com re-hidratação automática das prévias).

---

## Como configurar as chaves gratuitas (`.env.local`)

Copie o arquivo `.env.example` para `.env.local` e preencha:

```bash
cp .env.example .env.local
```

### 1. `SESSION_SECRET`
Gere uma chave aleatória de 32 bytes:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 2. `GROQ_API_KEY` *(Grátis, sem cartão — recomendada para refinar a vibe!)*
1. Acesse [console.groq.com/keys](https://console.groq.com/keys) (não pede cartão de crédito).
2. Crie uma API key (`gsk_...`) e cole em `GROQ_API_KEY` (modelo padrão: `llama-3.3-70b-versatile`).
- Se `GROQ_API_KEY` ficar vazia ou atingir o limite diário gratuito (`429`), o app faz **fallback automático** para o motor multi-sinal gratuito (**ListenBrainz + Deezer + MusicBrainz**).

### 3. Spotify (`SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_SECRET`)
> **Importante (Regras Personal Tier 2026):**
> - A conta dona do app no Spotify Developer precisa ter **Spotify Premium**.
> - O Spotify **não aceita `localhost`** — use `http://127.0.0.1:3000/api/auth/spotify/callback` localmente.

1. Acesse [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) e crie um app.
2. Em **Redirect URIs**, adicione:
   - Local: `http://127.0.0.1:3000/api/auth/spotify/callback`
   - Produção (depois do deploy): `https://seu-app.vercel.app/api/auth/spotify/callback`
3. Em **User Management**, adicione o nome e o e-mail da conta Spotify de vocês dois (até 5 usuários no Personal Tier).

### 4. Google / YouTube (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `YOUTUBE_API_KEY`)
1. No [Google Cloud Console](https://console.cloud.google.com/), crie um projeto e ative a **YouTube Data API v3**.
2. Em **APIs e Serviços → Credenciais**:
   - Crie uma **Chave de API** (`YOUTUBE_API_KEY`).
   - Configure a **Tela de permissão OAuth** como *External* (modo Testing) e adicione os **2 e-mails** em **Test Users**.
   - Crie um **ID do cliente OAuth** (Aplicativo da Web) com os Redirect URIs:
     - Local: `http://127.0.0.1:3000/api/auth/youtube/callback`
     - Produção: `https://seu-app.vercel.app/api/auth/youtube/callback`

---

## Rodar localmente

```bash
npm install
npm run dev
```

Abra **`http://127.0.0.1:3000`** (use `127.0.0.1` em vez de `localhost` para o login do Spotify funcionar).

### Testes e Build

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
```

---

## Deploy gratuito na Vercel + Instalação no Celular

1. Suba esta pasta para um repositório no GitHub e importe na [Vercel](https://vercel.com/).
2. Configure todas as variáveis do `.env.example` nas **Environment Variables** da Vercel (atualizando `APP_URL`, `SPOTIFY_REDIRECT_URI` e `GOOGLE_REDIRECT_URI` para a URL `https://...vercel.app`).
3. Adicione as URLs de produção nos painéis do Spotify e do Google Cloud.
4. **Instalar como app no celular**:
   - **iPhone (Safari)**: abra o link na Vercel → toque em **Compartilhar** → **Adicionar à Tela de Início**.
   - **Android (Chrome)**: abra o link na Vercel → toque em **Instalar aplicativo** no menu do Chrome (depois você poderá enviar músicas direto pelo botão *Compartilhar* do Spotify/YouTube!).
