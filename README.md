# Arcus Studio

Plataforma de conteúdo do marketing da Arcus Embalagens: calendário editorial, produção e aprovação de posts, pendências, newsletter "Por Dentro da Embalagem", acervo de imagens e o Studio (criação de artes conversando com o Claude: referências, faca, fechamento de arquivo e skill).

- Front-end: Vite + JavaScript (sem framework), em `index.html` e `src/main.js`
- Banco, login e arquivos: Supabase (projeto `arcus-studio`)
- Funções de servidor (Vercel): `api/studio.js` e `api/melhorar.js`, que chamam a API do Claude
- Hospedagem: Vercel

## Papéis
- **Coordenador:** aprova, pede ajuste, exclui posts e gerencia a equipe. O primeiro usuário a entrar vira coordenador.
- **Assistente:** gera ou sobe a arte, edita e envia para aprovação. Só entra quem for convidado na aba Equipe.
A regra de aprovação também é garantida no banco (só o coordenador consegue marcar um post como Aprovado).

## Colocar no ar
1. **Vercel:** Add New > Project > importar este repositório. Framework: Vite.
2. **Variáveis de ambiente (Vercel > Settings > Environment Variables):**
   - `VITE_SUPABASE_URL` = `https://pfychqfgjqjbegszspcs.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = chave publicável do Supabase (está em `.env.example`)
   - `ANTHROPIC_API_KEY` = chave da API da Anthropic (console.anthropic.com)
   - `ANTHROPIC_MODEL` = `claude-sonnet-5-5` (opcional)
3. **Supabase > Authentication > URL Configuration:** em *Site URL* e *Redirect URLs*, coloque o endereço da Vercel (e o domínio da Arcus, se usar).
4. Abra o site, entre com o seu e-mail (você vira coordenador) e clique em **Importar calendário 2027**.
5. Na aba **Equipe**, convide o assistente pelo e-mail.

## Desenvolvimento local
```
cp .env.example .env   # preencha as chaves
npm install
npm run dev            # o Studio precisa de `vercel dev` para as funções em /api
```

## Limites conhecidos
- O arquivo fechado do Studio é ponto de partida para a pré-impressão: RGB, textos não convertidos em curvas, PDF com a arte em 300 dpi.
- Os e-mails de login usam o envio padrão do Supabase, com limite de poucos e-mails por hora. Para a equipe maior, configure um SMTP próprio em Authentication > SMTP.
