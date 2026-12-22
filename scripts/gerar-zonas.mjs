// Gera páginas estáticas por zona ("Produtores e serviços em Portalegre") a partir dos dados PÚBLICOS da app.
// Atualiza também o sitemap.xml e o bloco "Por zona" no rodapé da landing.
//
// Uso local:   node scripts/gerar-zonas.mjs                 -> só mostra o que seria publicado (não escreve nada)
//              PUBLICAR=1 node scripts/gerar-zonas.mjs      -> escreve zona/, sitemap.xml e atualiza landing.html
// Variáveis:   MIN_FORNECEDORES (por omissão 3)  EXCLUIR_NOMES ("Nome A,Nome B": perfis de teste a ignorar)
//              SITE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, OUT_DIR (por omissão a pasta atual)
import fs from "node:fs";
import path from "node:path";

const SB_URL = process.env.SUPABASE_URL || "https://nwkfndenohfndbyhzlpc.supabase.co";
const SB_KEY = process.env.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im53a2ZuZGVub2hmbmRieWh6bHBjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwNjA5MzIsImV4cCI6MjEwNzYzNjkzMn0.Yz49qK22BWco5JC6ShzXTsXgNKZ2hEd-RaUORbBSmAo"; // chave pública (anon), a mesma que a app já expõe
const SITE = (process.env.SITE_URL || "https://miguellobatolw.github.io/AQUI-PERTO-/").replace(/\/?$/, "/");
const MIN = Math.max(1, Number(process.env.MIN_FORNECEDORES || 3));
const OUT = process.env.OUT_DIR || ".";
const PUBLICAR = process.env.PUBLICAR === "1";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const jsonLd = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const EXCLUIR = (process.env.EXCLUIR_NOMES || "").split(",").map(norm).filter(Boolean);

async function lerFornecedores() {
  if (process.env.AQ_MOCK) return JSON.parse(fs.readFileSync(process.env.AQ_MOCK, "utf8"));
  const out = [];
  for (let off = 0; off < 10000; off += 1000) {
    const url = `${SB_URL}/rest/v1/fornecedores?select=id,nome,tipo,cat,zonas,localidade,descr,verificado&order=created_at.asc&limit=1000&offset=${off}`;
    const r = await fetch(url, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
    if (!r.ok) throw new Error(`O Supabase respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const lote = await r.json();
    out.push(...lote);
    if (lote.length < 1000) break;
  }
  return out;
}

function resumo(descr) {
  const t = String(descr ?? "").replace(/\s+/g, " ").trim();
  if (!t || /^sem descri/i.test(t)) return "";
  if (t.length <= 150) return t;
  const c = t.slice(0, 150);
  return c.slice(0, Math.max(c.lastIndexOf(" "), 100)).replace(/[ ,;:.\-]+$/, "") + "…";
}

const CSS = `:root{--bg:#f2f6f4;--ink:#14262b;--muted:#4d6266;--line:#d3ded9;--brand:#0f5c4d;--link:#0f5c4d;--accent:#f2b33d;--accent-ink:#2a1d00}
@media (prefers-color-scheme:dark){:root{--bg:#0e1a1d;--ink:#e6f0ed;--muted:#9fb3b0;--line:#27403f;--link:#5fd0b2}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:1.0625rem/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--link)}:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:4px}
main{max-width:760px;margin:0 auto;padding:20px 20px 56px}
header a.m{font-weight:700;color:var(--ink);text-decoration:none}
h1,h2{font-family:Rockwell,"Roboto Slab",Cambria,Georgia,serif;line-height:1.15;letter-spacing:-.01em}
h1{font-size:clamp(1.9rem,6vw,2.7rem);margin:26px 0 10px}h2{font-size:1.5rem;margin:34px 0 4px}
.lead{color:var(--muted);max-width:40em}
ul.l{list-style:none;margin:8px 0 0;padding:0}ul.l li{border-top:1px solid var(--line);padding:14px 0}
ul.l li:last-child{border-bottom:1px solid var(--line)}
ul.l strong{font-size:1.1rem}.m2{color:var(--muted);font-size:.95rem}.ok{font-size:.8rem;font-weight:700;background:var(--brand);color:#fff;border-radius:6px;padding:1px 7px;margin-left:6px;white-space:nowrap}
ul.l p{margin:4px 0 0}
.btn{display:inline-block;margin-top:26px;padding:14px 24px;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-weight:700;text-decoration:none}
nav.z{margin-top:34px;display:flex;flex-wrap:wrap;gap:6px 16px;font-size:.95rem}
footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--line);font-size:.92rem;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px 20px}`;

function pagina({ titulo, descricao, canonical, corpo, ld }) {
  return `<!doctype html>
<html lang="pt-PT">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="theme-color" content="#0f5c4d">
<meta name="color-scheme" content="light dark">
<link rel="canonical" href="${esc(canonical)}">
<link rel="icon" href="${SITE}icon-192.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Aqui Perto">
<meta property="og:locale" content="pt_PT">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${SITE}og-image.png">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${jsonLd(ld)}</script>
<style>${CSS}</style>
</head>
<body>
<main>
${corpo}
<footer><a href="${SITE}landing">Sobre a Aqui Perto</a><a href="${SITE}privacidade.html">Privacidade</a><a href="${SITE}termos.html">Termos</a></footer>
</main>
</body>
</html>
`;
}

function itens(lista) {
  return `<ul class="l">${lista.map((f) => {
    const sub = [f.cat, f.localidade].filter(Boolean).map(esc).join(" · ");
    const d = resumo(f.descr);
    return `<li><a href="${SITE}?f=${encodeURIComponent(f.id)}"><strong>${esc(f.nome)}</strong></a>${f.verificado ? '<span class="ok">✔ Verificado</span>' : ""}<div class="m2">${sub}</div>${d ? `<p>${esc(d)}</p>` : ""}</li>`;
  }).join("")}</ul>`;
}

function paginaZona(z, todas) {
  const prod = z.lista.filter((f) => f.tipo === "produto"), serv = z.lista.filter((f) => f.tipo !== "produto");
  const cats = [...new Set(z.lista.map((f) => f.cat).filter(Boolean))].slice(0, 4);
  const partes = [prod.length ? `${prod.length} ${prod.length === 1 ? "produtor local" : "produtores locais"}` : "", serv.length ? `${serv.length} ${serv.length === 1 ? "prestador de serviços" : "prestadores de serviços"}` : ""].filter(Boolean);
  const intro = `Na Aqui Perto encontra ${partes.join(" e ")} em ${z.nome}${cats.length ? `: ${cats.join(", ")}` : ""}. Peça, marque e fale diretamente com quem trabalha ao seu lado.`;
  const descricao = (intro.length > 158 ? intro.slice(0, 157) + "…" : intro);
  const canonical = `${SITE}zona/${z.slug}/`;
  const outras = todas.filter((o) => o.slug !== z.slug);
  const corpo = `<header><a class="m" href="${SITE}landing">← Aqui Perto</a></header>
<h1>Produtores e serviços em ${esc(z.nome)}</h1>
<p class="lead">${esc(intro)}</p>
${prod.length ? `<h2>Produtores locais</h2>${itens(prod)}` : ""}
${serv.length ? `<h2>Serviços</h2>${itens(serv)}` : ""}
<a class="btn" href="${SITE}">Abrir a Aqui Perto</a>
${outras.length ? `<nav class="z" aria-label="Outras zonas"><span>Outras zonas:</span>${outras.map((o) => `<a href="../${o.slug}/">${esc(o.nome)}</a>`).join("")}</nav>` : ""}`;
  const ld = {
    "@context": "https://schema.org", "@type": "CollectionPage", name: `Produtores e serviços em ${z.nome}`, url: canonical, inLanguage: "pt-PT", description: descricao,
    mainEntity: { "@type": "ItemList", numberOfItems: z.lista.length, itemListElement: z.lista.slice(0, 50).map((f, i) => ({ "@type": "ListItem", position: i + 1, name: f.nome, url: `${SITE}?f=${encodeURIComponent(f.id)}` })) },
  };
  return pagina({ titulo: `Produtores e serviços em ${z.nome} | Aqui Perto`, descricao, canonical, corpo, ld });
}

function paginaHub(zonas) {
  const canonical = `${SITE}zona/`;
  const corpo = `<header><a class="m" href="${SITE}landing">← Aqui Perto</a></header>
<h1>Produtores e serviços por zona</h1>
<p class="lead">Escolha a sua zona e fale diretamente com quem trabalha ao seu lado.</p>
<ul class="l">${zonas.map((z) => `<li><a href="${z.slug}/"><strong>${esc(z.nome)}</strong></a><div class="m2">${z.lista.length} ${z.lista.length === 1 ? "fornecedor" : "fornecedores"}</div></li>`).join("")}</ul>
<a class="btn" href="${SITE}">Abrir a Aqui Perto</a>`;
  const ld = { "@context": "https://schema.org", "@type": "CollectionPage", name: "Produtores e serviços por zona", url: canonical, inLanguage: "pt-PT" };
  return pagina({ titulo: "Produtores e serviços por zona | Aqui Perto", descricao: "Encontre produtores locais e prestadores de serviços perto de si, por zona. Fale diretamente com quem trabalha ao seu lado.", canonical, corpo, ld });
}

const forn = await lerFornecedores();
const porZona = new Map();
for (const f of forn) {
  if (!f || !f.nome || EXCLUIR.includes(norm(f.nome))) continue;
  for (const z of f.zonas || []) { if (!porZona.has(z)) porZona.set(z, []); porZona.get(z).push(f); }
}
const comPagina = [...porZona].filter(([, l]) => l.length >= MIN)
  .map(([nome, l]) => ({ nome, slug: slug(nome), lista: l.slice().sort((a, b) => (Number(!!b.verificado) - Number(!!a.verificado)) || a.nome.localeCompare(b.nome, "pt")).slice(0, 200) }))
  .filter((z) => z.slug).sort((a, b) => a.nome.localeCompare(b.nome, "pt"));

console.log(`Fornecedores lidos: ${forn.length}. Mínimo por zona: ${MIN}.`);
for (const [nome, l] of [...porZona].sort((a, b) => b[1].length - a[1].length))
  console.log(`  ${l.length >= MIN ? "PUBLICA " : "ignora  "} ${nome.padEnd(20)} ${String(l.length).padStart(3)}  ${l.slice(0, 4).map((f) => f.nome).join(", ")}${l.length > 4 ? ", …" : ""}`);
if (!PUBLICAR) { console.log("\nPré-visualização: nada foi escrito. Use PUBLICAR=1 para gerar as páginas."); process.exit(0); }

const base = path.join(OUT, "zona"), marca = path.join(base, ".aqui-perto-gerado");
if (fs.existsSync(base)) {
  if (!fs.existsSync(marca)) throw new Error("A pasta zona/ já existe e não foi criada por este script. Nada foi apagado.");
  fs.rmSync(base, { recursive: true, force: true });
}
if (comPagina.length) {
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(marca, "");
  fs.writeFileSync(path.join(base, "index.html"), paginaHub(comPagina));
  for (const z of comPagina) { fs.mkdirSync(path.join(base, z.slug)); fs.writeFileSync(path.join(base, z.slug, "index.html"), paginaZona(z, comPagina)); }
}

const hoje = new Date().toISOString().slice(0, 10);
const url = (u, p) => `  <url><loc>${u}</loc><lastmod>${hoje}</lastmod><priority>${p}</priority></url>`;
fs.writeFileSync(path.join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[url(`${SITE}landing`, "1.0"), url(SITE, "0.8"), ...(comPagina.length ? [url(`${SITE}zona/`, "0.7"), ...comPagina.map((z) => url(`${SITE}zona/${z.slug}/`, "0.6"))] : [])].join("\n")}\n</urlset>\n`);

const lp = path.join(OUT, "landing.html");
if (fs.existsSync(lp)) {
  const bloco = comPagina.length ? `<nav class="zn" aria-label="Zonas"><span>Por zona:</span> ${comPagina.map((z) => `<a href="zona/${z.slug}/">${esc(z.nome)}</a>`).join(" ")}</nav>` : "";
  const h = fs.readFileSync(lp, "utf8");
  if (!/<!--ZONAS-->[\s\S]*?<!--\/ZONAS-->/.test(h)) console.warn("Aviso: a landing.html não tem os marcadores <!--ZONAS--><!--/ZONAS-->; o bloco não foi atualizado.");
  else fs.writeFileSync(lp, h.replace(/<!--ZONAS-->[\s\S]*?<!--\/ZONAS-->/, () => `<!--ZONAS-->${bloco}<!--/ZONAS-->`));
}
console.log(`\nGeradas ${comPagina.length} páginas de zona${comPagina.length ? " + índice" : ""}, sitemap.xml atualizado.`);
