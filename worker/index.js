// Servidor do Foco do dia (Cloudflare Workers + D1): login com Google, sincronização e backup no Google Drive.
// Variáveis: SITE (endereço da tela), EMAILS (quem pode entrar, separados por vírgula), GOOGLE_CLIENT_ID.
// Segredo:   GOOGLE_CLIENT_SECRET. Nenhum deles fica no GitHub.
const G_LOGIN = 'https://accounts.google.com/o/oauth2/v2/auth';
const G_TOKEN = 'https://oauth2.googleapis.com/token';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const SUBIR = 'https://www.googleapis.com/upload/drive/v3/files';
const ESCOPO = 'https://www.googleapis.com/auth/drive.file'; // só enxerga os arquivos que este app criou
const DIA = 864e5, MAX_DOCS = 6000, GUARDAR = 30; // backups diários mantidos

const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const hash = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const sorteio = () => hex(crypto.getRandomValues(new Uint8Array(32)));
class Erro extends Error { constructor(status, erro) { super(erro); this.status = status; } }

// o acesso ao Drive fica cifrado no banco, com chave derivada do segredo do Google
const chave = async env => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode('foco-token:' + env.GOOGLE_CLIENT_SECRET)), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function cifra(env, s) { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chave(env), enc.encode(s))); }
async function decifra(env, s) { const [iv, c] = s.split('.').map(un64); return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await chave(env), c)); }

const token = (env, p) => fetch(G_TOKEN, { method: 'POST', body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...p }) });

/* login */
async function entrar(url, env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return volta(env, 'erro-config');
  const d = url.searchParams.get('d') || '';
  if (!/^[0-9a-f]{64}$/.test(d)) return volta(env, 'erro-login');
  const estado = sorteio();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM entradas WHERE criada<?').bind(Date.now() - 9e5),
    env.DB.prepare('INSERT INTO entradas (estado,desafio,criada) VALUES (?,?,?)').bind(estado, d, Date.now())]);
  return Response.redirect(G_LOGIN + '?' + new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: url.origin + '/retorno', response_type: 'code', scope: 'openid email ' + ESCOPO, access_type: 'offline', prompt: 'consent select_account', state: estado }), 302);
}
const volta = (env, h) => new Response(null, { status: 302, headers: { location: env.SITE + '/#' + h, 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' } });
async function retorno(url, env) {
  const estado = url.searchParams.get('state') || '', code = url.searchParams.get('code');
  const e = await env.DB.prepare('SELECT * FROM entradas WHERE estado=? AND espaco IS NULL AND criada>?').bind(estado, Date.now() - 9e5).first();
  if (!e || !code) return volta(env, 'erro-login');
  const r = await token(env, { grant_type: 'authorization_code', code, redirect_uri: url.origin + '/retorno' });
  if (!r.ok) { console.error('token', r.status, await r.text()); return volta(env, 'erro-login'); }
  const t = await r.json(), eu = JSON.parse(dec.decode(un64(t.id_token.split('.')[1]))); // veio direto do Google por HTTPS
  const email = String(eu.email || '').toLowerCase(), pode = String(env.EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  if (eu.aud !== env.GOOGLE_CLIENT_ID || !eu.email_verified || !pode.includes(email)) return volta(env, 'erro-email');
  const espaco = await hash('google:' + eu.sub), drive = (t.scope || '').split(' ').includes(ESCOPO) && t.refresh_token ? 1 : 0;
  const passe = sorteio();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO contas (espaco,email,token,drive) VALUES (?1,?2,?3,?4) ON CONFLICT(espaco) DO UPDATE SET email=?2, token=COALESCE(?3,token), drive=?4, bk_erro=NULL').bind(espaco, email, drive ? await cifra(env, t.refresh_token) : null, drive),
    env.DB.prepare('DELETE FROM entradas WHERE estado=?').bind(estado),
    env.DB.prepare('INSERT INTO entradas (estado,desafio,espaco,criada) VALUES (?,?,?,?)').bind(await hash(passe), e.desafio, espaco, Date.now())]);
  return volta(env, 'entrou-' + passe);
}
// o passe da volta só vale uma vez, por 5 minutos, e no aparelho que começou o login
async function sessao(p, env) {
  const id = await hash(String(p.passe || '')), e = await env.DB.prepare('DELETE FROM entradas WHERE estado=? AND espaco IS NOT NULL RETURNING *').bind(id).first();
  if (!e || e.criada < Date.now() - 3e5 || e.desafio !== await hash(String(p.segredo || ''))) throw new Erro(401, 'login');
  const s = sorteio();
  await env.DB.batch([env.DB.prepare('DELETE FROM sessoes WHERE vence<?').bind(Date.now()), env.DB.prepare('INSERT INTO sessoes VALUES (?,?,?)').bind(await hash(s), e.espaco, Date.now() + 365 * DIA)]);
  return { sessao: s };
}
async function conta(req, env) {
  const s = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const c = s && await env.DB.prepare('SELECT c.*, s.hash sessao FROM sessoes s JOIN contas c ON c.espaco=s.espaco WHERE s.hash=? AND s.vence>?').bind(await hash(s), Date.now()).first();
  if (!c) throw new Erro(401, 'login');
  return c;
}
const publico = c => ({ email: c.email, drive: !!c.drive, em: c.bk_em, erro: c.bk_erro });

/* sincronização: "junta" soma as sessões do dia, assim um aparelho não apaga o registro do outro */
async function grava(env, espaco, mud) {
  const sql = j => `INSERT INTO docs (espaco,id,corpo,ts,seq)
    SELECT ?1, json_extract(value,'$.id'), json_extract(value,'$.corpo'), json_extract(value,'$.ts'), (SELECT COALESCE(MAX(seq),0)+1 FROM docs WHERE espaco=?1) FROM json_each(?2) WHERE true
    ON CONFLICT(espaco,id) DO UPDATE SET corpo=${j ? 'CASE WHEN docs.corpo IS NULL THEN excluded.corpo ELSE json_patch(docs.corpo,excluded.corpo) END' : 'excluded.corpo'}, ts=excluded.ts, seq=excluded.seq ${j ? '' : 'WHERE excluded.ts>=docs.ts'}`;
  const q = [];
  for (const j of [0, 1]) { const l = mud.filter(m => !!m.junta === !!j); if (l.length) q.push(env.DB.prepare(sql(j)).bind(espaco, JSON.stringify(l))); }
  if (q.length) await env.DB.batch(q);
}
const valida = m => /^[\w-]{1,80}$/.test(m?.id) && Number.isFinite(m.ts) && (m.corpo === null || (typeof m.corpo === 'object' && !Array.isArray(m.corpo))) && JSON.stringify(m.corpo).length < 200000;
async function sync(p, c, env, ctx) {
  const mud = Array.isArray(p.mudancas) ? p.mudancas : [], desde = Number(p.desde) || 0;
  if (mud.length > 90 || !mud.every(valida)) throw new Erro(400, 'mudança inválida');
  if (mud.length) {
    const n = await env.DB.prepare('SELECT COUNT(*) n FROM docs WHERE espaco=?').bind(c.espaco).first();
    if (n.n + mud.length > MAX_DOCS) throw new Erro(507, 'cheio');
    await grava(env, c.espaco, mud);
    if (c.drive && Date.now() - c.bk_em > 6e5) ctx.waitUntil(backup(c, env).catch(() => {}));
  }
  const r = await env.DB.prepare('SELECT id,corpo,seq FROM docs WHERE espaco=? AND seq>? ORDER BY seq').bind(c.espaco, desde).all();
  return { seq: r.results.reduce((a, d) => Math.max(a, d.seq), desde), docs: r.results.map(d => ({ id: d.id, corpo: d.corpo && JSON.parse(d.corpo) })), conta: publico(c) };
}

/* Google Drive */
async function acesso(c, env) {
  if (!c.drive || !c.token) throw new Erro(409, 'drive');
  const r = await token(env, { grant_type: 'refresh_token', refresh_token: await decifra(env, c.token) });
  if (r.ok) return (await r.json()).access_token;
  const x = await r.json().catch(() => ({}));
  if (x.error === 'invalid_grant') { await env.DB.prepare("UPDATE contas SET drive=0, bk_erro='acesso' WHERE espaco=?").bind(c.espaco).run(); throw new Erro(409, 'drive'); }
  throw new Erro(502, 'google');
}
async function drive(t, url, op = {}) {
  const r = await fetch(url, { ...op, headers: { authorization: 'Bearer ' + t, ...op.headers } });
  if (!r.ok) { console.error('drive', r.status, (await r.text()).slice(0, 300)); throw new Erro(r.status === 404 ? 404 : 502, 'google'); }
  return r;
}
const J = { 'content-type': 'application/json' };
async function pasta(c, env, t) {
  if (c.pasta) { const p = await drive(t, `${DRIVE}/${c.pasta}?fields=id,trashed`).then(r => r.json()).catch(e => { if (e.status !== 404) throw e; }); if (p && !p.trashed) return p.id; }
  const p = await (await drive(t, DRIVE + '?fields=id', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Foco do dia (backups)', mimeType: 'application/vnd.google-apps.folder' }) })).json();
  await env.DB.prepare('UPDATE contas SET pasta=? WHERE espaco=?').bind(p.id, c.espaco).run();
  return c.pasta = p.id;
}
const lista = async (t, dir) => (await (await drive(t, DRIVE + '?' + new URLSearchParams({ q: `'${dir}' in parents and trashed=false`, orderBy: 'name desc', pageSize: '100', fields: 'files(id,name,modifiedTime)' }))).json()).files;
async function backup(c, env) {
  try {
    const t = await acesso(c, env), dir = await pasta(c, env, t);
    const r = (await env.DB.prepare('SELECT id,corpo,seq FROM docs WHERE espaco=?').bind(c.espaco).all()).results;
    const docs = {}; let seq = 0;
    for (const d of r) { seq = Math.max(seq, d.seq); if (d.corpo && d.id !== 'timer') docs[d.id] = JSON.parse(d.corpo); }
    const nome = 'Foco do dia ' + new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Bahia' }) + '.json', todos = await lista(t, dir), hoje = todos.find(f => f.name === nome);
    let id = hoje?.id;
    if (!id) id = (await (await drive(t, DRIVE + '?fields=id', { method: 'POST', headers: J, body: JSON.stringify({ name: nome, parents: [dir], mimeType: 'application/json' }) })).json()).id;
    await drive(t, `${SUBIR}/${id}?uploadType=media`, { method: 'PATCH', headers: J, body: JSON.stringify({ foco: 1, docs }) });
    // os mais antigos vão para a lixeira do Drive, não são apagados de vez
    for (const f of todos.filter(f => f.id !== id).slice(GUARDAR - 1, GUARDAR + 4)) await drive(t, `${DRIVE}/${f.id}`, { method: 'PATCH', headers: J, body: '{"trashed":true}' });
    const em = Date.now();
    await env.DB.prepare('UPDATE contas SET bk_seq=?, bk_em=?, bk_erro=NULL WHERE espaco=?').bind(seq, em, c.espaco).run();
    return { conta: publico({ ...c, bk_em: em, bk_erro: null }) };
  } catch (e) {
    if (e.message !== 'drive') await env.DB.prepare("UPDATE contas SET bk_erro='falha' WHERE espaco=?").bind(c.espaco).run();
    throw e;
  }
}
async function backups(c, env) { const t = await acesso(c, env); return { arquivos: (await lista(t, await pasta(c, env, t))).map(f => ({ id: f.id, nome: f.name.replace(/\.json$/, ''), em: f.modifiedTime })) }; }
// devolve o que está no arquivo; o que foi criado depois dele continua
async function restaura(p, c, env) {
  const t = await acesso(c, env), f = (await lista(t, await pasta(c, env, t))).find(f => f.id === p.id);
  if (!f) throw new Erro(404, 'arquivo');
  const x = await (await drive(t, `${DRIVE}/${f.id}?alt=media`)).json().catch(() => null), ts = Date.now();
  const mud = x?.foco === 1 && x.docs ? Object.entries(x.docs).map(([id, corpo]) => ({ id, corpo, ts, junta: corpo?.k === 'day' ? 1 : 0 })) : [];
  if (!mud.length || mud.length > MAX_DOCS || !mud.every(m => m.corpo && valida(m))) throw new Erro(422, 'arquivo');
  await grava(env, c.espaco, mud);
  return { itens: mud.length };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), cors = { 'access-control-allow-origin': env.SITE, 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400', vary: 'origin' };
    const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { ...J, 'cache-control': 'no-store', ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    try {
      if (req.method === 'GET') return url.pathname === '/entrar' ? await entrar(url, env) : url.pathname === '/retorno' ? await retorno(url, env) : Response.redirect(env.SITE, 302);
      if (req.method !== 'POST') return json({ erro: 'método' }, 405);
      const txt = await req.text();
      if (txt.length > 900000) return json({ erro: 'grande demais' }, 413);
      let p; try { p = JSON.parse(txt) || {}; } catch { return json({ erro: 'json' }, 400); }
      if (url.pathname === '/sessao') return json(await sessao(p, env));
      const c = await conta(req, env);
      switch (url.pathname) {
        case '/sync': return json(await sync(p, c, env, ctx));
        case '/backup': return json(await backup(c, env));
        case '/backups': return json(await backups(c, env));
        case '/restaurar': return json(await restaura(p, c, env));
        case '/sair': await env.DB.prepare('DELETE FROM sessoes WHERE hash=?').bind(c.sessao).run(); return json({ ok: 1 });
      }
      return json({ erro: 'não existe' }, 404);
    } catch (e) {
      if (!(e instanceof Erro)) console.error(e);
      return json({ erro: e instanceof Erro ? e.message : 'falha' }, e instanceof Erro ? e.status : 500);
    }
  },
  // de hora em hora, guarda no Drive o que mudou desde o último backup
  async scheduled(ev, env) {
    const r = await env.DB.prepare('SELECT * FROM contas c WHERE drive=1 AND bk_seq<(SELECT COALESCE(MAX(seq),0) FROM docs WHERE espaco=c.espaco) ORDER BY bk_em LIMIT 3').all();
    for (const c of r.results) await backup(c, env).catch(() => {});
  }
};
