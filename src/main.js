import { createClient } from '@supabase/supabase-js';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import DOMPurify from 'dompurify';

const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const BUCKET = 'arcus';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const DS = ['seg','ter','qua','qui','sex','sáb','dom'];
const ST = ['A produzir','Em produção','Em aprovação','Ajuste pedido','Aprovado','Agendado','Publicado'];
const SERIES = ['Calendário do varejo','Dica do Packo','Histórias que embalamos','Família Arcus','Vem pra Arcus','Acabamento em 30 segundos','Do pedido à entrega','Sextou com S de Sustentabilidade','Além da caixa','Tema do mês','Pilar do mês','Pergunta de cliente','Cadeia que entrega','Por Dentro da Embalagem'];
const CANAIS = ['Instagram','LinkedIn','LinkedIn + Blog'];
const HOL = {'2027-01-01':'Confraternização','2027-02-08':'Carnaval','2027-02-09':'Carnaval','2027-03-26':'Sexta-feira Santa','2027-04-21':'Tiradentes','2027-05-27':'Corpus Christi','2027-09-07':'Independência','2027-10-12':'N. Sra. Aparecida','2027-11-02':'Finados','2027-11-15':'República','2027-12-25':'Natal'};
const A_PATH = "M352.44 343.18 L272.03 343.18 C241.8 256.25 211.01 167.61 181.92 79.55 C181.92 77.28 179.64 75.57 176.22 75.57 C172.23 75.57 170.52 77.28 169.38 79.55 C159.11 109.09 149.42 138.07 140.29 166.48 L200.74 166.48 L200.74 238.63 L116.34 238.63 C104.36 273.86 92.95 309.09 81.55 343.18 L0.0 343.18 C5.7 321.59 15.97 289.77 29.08 246.59 C43.91 198.86 59.88 152.27 74.71 108.52 C90.68 61.37 100.37 35.23 104.36 28.98 C110.63 19.32 121.47 12.5 134.59 7.39 C146.56 2.85 160.82 0.0 176.22 0.0 C191.05 0.0 205.3 2.85 217.85 7.39 C230.97 12.5 240.66 19.32 246.94 28.98 C252.07 34.66 261.76 61.37 277.73 108.52 C289.14 142.05 303.97 187.5 322.21 246.02 C332.48 278.41 342.75 311.36 352.44 343.18 Z";
const PHOTO = /Família|Histórias|Vem pra|Acabamento|Do pedido/;

/* ---------- estado ---------- */
let me = null, perfil = null, owner = false, canWrite = false;
let posts = new Map(), versoes = new Map(), acervo = [], dv = [], perfis = new Map(), convites = [];
let month = 0, chan = 'Todos', view = 'calendario', cur = null, tab = 'arte', penF = 'Todos', tagF = 'Todas', edit = false, rendered = [];
let detalhe = { coms: [], hist: [] };

const today = () => new Date().toLocaleDateString('sv-SE');
const toast = m => { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 3000); };
const cls = c => c === 'Instagram' ? 'Instagram' : c === 'LinkedIn' ? 'LinkedIn' : 'Blog';
const fmt = s => { const d = new Date(s + 'T12:00'); return `${d.getDate()} ${MES[d.getMonth()].slice(0, 3)} · ${DS[(d.getDay() + 6) % 7]}`; };
const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const P = () => [...posts.values()].sort((a, b) => a.d.localeCompare(b.d) || a.n - b.n);
const role = () => owner ? 'Coordenador' : 'Assistente';
const nm = id => perfis.get(id)?.nome || 'Equipe';
const when = s => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
function confirmDlg(t) { return new Promise(r => { $('#mtxt').textContent = t; $('#myes').hidden = false; $('#modal').classList.add('on'); const done = v => { $('#modal').classList.remove('on'); $('#myes').onclick = $('#mno').onclick = null; r(v); }; $('#myes').onclick = () => done(true); $('#mno').onclick = () => done(false); }); }

/* linha do banco <-> objeto da tela */
const fromRow = r => ({ n: r.n, d: r.data, c: r.canal, f: r.formato, s: r.serie, li: r.linha, p: r.publico, t: r.titulo, a: r.arte, cr: r.criativo, l: r.legenda, cm: r.comentario, q: r.captar, pe: r.pendencia, pq: r.pend_quem, peSt: r.pend_status, rv: r.revisao_tecnica ? 'Sim' : 'Não', st: r.status, tm: r.tema, foto: r.foto, aprPor: r.aprovado_por });
const MAP = { d: 'data', c: 'canal', f: 'formato', s: 'serie', li: 'linha', p: 'publico', t: 'titulo', a: 'arte', cr: 'criativo', l: 'legenda', cm: 'comentario', q: 'captar', pe: 'pendencia', pq: 'pend_quem', peSt: 'pend_status', st: 'status', tm: 'tema', foto: 'foto' };
const toRow = patch => { const o = {}; for (const [k, v] of Object.entries(patch)) { if (k === 'rv') o.revisao_tecnica = v === 'Sim'; else if (MAP[k]) o[MAP[k]] = v; } return o; };

async function save(n, patch, msg, histTxt) {
  if (!canWrite) { toast('Você não tem permissão para editar.'); return false; }
  const { error } = await sb.from('posts').update(toRow(patch)).eq('n', n);
  if (error) { toast(error.message.includes('coordenador') ? error.message : 'Não foi possível salvar. Tente de novo.'); return false; }
  Object.assign(posts.get(n), patch);
  if (histTxt) await sb.from('post_historico').insert({ post_n: n, texto: histTxt });
  if (msg) toast(msg);
  counts(); render(); if (cur?.n === n) await openPost(n, true);
  return true;
}

/* ---------- arquivos (Storage privado com URLs assinadas) ---------- */
const urls = new Map();
async function signAll(paths) {
  const need = [...new Set(paths.filter(p => p && !urls.has(p)))];
  for (let i = 0; i < need.length; i += 100) {
    const { data } = await sb.storage.from(BUCKET).createSignedUrls(need.slice(i, i + 100), 60 * 60 * 12);
    for (const x of data || []) if (x.signedUrl) urls.set(x.path, x.signedUrl);
  }
}
const url = p => urls.get(p) || '';
async function upload(fileOrBlob, pasta, ext) {
  const name = `${pasta}/${crypto.randomUUID()}.${ext || (fileOrBlob.name?.split('.').pop() || 'png')}`;
  const { error } = await sb.storage.from(BUCKET).upload(name, fileOrBlob, { contentType: fileOrBlob.type || undefined });
  if (error) throw error;
  await signAll([name]);
  return name;
}
function baixar(blob, filename) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

function counts() {
  const ps = P();
  $('#cProd').textContent = ps.filter(p => p.st === 'Em produção' || p.st === 'Ajuste pedido').length || '';
  $('#cApr').textContent = ps.filter(p => p.st === 'Em aprovação').length || '';
  $('#cPen').textContent = ps.filter(p => p.pe && p.peSt !== 'Resolvida').length || '';
}
const dotc = s => s === 'Em aprovação' ? '#F47418' : (s === 'Aprovado' || s === 'Agendado' || s === 'Publicado') ? '#2f9e5b' : s === 'Ajuste pedido' ? '#c0392b' : '#a6a8a8';
const navM = () => `<button class="btn" id="prev" aria-label="Mês anterior">‹</button><strong style="font-size:20px;min-width:140px;text-align:center;text-transform:capitalize">${MES[month]} 2027</strong><button class="btn" id="next" aria-label="Próximo mês">›</button>`;
const nV = n => (versoes.get(n) || []).length;

function varejoMes() {
  const mm = String(month + 1).padStart(2, '0'), hit = s => new RegExp('\\d\\d/' + mm).test(String(s || ''));
  const l = dv.filter(r => [r[1], r[4], r[5], r[6]].some(hit));
  if (!l.length) return '';
  return `<div class="vm"><strong>Datas do varejo em ${MES[month]}</strong>${l.map(r => `<div><b>${esc(r[0])}</b> <span>${esc(r[1])}</span><span>${hit(r[4]) ? 'abrir campanha ' + esc(r[4]) : ''}${hit(r[4]) && hit(r[6]) ? ' · ' : ''}${hit(r[6]) ? 'prazo de pedido ' + esc(r[6]) : ''}${!hit(r[4]) && !hit(r[6]) && !hit(r[1]) ? 'ideias ' + esc(r[5]) : ''}</span></div>`).join('')}</div>`;
}
function vCal() {
  const y = 2027, first = new Date(y, month, 1), start = (first.getDay() + 6) % 7, days = new Date(y, month + 1, 0).getDate();
  const all = P().filter(p => +p.d.slice(5, 7) === month + 1), ps = all.filter(p => chan === 'Todos' || p.c === chan);
  const ev = dv.filter(r => { const m = String(r[1]).match(/^(\d\d)\/(\d\d)/); return m && +m[2] === month + 1; });
  let h = `<div class="kpis"><div><strong>${all.length}</strong><span>publicações em ${MES[month]}</span></div>
  <div><strong>${all.filter(p => ['Aprovado', 'Agendado', 'Publicado'].includes(p.st)).length}</strong><span>aprovadas ou agendadas</span></div>
  <div class="hot"><strong>${all.filter(p => p.st === 'Em aprovação').length}</strong><span>esperando aprovação</span></div>
  <div><strong>${all.filter(p => p.pe && p.peSt !== 'Resolvida').length}</strong><span>pendências abertas</span></div></div>
  ${varejoMes()}
  <div class="bar">${navM()}${['Todos', ...CANAIS].map(c => `<button class="chip ${c === chan ? 'on' : ''}" data-ch="${c}">${c === 'LinkedIn + Blog' ? 'Newsletter' : c}</button>`).join('')}
  ${canWrite ? `<button class="btn pri" data-new="${y}-${String(month + 1).padStart(2, '0')}-01" style="margin-left:auto">Novo post</button>` : ''}</div>
  <div class="cal">${DS.map(d => `<div class="h">${d}</div>`).join('')}`;
  for (let i = 0; i < start; i++) h += `<div class="d out"></div>`;
  for (let d = 1; d <= days; d++) {
    const iso = `${y}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const day = ps.filter(p => p.d === iso);
    const e = ev.filter(r => String(r[1]).startsWith(`${String(d).padStart(2, '0')}/`)).map(r => r[0]);
    const hol = HOL[iso];
    h += `<div class="d ${hol ? 'hol' : ''} ${day.length || hol || e.length ? '' : 'empty'}" data-day="${iso}"><div class="n"><span>${d}</span><em>${esc(hol || e.join(' · '))}</em>${canWrite ? `<button class="add" data-new="${iso}" aria-label="Novo post em ${d}">+</button>` : ''}</div>
    ${day.map(p => `<button class="post ${cls(p.c)}" data-n="${p.n}" draggable="${canWrite}">${esc(p.t.replace(/^Por Dentro da Embalagem #\d+: /, 'Newsletter: '))}<i><span class="dot" style="background:${dotc(p.st)}"></span>${esc(p.st)}</i></button>`).join('')}</div>`;
  }
  return h + `</div><div class="legend"><span><span class="dot" style="background:var(--or)"></span>Instagram</span><span><span class="dot" style="background:var(--li)"></span>LinkedIn</span><span><span class="dot" style="background:var(--nl)"></span>Newsletter</span><span>${canWrite ? 'Arraste um post para outro dia para mudar a data.' : ''}</span></div>`;
}
const card = p => `<button class="card ${cls(p.c)}" data-n="${p.n}"><small>${fmt(p.d)} · ${esc(p.c === 'LinkedIn + Blog' ? 'Newsletter' : p.c)}</small><strong>${esc(p.t)}</strong><span>${p.pe && p.peSt !== 'Resolvida' ? '<span class="tag warn">pendência</span> ' : ''}${nV(p.n) ? `<span class="tag">v${nV(p.n)}</span> ` : ''}<span class="tag">${esc(p.s)}</span></span></button>`;
function vProd() {
  const ps = P().filter(p => +p.d.slice(5, 7) === month + 1);
  return `<div class="bar">${navM()}</div><div class="board">${ST.map(s => { const l = ps.filter(p => p.st === s); return `<div class="col"><h3>${s}<span>${l.length}</span></h3>${l.map(card).join('') || '<p class="empty" style="padding:8px">Nada aqui</p>'}</div>`; }).join('')}</div>`;
}
function vApr() {
  const q = P().filter(p => p.st === 'Em aprovação');
  return `<p style="margin:0 0 12px;color:var(--mu)">${owner ? 'Posts esperando a sua aprovação final.' : 'Posts enviados ao coordenador.'}</p>
  <div class="list">${q.map(p => `<button class="row" data-n="${p.n}"><span class="s">${fmt(p.d)}</span><span><span class="t">${esc(p.t)}</span><br><span class="s">${esc(p.c)} · ${esc(p.s)} · ${nV(p.n) ? 'v' + nV(p.n) : 'sem arte'}</span></span>${p.rv === 'Sim' ? '<span class="tag warn">conferir parte técnica</span>' : '<span></span>'}</button>`).join('') || '<div class="empty">Nada esperando aprovação.</div>'}</div>`;
}
function vPen() {
  const l0 = P().filter(p => p.pe), quem = ['Todos', ...new Set(l0.map(x => x.pq || 'Marketing'))];
  const l = l0.filter(x => penF === 'Todos' || (x.pq || 'Marketing') === penF).sort((a, b) => (a.peSt === 'Resolvida') - (b.peSt === 'Resolvida') || a.d.localeCompare(b.d));
  const late = x => x.peSt !== 'Resolvida' && addDays(x.d, -21) < today();
  return `<div class="bar">${quem.map(q => `<button class="chip ${q === penF ? 'on' : ''}" data-pf="${esc(q)}">${esc(q)}</button>`).join('')}</div>
  <div class="list">${l.map(x => `<div class="row"><span class="s">até ${fmt(addDays(x.d, -21))}${late(x) ? '<br><span class="tag warn">atrasada</span>' : ''}</span><span><span class="t">${esc(x.pe)}</span><br><button class="s" style="min-height:0;padding:0;text-decoration:underline" data-n="${x.n}">${esc(x.t)} · ${fmt(x.d)}</button></span><span><span class="tag">${esc(x.pq || 'Marketing')}</span> ${canWrite ? `<button class="btn ${x.peSt === 'Resolvida' ? '' : 'dk'}" data-res="${x.n}">${x.peSt === 'Resolvida' ? 'Reabrir' : 'Resolver'}</button>` : ''}</span></div>`).join('') || '<div class="empty">Sem pendências.</div>'}</div>`;
}
function vNl() {
  const l = P().filter(p => p.s === 'Por Dentro da Embalagem');
  return `<p style="margin:0 0 12px;color:var(--mu)">Por Dentro da Embalagem · toda sexta-feira no LinkedIn e no blog · ${l.length} edições.</p>
  <div class="list">${l.map(p => `<button class="row" data-n="${p.n}"><span class="s">${fmt(p.d)}</span><span><span class="t">${esc(p.t.replace(/^Por Dentro da Embalagem /, ''))}</span><br><span class="s">${esc(p.q || '')}</span></span><span><span class="tag ${p.rv === 'Sim' ? 'warn' : ''}">${p.rv === 'Sim' ? 'revisão técnica' : ''}</span> <span class="tag">${esc(p.st)}</span></span></button>`).join('')}</div>`;
}
function vAce() {
  const tags = ['Todas', ...new Set(acervo.flatMap(a => a.tags || []))];
  const l = acervo.filter(a => tagF === 'Todas' || (a.tags || []).includes(tagF));
  const need = P().filter(p => +p.d.slice(5, 7) === month + 1 && p.q && !/^Nenhum|^Fontes/.test(p.q) && !p.foto);
  return `${canWrite ? `<form class="up" id="upForm"><label>Imagens<input type="file" id="upFile" accept="image/png,image/jpeg,image/webp" multiple></label><label>Etiquetas (separe por vírgula)<input id="upTags" placeholder="sacola, mockup, impressão"></label><button class="btn pri" type="submit">Enviar ao acervo</button></form>` : ''}
  <div class="bar">${tags.map(t => `<button class="chip ${t === tagF ? 'on' : ''}" data-tg="${esc(t)}">${esc(t)}</button>`).join('')}</div>
  <div class="assets">${l.map(a => `<div class="asset"><div class="im"><img src="${esc(url(a.arquivo))}" alt="${esc(a.nome)}" loading="lazy"></div><p>${esc(a.nome)}<small>${esc((a.tags || []).join(', '))}</small></p></div>`).join('') || '<p class="empty">O acervo está vazio. Envie fotos e mockups para usar nas artes.</p>'}</div>
  <h3 style="margin:28px 0 10px">Falta captar em ${MES[month]} <span class="status">${need.length} posts</span></h3><div class="bar">${navM()}</div>
  <div class="assets">${need.map(p => `<button class="asset" data-n="${p.n}"><div class="im miss">${esc(p.q.slice(0, 150))}</div><p>${esc(p.t)}<small>${fmt(p.d)}</small></p></button>`).join('')}</div>`;
}
function vEquipe() {
  if (!owner) return '<div class="empty">Só o coordenador gerencia a equipe.</div>';
  return `<p class="status" style="margin:0 0 12px">Quem entra no Arcus Studio. Convide pelo e-mail; a pessoa entra com o link enviado para esse e-mail.</p>
  <form class="up" id="invForm" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto"><label>E-mail<input type="email" id="invEmail" required></label><label>Papel<select id="invPapel"><option value="assistente">Assistente</option><option value="coordenador">Coordenador</option></select></label><button class="btn pri" type="submit">Convidar</button></form>
  <h3>Pessoas</h3><div class="list">${[...perfis.values()].map(x => `<div class="row"><span class="s">${esc(x.papel)}</span><span><span class="t">${esc(x.nome || x.email)}</span><br><span class="s">${esc(x.email)}</span></span><span>${x.id === me ? '<span class="tag">você</span>' : `<select data-papel="${x.id}" style="width:auto"><option value="assistente" ${x.papel === 'assistente' ? 'selected' : ''}>Assistente</option><option value="coordenador" ${x.papel === 'coordenador' ? 'selected' : ''}>Coordenador</option></select> <button class="btn ${x.ativo ? 'del' : 'dk'}" data-ativo="${x.id}">${x.ativo ? 'Desativar' : 'Ativar'}</button>`}</span></div>`).join('')}</div>
  <h3 style="margin-top:20px">Convites pendentes</h3><div class="list">${convites.filter(c => ![...perfis.values()].some(p => p.email.toLowerCase() === c.email.toLowerCase())).map(c => `<div class="row"><span class="s">${esc(c.papel)}</span><span class="t">${esc(c.email)}</span><button class="btn del" data-uninv="${esc(c.email)}">Cancelar</button></div>`).join('') || '<div class="empty">Nenhum convite pendente.</div>'}</div>`;
}

/* ---------- arte: modelos por série em canvas 1080×1350 ---------- */
const IMG = {}; const img = src => IMG[src] || (IMG[src] = new Promise((r, j) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = j; i.src = src; }));
function parseCards(p) {
  const a = (p.a || '').replace(/^Estrutura: .*/, '');
  if (/Card \d+:/.test(a)) return a.split(/\s*\|?\s*Card \d+:\s*/).filter(Boolean).map(x => { const parts = x.split(' | ').map(s => s.trim()).filter(Boolean); return { title: parts[0], sub: parts.slice(1) }; });
  if (/Texto na tela:/.test(a)) { const it = [...a.matchAll(/'([^']+)'/g)].map(m => m[1]); return [{ title: it[0] || p.t, sub: it.slice(1, 3), reel: true }]; }
  const f = {}; a.split(' | ').forEach(s => { const m = s.match(/^(Rótulo|Título|Destaque[^:]*|Apoio|Rodapé|E-mail):\s*(.*)$/); if (m) f[m[1].split(' ')[0]] = m[2]; });
  if (f['Título']) return [{ label: f['Rótulo'], title: f['Título'], hl: f['Destaque'], sub: [f['Apoio'], f['E-mail']].filter(Boolean) }];
  return [{ title: p.t.replace(/^[^:]+: /, ''), sub: [] }];
}
function wrap(ctx, text, maxW) { const w = String(text).split(/\s+/), lines = []; let l = ''; for (const x of w) { const t = l ? l + ' ' + x : x; if (ctx.measureText(t).width > maxW && l) { lines.push(l); l = x; } else l = t; } if (l) lines.push(l); return lines; }
async function drawCard(p, c, i, total) {
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  await Promise.all(['200 60px Outfit', '900 60px Outfit', '600 26px Outfit', '300 40px Outfit'].map(f => document.fonts.load(f)));
  const first = i === 0, last = i === total - 1 && total > 1, photo = PHOTO.test(p.s) && first, packo = p.s === 'Dica do Packo' && (first || last);
  let ink = '#040606'; x.fillStyle = '#F2F2F0'; x.fillRect(0, 0, W, H);
  if (photo) {
    if (p.foto && url(p.foto)) { try { const im = await img(url(p.foto)); const s = Math.max(W / im.width, H / im.height); x.drawImage(im, (W - im.width * s) / 2, (H - im.height * s) / 2, im.width * s, im.height * s); } catch (e) {} }
    else { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#6d6f6f'); g.addColorStop(1, '#2c2e2e'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '400 30px Outfit, sans-serif'; x.fillText('Escolha a foto no acervo', 96, H / 2); }
    ink = '#FFFFFF';
  }
  let maxW = 888;
  if (packo) { const pz = ['/packo-oi.png', '/packo-surpreso.png', '/packo-comemora.png', '/packo-acena.png'][(p.n + i) % 4]; try { const im = await img(pz); const h = 640, w = im.width * h / im.height; x.drawImage(im, W - w + 60, H - h + 20, w, h); } catch (e) {} maxW = 640; }
  else if ((first || last) && !photo) { x.save(); x.translate(700, 980); x.rotate(-8 * Math.PI / 180); x.scale(1.4, 1.4); x.fillStyle = last ? '#DC5F0C' : '#F47418'; x.fill(new Path2D(A_PATH)); x.restore(); maxW = 760; }
  if (first || last) { try { const lg = await img(ink === '#FFFFFF' ? '/logo-branco.svg' : '/logo.svg'); x.drawImage(lg, 96, 96, 230, 230 * 524 / 1591); } catch (e) {} }
  x.fillStyle = ink; let y = photo ? H - 560 : (first ? 470 : 440);
  const label = (c.label || (first && (c.title || '').toLowerCase() !== p.s.toLowerCase() ? p.s : '')).toUpperCase();
  if (label) { x.fillStyle = '#F47418'; x.fillRect(96, y - 18, 44, 6); x.fillStyle = ink; x.font = '600 26px Outfit, sans-serif'; x.letterSpacing = '5px'; x.fillText(label, 156, y - 8); x.letterSpacing = '0px'; y += 60; }
  let title = c.title || '', num = ''; const m = title.match(/^(\d\d)\s*·\s*(.*)$/); if (m) { num = m[1]; title = m[2]; }
  if (num) { x.fillStyle = '#F47418'; x.font = '600 64px Outfit, sans-serif'; x.fillText(num, 96, y + 40); x.fillStyle = ink; x.fillRect(96, y + 66, maxW, 2); y += 150; }
  let head = title, body = ''; const k = title.indexOf(': '); if (!first && k > 0 && k < 60) { head = title.slice(0, k); body = title.slice(k + 2); }
  const size = first ? (head.length > 60 ? 84 : 100) : (body ? 76 : (head.length > 70 ? 60 : 72));
  const words = head.split(' '), half = Math.ceil(words.length / 2);
  const segs = body || !first ? [[head, 900]] : [[words.slice(0, half).join(' '), 200], [words.slice(half).join(' '), 900]];
  for (const [t, wt] of segs) { x.font = `${wt} ${size}px Outfit, sans-serif`; for (const ln of wrap(x, t, maxW)) { y += size * 1.02; x.fillText(ln, 96, y); } }
  if (body) { y += 24; x.font = '300 44px Outfit, sans-serif'; for (const ln of wrap(x, body, maxW)) { y += 44 * 1.35; x.fillText(ln, 96, y); } }
  if (c.hl) { y += 36; x.font = '900 60px Outfit, sans-serif'; for (const ln of wrap(x, c.hl, maxW - 40)) { const w = x.measureText(ln).width; x.fillStyle = '#F47418'; x.fillRect(96, y, w + 36, 84); x.fillStyle = '#fff'; x.fillText(ln, 114, y + 62); y += 92; } x.fillStyle = ink; }
  for (const s of c.sub || []) { y += 28; x.font = '300 40px Outfit, sans-serif'; for (const ln of wrap(x, s, maxW)) { y += 40 * 1.35; x.fillText(ln, 96, y); } }
  if (c.reel) { x.font = '600 24px Outfit, sans-serif'; x.fillStyle = '#F47418'; x.fillText('CAPA DO REELS', 96, H - 96); }
  return cv;
}
async function renderArt(p) { const cards = parseCards(p); rendered = []; for (let i = 0; i < cards.length; i++) rendered.push(await drawCard(p, cards[i], i, cards.length)); return rendered; }
const blobOf = cv => new Promise(r => cv.toBlob(r, 'image/png'));
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/* ---------- ficha do post ---------- */
async function openPost(n, keepTab) {
  cur = posts.get(+n); if (!cur) return;
  if (!keepTab) { tab = 'arte'; edit = false; }
  const [c, h] = await Promise.all([
    sb.from('post_comentarios').select('*').eq('post_n', cur.n).order('criado_em'),
    sb.from('post_historico').select('*').eq('post_n', cur.n).order('criado_em', { ascending: false }).limit(50)]);
  detalhe = { coms: c.data || [], hist: h.data || [] };
  await signAll([...(versoes.get(cur.n) || []).flatMap(v => v.arquivos), cur.foto]);
  await drawer();
  $('#drawer').classList.add('on'); $('#scrim').classList.add('on');
}
function closeD() { $('#drawer').classList.remove('on'); $('#scrim').classList.remove('on'); cur = null; }
async function drawer() {
  const p = cur; if (!p) return;
  const vs = versoes.get(p.n) || [], v = vs.at(-1), coms = detalhe.coms;
  const acts = [];
  if (canWrite && ['A produzir', 'Em produção', 'Ajuste pedido'].includes(p.st)) acts.push(`<button class="btn pri" id="toStudio">Criar no Studio</button><button class="btn" id="gen">Usar modelo da série</button><button class="btn" id="upArt">Subir arte pronta</button>`);
  if (canWrite && ['Em produção', 'Ajuste pedido'].includes(p.st)) acts.push(`<button class="btn dk" id="send" ${vs.length ? '' : 'disabled title="Gere ou suba a arte primeiro"'}>Enviar para aprovação</button>`);
  if (owner && p.st === 'Em aprovação') acts.push(`<button class="btn pri" id="ok">Aprovar</button><button class="btn" id="adj">Pedir ajuste</button>`);
  if (canWrite && p.st === 'Aprovado') acts.push(`<button class="btn dk" id="sch">Marcar como agendado</button>`);
  if (canWrite && p.st === 'Agendado') acts.push(`<button class="btn dk" id="pub">Marcar como publicado</button>`);
  acts.push(`<button class="btn" id="zip">Baixar artes e legenda</button><button class="btn" id="copy">Copiar legenda</button>`);
  const tabs = [['arte', 'Texto da arte'], ['legenda', 'Legenda'], ['criativo', 'Criativo'], ['pendencia', 'Pendência'], ['coment', 'Comentários ' + (coms.length || '')], ['versoes', 'Versões ' + (vs.length || '')], ['hist', 'Histórico']];
  let pane = '';
  if (edit) pane = formHTML(p);
  else if (tab === 'coment') pane = `<div class="cmts">${coms.map(c => `<div class="cmt"><small>${esc(nm(c.autor))} · ${when(c.criado_em)}</small>${esc(c.texto)}</div>`).join('') || '<p class="status">Nenhum comentário ainda.</p>'}${canWrite ? `<label for="ctxt" class="status">Comentar como ${role()}</label><textarea id="ctxt" placeholder="Ex.: trocar a foto da capa"></textarea><button class="btn dk" id="cadd" style="align-self:flex-start">Comentar</button>` : ''}</div>`;
  else if (tab === 'versoes') pane = `<div class="vers">${vs.slice().reverse().map((vv, i, a) => `<div class="ver"><img src="${esc(url(vv.arquivos[0]))}" alt=""><span><b>v${a.length - i}</b> · ${vv.arquivos.length} ${vv.arquivos.length > 1 ? 'imagens' : 'imagem'} · ${esc(vv.origem)}<br><span class="status">${esc(nm(vv.autor))} · ${when(vv.criado_em)}</span></span></div>`).join('') || '<p class="status">Nenhuma versão salva. Gere a arte ou suba a arte pronta.</p>'}</div>`;
  else if (tab === 'hist') pane = `<div class="cmts">${detalhe.hist.map(h => `<div class="cmt"><small>${esc(nm(h.autor))} · ${when(h.criado_em)}</small>${esc(h.texto)}</div>`).join('') || '<p class="status">Sem registros ainda.</p>'}</div>`;
  else { const t = { arte: p.a, legenda: p.l, criativo: (p.cr || '') + '\n\nO que captar: ' + (p.q || '—'), pendencia: p.pe ? `${p.pe}\n\nQuem resolve: ${p.pq || 'Marketing'} · resolver até ${fmt(addDays(p.d, -21))} · ${p.peSt}` : 'Sem pendências.' }[tab]; pane = `<div class="pane">${esc(t).replace(/ \| /g, '\n')}</div>`; }
  $('#drawer').innerHTML = `<div class="dh"><div><h2>${esc(p.t)}</h2><p>${fmt(p.d)} · ${esc(p.c)} · ${esc(p.f)}</p></div><span style="display:flex;gap:6px">${canWrite && !edit ? `<button class="btn" id="ed">Editar</button>` : ''}<button class="btn" id="close" aria-label="Fechar">✕</button></span></div>
  <div class="db"><div>
    <div class="strip" id="strip">${v ? v.arquivos.map(id => `<img src="${esc(url(id))}" alt="Arte do post">`).join('') : '<p class="status" style="padding:10px">Gerando prévia…</p>'}</div>
    <p class="status" style="margin:6px 0 0">${v ? `Versão ${vs.length}, ${esc(v.origem)} por ${esc(nm(v.autor))}` : 'Prévia pelo modelo da série (ainda não salva)'}</p>
    <div class="meta"><span class="tag">${esc(p.s)}</span><span class="tag">${esc(p.p)}</span>${p.rv === 'Sim' ? '<span class="tag warn">revisão técnica</span>' : ''}${p.pe && p.peSt !== 'Resolvida' ? '<span class="tag warn">pendência aberta</span>' : ''}</div>
    <p style="margin:0;font-size:14px;color:var(--mu)">Status: <b style="color:var(--ink)">${esc(p.st)}</b>${p.aprPor ? ` · aprovado por ${esc(nm(p.aprPor))}` : ''}</p>
    ${PHOTO.test(p.s) && canWrite ? `<button class="btn" id="foto" style="margin-top:10px">${p.foto ? 'Trocar foto de fundo' : 'Escolher foto do acervo'}</button>` : ''}
    ${owner && p.st === 'Em aprovação' && p.rv === 'Sim' ? `<label class="check"><input type="checkbox" id="tec"> Conferi a parte técnica</label>` : ''}
    <div class="acts">${acts.join('')}</div></div>
  <div>${edit ? '' : `<div class="tabs">${tabs.map(([k, v]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${v}</button>`).join('')}</div>`}${pane}</div></div>`;
  if (!v) { const cvs = await renderArt(p); const s = $('#strip'); if (s && cur === p) { s.innerHTML = ''; s.classList.toggle('multi', cvs.length > 1); cvs.forEach(c => s.appendChild(c)); } }
  else $('#strip').classList.toggle('multi', v.arquivos.length > 1);
}
function formHTML(p) {
  const o = (arr, v) => arr.map(a => `<option ${a === v ? 'selected' : ''}>${esc(a)}</option>`).join('');
  return `<form class="form" id="pform">
  <label>Data<input type="date" id="f_d" value="${esc(p.d)}" required></label>
  <label>Canal<select id="f_c">${o(CANAIS, p.c)}</select></label>
  <label>Série<select id="f_s">${o([...new Set([...SERIES, p.s])], p.s)}</select></label>
  <label>Formato<input id="f_f" value="${esc(p.f)}"></label>
  <label class="w">Título<input id="f_t" value="${esc(p.t)}" required></label>
  <label class="w">Público<input id="f_p" value="${esc(p.p)}"></label>
  <label class="w">Texto da arte (separe os cards com "Card 1: … | Card 2: …")<textarea id="f_a" rows="5">${esc(p.a)}</textarea></label>
  <label class="w">Descrição do criativo<textarea id="f_cr">${esc(p.cr)}</textarea></label>
  <label class="w">Legenda<textarea id="f_l" rows="8">${esc(p.l)}</textarea></label>
  <label class="w">O que captar<input id="f_q" value="${esc(p.q)}"></label>
  <label class="w">Pendência<input id="f_pe" value="${esc(p.pe)}"></label>
  <label>Quem resolve<input id="f_pq" value="${esc(p.pq)}"></label>
  <label>Revisão técnica<select id="f_rv">${o(['Não', 'Sim'], p.rv)}</select></label>
  <div class="acts w"><button class="btn pri" type="submit">Salvar</button><button class="btn" type="button" id="cancel">Cancelar</button><button class="btn" type="button" id="dup">Duplicar</button>${owner ? '<button class="btn del" type="button" id="del">Excluir</button>' : ''}</div></form>`;
}
async function saveVersion(blobs, origem) {
  const p = cur; toast('Salvando a arte…');
  try {
    const arquivos = []; for (const b of blobs) arquivos.push(await upload(b, `posts/${p.n}`, (b.type || 'image/png').split('/')[1].replace('jpeg', 'jpg')));
    const { data, error } = await sb.from('post_versoes').insert({ post_n: p.n, arquivos, origem }).select().single(); if (error) throw error;
    versoes.set(p.n, [...(versoes.get(p.n) || []), data]);
    const st = p.st === 'A produzir' || p.st === 'Ajuste pedido' ? 'Em produção' : p.st;
    await save(p.n, { st }, `Versão ${nV(p.n)} salva`, `Versão ${nV(p.n)} ${origem}`);
  } catch (e) { toast(e?.message || 'Não foi possível salvar a arte.'); }
}
async function newPost(d, base) {
  const n = Math.max(0, ...P().map(p => p.n)) + 1;
  const p = base ? { ...base, n, t: base.t + ' (cópia)', st: 'A produzir', aprPor: null } : { n, d, c: 'Instagram', f: 'Carrossel 4:5', s: 'Calendário do varejo', li: '', p: '', t: 'Novo post', a: 'Card 1: Título da capa | Card 2: Conteúdo', cr: '', l: '', cm: '', q: '', pe: '', pq: '', peSt: '', rv: 'Não', st: 'A produzir', tm: '', foto: '' };
  const { error } = await sb.from('posts').insert({ n, ...toRow(p) });
  if (error) { toast('Não foi possível criar o post.'); return; }
  posts.set(n, p); await sb.from('post_historico').insert({ post_n: n, texto: base ? `Duplicado do post ${base.n}` : 'Post criado' });
  await openPost(n); edit = !base; await drawer(); render();
}

/* ---------- render e rotas ---------- */
const VIEWS = ['calendario', 'producao', 'aprovacao', 'pendencias', 'newsletter', 'acervo', 'studio', 'equipe'];
function render() {
  document.querySelectorAll('.view').forEach(v => v.hidden = true);
  const el = $('#v-' + view); el.hidden = false;
  const T = { calendario: '<b>Calendário</b> editorial', producao: '<b>Produção</b> do mês', aprovacao: '<b>Aprovação</b>', pendencias: '<b>Pendências</b>', newsletter: '<b>Newsletter</b> semanal', acervo: '<b>Acervo</b> de imagens', studio: '<b>Studio</b> · criação de artes', equipe: '<b>Equipe</b>' };
  $('#ttl').innerHTML = T[view];
  if (!posts.size && !['studio', 'equipe'].includes(view)) {
    el.innerHTML = `<div class="empty">${perfil ? (owner ? 'O calendário ainda está vazio.<br><br><button class="btn pri" id="importar">Importar calendário 2027 (290 posts)</button>' : 'O calendário ainda está vazio. Peça ao coordenador para importar.') : 'Carregando…'}</div>`; return;
  }
  el.innerHTML = { calendario: vCal, producao: vProd, aprovacao: vApr, pendencias: vPen, newsletter: vNl, acervo: vAce, studio: vPic, equipe: vEquipe }[view]();
  if (view === 'studio') picShow();
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === view));
}
function route() { const h = location.hash.slice(1); view = VIEWS.includes(h) ? h : 'calendario'; render(); }

document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const p = cur;
  if (b.id === 'importar') { b.disabled = true; b.textContent = 'Importando…'; const rows = await (await fetch('/calendario-2027.json')).json(); const { error } = await sb.from('posts').insert(rows.map(r => ({ ...r, status: 'A produzir' }))); if (error) { toast('Falha ao importar: ' + error.message); b.disabled = false; } else { toast('Calendário importado'); await loadPosts(); } return; }
  if (b.id === 'prev') { month = Math.max(0, month - 1); render(); return; }
  if (b.id === 'next') { month = Math.min(11, month + 1); render(); return; }
  if (b.dataset.ch) { chan = b.dataset.ch; render(); return; }
  if (b.dataset.pf) { penF = b.dataset.pf; render(); return; }
  if (b.dataset.tg) { tagF = b.dataset.tg; render(); return; }
  if (b.dataset.new) { newPost(b.dataset.new); return; }
  if (b.dataset.res) { const x = posts.get(+b.dataset.res); const st = x.peSt === 'Resolvida' ? 'Aberta' : 'Resolvida'; save(x.n, { peSt: st }, 'Pendência ' + st.toLowerCase(), 'Pendência ' + st.toLowerCase()); return; }
  if (b.dataset.tab) { tab = b.dataset.tab; drawer(); return; }
  if (b.dataset.foto) { $('#modal').classList.remove('on'); $('#myes').hidden = false; await save(p.n, { foto: b.dataset.foto }, 'Foto escolhida', 'Foto de fundo escolhida'); return; }
  if (b.dataset.ativo) { const x = perfis.get(b.dataset.ativo); const { error } = await sb.from('perfis').update({ ativo: !x.ativo }).eq('id', x.id); if (error) toast('Não foi possível alterar.'); else { x.ativo = !x.ativo; render(); } return; }
  if (b.dataset.uninv) { await sb.from('convites').delete().eq('email', b.dataset.uninv); convites = convites.filter(c => c.email !== b.dataset.uninv); render(); return; }
  if (b.id === 'close') { closeD(); return; }
  if (b.id === 'ed') { edit = true; drawer(); return; }
  if (b.id === 'cancel') { edit = false; drawer(); return; }
  if (b.id === 'dup') { newPost(p.d, p); return; }
  if (b.id === 'del') { if (await confirmDlg(`Excluir "${p.t}"? Isso não pode ser desfeito.`)) { const { error } = await sb.from('posts').delete().eq('n', p.n); if (error) toast('Não foi possível excluir.'); else { posts.delete(p.n); closeD(); counts(); render(); toast('Post excluído'); } } return; }
  if (b.id === 'toStudio') { studioDoPost(p.n); return; }
  if (b.id === 'gen') { b.disabled = true; const cvs = rendered.length ? rendered : await renderArt(p); await saveVersion(await Promise.all(cvs.map(blobOf)), 'gerada'); return; }
  if (b.id === 'upArt') { $('#fileArt').click(); return; }
  if (b.id === 'send') { save(p.n, { st: 'Em aprovação' }, 'Enviado para aprovação', 'Enviado para aprovação'); return; }
  if (b.id === 'ok') { if (p.rv === 'Sim' && !$('#tec')?.checked) { toast('Marque "Conferi a parte técnica" antes de aprovar.'); return; } save(p.n, { st: 'Aprovado', aprPor: me }, 'Aprovado', 'Aprovado' + (p.rv === 'Sim' ? ' (parte técnica conferida)' : '')); return; }
  if (b.id === 'adj') { tab = 'coment'; p._adj = true; await drawer(); toast('Escreva o ajuste no comentário e envie.'); return; }
  if (b.id === 'sch') { save(p.n, { st: 'Agendado' }, 'Marcado como agendado', 'Agendado'); return; }
  if (b.id === 'pub') { save(p.n, { st: 'Publicado' }, 'Marcado como publicado', 'Publicado'); return; }
  if (b.id === 'copy') { navigator.clipboard?.writeText(p.l || '').then(() => toast('Legenda copiada'), () => toast('Não foi possível copiar')); return; }
  if (b.id === 'cadd') { const t = $('#ctxt').value.trim(); if (!t) return; const { error } = await sb.from('post_comentarios').insert({ post_n: p.n, texto: t }); if (error) { toast('Não foi possível comentar.'); return; }
    if (p._adj && owner && p.st === 'Em aprovação') { delete p._adj; await save(p.n, { st: 'Ajuste pedido' }, 'Ajuste pedido', 'Ajuste pedido'); } else { toast('Comentário enviado'); await openPost(p.n, true); } return; }
  if (b.id === 'foto') { if (!acervo.length) { toast('O acervo está vazio. Envie fotos em Acervo.'); return; }
    $('#mtxt').innerHTML = 'Escolha a foto de fundo<div class="pick" style="margin-top:12px">' + acervo.map(a => `<button data-foto="${esc(a.arquivo)}" class="${p.foto === a.arquivo ? 'on' : ''}"><img src="${esc(url(a.arquivo))}" alt="${esc(a.nome)}"></button>`).join('') + '</div>';
    $('#myes').hidden = true; $('#modal').classList.add('on'); $('#mno').onclick = () => { $('#modal').classList.remove('on'); $('#myes').hidden = false; }; return; }
  if (b.id === 'zip') {
    try { const z = new JSZip(); const v = (versoes.get(p.n) || []).at(-1); let imgs = [];
      if (v) { for (const a of v.arquivos) { const { data } = await sb.storage.from(BUCKET).download(a); imgs.push(data); } }
      else imgs = await Promise.all((rendered.length ? rendered : await renderArt(p)).map(blobOf));
      imgs.forEach((bl, i) => z.file(`card-${String(i + 1).padStart(2, '0')}.png`, bl));
      z.file('legenda.txt', p.l || ''); z.file('primeiro-comentario.txt', p.cm || '');
      baixar(await z.generateAsync({ type: 'blob' }), `Arcus-${String(p.n).padStart(3, '0')}-${p.d}-${slug(p.t)}.zip`); }
    catch (err) { toast('Não foi possível baixar.'); }
    return; }
  if (b.dataset.n) openPost(b.dataset.n);
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.papel) { const { error } = await sb.from('perfis').update({ papel: t.value }).eq('id', t.dataset.papel); if (error) toast('Não foi possível alterar.'); else { perfis.get(t.dataset.papel).papel = t.value; render(); } }
});
document.addEventListener('submit', async e => {
  const t = e.target;
  if (t.id === 'loginForm') { e.preventDefault(); const email = $('#loginEmail').value.trim();
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin, shouldCreateUser: true } });
    $('#loginMsg').textContent = error ? 'Não foi possível enviar: ' + error.message : `Enviamos um link de acesso para ${email}. Abra o e-mail neste aparelho.`; return; }
  if (t.id === 'pform') { e.preventDefault(); const p = cur; const g = id => $('#' + id).value.trim();
    const patch = { d: g('f_d'), c: g('f_c'), s: g('f_s'), f: g('f_f'), t: g('f_t'), p: g('f_p'), a: g('f_a'), cr: g('f_cr'), l: $('#f_l').value, q: g('f_q'), pe: g('f_pe'), pq: g('f_pq'), rv: g('f_rv') };
    patch.peSt = patch.pe ? (p.pe ? p.peSt : 'Aberta') : '';
    edit = false; await save(p.n, patch, 'Post salvo', 'Post editado'); return; }
  if (t.id === 'upForm') { e.preventDefault(); const fs = [...$('#upFile').files]; if (!fs.length) { toast('Escolha as imagens.'); return; }
    const tags = $('#upTags').value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    toast(`Enviando ${fs.length} ${fs.length > 1 ? 'imagens' : 'imagem'}…`);
    for (const f of fs) { try { const arquivo = await upload(f, 'acervo'); const { data } = await sb.from('acervo').insert({ arquivo, nome: f.name.replace(/\.[^.]+$/, ''), tags }).select().single(); acervo.unshift(data); } catch (err) { toast(err?.message || 'Falha ao enviar ' + f.name); } }
    toast('Acervo atualizado'); render(); return; }
  if (t.id === 'invForm') { e.preventDefault(); const email = $('#invEmail').value.trim().toLowerCase(), papel = $('#invPapel').value;
    const { error } = await sb.from('convites').upsert({ email, papel }); if (error) toast('Não foi possível convidar.'); else { convites.push({ email, papel }); toast(`Convite registrado. Peça para ${email} entrar no Arcus Studio com esse e-mail.`); render(); } }
});
$('#fileArt').addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length && cur) await saveVersion(fs, 'enviada'); });
document.addEventListener('dragstart', e => { const b = e.target.closest?.('.post'); if (b) e.dataTransfer.setData('text/plain', b.dataset.n); });
document.addEventListener('dragover', e => { const d = e.target.closest?.('.cal .d[data-day]'); if (d && canWrite) { e.preventDefault(); document.querySelectorAll('.d.over').forEach(x => x.classList.remove('over')); d.classList.add('over'); } });
document.addEventListener('drop', async e => { const d = e.target.closest?.('.cal .d[data-day]'); document.querySelectorAll('.d.over').forEach(x => x.classList.remove('over')); if (!d) return; e.preventDefault(); const n = +e.dataTransfer.getData('text/plain'); const p = posts.get(n); if (!p || p.d === d.dataset.day) return;
  if (HOL[d.dataset.day] && !(await confirmDlg(`${fmt(d.dataset.day)} é feriado (${HOL[d.dataset.day]}). Mover mesmo assim?`))) return;
  save(n, { d: d.dataset.day }, `Movido para ${fmt(d.dataset.day)}`, `Data alterada de ${fmt(p.d)} para ${fmt(d.dataset.day)}`); });
$('#scrim').addEventListener('click', closeD);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('#modal').classList.contains('on')) $('#mno').click(); else closeD(); } });
window.addEventListener('hashchange', route);

/* ---------- Studio (criação de artes por conversa) ---------- */
const FORMATOS = [
  { id: 'f-feed', nome: 'Feed 4:5 · 1080×1350 px', w: 1080, h: 1350, u: 'px' },
  { id: 'f-quad', nome: 'Post quadrado · 1080×1080 px', w: 1080, h: 1080, u: 'px' },
  { id: 'f-story', nome: 'Story / Reels · 1080×1920 px', w: 1080, h: 1920, u: 'px' },
  { id: 'f-li', nome: 'LinkedIn · 1200×627 px', w: 1200, h: 627, u: 'px' },
  { id: 'f-capa', nome: 'Capa de newsletter · 1920×1080 px', w: 1920, h: 1080, u: 'px' },
  { id: 'f-a4', nome: 'A4 · 210×297 mm', w: 210, h: 297, u: 'mm' }];
const FECH_PADRAO = [
  { id: 'x-png', nome: 'Redes · PNG no tamanho do formato', saida: 'png', sangria: 0, marcas: false, faca: 'oculta' },
  { id: 'x-pdf', nome: 'Impressão · PDF com sangria 3 mm e marcas de corte', saida: 'pdf', sangria: 3, marcas: true, faca: 'oculta' },
  { id: 'x-svg', nome: 'Embalagem · SVG em camadas (fundo, arte, faca) com sangria 3 mm', saida: 'svg', sangria: 3, marcas: false, faca: 'camada' },
  { id: 'x-apr', nome: 'Embalagem · PDF de aprovação (arte + faca visível)', saida: 'pdf', sangria: 3, marcas: true, faca: 'visivel' }];
const SKILL_PADRAO = [
  { id: 's-arcus', nome: 'Manual de marca Arcus', txt: `Marca Arcus Embalagens. Cor principal laranja #F47418 com neutros: preto #040606, grafite #1B1C1C, branco e papel #F2F2F0. Amarelo #FBC717 e vermelho #EC1A2A só em detalhes, nunca em fundo ou título. Tipografia Outfit: títulos em dois pesos na mesma frase (parte fina 200 e parte Black 900), corpo em Light. Fundo papel ou branco; degradê laranja só em capa ou encerramento, nunca sobre foto. Foto sempre como fundo da peça, sem moldura, sem escurecer; texto branco por cima na área limpa. Logo sem os arcos, no canto superior esquerdo (em 1080 px: 230 px de largura, margem 96 px). Elementos de apoio (um por peça): 'A' gigante cortado na borda e sem texto por cima, numeração editorial laranja com fio fino, marca-texto (bloco laranja atrás de uma palavra-chave). Nunca canto arredondado, '38' em contorno, emblema de quatro 'A', @ ou legenda no rodapé. Slogan: "Envolvendo marcas, criando valor". Tom: próximo e profissional, trata por "você", sem exagero.` },
  { id: 's-cliente', nome: 'Embalagem da marca do cliente', txt: `A arte é da marca do CLIENTE, não da Arcus: siga as referências enviadas (logo, cores, tipografia, estilo). Não use elementos da marca Arcus. Respeite a faca: textos e logos importantes longe das dobras e a pelo menos 3 mm das linhas de corte; fundo estendido até a sangria; a face frontal recebe a informação principal. Não invente informações legais, nutricionais, códigos de barras ou certificações: deixe espaços marcados como [texto legal], [código de barras].` }];
let pic = null, picList = [], facas = [], fechs = [], skills = [], picBusy = false, picTab = 'criar', fontB64 = null;
const novoPic = () => ({ id: null, nome: '', refs: [], fundo: '', facaId: 'f-feed', fechId: 'x-png', skillId: 's-arcus', cmd: '', vers: [], sel: null, postN: null, draft: '' });
pic = novoPic();
const facaRow = f => ({ id: 'k' + f.id, nome: f.nome, w: +f.largura, h: +f.altura, u: f.unidade, arquivo: f.arquivo });
const allFacas = () => [...FORMATOS, ...facas];
const allFech = () => [...FECH_PADRAO, ...fechs];
const allSkills = () => [...SKILL_PADRAO, ...skills];
const facaOf = id => allFacas().find(f => f.id === id) || FORMATOS[0];
const fechOf = id => allFech().find(f => f.id === id) || FECH_PADRAO[0];
const skillOf = id => allSkills().find(s => s.id === id) || SKILL_PADRAO[0];
const clean = svg => DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['script', 'foreignObject', 'image', 'a'], FORBID_ATTR: ['href', 'xlink:href'] });

const curI = () => pic.sel == null || pic.sel >= pic.vers.length ? pic.vers.length - 1 : pic.sel;
const curV = () => pic.vers[curI()];
const fala = s => esc(String(s || '').replace(/^(Comando|Ajuste): /, '')).replace(/\n/g, '<br>');
function vPic() {
  if (picTab === 'bib') return picBib();
  const f = facaOf(pic.facaId), x = fechOf(pic.fechId), sk = skillOf(pic.skillId), v = curV(), vi = curI();
  const opt = (arr, sel) => arr.map(a => `<option value="${esc(a.id)}" ${a.id === sel ? 'selected' : ''}>${esc(a.nome)}</option>`).join('');
  const post = pic.postN ? posts.get(pic.postN) : null;
  const msgs = pic.vers.map((vv, i) => `<div class="msg eu"><small>${esc(nm(vv.autor))}</small>${fala(vv.pedido)}</div>
    <div class="msg cl"><small>Claude</small>${esc(vv.notas || 'Pronto.')}<button class="vlink ${i === vi ? 'on' : ''}" data-pv="${i}">${i === vi ? '● ' : ''}Versão ${i + 1}</button></div>`).join('');
  return `<div class="bar"><button class="chip on">Criar</button><button class="chip" id="pBib">Bibliotecas</button>
   <select id="pOpen" style="width:auto;margin-left:auto"><option value="">Conversas salvas (${picList.length})</option>${picList.map(c => `<option value="${c.id}" ${c.id === pic.id ? 'selected' : ''}>${esc(c.nome || 'Sem nome')}</option>`).join('')}</select><button class="btn" id="pNew">Nova conversa</button></div>
  <details class="cfg" ${pic.vers.length ? '' : 'open'}><summary><b>${esc(f.nome)}</b> · ${esc(x.nome.split(' · ')[0])} ${esc(x.saida.toUpperCase())} · ${esc(sk.nome)}${pic.fundo ? ' · com foto de fundo' : ''} <span class="status">(alterar)</span></summary>
   <div class="cfgg">
    <label>Nome<input id="pNome" value="${esc(pic.nome)}" placeholder="Ex.: Post Dia das Mães · Instagram"></label>
    <label>Faca / formato<select id="pFaca"><optgroup label="Redes e impressos">${opt(FORMATOS, pic.facaId)}</optgroup><optgroup label="Facas da Arcus">${opt(facas, pic.facaId)}</optgroup></select></label>
    <label>Fechamento de arquivo<select id="pFech">${opt(allFech(), pic.fechId)}</select></label>
    <label>Skill<select id="pSkill">${opt(allSkills(), pic.skillId)}</select></label>
    <label>Foto de fundo (acervo)<select id="pFundo"><option value="">Sem foto de fundo</option>${acervo.map(a => `<option value="${esc(a.arquivo)}" ${a.arquivo === pic.fundo ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></label>
   </div></details>
  <div class="stu">
   <div class="pout">
    <div class="stage" id="stage" style="aspect-ratio:${f.w}/${f.h};width:min(100%,calc(62vh*${f.w}/${f.h}))">${picBusy && !v ? `<div class="busy">Criando a arte… pode levar até um minuto.</div>` : v ? '' : '<div class="busy" style="background:none">A arte aparece aqui.</div>'}</div>
    ${v ? `${f.arquivo ? `<label class="check"><input type="checkbox" id="pShowFaca" checked> Mostrar a faca por cima</label>` : ''}
    <div class="acts">${post ? `<button class="btn pri" id="pToPost">Enviar para o post de ${esc(fmt(post.d))}</button>` : ''}<button class="btn ${post ? '' : 'pri'}" id="pExp">Fechar arquivo (${esc(x.saida.toUpperCase())})</button><button class="btn" id="pPrev">Baixar prévia</button>
     ${post ? '' : `<select id="pPost" style="width:auto"><option value="">Enviar para um post…</option>${P().filter(p => p.d >= today()).slice(0, 60).map(p => `<option value="${p.n}">${fmt(p.d)} · ${esc(p.t.slice(0, 50))}</option>`).join('')}</select>`}</div>` : ''}
   </div>
   <div class="chat">
    <div class="msgs" id="msgs">
     <div class="msg cl"><small>Claude</small>${post ? `Vamos criar a arte do post <b>${esc(post.t)}</b> (${esc(fmt(post.d))}). Já tenho o briefing do calendário.` : 'Me conta o que você precisa: o que é a peça, o texto e o clima. Pode anexar fotos, logos e referências no clipe.'} Depois é só pedir as alterações aqui, do jeito que você falaria comigo.</div>
     ${msgs}
     ${picBusy ? `<div class="msg cl wait"><small>Claude</small>${pic.vers.length ? 'Ajustando a arte…' : 'Criando a arte…'}</div>` : ''}
    </div>
    ${pic.refs.length ? `<div class="refs">${pic.refs.map(r => `<span><img src="${esc(url(r))}" alt="Anexo"><button data-rmref="${esc(r)}" aria-label="Remover anexo">✕</button></span>`).join('')}</div>` : ''}
    <div class="compose">
     ${pic.refs.length < 6 ? `<label class="clip" title="Anexar imagens" aria-label="Anexar imagens">📎<input type="file" id="pRef" accept="image/png,image/jpeg,image/webp" multiple hidden></label>` : ''}
     <textarea id="pMsg" rows="2" placeholder="${pic.vers.length ? 'Peça uma alteração: título maior, troca a foto, Packo acenando…' : 'Descreva a arte…'}" ${picBusy ? 'disabled' : ''}>${esc(pic.draft || '')}</textarea>
     <button class="btn pri" id="pSend" ${picBusy ? 'disabled' : ''}>Enviar</button>
    </div>
   </div>
  </div>`;
}
function picBib() {
  const row = (t, s, del) => `<div class="row"><span class="s">${s}</span><span class="t">${esc(t)}</span>${del ? `<button class="btn del" ${del}>Excluir</button>` : '<span class="tag">padrão</span>'}</div>`;
  return `<div class="bar"><button class="chip" id="pBack">Criar</button><button class="chip on">Bibliotecas: facas, fechamentos e skills</button></div>
  <h3>Facas da Arcus</h3>
  <form class="up" id="fFaca" style="grid-template-columns:repeat(5,minmax(0,1fr)) auto"><label>Nome<input id="fkN" required placeholder="Cartucho 120×60×180"></label><label>Largura<input id="fkW" type="number" step="0.1" required></label><label>Altura<input id="fkH" type="number" step="0.1" required></label><label>Unidade<select id="fkU"><option>mm</option><option>px</option></select></label><label>Arquivo SVG da faca<input id="fkF" type="file" accept="image/svg+xml,.svg" required></label><button class="btn pri" type="submit">Salvar faca</button></form>
  <p class="status">Exporte a faca do ArtiosCAD ou Illustrator em SVG, com a planificação começando em 0,0 e as medidas reais.</p>
  <div class="list">${facas.map(f => row(f.nome, `${f.w}×${f.h} ${f.u}`, `data-del="facas:${f.id.slice(1)}"`)).join('') || '<div class="empty">Nenhuma faca cadastrada ainda.</div>'}</div>
  <h3 style="margin-top:24px">Fechamentos de arquivo</h3>
  <form class="up" id="fFech" style="grid-template-columns:repeat(5,minmax(0,1fr)) auto"><label>Nome<input id="fxN" required></label><label>Saída<select id="fxS"><option value="png">PNG</option><option value="pdf">PDF</option><option value="svg">SVG em camadas</option></select></label><label>Sangria (mm)<input id="fxB" type="number" value="3" min="0" step="0.5"></label><label>Marcas de corte<select id="fxM"><option value="1">Sim</option><option value="">Não</option></select></label><label>Faca<select id="fxF"><option value="oculta">Oculta</option><option value="camada">Em camada</option><option value="visivel">Visível</option></select></label><button class="btn pri" type="submit">Salvar</button></form>
  <div class="list">${FECH_PADRAO.map(x => row(x.nome, x.saida.toUpperCase())).join('')}${fechs.map(x => row(x.nome, x.saida.toUpperCase(), `data-del="fechamentos:${x.id.slice(1)}"`)).join('')}</div>
  <h3 style="margin-top:24px">Skills</h3>
  <form class="up" id="fSkill" style="grid-template-columns:minmax(0,1fr)"><label>Nome<input id="skN" required placeholder="Ex.: Embalagens premium de chocolate"></label><label>Instruções (o que a skill deve sempre seguir)<textarea id="skT" rows="5" required></textarea></label><div class="acts"><button class="btn" type="button" id="skImp">Melhorar com o Claude</button><button class="btn pri" type="submit">Salvar skill</button></div></form>
  <div class="list">${SKILL_PADRAO.map(s => row(s.nome, 'skill')).join('')}${skills.map(s => row(s.nome, 'skill', `data-del="skills:${s.id.slice(1)}"`)).join('')}</div>`;
}
async function picShow() {
  const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight;
  const st = $('#stage'); if (!st) return; const v = curV(); if (!v) return;
  const f = facaOf(pic.facaId); await signAll([pic.fundo, f.arquivo, ...pic.refs]);
  st.innerHTML = (pic.fundo ? `<img class="lay" src="${esc(url(pic.fundo))}" alt="" style="object-fit:cover">` : '') + `<div class="lay art"></div>` + (f.arquivo ? `<img class="lay faca" src="${esc(url(f.arquivo))}" alt="Faca" ${$('#pShowFaca')?.checked ? '' : 'hidden'}>` : '');
  st.querySelector('.art').innerHTML = clean(v.svg || '');
}
async function picSave() {
  const d = { nome: pic.nome, referencias: pic.refs, fundo: pic.fundo, faca: pic.facaId, fechamento: pic.fechId, skill: pic.skillId, comando: pic.cmd, atualizado_em: new Date().toISOString() };
  if (!pic.id) { const { data, error } = await sb.from('criacoes').insert(d).select().single(); if (error) throw error; pic.id = data.id; picList.unshift(data); }
  else await sb.from('criacoes').update(d).eq('id', pic.id);
}
const svgTxt = async f => { if (!f.arquivo) return ''; if (f._txt) return f._txt; const { data } = await sb.storage.from(BUCKET).download(f.arquivo); return f._txt = await data.text(); };
async function api(path, body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session?.access_token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Falha na criação.'); return j;
}
async function picSend(texto) {
  texto = String(texto || '').trim();
  if (!texto) { toast('Escreva o que você quer.'); return; }
  const primeira = !pic.vers.length, f = facaOf(pic.facaId), x = fechOf(pic.fechId), base = curV();
  if (primeira) { pic.cmd = texto; if (!pic.nome) pic.nome = texto.split(/[.\n]/)[0].slice(0, 60); }
  pic.draft = ''; picBusy = true; render();
  try {
    await picSave();
    const refs = []; for (const r of pic.refs) { const { data } = await sb.storage.from(BUCKET).download(r); refs.push({ type: 'image/jpeg', b64: await reduzir(data) }); }
    const historico = pic.vers.map(v => ({ pedido: String(v.pedido || '').replace(/^(Comando|Ajuste): /, ''), resposta: v.notas || '' }));
    const out = await api('/api/studio', { formato: { nome: f.nome, w: f.w, h: f.h, u: f.u }, faca: await svgTxt(f), sangria: f.u === 'mm' ? x.sangria : 0, fundo: !!pic.fundo, skill: skillOf(pic.skillId).txt, comando: pic.cmd, historico, ajuste: primeira ? '' : texto, anterior: primeira ? '' : (base?.svg || ''), referencias: refs });
    const svg = clean(out.svg || ''); if (!svg) throw new Error('A arte gerada não pôde ser lida. Tente de novo.');
    const { data, error } = await sb.from('criacao_versoes').insert({ criacao_id: pic.id, svg, notas: out.notas || '', pedido: (primeira ? 'Comando: ' : 'Ajuste: ') + texto }).select().single(); if (error) throw error;
    pic.vers.push(data); pic.sel = null;
  } catch (e) { pic.draft = texto; toast(e.message || 'Não foi possível criar a arte.'); }
  picBusy = false; render();
}
function studioDoPost(n) {
  const p = posts.get(+n); if (!p) return;
  const fid = /Story|Reels/i.test(p.f) ? 'f-story' : p.c.startsWith('LinkedIn') ? (/Carrossel|Documento/i.test(p.f) ? 'f-feed' : 'f-li') : 'f-feed';
  pic = { ...novoPic(), nome: `${fmt(p.d)} · ${p.t}`.slice(0, 80), facaId: fid, postN: p.n, fundo: p.foto || '' };
  const brief = [`Arte para o post de ${fmt(p.d)} no ${p.c} (${p.f}), série "${p.s}", público ${p.p}.`, `Título: ${p.t}`, p.a && `Texto da arte: ${p.a}`, p.cr && `Criativo: ${p.cr}`].filter(Boolean).join('\n');
  closeD(); location.hash = '#studio';
  setTimeout(() => picSend(brief), 50);
}
async function reduzir(blob) { const bm = await createImageBitmap(blob); const k = Math.min(1, 1200 / Math.max(bm.width, bm.height)); const cv = document.createElement('canvas'); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k); const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(bm, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', 0.85).split(',')[1]; }
const toB64 = async b => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
async function fontData() { if (fontB64) return fontB64; return fontB64 = await toB64(await (await fetch('/outfit.woff2')).blob()); }
async function dataURL(path) { const { data } = await sb.storage.from(BUCKET).download(path); return `data:${data.type};base64,${await toB64(data)}`; }
const dims = () => { const f = facaOf(pic.facaId), x = fechOf(pic.fechId), b = f.u === 'mm' ? (x.sangria || 0) : 0; return { W: +f.w + 2 * b, H: +f.h + 2 * b, b, u: f.u }; };
async function composeSVG(facaModo) {
  const v = curV(), f = facaOf(pic.facaId), { W, H, u } = dims();
  const font = `<style>@font-face{font-family:Outfit;src:url(data:font/woff2;base64,${await fontData()}) format('woff2');font-weight:100 900}</style>`;
  const inner = v.svg.replace(/^[\s\S]*?<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '');
  const bg = pic.fundo ? `<g id="fundo"><image href="${await dataURL(pic.fundo)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/></g>` : '';
  let fk = ''; if (f.arquivo && facaModo !== 'oculta') { const t = await svgTxt(f); fk = `<g id="faca"><image href="data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(t)))}" x="0" y="0" width="${W}" height="${H}"/></g>`; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}${u === 'mm' ? 'mm' : ''}" height="${H}${u === 'mm' ? 'mm' : ''}">${font}${bg}<g id="arte">${inner}</g>${fk}</svg>`;
}
async function rasterize(svgStr, pxW) {
  const { W, H } = dims(), s = pxW / W, cw = Math.round(W * s), ch = Math.round(H * s);
  const u = URL.createObjectURL(new Blob([svgStr], { type: 'image/svg+xml' }));
  try { const im = await new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = u; }); const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cw, ch); c.drawImage(im, 0, 0, cw, ch); return cv; }
  finally { URL.revokeObjectURL(u); }
}
const pxFor = () => { const { W, u } = dims(); return u === 'px' ? W : Math.min(7000, Math.round(W / 25.4 * 300)); };
const fname = ext => `Studio-${slug(pic.nome || 'arte')}-v${curI() + 1}.${ext}`;
async function exportFile() {
  const x = fechOf(pic.fechId), { W, H, b, u } = dims(); toast('Fechando o arquivo…');
  try {
    if (x.saida === 'svg') { baixar(new Blob([await composeSVG(x.faca)], { type: 'image/svg+xml' }), fname('svg')); return; }
    const cv = await rasterize(await composeSVG(x.faca === 'visivel' ? 'visivel' : 'oculta'), pxFor());
    if (x.saida === 'png') { baixar(await blobOf(cv), fname('png')); return; }
    const mm = u === 'mm', Wm = mm ? W : W * 25.4 / 96, Hm = mm ? H : H * 25.4 / 96, m = x.marcas ? 10 : 0;
    const doc = new jsPDF({ unit: 'mm', format: [Wm + 2 * m, Hm + 2 * m], orientation: Wm > Hm ? 'l' : 'p' });
    doc.addImage(cv.toDataURL('image/jpeg', 0.95), 'JPEG', m, m, Wm, Hm);
    if (x.marcas) { const bb = mm ? b : 0; doc.setLineWidth(0.25);
      for (const xx of [m + bb, m + Wm - bb]) { doc.line(xx, 0, xx, m - 2); doc.line(xx, m + Hm + 2, xx, Hm + 2 * m); }
      for (const yy of [m + bb, m + Hm - bb]) { doc.line(0, yy, m - 2, yy); doc.line(m + Wm + 2, yy, Wm + 2 * m, yy); } }
    doc.setFontSize(7); doc.text(`${pic.nome || 'Arte'} · v${curI() + 1} · ${x.nome} · Arcus Embalagens`, m, Hm + 2 * m - 3);
    baixar(doc.output('blob'), fname('pdf'));
  } catch (e) { toast(e?.message || 'Não foi possível fechar o arquivo.'); }
}
async function abrirCriacao(id) {
  const c = picList.find(x => String(x.id) === String(id)); if (!c) return;
  const { data } = await sb.from('criacao_versoes').select('*').eq('criacao_id', c.id).order('criado_em');
  pic = { ...novoPic(), id: c.id, nome: c.nome, refs: c.referencias || [], fundo: c.fundo, facaId: c.faca, fechId: c.fechamento, skillId: c.skill, cmd: c.comando, vers: data || [] };
  await signAll(pic.refs); render();
}
document.addEventListener('change', async e => {
  const t = e.target; if (view !== 'studio') return;
  if (t.id === 'pRef') { for (const f of [...t.files].slice(0, 6 - pic.refs.length)) { try { pic.refs.push(await upload(f, 'referencias')); } catch (err) { toast(err?.message || 'Falha ao enviar ' + f.name); } } render(); return; }
  if (t.id === 'pFaca') { pic.facaId = t.value; render(); return; }
  if (t.id === 'pFech') { pic.fechId = t.value; render(); return; }
  if (t.id === 'pSkill') { pic.skillId = t.value; render(); return; }
  if (t.id === 'pFundo') { pic.fundo = t.value; render(); return; }
  if (t.id === 'pShowFaca') { const fk = $('#stage .faca'); if (fk) fk.hidden = !t.checked; return; }
  if (t.id === 'pOpen' && t.value) { abrirCriacao(t.value); return; }
  if (t.id === 'pPost' && t.value) { const n = +t.value; t.value = ''; enviarParaPost(n); }
});
async function enviarParaPost(n) {
  const p = posts.get(n); if (!p) return;
    try { toast('Enviando para o post…'); const cv = await rasterize(await composeSVG('oculta'), pxFor()); const arquivo = await upload(await blobOf(cv), `posts/${n}`, 'png');
      const { data, error } = await sb.from('post_versoes').insert({ post_n: n, arquivos: [arquivo], origem: 'Studio' }).select().single(); if (error) throw error;
      versoes.set(n, [...(versoes.get(n) || []), data]);
      await save(n, { st: p.st === 'A produzir' || p.st === 'Ajuste pedido' ? 'Em produção' : p.st }, `Arte enviada para o post ${n}`, `Arte do Studio enviada (${pic.nome || 'sem nome'})`); } catch (err) { toast('Não foi possível enviar a arte.'); }
}
document.addEventListener('input', e => { const t = e.target; if (t.id === 'pMsg') pic.draft = t.value; if (t.id === 'pNome') pic.nome = t.value; });
document.addEventListener('keydown', e => { if (e.target.id === 'pMsg' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover)').matches) { e.preventDefault(); if (!picBusy) picSend(e.target.value); } });
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || view !== 'studio') return;
  if (b.id === 'pBib') { picTab = 'bib'; render(); return; }
  if (b.id === 'pBack') { picTab = 'criar'; render(); return; }
  if (b.id === 'pNew') { pic = novoPic(); render(); return; }
  if (b.dataset.rmref) { pic.refs = pic.refs.filter(r => r !== b.dataset.rmref); render(); return; }
  if (b.id === 'skImp') { const t = $('#skT'); if (!t.value.trim()) return; b.disabled = true; b.textContent = 'Melhorando…'; try { t.value = (await api('/api/melhorar', { texto: t.value, tipo: 'skill' })).texto; } catch (err) { toast(err.message); } b.disabled = false; b.textContent = 'Melhorar com o Claude'; return; }
  if (b.id === 'pSend') { picSend($('#pMsg').value); return; }
  if (b.dataset.pv) { pic.sel = +b.dataset.pv; render(); toast(`Mostrando a versão ${pic.sel + 1}. O próximo pedido parte dela.`); return; }
  if (b.id === 'pToPost') { enviarParaPost(pic.postN); return; }
  if (b.id === 'pExp') { exportFile(); return; }
  if (b.id === 'pPrev') { try { const cv = await rasterize(await composeSVG($('#pShowFaca')?.checked ? 'visivel' : 'oculta'), Math.min(2000, pxFor())); baixar(await blobOf(cv), fname('png')); } catch (err) { toast('Não foi possível baixar.'); } return; }
  if (b.dataset.del) { const [tb, id] = b.dataset.del.split(':'); if (await confirmDlg('Excluir este item da biblioteca?')) { const { error } = await sb.from(tb).delete().eq('id', id); if (error) toast('Não foi possível excluir.'); else { await loadBib(); render(); toast('Excluído'); } } return; }
});
document.addEventListener('submit', async e => {
  const t = e.target;
  if (t.id === 'fFaca') { e.preventDefault(); const file = $('#fkF').files[0]; if (!file) return;
    try { const txt = await file.text(); if (!/<svg[\s>]/i.test(txt)) { toast('O arquivo precisa ser SVG.'); return; }
      const arquivo = await upload(new Blob([txt], { type: 'image/svg+xml' }), 'facas', 'svg');
      const { error } = await sb.from('facas').insert({ nome: $('#fkN').value.trim(), largura: +$('#fkW').value, altura: +$('#fkH').value, unidade: $('#fkU').value, arquivo }); if (error) throw error;
      await loadBib(); render(); toast('Faca salva'); } catch (err) { toast(err?.message || 'Não foi possível salvar a faca.'); } }
  if (t.id === 'fFech') { e.preventDefault(); const { error } = await sb.from('fechamentos').insert({ nome: $('#fxN').value.trim(), saida: $('#fxS').value, sangria: +$('#fxB').value || 0, marcas: !!$('#fxM').value, faca: $('#fxF').value }); if (error) toast('Não foi possível salvar.'); else { await loadBib(); render(); toast('Fechamento salvo'); } }
  if (t.id === 'fSkill') { e.preventDefault(); const { error } = await sb.from('skills').insert({ nome: $('#skN').value.trim(), instrucoes: $('#skT').value.trim() }); if (error) toast('Não foi possível salvar.'); else { await loadBib(); render(); toast('Skill salva'); } }
});

/* ---------- carga e tempo real ---------- */
async function loadPosts() {
  const [{ data: ps }, { data: vs }] = await Promise.all([sb.from('posts').select('*').order('data').limit(2000), sb.from('post_versoes').select('*').order('criado_em').limit(5000)]);
  posts = new Map((ps || []).map(r => [r.n, fromRow(r)]));
  versoes = new Map(); for (const v of vs || []) versoes.set(v.post_n, [...(versoes.get(v.post_n) || []), v]);
  counts(); render();
}
async function loadBib() {
  const [a, f, x, s, c] = await Promise.all([sb.from('acervo').select('*').order('criado_em', { ascending: false }), sb.from('facas').select('*').order('nome'), sb.from('fechamentos').select('*').order('nome'), sb.from('skills').select('*').order('nome'), sb.from('criacoes').select('*').order('atualizado_em', { ascending: false }).limit(200)]);
  acervo = a.data || []; facas = (f.data || []).map(facaRow); fechs = (x.data || []).map(r => ({ ...r, id: 'x' + r.id })); skills = (s.data || []).map(r => ({ id: 's' + r.id, nome: r.nome, txt: r.instrucoes })); picList = c.data || [];
  await signAll([...acervo.map(a => a.arquivo), ...facas.map(f => f.arquivo)]);
}
async function loadEquipe() {
  const { data } = await sb.from('perfis').select('*'); perfis = new Map((data || []).map(p => [p.id, p]));
  if (owner) { const { data: c } = await sb.from('convites').select('*'); convites = c || []; }
}
function realtime() {
  sb.channel('arcus').on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, ({ eventType, new: r, old }) => {
    if (eventType === 'DELETE') posts.delete(old.n); else posts.set(r.n, fromRow(r));
    counts(); if (!document.activeElement?.closest?.('#pform,#ctxt,.up,.chat,.cfg')) render();
  }).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'post_versoes' }, ({ new: v }) => {
    const l = versoes.get(v.post_n) || []; if (!l.some(x => x.id === v.id)) versoes.set(v.post_n, [...l, v]);
  }).on('postgres_changes', { event: '*', schema: 'public', table: 'acervo' }, () => loadBib()).subscribe();
}

let iniciado = false;
async function start(session) {
  if (!session) { $('#login').hidden = false; return; }
  if (iniciado) return; iniciado = true;
  $('#login').hidden = true; me = session.user.id;
  const { data: pf } = await sb.from('perfis').select('*').eq('id', me).single();
  perfil = pf;
  if (!pf?.ativo) { $('#login').hidden = false; $('#loginForm').innerHTML = `<img src="/logo-branco.svg" alt="Arcus Embalagens"><h1>Arcus <b>Studio</b></h1><p>O seu acesso (${esc(session.user.email)}) ainda não foi liberado. Peça ao coordenador para convidar este e-mail.</p><button class="btn" type="button" id="sair">Sair</button>`; $('#sair').onclick = () => sb.auth.signOut().then(() => location.reload()); return; }
  owner = pf.papel === 'coordenador'; canWrite = true;
  $('#navEquipe').hidden = !owner;
  $('#me').innerHTML = `${esc(pf.nome || pf.email)}<small>${role()} · <button id="logout" style="color:#8d8f8f;min-height:0;padding:0;text-decoration:underline">sair</button></small>`;
  $('#logout').onclick = () => sb.auth.signOut().then(() => location.reload());
  dv = await (await fetch('/varejo.json')).json().catch(() => []);
  await Promise.all([loadEquipe(), loadBib()]);
  await loadPosts();
  $('#sync').textContent = 'Sincronizado';
  realtime();
}
const now = new Date(); if (now.getFullYear() === 2027) month = now.getMonth();
route();
sb.auth.getSession().then(({ data }) => start(data.session));
sb.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_IN' && !perfil) start(session); });
