"use strict";
// Aqui Perto · página de administração (substitui o ecrã «Administração» que existia dentro da app).
// Usa o MESMO projeto Supabase e as mesmas funções (RPC) da app; só quem está na tabela de administradores vê dados.
(function(){
if(window.top!==window.self){document.documentElement.hidden=true;return;}   // nunca dentro de uma moldura (clickjacking)

const SUPABASE_URL="https://nwkfndenohfndbyhzlpc.supabase.co";
const SUPABASE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im53a2ZuZGVub2hmbmRieWh6bHBjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwNjA5MzIsImV4cCI6MjEwNzYzNjkzMn0.Yz49qK22BWco5JC6ShzXTsXgNKZ2hEd-RaUORbBSmAo";
const VAPID_PUBLIC="BP27mzJHw4e8pQxz3qCnKkSj_OP6IOqAmZ-rUsSxUj3VsZUyPgHPQx0ylpz7RIsEnr_kFinJwYHxmkYek26NqDI";
// Biblioteca: primeiro o ficheiro do próprio site (lib/supabase.min.js); só se faltar, a CDN com verificação de integridade.
const CDN=[
  {u:"https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js",h:"sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o"},
  {u:"https://unpkg.com/@supabase/supabase-js@2.45.4/dist/umd/supabase.js",h:"sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o"}
];

const $=id=>document.getElementById(id);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num=n=>(Number(n)||0).toLocaleString("pt-PT");
const eur=n=>(Number(n)||0).toLocaleString("pt-PT",{style:"currency",currency:"EUR"});
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const hojeISO=()=>new Date().toLocaleDateString("en-CA");
const dataPT=d=>d?new Date(d).toLocaleDateString("pt-PT"):"—";
const estrelas=n=>{n=Math.max(0,Math.min(5,Number(n)||0));return "★".repeat(n)+"☆".repeat(5-n);};
const diasAtras=d=>{if(!d)return "";const n=Math.floor((Date.now()-new Date(d).getTime())/864e5);return n<=0?"hoje":n===1?"há 1 dia":"há "+n+" dias";};

let sb=null,EU="",TAB="geral",PUSH_SYNC=false;

// Bloqueio da sessão que nunca espera para sempre (igual ao da app): se outro separador antigo estiver a segurar o
// bloqueio (Web Lock), ao fim de 3 s continua sem ele em vez de ficar parado em branco.
const AUTH_LOCK=async(name,acquireTimeout,fn)=>{
  const L=navigator.locks;
  if(!L||!L.request)return await fn();
  const ac=new AbortController();let started=false;
  const t=setTimeout(()=>ac.abort(),acquireTimeout>0?Math.min(acquireTimeout,3000):3000);
  try{
    return await L.request(name,{signal:ac.signal},async()=>{started=true;clearTimeout(t);return await fn();});
  }catch(e){
    if(!started&&e&&e.name==="AbortError")return await fn();
    throw e;
  }finally{clearTimeout(t);}
};

// ---------- avisos e confirmações ----------
let tt=0;
function toast(m,ms){const t=$("toast");t.textContent=m;t.classList.add("on");clearTimeout(tt);tt=setTimeout(()=>t.classList.remove("on"),ms||3200);}
function confirmar(msg,o){
  o=o||{};
  return new Promise(res=>{
    const d=$("dConf");$("dcT").textContent=o.titulo||"Confirmar";$("dcM").textContent=msg;
    const ok=$("dcOk");ok.textContent=o.ok||"Confirmar";ok.className="btn "+(o.perigo?"perigo":"primary");
    const fim=v=>{d.close();res(v);};
    ok.onclick=()=>fim(true);$("dcNo").onclick=()=>fim(false);d.oncancel=e=>{e.preventDefault();fim(false);};
    d.showModal();
  });
}
async function rpc(nome,args){
  try{const r=await sb.rpc(nome,args||{});return r.error?{erro:r.error}:{dados:r.data};}
  catch(e){return {erro:e};}
}

// ---------- gráficos (SVG: sem estilos em linha, por causa da política de segurança) ----------
function spark(titulo,vals,rot){
  const mx=Math.max(1,...vals),n=vals.length||1,w=8;
  const barras=vals.map((x,i)=>{const h=Math.max(3,Math.round(x/mx*60));return `<rect x="${i*w+1}" y="${64-h}" width="${w-2}" height="${h}" rx="1"><title>${esc(rot[i])}: ${x}</title></rect>`;}).join("");
  return `<div class="meta mt">${esc(titulo)}</div><svg class="spark" viewBox="0 0 ${n*w} 64" preserveAspectRatio="none" role="img" aria-label="${esc(titulo)}">${barras}</svg>`;
}
const kpi=(n,t,x)=>`<div class="kpi"><b>${esc(String(n))}</b>${esc(t)}${x?`<div class="meta mt0">${esc(x)}</div>`:""}</div>`;

// ---------- utilização da app (admin_resumo) ----------
function desenharResumo(d){
  const g=$("admgen"),R=$("admres");
  if(!d){g.textContent="Não foi possível carregar os números.";R.innerHTML="";return;}
  const u=d.utilizadores,f=d.fornecedores,p=d.pedidos,i=d.interacoes;
  const E={novo:"Novos",espera:"Em espera",confirmado:"Confirmados",concluido:"Concluídos",cancelado:"Cancelados"};
  const sp=(t,k)=>spark(t,d.serie.map(x=>Number(x[k])||0),d.serie.map(x=>x.d));
  g.textContent="Atualizado às "+new Date(d.gerado_em).toLocaleTimeString("pt-PT",{hour:"2-digit",minute:"2-digit"})+". Só números agregados. Pessoa ativa é quem fez pelo menos uma ação (pedido, mensagem, avaliação, orçamento, marcação, favorito ou contacto). Quem só navega sem conta não entra nas contagens de pessoas, só nas aberturas da app.";
  const pe=p.por_estado||{};
  R.innerHTML=`<div class="kpis">${kpi(num(u.total),"Contas criadas","+"+u.novos_7d+" nos últimos 7 dias")}${kpi(num(u.ativos_30d),"Pessoas ativas (30 dias)",u.ativos_7d+" nos últimos 7 dias")}${kpi(num(u.entraram_30d),"Entraram na app (30 dias)",u.entraram_7d+" nos últimos 7 dias")}${kpi(num(f.total),"Fornecedores",f.produtores+" produtores · "+f.servicos+" serviços")}${kpi(num(p.total),"Pedidos",p["7d"]+" nos últimos 7 dias")}${kpi(num(i.contactos_30d),"Contactos pedidos (30 dias)")}${d.visitas?kpi(num(d.visitas["30d"]),"Aberturas da app (30 dias)",d.visitas["7d"]+" nos últimos 7 dias, "+d.visitas.hoje+" hoje"):""}</div>`
   +sp("Pessoas ativas por dia (30 dias)","ativos")+sp("Novas contas por dia (30 dias)","novos")+sp("Pedidos por dia (30 dias)","pedidos")+(d.visitas?sp("Aberturas da app por dia (30 dias)","visitas"):"")
   +`<div class="meta mt">Pedidos por estado: ${esc(Object.keys(E).filter(c=>pe[c]).map(c=>E[c]+" "+pe[c]).join(", ")||"nenhum")}. Valor dos concluídos: ${esc(eur(p.valor_concluido))}.</div>`
   +(d.visitas&&d.visitas.por_canal_30d?`<div class="meta mt0">Aberturas por canal (30 dias): navegador ${d.visitas.por_canal_30d.web||0}, app instalada ${d.visitas.por_canal_30d.instalada||0}, página de apresentação ${d.visitas.por_canal_30d.landing||0}. Cada abertura é uma visita, não uma pessoa.</div>`:"");
}
async function carregarResumo(){const r=await rpc("admin_resumo");desenharResumo(r.erro?null:r.dados);}

// ---------- regresso das contas (admin_retencao) ----------
function desenharRetencao(d){
  const R=$("retres");
  if(!d||!d.coorte||!d.semanas||!d.semanas.length){R.innerHTML='<p class="meta">Não foi possível carregar.</p>';return;}
  const c=d.coorte,S=d.semanas,u=S[S.length-1];
  const p=x=>c.tamanho?Math.round(x/c.tamanho*100)+"%":"–",fd=s=>{const a=String(s).split("-");return a[2]+"/"+a[1];};
  R.innerHTML=(c.tamanho?`<div class="kpis">${kpi(p(c.voltaram),"Voltaram esta semana",c.voltaram+" de "+c.tamanho+" contas criadas há 14 a 30 dias")}${kpi(p(c.ativaram),"Fizeram algo na 1.ª semana",c.ativaram+" de "+c.tamanho)}${kpi(c.nada,"Nunca fizeram nada","de "+c.tamanho+" contas")}</div>`+(c.tamanho<20?'<div class="meta mt0">Com menos de 20 contas, as percentagens variam muito de semana para semana.</div>':""):'<p class="meta">Ainda não há contas criadas há 14 a 30 dias.</p>')
   +spark("Pessoas ativas por semana (últimas 8)",S.map(x=>Number(x.ativos)||0),S.map(x=>"Semana de "+fd(x.s)+" — "+x.ativos+" ativas, "+x.recorrentes+" já ativas na semana anterior"))
   +`<div class="meta mt0">Semana de ${esc(fd(u.s))}: ${u.ativos} ativas, ${u.recorrentes} das quais já o eram na semana anterior. Contas novas: ${u.novos}.</div>`;
}
async function carregarRetencao(){const r=await rpc("admin_retencao");desenharRetencao(r.erro?null:r.dados);}

// ---------- contador e funil da landing ----------
async function carregarContador(){
  const m=$("lpmsg");
  const r=await rpc("admin_landing_ler");
  if(r.erro||!r.dados){m.textContent="Não foi possível carregar.";return;}
  const d=r.dados,mn=Number(d.minimo)||0,tot=Number(d.total)||0;
  $("lpativo").checked=!!d.ativo;$("lpmin").value=String(mn);
  m.textContent="Contas confirmadas agora: "+num(tot)+". "+(d.ativo?(tot>=mn?"O contador está visível na página.":"Ligado, mas escondido até chegar ao número mínimo."):"O contador está desligado.");
}
async function guardarContador(){
  const e=$("lperr");e.textContent="";
  const mn=Math.floor(Number($("lpmin").value));
  if(!(mn>=0&&mn<=1000000)){e.textContent="O mínimo tem de ser um número entre 0 e 1 000 000.";return;}
  const r=await rpc("admin_landing_definir",{p_ativo:$("lpativo").checked,p_minimo:mn});
  if(r.erro){e.textContent="Não foi possível guardar.";return;}
  toast("Contador atualizado.");carregarContador();carregarRegisto();
}
let FN_D=30,FN_SEQ=0;
const FN_BT={landing_abrir:"Abrir a app",landing_instalar:"Instalar",landing_vender:"Quero vender"};
function funilChips(){$("fnper").innerHTML=[7,30,90].map(d=>`<button class="chip" type="button" data-fd="${d}" aria-pressed="${d===FN_D}">${d} dias</button>`).join("");}
function funilHtml(d){
  const c=d.canais||{},n=k=>Number(c[k])||0;
  const pc=(a,b)=>b>0?(Math.round(a/b*1000)/10).toLocaleString("pt-PT")+"%":"—";
  const v=n("landing"),ab=n("landing_abrir"),ins=n("landing_instalar"),vend=n("landing_vender"),inst=n("landing_instalada"),par=n("landing_partilhar"),cl=ab+ins+vend;
  const linha=(t,x,base,nota)=>`<div class="linha"><span>${esc(t)}</span><b>${num(x)}</b></div><progress max="100" value="${x>0&&base>0?Math.max(2,Math.min(100,x/base*100)):0}"></progress><div class="meta">${esc(nota)}</div>`;
  let h="";
  if(v>0){
    h+=linha("Visitas à página",v,v,"100%");
    h+=linha("Cliques nos botões principais",cl,v,pc(cl,v)+" das visitas · Abrir a app "+num(ab)+" · Instalar "+num(ins)+" · Quero vender "+num(vend));
    h+=linha("Instalações concluídas a partir da página",inst,Math.max(ins,inst),ins>0?pc(inst,ins)+" dos cliques em Instalar":"Só conta quem instala a partir da página, em Android/Chrome");
    h+=linha("Partilhas",par,v,pc(par,v)+" das visitas");
    const top=Object.keys(FN_BT).map(k=>[k,n(k)]).sort((a,b)=>b[1]-a[1])[0];
    h+=`<div class="meta mt">${cl>0?"Botão mais clicado: "+esc(FN_BT[top[0]])+" ("+num(top[1])+" cliques).":"Há visitas mas nenhum clique nos botões principais: vale a pena rever o texto e os botões do topo."}</div>`;
  }else h+='<div class="meta mt">Sem visitas à página neste período.</div>';
  const cn=Number(d.contas_novas)||0,fnov=Number(d.fornecedores_novos)||0;
  h+=`<div class="kpis">${kpi(num(cn),"Contas novas",v>0?(Math.round(cn/v*1000)/10).toLocaleString("pt-PT")+" por cada 100 visitas (indicativo: inclui quem não veio da página)":"")}${kpi(num(fnov),"Fornecedores novos")}</div>`;
  return h;
}
async function carregarFunil(){
  funilChips();const eu=++FN_SEQ,box=$("fnres");
  const r=await rpc("admin_funil",{p_dias:FN_D});
  if(eu!==FN_SEQ)return;
  box.innerHTML=(r.erro||!r.dados)?'<div class="meta mt">Não foi possível carregar o funil.</div>':funilHtml(r.dados);
}

// ---------- fornecedores (admin_fornecedores, admin_nota, definir_verificado) ----------
let CRM=null,CRM_F="parados",CRM_ED="",CRM_N=30;
const CRM_T={parados:"Parados",sem_pedidos:"Sem pedidos",novos:"Novos",ativos:"Ativos",contactar:"A contactar",verificados:"Verificados",todos:"Todos"};
const CRM_E={ativo:"ativos",parado:"parados",novo:"novos",sem_pedidos:"sem_pedidos"};
const CRM_ET={parado:"Parado",novo:"Novo",sem_pedidos:"Sem pedidos"};
async function carregarCrm(){const r=await rpc("admin_fornecedores");CRM=r.erro?null:(r.dados||[]);desenharCrm();}
// Lista de fornecedores com o filtro e a pesquisa atuais (usada no ecrã e na exportação)
function listaCrm(){
  const hoje=hojeISO(),dev=p=>p.seguir_em&&p.seguir_em<=hoje;
  const q=norm($("crmq").value.trim());
  const filtro=p=>CRM_F==="todos"||(CRM_F==="contactar"?dev(p):CRM_F==="verificados"?!!p.verificado:CRM_E[p.estado]===CRM_F);
  const a=(CRM||[]).filter(p=>filtro(p)&&(!q||norm([p.nome,p.zona,p.localidade,p.cat].join(" ")).includes(q)));
  a.sort(CRM_F==="parados"?(x,y)=>String(x.ultimo).localeCompare(String(y.ultimo)):CRM_F==="contactar"?(x,y)=>String(x.seguir_em).localeCompare(String(y.seguir_em)):(x,y)=>String(y.criado).localeCompare(String(x.criado)));
  return a;
}
function desenharCrm(){
  const L=$("crmlist"),F=$("crmf");
  if(!CRM){F.innerHTML="";L.innerHTML='<p class="meta">Não foi possível carregar os fornecedores.</p>';return;}
  const hoje=hojeISO(),dev=p=>p.seguir_em&&p.seguir_em<=hoje;
  const cnt={todos:CRM.length,contactar:CRM.filter(dev).length,verificados:CRM.filter(p=>p.verificado).length};
  Object.keys(CRM_T).forEach(k=>{if(cnt[k]==null)cnt[k]=CRM.filter(p=>CRM_E[p.estado]===k).length;});
  F.innerHTML=Object.keys(CRM_T).map(k=>`<button class="chip" type="button" data-cf="${k}" aria-pressed="${CRM_F===k}">${CRM_T[k]} (${cnt[k]})</button>`).join("");
  const a=listaCrm();
  const tel=t=>{const d=String(t||"").replace(/\D/g,"");return d.length===9?"351"+d:d;};
  L.innerHTML=a.length?a.slice(0,CRM_N).map(p=>{
    const w=tel(p.tel),u=diasAtras(p.ultimo);
    const ed=CRM_ED===p.id?`<div class="nota"><textarea class="f" id="crmnt" maxlength="500" rows="3" placeholder="O que combinou ou o que falta fazer" aria-label="Nota sobre ${esc(p.nome)}">${esc(p.nota||"")}</textarea><label class="meta lbl">Voltar a contactar em <input class="f auto" type="date" id="crmsg" value="${esc(p.seguir_em||"")}"></label><div class="acoes nota"><button class="btn primary" type="button" data-act="gravar" data-id="${esc(p.id)}">Guardar</button><button class="btn" type="button" data-act="cancelar">Cancelar</button></div></div>`
      :(p.nota||p.seguir_em?`<div class="meta nota">${p.nota?esc(p.nota):""}${p.seguir_em?` <strong>(contactar a ${esc(p.seguir_em)})</strong>`:""}</div>`:"");
    return `<div class="sep"><div class="lf"><div class="info"><strong>${esc(p.nome)}</strong>${CRM_ET[p.estado]?`<span class="tag">${CRM_ET[p.estado]}</span>`:""}${p.verificado?'<span class="tag v">✔ Verificado</span>':""}<div class="meta">${esc(p.cat)}${p.zona?" · "+esc(p.zona):""} · ${num(p.pedidos)} recebidos${u?", último "+u:""} · criado a ${esc(String(p.criado).slice(0,10))}</div><div class="meta">${p.tipo==="produto"?num(p.produtos)+" produtos ativos · ":""}${p.tem_logo?"com logótipo":"sem logótipo"}</div></div><div class="acoes">${w?`<a class="btn" href="https://wa.me/${esc(w)}" target="_blank" rel="noopener">WhatsApp</a>`:""}<button class="btn" type="button" data-act="nota" data-id="${esc(p.id)}">${p.nota||p.seguir_em?"Nota":"Adicionar nota"}</button><button class="btn${p.verificado?"":" primary"}" type="button" data-act="verif" data-id="${esc(p.id)}" data-val="${p.verificado?0:1}">${p.verificado?"Retirar selo":"Verificar"}</button></div></div>${ed}</div>`;
  }).join("")+(a.length>CRM_N?'<p><button class="btn" type="button" data-act="mais">Mostrar mais</button></p>':""):'<p class="meta">Nenhum fornecedor nesta lista.</p>';
}
async function acaoCrm(e){
  const b=e.target.closest("button[data-act]");if(!b)return;
  const a=b.dataset.act;
  if(a==="nota"){CRM_ED=CRM_ED===b.dataset.id?"":b.dataset.id;desenharCrm();if(CRM_ED&&$("crmnt"))$("crmnt").focus();}
  else if(a==="cancelar"){CRM_ED="";desenharCrm();}
  else if(a==="mais"){CRM_N+=30;desenharCrm();}
  else if(a==="gravar"){
    b.disabled=true;
    const r=await rpc("admin_nota",{p_id:b.dataset.id,p_nota:$("crmnt").value,p_seguir:$("crmsg").value||null});
    if(r.erro){toast("Não foi possível guardar a nota.");b.disabled=false;return;}
    CRM_ED="";await carregarCrm();toast("Nota guardada.");
  }else if(a==="verif"){
    const dar=b.dataset.val==="1";
    b.disabled=true;
    const r=await rpc("definir_verificado",{p_id:b.dataset.id,p_valor:dar});
    if(r.erro){toast("Não foi possível guardar.");b.disabled=false;return;}
    await carregarCrm();carregarRegisto();toast(dar?"Perfil verificado.":"Selo retirado.");
  }
}

// ---------- utilizadores e versões da app (admin_utilizadores) ----------
let US=null,US_ERRO="",US_F="todos",US_N=200,VER_ATUAL="";
const US_T={todos:"Todos",atual:"Versão atual",antiga:"Desatualizados",sem:"Sem registo",instalada:"Instalada",forn:"Fornecedores"};
const estadoVer=u=>!u.versao?"sem":(!VER_ATUAL?"?":(u.versao===VER_ATUAL?"atual":"antiga"));
function versoesAtras(v){const a=/^v(\d+)$/.exec(v||""),b=/^v(\d+)$/.exec(VER_ATUAL||"");return a&&b?Number(b[1])-Number(a[1]):0;}
// Versão publicada agora: lê o index.html do servidor (o endereço leva ?chk para ir sempre à rede).
async function lerVersaoAtual(){
  try{
    const r=await fetch("./?chk="+Date.now(),{cache:"no-store"});
    if(!r.ok)return "";
    const m=(await r.text()).match(/APP_VERSION\s*=\s*"(v\d+)"/);
    return m?m[1]:"";
  }catch(e){return "";}
}
async function carregarUsers(){
  const [r,v]=await Promise.all([rpc("admin_utilizadores"),lerVersaoAtual()]);
  VER_ATUAL=v;
  if(r.erro){US=null;US_ERRO=/Could not find|PGRST202|does not exist/i.test(String(r.erro.message||"")+String(r.erro.code||""))?"nao_ativo":"erro";}
  else{US=r.dados||[];US_ERRO="";}
  desenharUsers();
}
function listaUsers(){
  const q=norm($("usq").value.trim());
  return (US||[]).filter(u=>{
    if(US_F==="atual"&&estadoVer(u)!=="atual")return false;
    if(US_F==="antiga"&&estadoVer(u)!=="antiga")return false;
    if(US_F==="sem"&&estadoVer(u)!=="sem")return false;
    if(US_F==="instalada"&&!u.instalada)return false;
    if(US_F==="forn"&&!u.fornecedor)return false;
    return !q||norm(u.email).includes(q);
  });
}
function desenharUsers(){
  const L=$("uslist"),F=$("usf"),M=$("vermsg"),R=$("verres"),N=$("usnum");
  if(!US){
    F.innerHTML="";R.innerHTML="";N.textContent="";L.innerHTML="";
    M.textContent=US_ERRO==="nao_ativo"?"Ainda não está ativo: corra o ficheiro 03-atividade-utilizadores.sql no SQL Editor do Supabase.":"Não foi possível carregar os utilizadores.";
    return;
  }
  const rep=US.filter(u=>u.versao),atual=VER_ATUAL?rep.filter(u=>u.versao===VER_ATUAL).length:0;
  const velhas=VER_ATUAL?rep.length-atual:0,sem=US.length-rep.length,inst=US.filter(u=>u.instalada).length;
  const cont={};rep.forEach(u=>{cont[u.versao]=(cont[u.versao]||0)+1;});
  const ordem=Object.keys(cont).sort((a,b)=>cont[b]-cont[a]||String(b).localeCompare(String(a)));
  M.textContent=VER_ATUAL?"Versão publicada agora: "+VER_ATUAL+". «Atual» é quem já abriu a app com essa versão.":"Não foi possível ler a versão publicada; só se mostram as versões registadas.";
  R.innerHTML=`<div class="kpis">${kpi(num(US.length),"Contas")}${VER_ATUAL?kpi(num(atual),"Com a versão atual",rep.length?Math.round(atual/rep.length*100)+"% de quem já registou versão":"")+kpi(num(velhas),"Desatualizadas"):""}${kpi(num(sem),"Sem registo","ainda não abriram a app com este registo")}${kpi(num(inst),"Com a app instalada")}</div><div class="meta mt">${ordem.length?"Versões em uso: "+ordem.map(v=>esc(v)+": "+cont[v]).join(" · "):"Ainda ninguém registou a versão."}</div>`;
  F.innerHTML=Object.keys(US_T).map(k=>`<button class="chip" type="button" data-uf="${k}" aria-pressed="${US_F===k}">${US_T[k]}</button>`).join("");
  const a=listaUsers();
  const tag=u=>{const e=estadoVer(u),n=versoesAtras(u.versao);return e==="atual"?'<span class="tag v">✔ atual</span>':e==="antiga"?`<span class="tag al">desatualizada${n>0?" ("+n+")":""}</span>`:e==="sem"?'<span class="tag">sem registo</span>':"";};
  L.innerHTML=a.length?`<table><thead><tr><th>E-mail</th><th>Tipo</th><th>Criado</th><th>Última atividade</th><th>Versão</th><th>Instalada</th></tr></thead><tbody>${a.slice(0,US_N).map(u=>`<tr><td>${esc(u.email||"conta sem e-mail")}</td><td>${u.fornecedor?"Fornecedor":"Cliente"}</td><td>${esc(dataPT(u.criado))}</td><td>${esc(dataPT(u.ultima))}${u.ultima?` <span class="meta">${esc(diasAtras(u.ultima))}</span>`:""}</td><td>${esc(u.versao||"—")} ${tag(u)}</td><td>${u.instalada?"Sim":"Não"}</td></tr>`).join("")}</tbody></table>`:'<p class="meta pad">Nenhuma conta nesta lista.</p>';
  N.innerHTML=esc(a.length+" de "+US.length+" utilizadores.")+(a.length>US_N?' <button class="btn" type="button" data-usmais="1">Mostrar mais</button>':"");
}
const csvCel=v=>{let t=String(v==null?"":v);if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};   // protege contra fórmulas no Excel
function usersCsv(lista){
  const est={atual:"atual",antiga:"desatualizada",sem:"sem registo","?":""};
  const cab=["E-mail","Tipo","Criado","Última atividade","Versão","Estado da versão","Instalada"];
  const linhas=lista.map(u=>[u.email,u.fornecedor?"Fornecedor":"Cliente",dataPT(u.criado),dataPT(u.ultima),u.versao||"",est[estadoVer(u)]||"",u.instalada?"Sim":"Não"]);
  return "\ufeff"+[cab].concat(linhas).map(l=>l.map(csvCel).join(";")).join("\r\n");
}
function exportarUsers(){
  const a=listaUsers();
  if(!a.length){toast("Não há utilizadores para exportar.");return;}
  const b=new Blob([usersCsv(a)],{type:"text/csv;charset=utf-8"}),u=URL.createObjectURL(b),l=document.createElement("a");
  l.href=u;l.download="utilizadores-aqui-perto-"+hojeISO()+".csv";document.body.appendChild(l);l.click();l.remove();
  setTimeout(()=>URL.revokeObjectURL(u),4000);
  toast("Exportados "+a.length+" utilizadores.");
}

function exportarCrm(){
  const a=listaCrm();
  if(!a.length){toast("Não há fornecedores para exportar.");return;}
  const cab=["Nome","Categoria","Zona","Localidade","Estado","Verificado","Pedidos recebidos","Último pedido","Criado","Telemóvel","Nota","Contactar em"];
  const linhas=a.map(p=>[p.nome,p.cat,p.zona,p.localidade,CRM_ET[p.estado]||"Ativo",p.verificado?"Sim":"Não",p.pedidos,dataPT(p.ultimo),dataPT(p.criado),p.tel,p.nota,p.seguir_em]);
  const csv="\ufeff"+[cab].concat(linhas).map(l=>l.map(csvCel).join(";")).join("\r\n");
  const b=new Blob([csv],{type:"text/csv;charset=utf-8"}),u=URL.createObjectURL(b),l=document.createElement("a");
  l.href=u;l.download="fornecedores-aqui-perto-"+hojeISO()+".csv";document.body.appendChild(l);l.click();l.remove();
  setTimeout(()=>URL.revokeObjectURL(u),4000);
  toast("Exportados "+a.length+" fornecedores.");
}

// ---------- moderação (mod_fila, mod_conversas) ----------
let MOD=[],MODC=[];
const MOT={ofensiva:"Linguagem ofensiva",falsa:"Falsa (não foi cliente)",spam:"Spam ou publicidade",dados:"Dados pessoais",outro:"Outro"};
const MOTC={assedio:"Assédio ou ameaças",fraude:"Fraude ou burla",spam:"Spam ou publicidade",ofensiva:"Linguagem ofensiva",outro:"Outro"};
async function carregarMod(){
  const q=await rpc("mod_fila"),c=await rpc("mod_conversas");
  MOD=q.erro?[]:(q.dados||[]);MODC=c.erro?[]:(c.dados||[]);
  desenharMod();
}
function desenharMod(){
  const n=MOD.filter(x=>x.estado==="pendente"||x.denuncias>0).length+MODC.length;
  $("tb-mod").textContent="Moderação"+(n?" ("+n+")":"");
  $("modlist").innerHTML=MOD.length?MOD.map(x=>{
    const flag=x.estado==="pendente"?"em análise":x.estado==="oculta"?"oculta":"";
    const den=x.denuncias>0?"🚩 "+x.denuncias+" denúncia"+(x.denuncias>1?"s":"")+": "+(x.motivos||[]).map(m=>MOT[m]||m).join(", "):"";
    const bt=(a,t,c)=>`<button class="btn ${c||""}" type="button" data-m="${esc(x.id)}" data-a="${a}">${t}</button>`;
    const ac=x.estado==="oculta"?bt("repor","Repor"):bt("manter","Manter","primary")+bt("ocultar","Ocultar");
    return `<div class="prow"><div class="info"><strong>${esc(x.fornecedor_nome)}</strong> <span>${estrelas(x.estrelas)}</span><div class="meta">${esc(x.autor)} · ${dataPT(x.created_at)}${flag?" · "+flag:""}</div>${x.comentario?`<div>${esc(x.comentario)}</div>`:""}${den?`<div class="meta">${esc(den)}</div>`:""}</div><div class="acoes">${ac}</div></div>`;
  }).join(""):'<p class="meta">Nada para rever.</p>';
  $("modconv").innerHTML=MODC.length?MODC.map(x=>{
    const ms=(x.ultimas||[]).map(m=>`<div class="meta"><strong>${m.de==="cliente"?"Cliente":"Fornecedor"}:</strong> ${esc(m.texto)}</div>`).join("");
    const bt=(a,t,c)=>`<button class="btn ${c||""}" type="button" data-mc="${esc(x.conversa_id)}" data-a="${a}">${t}</button>`;
    return `<div class="prow"><div class="info"><strong>${esc(x.fornecedor_nome)}</strong> <span class="meta">· ${esc(x.cliente_nome||"Cliente")} · 🚩 ${x.denuncias}: ${esc((x.motivos||[]).map(m=>MOTC[m]||m).join(", "))}${x.bloqueada_admin?" · bloqueada pela equipa":x.bloqueada?" · bloqueada":""}</span><div class="msgs">${ms||'<div class="meta">Sem mensagens.</div>'}</div></div><div class="acoes">${bt("arquivar","Arquivar","primary")}${x.bloqueada_admin?bt("desbloquear","Desbloquear"):bt("bloquear","Bloquear")}</div></div>`;
  }).join(""):'<p class="meta">Nenhuma conversa denunciada.</p>';
}
async function acaoAval(e){
  const b=e.target.closest("button[data-m]");if(!b)return;
  const id=b.dataset.m,a=b.dataset.a;
  if(a==="ocultar"&&!await confirmar("Ocultar esta avaliação? Deixa de aparecer e de contar para a média.",{titulo:"Ocultar avaliação",ok:"Ocultar",perigo:true}))return;
  b.disabled=true;
  const r=await rpc("moderar_avaliacao",{p_id:id,p_acao:a});
  if(r.erro){toast("Não foi possível guardar.");b.disabled=false;return;}
  await carregarMod();carregarRegisto();toast(a==="ocultar"?"Avaliação ocultada.":"Feito.");
}
async function acaoConv(e){
  const b=e.target.closest("button[data-mc]");if(!b)return;
  const id=b.dataset.mc,a=b.dataset.a;
  if(a==="bloquear"&&!await confirmar("Bloquear esta conversa para as duas partes?",{titulo:"Bloquear conversa",ok:"Bloquear",perigo:true}))return;
  b.disabled=true;
  const r=await rpc("moderar_conversa",{p_conversa:id,p_acao:a});
  if(r.erro){toast("Não foi possível guardar.");b.disabled=false;return;}
  await carregarMod();carregarRegisto();toast("Feito.");
}

// ---------- equipa e registo de ações ----------
let EQ=null;
const REG_T={verificar_fornecedor:"verificou o fornecedor",retirar_selo:"retirou o selo ao fornecedor",avaliacao_ocultar:"ocultou uma avaliação",avaliacao_repor:"repôs uma avaliação",avaliacao_manter:"manteve uma avaliação denunciada",conversa_bloquear:"bloqueou uma conversa",conversa_desbloquear:"desbloqueou uma conversa",conversa_arquivar:"arquivou uma conversa denunciada",contador_landing:"alterou o contador da landing",adicionar_admin:"juntou um administrador",remover_admin:"removeu um administrador"};
// ---------- erros da app (admin_erros) ----------
async function carregarErros(){
  const r=await rpc("admin_erros",{p_limite:200}),L=$("errlist"),R=$("errres");
  if(r.erro){R.textContent="";L.innerHTML='<p class="meta">Não foi possível carregar os erros.</p>';return;}
  const d=r.dados||[];
  if(!d.length){R.textContent="";L.innerHTML='<p class="meta">Sem erros registados.</p>';return;}
  const quando=x=>{const k=Object.keys(x).find(c=>typeof x[c]==="string"&&/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(x[c]));const dt=k?new Date(x[k]):null;return dt&&!isNaN(dt)?dt.toLocaleString("pt-PT",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"";};
  const det=x=>String(x.detalhe||x.mensagem||x.msg||""),ver=x=>String(x.ref||x.versao||"");
  const porV={},porM={};
  d.forEach(x=>{const v=ver(x)||"sem versão",m=det(x).slice(0,90)||"(vazio)";porV[v]=(porV[v]||0)+1;porM[m]=(porM[m]||0)+1;});
  const top=(o,n)=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n);
  R.innerHTML='<div class="meta">'+num(d.length)+(d.length===1?' erro recente':' erros recentes')+'. Por versão: '+top(porV,5).map(e=>esc(e[0])+" ("+e[1]+")").join(", ")+'.</div>'
    +'<div class="meta mt0">Mais repetidos: '+top(porM,3).map(e=>"“"+esc(e[0])+"” ("+e[1]+")").join("; ")+'.</div>';
  L.innerHTML=d.slice(0,60).map(x=>'<div class="sep meta"><strong>'+esc(x.origem||"erro")+'</strong> '+esc(ver(x))+' · '+esc(quando(x))+'<br>'+esc(det(x).slice(0,300))+'</div>').join("");
}
async function carregarEquipa(){
  const r=await rpc("admin_equipa");EQ=r.erro?null:(r.dados||[]);
  const L=$("eqlist");
  L.innerHTML=EQ?EQ.map(a=>`<div class="prow"><div class="info"><strong>${esc(a.email||"conta sem e-mail")}</strong>${a.eu?' <span class="meta">(você)</span>':""}</div>${a.eu?"":`<button class="btn" type="button" data-eqrm="${esc(a.id)}">Remover</button>`}</div>`).join(""):'<p class="meta">Não foi possível carregar a equipa.</p>';
}
async function carregarRegisto(){
  const r=await rpc("admin_registo_ler",{p_limite:40}),L=$("reglist");
  if(r.erro){L.innerHTML='<p class="meta">Não foi possível carregar o registo.</p>';return;}
  const d=r.dados||[];
  L.innerHTML=d.length?d.map(x=>`<div class="sep meta">${esc(new Date(x.q).toLocaleString("pt-PT",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}))}: <strong>${esc(x.por||"administrador")}</strong> ${esc(REG_T[x.acao]||x.acao)}${x.detalhe?" ("+esc(x.detalhe)+")":""}</div>`).join(""):'<p class="meta">Ainda sem ações registadas.</p>';
}
async function juntarAdmin(){
  const m=$("eqmail").value.trim(),g=$("eqmsg"),b=$("eqadd");
  if(!m){g.textContent="Escreva o e-mail da conta.";return;}
  g.textContent="";b.disabled=true;
  const r=await rpc("admin_equipa_adicionar",{p_email:m});b.disabled=false;
  if(r.erro){g.textContent=/sem conta/.test(r.erro.message||"")?"Esse e-mail ainda não tem conta na app. Peça para criar conta primeiro.":"Não foi possível juntar.";return;}
  $("eqmail").value="";g.textContent="Administrador juntado.";carregarEquipa();carregarRegisto();
}
async function removerAdmin(e){
  const b=e.target.closest("button[data-eqrm]");if(!b)return;
  if(!await confirmar("Retirar o acesso de administração a esta conta?",{titulo:"Remover administrador",ok:"Remover",perigo:true}))return;
  b.disabled=true;
  const r=await rpc("admin_equipa_remover",{p_user:b.dataset.eqrm});
  if(r.erro){const m=r.erro.message||"";toast(/ultimo/.test(m)?"Tem de haver pelo menos um administrador.":/si proprio/.test(m)?"Não pode remover a sua própria conta.":"Não foi possível remover.");b.disabled=false;return;}
  toast("Acesso retirado.");carregarEquipa();carregarRegisto();
}

// ---------- avisos de administração (push) neste aparelho ----------
// Mesma subscrição que a app usa (a app instala o service worker); aqui só se liga ou desliga.
const urlB64=s=>{const p="=".repeat((4-s.length%4)%4),r=atob((s+p).replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from(r,c=>c.charCodeAt(0));};
const PUSH_OK=()=>!!VAPID_PUBLIC&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
const pushKey=()=>EU?"aq_push_"+EU:"";   // mesma preferência que a app guarda
function pushFlag(on){const k=pushKey();if(!k)return;try{if(on)localStorage.setItem(k,"1");else localStorage.removeItem(k);}catch(e){}}
async function pushReg(){try{return await navigator.serviceWorker.getRegistration();}catch(e){return null;}}
async function pushSub(){try{const r=await pushReg();return r?await r.pushManager.getSubscription():null;}catch(e){return null;}}
async function pushEnviar(sub){
  const j=sub.toJSON();
  const r=await rpc("registar_push",{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth});
  if(r.erro)throw r.erro;
}
// O serviço de avisos do Google (FCM) às vezes recusa o 1.º registo: tenta uma segunda vez antes de desistir.
async function assinarPush(reg){
  const opt={userVisibleOnly:true,applicationServerKey:urlB64(VAPID_PUBLIC)};
  try{return await reg.pushManager.subscribe(opt);}
  catch(e){
    if(e&&e.name==="AbortError"){await new Promise(r=>setTimeout(r,1500));return await reg.pushManager.subscribe(opt);}
    throw e;
  }
}
// Mensagem que explica o que fazer quando o serviço de avisos do Google não responde neste aparelho.
function pushMsg(e){
  const m=(e&&(e.message||e.details||e.hint||e.name))||String(e);
  return /push service error|AbortError/i.test(m)?"O serviço de avisos do Google não respondeu neste aparelho. Tente com os dados móveis (sem VPN, DNS privado ou bloqueador de anúncios) e confirme que o Chrome e o Google Play Services estão atualizados e sem poupança de bateria.":m;
}
async function pushOn(){
  let passo="permissão",sub=null,nova=false;
  try{
    const perm=await Notification.requestPermission();
    if(perm!=="granted"){toast("Permissão recusada. Ative as notificações nas definições do navegador.");pushUI();return;}
    passo="service worker";
    const reg=await pushReg();
    if(!reg)throw new Error("abra primeiro a app neste aparelho, uma vez");
    passo="subscrição push";
    sub=await reg.pushManager.getSubscription();
    if(!sub){sub=await assinarPush(reg);nova=true;}
    passo="registo na base de dados";
    await pushEnviar(sub);PUSH_SYNC=true;pushFlag(true);
    toast("Avisos ativados neste aparelho.");
  }catch(e){
    if(nova&&sub){try{await sub.unsubscribe();}catch(x){}}
    toast("Não foi possível ativar os avisos ["+passo+"]: "+pushMsg(e),9000);
  }
  pushUI();
}
async function pushOff(quieto){
  try{
    const sub=await pushSub();
    if(sub){const ep=sub.endpoint;await sub.unsubscribe();if(sb)await sb.from("push_subs").delete().eq("endpoint",ep);}
  }catch(e){}
  PUSH_SYNC=false;
  if(!quieto){pushFlag(false);toast("Avisos desativados.");pushUI();}
}
async function pushUI(){
  const box=$("admpush");
  if(!PUSH_OK()){box.innerHTML='<div class="info meta">Este navegador não suporta avisos no telemóvel. No iPhone, adicione primeiro a app ao ecrã principal e abra-a a partir daí.</div>';return;}
  const reg=await pushReg(),sub=reg?await reg.pushManager.getSubscription():null,on=!!sub,neg=Notification.permission==="denied";
  if(on&&!PUSH_SYNC){PUSH_SYNC=true;try{await pushEnviar(sub);}catch(e){}}
  const txt=neg?"Bloqueados nas definições do navegador. Ative-os lá para receber avisos."
    :!reg?"Abra primeiro a app neste aparelho (uma vez), para instalar os avisos, e volte aqui."
    :on?"Ativos neste aparelho. Receberá um aviso quando entrar um fornecedor novo ou houver uma denúncia para rever."
    :"Receba um aviso no telemóvel quando entrar um fornecedor novo ou houver uma denúncia para rever.";
  box.innerHTML=`<div class="info"><strong>🔔 Avisos neste aparelho</strong><div class="meta">${esc(txt)}</div></div>`+(neg||!reg?"":`<button class="btn${on?"":" primary"}" type="button" id="pushbtn">${on?"Desativar":"Ativar avisos"}</button>`);
  const pb=$("pushbtn");if(pb)pb.addEventListener("click",()=>{on?pushOff(false):pushOn();});
}

// ---------- separadores, sessão e arranque ----------
const TABS=["geral","forn","users","mod","landing","erros","equipa"];
function irTab(t){
  if(TABS.indexOf(t)<0)t="geral";
  TAB=t;
  TABS.forEach(k=>{$("t-"+k).hidden=k!==t;$("tb-"+k).setAttribute("aria-selected",String(k===t));});
  try{history.replaceState(null,"","#"+t);}catch(e){}
}
async function carregarTudo(){
  await Promise.all([carregarResumo(),carregarRetencao(),carregarCrm(),carregarUsers(),carregarMod(),carregarContador(),carregarFunil(),carregarEquipa(),carregarRegisto(),carregarErros(),pushUI()]);
}
function mostrarLogin(msg){$("carregar").hidden=true;$("painel").hidden=true;$("login").hidden=false;$("erro-login").textContent=msg||"";}
async function entrou(ses){
  $("carregar").hidden=true;$("login").hidden=true;$("painel").hidden=false;
  const mail=(ses.user&&ses.user.email)||"";
  $("quem").textContent=mail;$("semacesso").hidden=true;$("dados").hidden=true;
  const r=await rpc("sou_admin");
  if(r.erro||r.dados!==true){
    $("meumail").textContent=mail;
    // distingue "esta conta não é administradora" de "não foi possível confirmar" (rede, sessão expirada…)
    $("semdet").textContent=r.erro?"Não foi possível confirmar o acesso ("+(r.erro.message||r.erro.code||"erro")+"). Toque em Atualizar para tentar de novo.":"O servidor respondeu que esta conta não é administradora. Se tem outra conta de administrador, toque em Sair e entre com ela.";
    $("semacesso").hidden=false;return;
  }
  $("dados").hidden=false;
  irTab((location.hash||"").replace("#","")||TAB);
  carregarTudo();
}
function carregarLib(){
  return new Promise((ok,ko)=>{
    if(window.supabase)return ok();
    const tenta=i=>{
      if(i>=CDN.length)return ko(new Error("biblioteca"));
      const s=document.createElement("script");s.src=CDN[i].u;s.integrity=CDN[i].h;s.crossOrigin="anonymous";
      s.onload=()=>window.supabase?ok():tenta(i+1);
      s.onerror=()=>{s.remove();tenta(i+1);};
      document.head.appendChild(s);
    };
    tenta(0);
  });
}
function ligar(){
  $("login").addEventListener("submit",async e=>{
    e.preventDefault();$("erro-login").textContent="";const b=$("entrar");b.disabled=true;
    const {error}=await sb.auth.signInWithPassword({email:$("email").value.trim(),password:$("pass").value});
    b.disabled=false;if(error)$("erro-login").textContent="E-mail ou palavra-passe incorretos.";
  });
  $("google").addEventListener("click",async()=>{
    $("erro-login").textContent="";
    const {error}=await sb.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.origin+location.pathname}});
    if(error)$("erro-login").textContent="Não foi possível entrar com Google.";
  });
  $("sair").addEventListener("click",async()=>{
    try{if(PUSH_OK())await Promise.race([pushOff(true),new Promise(r=>setTimeout(r,3000))]);}catch(e){}
    try{await Promise.race([sb.auth.signOut(),new Promise(r=>setTimeout(r,4000))]);}catch(e){}
    EU="";mostrarLogin();
  });
  $("atualizar").addEventListener("click",async()=>{
    // se o acesso ainda não foi confirmado, volta a confirmá-lo; senão recarrega os dados
    if($("dados").hidden&&sb){const {data}=await sb.auth.getSession();if(data&&data.session){await entrou(data.session);return;}}
    carregarTudo();toast("Atualizado.");
  });
  document.querySelector(".tabs").addEventListener("click",e=>{const b=e.target.closest("button[data-t]");if(b)irTab(b.dataset.t);});
  $("crmf").addEventListener("click",e=>{const b=e.target.closest("button[data-cf]");if(!b)return;CRM_F=b.dataset.cf;CRM_N=30;CRM_ED="";desenharCrm();});
  $("crmq").addEventListener("input",()=>{CRM_N=30;desenharCrm();});
  $("crmlist").addEventListener("click",acaoCrm);
  $("usf").addEventListener("click",e=>{const b=e.target.closest("button[data-uf]");if(!b)return;US_F=b.dataset.uf;US_N=200;desenharUsers();});
  $("usq").addEventListener("input",()=>{US_N=200;desenharUsers();});
  $("uscsv").addEventListener("click",exportarUsers);
  $("crmcsv").addEventListener("click",exportarCrm);
  $("usnum").addEventListener("click",e=>{if(e.target.closest("button[data-usmais]")){US_N+=200;desenharUsers();}});
  $("modlist").addEventListener("click",acaoAval);
  $("modconv").addEventListener("click",acaoConv);
  $("lpguardar").addEventListener("click",guardarContador);
  $("fnper").addEventListener("click",e=>{const b=e.target.closest("button[data-fd]");if(!b)return;FN_D=Number(b.dataset.fd)||30;carregarFunil();});
  $("eqadd").addEventListener("click",juntarAdmin);
  $("eqlist").addEventListener("click",removerAdmin);
}
async function iniciar(){
  // se algo correr mal, mostra-o no ecrã em vez de deixar a página em branco
  const erroTela=m=>{const c=$("carregar");if(c&&!c.hidden)c.textContent="Erro ao iniciar: "+m;};
  window.addEventListener("error",e=>erroTela((e&&e.message)||"desconhecido"));
  window.addEventListener("unhandledrejection",e=>erroTela((e&&e.reason&&e.reason.message)||String(e&&e.reason||"desconhecido")));
  setTimeout(()=>{const c=$("carregar");if(c&&!c.hidden)mostrarLogin("A ligação à conta demorou demasiado. Atualize a página; se continuar, feche os outros separadores da app.");},10000);
  ligar();
  try{await carregarLib();}catch(e){mostrarLogin("Não foi possível carregar a biblioteca. Verifique a ligação e a pasta lib/.");return;}
  sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{lock:AUTH_LOCK}});
  sb.auth.onAuthStateChange((ev,ses)=>{
    if(ev==="SIGNED_OUT"){EU="";mostrarLogin();return;}
    if(ses&&ses.user&&ses.user.id!==EU&&(ev==="SIGNED_IN"||ev==="INITIAL_SESSION")){EU=ses.user.id;setTimeout(()=>entrou(ses),0);}
    else if(!ses&&ev==="INITIAL_SESSION")mostrarLogin();
  });
  const {data}=await sb.auth.getSession();
  if(!data.session)mostrarLogin();
  else if(data.session.user.id!==EU){EU=data.session.user.id;entrou(data.session);}
}
iniciar();
})();
