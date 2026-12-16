import { membro, claude } from './_comum.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  if (!(await membro(req))) return res.status(401).json({ error: 'Acesso não autorizado.' });
  const { texto = '', tipo = 'comando' } = req.body || {};
  if (!texto.trim()) return res.status(400).json({ error: 'Texto vazio.' });
  try {
    const out = await claude([{ type: 'text', text: `Reescreva o texto abaixo como ${tipo === 'skill' ? 'instruções permanentes de uma skill de design' : 'um comando de criação de arte'} para um diretor de arte de uma indústria gráfica. Deixe claro: objetivo da peça, público, elementos obrigatórios (textos, logo, informações), estilo visual (cores, tipografia, composição, referências), o que evitar e o formato. Mantenha tudo o que o autor pediu, não invente dados (use [colchetes] para o que faltar), escreva em português, em tópicos curtos, sem introdução e sem comentários finais.\n\nTEXTO:\n${String(texto).slice(0, 8000)}` }], 2000);
    return res.status(200).json({ texto: out.trim() });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}
