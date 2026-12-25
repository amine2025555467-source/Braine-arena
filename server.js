// BRAIN ARENA : jeu + serveur multijoueur dans un seul fichier. Démarrage : node server.js
// Aucune configuration. La page du jeu (questions comprises) se trouve plus bas.
const http = require("http"), crypto = require("crypto");
const page = require("fs").readFileSync(__filename, "utf8").split("\n/*DEBUT_PAGE\n")[1].split("\nFIN_PAGE*/")[0];
const rooms = {}, lb = {}, seen = {}, touched = {}; // en mémoire : effacés au redémarrage

const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const get = (o, keys) => keys.reduce((n, k) => (own(n, k) ? n[k] : null), o);
function put(o, keys, v) {
  keys.slice(0, -1).forEach(k => { if (!own(o, k)) o[k] = {}; o = o[k]; });
  o[keys[keys.length - 1]] = v;
}
const isName = v => typeof v === "string" && v.length > 0 && v.length <= 16;

function handle({ secret, op, path, value }) {
  if (typeof secret !== "string" || secret.length < 32) throw "Identité invalide";
  const uid = crypto.createHash("sha256").update(secret).digest("hex").slice(0, 20);
  const k = String(path).split("/"), now = Date.now();
  if (k.length > 6 || !k.every(x => /^\w{1,40}$/.test(x) && !["__proto__", "constructor", "prototype"].includes(x))) throw "Chemin invalide";
  const [top, code, part, a, b, c] = k;
  if (top === "lb") {
    if (op === "get") return { uid, value: lb };
    if (code !== uid || k.length !== 2 || !value || !isName(value.name) || !Number.isFinite(value.xp)) throw "Refusé";
    if (!own(lb, uid) && Object.keys(lb).length >= 500) throw "Classement plein";
    const cat = {};
    for (let i = 0; i < 12; i++) if (value.cat && Array.isArray(value.cat[i])) cat[i] = value.cat[i].slice(0, 2).map(Number);
    lb[uid] = { name: value.name, xp: value.xp, cat };
    return { uid };
  }
  if (top !== "rooms" || !/^[A-Z2-9]{5}$/.test(code)) throw "Refusé";
  const room = get(rooms, [code]);
  if (op === "set" && part === "host" && k.length === 3) {
    if (room) throw "Ce code existe déjà, réessayez";
    if (Object.keys(rooms).length >= 500) throw "Trop de salles";
    rooms[code] = { host: uid }; touched[code] = now;
    return { uid };
  }
  if (!room) { if (op === "get") return { uid, value: null }; throw "Salle introuvable"; }
  touched[code] = now; seen[code + uid] = now;
  if (op === "get") {
    for (const [id, p] of Object.entries(room.players || {})) p.on = p.on !== false && now - (seen[code + id] || 0) < 15000;
    return { uid, value: get(rooms, k.slice(1)) };
  }
  if (part === "players" && a === uid) {
    const old = get(room, ["players", uid]);
    if (!old && Object.keys(room.players || {}).length >= 20) throw "Salle pleine";
    const p = { name: "Joueur", ready: false, on: true, ...old };
    const change = k.length === 4 ? value || {} : { [b]: value };
    if (isName(change.name)) p.name = change.name;
    for (const f of ["ready", "on"]) if (typeof change[f] === "boolean") p[f] = change[f];
    put(room, ["players", uid], p);
  } else if (part === "game" && k.length === 3 && get(room, ["players", uid])) {
    if (!value || !Number.isFinite(value.start) || !Number.isFinite(value.T) || !Array.isArray(value.qs)) throw "Partie invalide";
    room.game = value; delete room.answers;
  } else if (part === "answers" && k.length === 6 && c === uid && room.game && a === room.game.id) {
    if (get(room, k.slice(2))) throw "Déjà répondu";
    const { start, T, qs } = room.game, i = Number(b), elapsed = now - start - i * (T + 4) * 1000;
    if (!qs[i] || elapsed < -1000 || elapsed > T * 1000 + 1500 || !value) throw "Trop tard";
    put(room, k.slice(2), { c: Number(value.c), t: Math.min(now, start + i * (T + 4) * 1000 + T * 1000) });
  } else throw "Refusé";
  return { uid };
}

setInterval(() => {
  for (const code in rooms) if (Date.now() - touched[code] > 6 * 3600 * 1000) delete rooms[code];
}, 600000).unref();

const port = process.env.PORT || 3000;
http.createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/api") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(page);
  }
  let body = "";
  req.on("data", d => { body += d; if (body.length > 100000) req.destroy(); });
  req.on("end", () => {
    let out;
    try { out = handle(JSON.parse(body)); }
    catch (e) { out = { error: typeof e === "string" ? e : "Requête invalide" }; }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ...out, now: Date.now() }));
  });
}).listen(port, () => console.log("BRAIN ARENA sur le port " + port));

/*DEBUT_PAGE
<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>BRAIN ARENA</title>
<style>
:root{--bg:#171142;--card:#261d63;--txt:#f4f2ff;--mut:#b9b2ea;--a:#ffcf33;--b:#38e1d6;--ok:#2fbf71;--no:#ef5372}
*{box-sizing:border-box;margin:0}
body{background:radial-gradient(circle at 50% -10%,#41309e,var(--bg) 65%) fixed var(--bg);color:var(--txt);font:16px/1.45 system-ui,sans-serif;min-height:100vh}
#app{max-width:460px;margin:auto;padding:calc(18px + env(safe-area-inset-top)) 16px calc(30px + env(safe-area-inset-bottom));animation:in .25s}
h1{font-size:2.6rem;line-height:1;margin:24px 0;font-weight:900;font-style:italic;text-align:center;color:var(--a);text-shadow:3px 3px 0 var(--b)}
h2{margin:6px 0 14px}p{margin:8px 0;color:var(--mut)}
button,input,select{font:inherit;width:100%;padding:14px;margin:6px 0;border-radius:14px;border:2px solid #5143ad;background:var(--card);color:var(--txt)}
button{font-weight:700;cursor:pointer;box-shadow:0 4px 0 #0c0830}button:active{transform:translateY(3px);box-shadow:none}
.go{background:var(--a);border-color:var(--a);color:#241a00}.on{border-color:var(--b);background:#155e78}
.g{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}
.row{display:flex;justify-content:space-between;gap:8px;padding:9px 0;border-bottom:1px solid #4a3d99}
.bar{height:12px;background:#0c0830;border-radius:9px;overflow:hidden}.bar i{display:block;height:100%;background:var(--b);transition:width .2s linear}
.ok{background:var(--ok);animation:pop .4s}.no{background:var(--no);animation:shake .3s}
.code{font-size:2.6rem;font-weight:900;letter-spacing:.2em;text-align:center;color:var(--a)}
@keyframes in{from{opacity:0;transform:translateX(16px)}}
@keyframes pop{50%{transform:scale(1.05)}}@keyframes shake{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
</head>
<body>
<main id="app"></main>
<script>
// 2) QUESTIONS : "indice=réponse", du plus facile au plus difficile. Ajoutez des lignes (séparées par ;)
const BANK=[
["Culture générale","Quelle réponse correspond à : « # » ?","Nombre de jours d’une année bissextile=366;Couleur obtenue avec bleu et jaune=Vert;Nombre de côtés d’un hexagone=6;Monnaie du Japon=Yen;Langue officielle du Brésil=Portugais;Peintre de La Joconde=Léonard de Vinci;Auteur des Misérables=Victor Hugo;Monnaie du Royaume-Uni=Livre sterling;Auteur de L’Étranger=Albert Camus;Nombre de cases d’un échiquier=64;Peintre de Guernica=Pablo Picasso;Auteur de Don Quichotte=Cervantès;Monnaie de la Suisse=Franc suisse;Nombre de touches d’un piano standard=88"],
["Histoire et géo","Histoire-géo : # ?","Capitale de l’Italie=Rome;Capitale de l’Espagne=Madrid;Année de la prise de la Bastille=1789;Capitale de l’Égypte=Le Caire;Premier homme sur la Lune=Neil Armstrong;Capitale du Japon=Tokyo;Année de la chute du mur de Berlin=1989;Capitale du Canada=Ottawa;Fin de la Seconde Guerre mondiale=1945;Capitale de l’Australie=Canberra;Couronnement de Charlemagne comme empereur=800;Capitale du Pérou=Lima;Année de la bataille de Marignan=1515;Capitale de la Mongolie=Oulan-Bator;Chute de Constantinople=1453;Capitale du Kazakhstan=Astana"],
["Sciences et tech","Sciences : # ?","Formule de l’eau=H2O;Planète rouge=Mars;Plus grande planète du système solaire=Jupiter;Gaz absorbé par les plantes=Dioxyde de carbone;Symbole chimique de l’or=Au;Symbole chimique du fer=Fe;Organe qui pompe le sang=Cœur;Planète la plus proche du Soleil=Mercure;Unité de résistance électrique=Ohm;Symbole chimique du sodium=Na;Auteur de la théorie de la relativité=Einstein;Inventeur du World Wide Web=Tim Berners-Lee;Symbole chimique du potassium=K;Unité de la force=Newton;Symbole chimique du tungstène=W"],
["Cinéma et séries","Écran : # ?","Le lionceau héros du Roi lion=Simba;L’ogre vert de DreamWorks=Shrek;École de Harry Potter=Poudlard;Réalisateur de Titanic=James Cameron;Le cow-boy de Toy Story=Woody;Série avec le Trône de fer=Game of Thrones;Réalisateur de Jurassic Park=Steven Spielberg;Professeur de chimie de Breaking Bad=Walter White;Réalisateur de Pulp Fiction=Quentin Tarantino;Réalisateur d’Inception=Christopher Nolan;Réalisateur d’Amélie Poulain=Jean-Pierre Jeunet;Réalisateur de Psychose=Alfred Hitchcock;Réalisateur de Parasite=Bong Joon-ho"],
["Sport","Sport : # ?","Joueurs d’une équipe de football sur le terrain=11;Sport de Roland-Garros=Tennis;Course cycliste au maillot jaune=Tour de France;Joueurs d’une équipe de basket sur le terrain=5;Pays vainqueur du Mondial de football 2018=France;Sport de Teddy Riner=Judo;Points d’un essai au rugby à XV=5;Joueurs d’une équipe de volley sur le terrain=6;Pays vainqueur du Mondial de football 2022=Argentine;Distance d’un marathon=42,195 km;Ville des Jeux olympiques d’été 2016=Rio de Janeiro;Ville des premiers JO modernes=Athènes"],
["Musique","Musique : # ?","Nombre de notes de la gamme=7;Instrument à six cordes courant=Guitare;Chanteur surnommé le roi de la pop=Michael Jackson;Groupe de Freddie Mercury=Queen;Nombre de cordes d’un violon=4;Groupe de John Lennon=The Beatles;Chanteuse de La Vie en rose=Édith Piaf;Compositeur des Quatre Saisons=Vivaldi;Compositeur sourd de la 9e Symphonie=Beethoven;Compositeur de La Flûte enchantée=Mozart;Compositeur du Boléro=Ravel;Compositeur du Lac des cygnes=Tchaïkovski"],
["Jeux vidéo","Jeux vidéo : # ?","Le plombier à casquette rouge=Mario;Le hérisson bleu de Sega=Sonic;Jeu de blocs où l’on mine et construit=Minecraft;Héros de The Legend of Zelda=Link;Créature jaune emblématique de Pokémon=Pikachu;Jeu où l’on empile des pièces qui tombent=Tetris;Héroïne de Tomb Raider=Lara Croft;Éditeur de Fortnite=Epic Games;Fabricant de la PlayStation=Sony;Héros de God of War=Kratos;Héros de la saga Halo=Master Chief;Créateur de Mario=Shigeru Miyamoto"],
["Nature et animaux","Nature : # ?","Plus grand animal actuel=Baleine bleue;Animal terrestre le plus rapide=Guépard;Petit de la grenouille=Têtard;Animal le plus haut=Girafe;Mammifère capable de voler=Chauve-souris;Nombre de pattes d’une araignée=8;Petit du cerf=Faon;Nombre de cœurs d’une pieuvre=3;Plus grand oiseau actuel=Autruche;Cri du cerf=Brame;Femelle du sanglier=Laie;Mammifère pondeur à bec=Ornithorynque"],
["Devinettes","# Qui suis-je ?","J’ai des aiguilles mais je ne couds pas.=Une horloge;Plus je sèche, plus je suis mouillée.=Une serviette;J’ai des dents mais je ne mords pas.=Un peigne;On me casse avant de m’utiliser.=Un œuf;Je monte et je descends sans bouger.=Un escalier;J’ai des villes mais aucune maison.=Une carte;Je te suis partout au soleil.=Ton ombre;Plus on m’enlève, plus je grandis.=Un trou;Je réponds sans avoir de bouche.=L’écho;Je t’appartiens mais les autres m’utilisent plus que toi.=Ton prénom;Si tu me nommes, je disparais.=Le silence;Plus vous en faites, plus vous en laissez derrière vous.=Des pas"],
["Énigmes mystérieuses","Énigme : # Quelle est la solution ?","Un homme sort sous la pluie sans parapluie et aucun de ses cheveux n’est mouillé.=Il est chauve;Une femme lit dans le noir complet sans aucune lumière.=Elle lit en braille;Un coq pond un œuf sur un toit. De quel côté tombe-t-il ?=Les coqs ne pondent pas;Deux pères et deux fils pêchent 3 poissons, un chacun.=Ils sont trois;Un homme se rase dix fois par jour et garde sa barbe.=Il est barbier;Un train électrique roule vers le nord. Où va la fumée ?=Il n’y a pas de fumée;Deux joueurs font cinq parties d’échecs et gagnent chacun trois fois.=Ils ne jouent pas l’un contre l’autre;Un homme vit au 10e étage mais monte à pied depuis le 7e, sauf s’il pleut.=Il est trop petit pour le bouton;Deux enfants nés le même jour des mêmes parents ne sont pas jumeaux.=Ce sont des triplés ou plus;Qu’est-ce qui appartient à un grand trou noir et qu’aucune lumière ne franchit vers l’extérieur ?=L’horizon des événements"],
["Questions pièges","Piège : # ?","Combien de mois ont au moins 28 jours=12;Vous doublez le deuxième d’une course. Votre place=Deuxième;Qu’est-ce qui est le plus lourd : 1 kg de plumes ou 1 kg de plomb=Même poids;Un fermier a 17 moutons, tous meurent sauf 9. Combien en reste-t-il=9;Vous prenez 2 pommes sur 3. Combien en avez-vous=2;Combien de fois peut-on soustraire 5 de 25=Une seule fois;Le père de Marie a cinq filles : Lala, Lélé, Lili, Lolo et…=Marie;Quelle est la couleur du cheval blanc d’Henri IV=Blanc;Combien font la moitié de 2 plus 2=3;Quel mot est toujours mal écrit dans le dictionnaire=Mal"]
];
const CATS=BANK.map(b=>b[0]).concat("Logique et maths"),LV=["Facile","Moyen","Difficile","Expert"];

const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const load=(k,d)=>{try{return JSON.parse(localStorage[k])??d}catch(e){return d}},save=(k,v)=>{try{localStorage[k]=JSON.stringify(v)}catch(e){}};
let P=load("ba.p",{name:"",xp:0,games:0,wins:0,good:0,total:0,cat:{},hist:[],rec:{},friends:{},badges:[],done:[],level:1});
let seen=load("ba.seen",[]),S={cats:CATS.map((_,i)=>i),lv:0},rnd=Math.random,G=null,R=null,code="",db,uid,offset=0,ref,view="";
const now=()=>Date.now()+(G&&G.online?offset:0),mix=a=>{for(let i=a.length-1;i>0;i--){let j=rnd()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const norm=s=>s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g,"");

function math(lv){
 const n=m=>2+(rnd()*m|0),m=[9,20,50,90][lv],a=n(m),b=n(m),c=n(9),k=rnd()*4|0;let q,r;
 if(k==0){q=lv<2?`${a} + ${b} × ${c}`:`(${a} + ${b}) × ${c} − ${a}`;r=lv<2?a+b*c:(a+b)*c-a}
 else if(k==1){q=`Suite : ${a}, ${a+b}, ${a+2*b}, ${a+3*b}, …`;r=a+4*b}
 else if(k==2){q=`Suite : ${c}, ${c*2+lv}, ${(c*2+lv)*2+lv}, … (doubler${lv?" puis ajouter "+lv:""})`;r=((c*2+lv)*2+lv)*2+lv}
 else{q=`Dans ${c} ans, j’aurai ${a+c+10} ans. Quel âge avais-je il y a 2 ans ?`;r=a+8}
 const w=new Set([r]);while(w.size<4)w.add(r+(rnd()<.5?-1:1)*n(10));
 return{c:11,q,ans:String(r),o:[...w].map(String)};
}
function pool(c,lv){
 const [,tpl,data]=BANK[c],rows=data.split(";").map(x=>x.split("=")),len=Math.ceil(rows.length/2),from=Math.round((rows.length-len)*lv/3);
 return [...mix(rows.slice(from,from+len)),...mix([...rows.slice(0,from),...rows.slice(from+len)])].map(([k,ans])=>{
  const num=/^\d+$/.test(ans),others=mix([...new Set(rows.map(r=>r[1]).filter(x=>x!==ans&&/^\d+$/.test(x)===num))]);
  if(num){const v=+ans,near=new Set();while(near.size<3){const x=v+(rnd()<.5?-1:1)*(1+(rnd()*(v>100?30:4)|0));if(x>0)near.add(String(x))}others.splice(0,others.length,...near)}
  return{c,q:tpl.replace("#",k).replace("? ?","?"),ans,o:[ans,...others.slice(0,3)],id:norm(k+ans)}});
}
function pick(n,cats,lv,daily){
 const P_={},out=[],used=new Set(),order=mix([...cats]);
 for(let i=0;out.length<n&&i<n*30;i++){
  const c=order[i%order.length];let q;
  if(c==11)q=math(lv);
  else{const l=P_[c]??=pool(c,lv);const age=x=>daily?0:seen.lastIndexOf(x.id)+1;l.sort((a,b)=>age(a)-age(b));q=l.shift()}
  if(!q)continue;q.id??=norm(q.q+q.ans);if(used.has(q.id))continue;used.add(q.id);
  const o=mix(q.o);out.push({id:q.id,c:q.c,q:q.q,a:o,r:o.indexOf(q.ans)});
 }
 return mix(out);
}

function show(html,back="menu"){view=back;$("#app").innerHTML=html+(back?`<button data-a="${back}">Retour</button>`:"");const a=$("#app");a.style.animation="none";a.offsetWidth;a.style.animation=""}
const btn=(a,t,cl="")=>`<button class="${cl}" data-a="${a}">${t}</button>`,row=(a,b)=>`<div class="row"><span>${a}</span><b>${b}</b></div>`;
const level=()=>1+Math.floor(Math.sqrt(P.xp/100));
const V={
home:()=>show(`<h1>BRAIN<br>ARENA</h1><p style="text-align:center">Quiz, énigmes et duels entre amis</p>${btn(P.name?"menu":"create","Jouer","go")}`,""),
create:()=>show(`<h2>Créer votre profil</h2><input id="name" maxlength="16" placeholder="Votre pseudo" value="${esc(P.name)}">${btn("saveName","Enregistrer","go")}`,""),
menu:()=>{stop();show(`<h2>Salut ${esc(P.name)}, niveau ${level()}</h2>${btn("solo","Jouer en solo","go")}${btn("multi","Jouer entre amis","go")}<div class="g">${btn("profile","Profil")}${btn("stats","Statistiques")}${btn("ranking","Classement")}${btn("settings","Paramètres")}</div>`,"")},
solo:()=>show(`<h2>Mode solo</h2>${btn("setup:quick","Quiz rapide (10 questions)","go")}${btn("run:riddle","Série d’énigmes")}${btn("setup:chrono","Défi chrono (temps réduit)")}${btn("run:steps",`Niveau progressif ${P.level}`)}${btn("run:daily","Défi du jour")}<h2>Records</h2>${Object.entries(P.rec).map(([k,v])=>row(k,v+" pts")).join("")||"<p>Jouez une partie pour établir un record.</p>"}`),
setup:m=>{S.mode=m||S.mode;const back=S.mode=="room"?"lobby":"solo";show(`<h2>Catégories</h2><div class="g">${CATS.map((c,i)=>btn("cat:"+i,c,S.cats.includes(i)?"on":"")).join("")}</div>${btn("difficulty","Choisir la difficulté","go")}`,back)},
difficulty:()=>show(`<h2>Difficulté</h2>${LV.map((l,i)=>btn("lv:"+i,l,S.lv==i?"on":"")).join("")}${btn(S.mode=="room"?"launch":"run:"+S.mode,"Lancer la partie","go")}`,"setup"),
multi:()=>{const last=load("ba.room","");show(`<h2>Entre amis</h2>${btn("newroom","Créer une salle privée","go")}${btn("joinscreen","Rejoindre avec un code")}${last?btn("join:"+last,"Reprendre la salle "+esc(last)):""}`)},
joinscreen:()=>show(`<h2>Rejoindre une salle</h2><input id="code" maxlength="5" placeholder="CODE" autocapitalize="characters" value="${esc(new URLSearchParams(location.search).get("salle")||"")}">${btn("join","Rejoindre","go")}`,"multi"),
lobby:()=>{if(!R)return;const host=hostId();show(`<h2>Salle d’attente</h2><div class="code">${code}</div>${btn("invite","Inviter un ami")}${Object.entries(R.players||{}).map(([id,p])=>row(esc(p.name)+(id==host?" (hôte)":""),!p.on?"Absent":p.ready?"Prêt":"Connecté")).join("")}${btn("ready",R.players?.[uid]?.ready?"Je ne suis plus prêt":"Je suis prêt","on")}${host==uid?btn("setup:room","Choisir et lancer","go"):"<p>L’hôte lancera la partie.</p>"}`,"leave")},
profile:()=>show(`<h2>${esc(P.name)}</h2>${row("Niveau",level())}${row("Expérience",P.xp+" XP")}<h2>Badges</h2>${P.badges.map(b=>row(b,"Obtenu")).join("")||"<p>Terminez une partie pour gagner un badge.</p>"}${btn("create","Changer de pseudo")}`),
stats:()=>show(`<h2>Statistiques</h2>${row("Parties",P.games)}${row("Victoires entre amis",P.wins)}${row("Réussite",P.total?Math.round(100*P.good/P.total)+" %":"0 %")}${Object.entries(P.cat).map(([c,[g,t]])=>row(CATS[c],g+"/"+t)).join("")}<h2>Historique</h2>${P.hist.map(h=>row(h[0]+", "+h[1],h[2]+" pts")).join("")||"<p>Aucune partie.</p>"}`),
ranking:async(f="all")=>{const[type,c]=String(f).split("-");let list=[{id:uid,name:P.name,xp:P.xp,cat:P.cat}];
 show("<h2>Classement</h2><p>Chargement…</p>");
 if(db&&uid)try{const s=await db.ref("lb").orderByChild("xp").limitToLast(100).once("value");list=Object.entries(s.val()||{}).map(([id,v])=>({id,...v}))}catch(e){toast("Classement en ligne indisponible")}
 if(view!="menu")return;
 if(type=="friends")list=list.filter(x=>x.id==uid||P.friends[x.id]);
 const val=x=>type=="cat"?(x.cat?.[c]?.[0]||0):x.xp;list.sort((a,b)=>val(b)-val(a));
 show(`<h2>Classement</h2><div class="g">${btn("rank:all","Général")}${btn("rank:friends","Amis")}</div><select id="rc"><option>Par catégorie…</option>${CATS.map((n,i)=>`<option value="${i}" ${c==i?"selected":""}>${n}</option>`).join("")}</select>${list.map((x,i)=>row(i+1+". "+esc(x.name),val(x)+(type=="cat"?" bonnes":" XP"))).join("")}`);
 $("#rc").onchange=e=>V.ranking("cat-"+e.target.value)},
settings:()=>show(`<h2>Paramètres</h2>${btn("sound","Vibrations : "+(load("ba.vib",true)?"oui":"non"))}${btn("forget","Oublier les questions déjà vues")}${btn("reset","Effacer mon profil")}`)
};
function toast(m){const d=document.createElement("p");d.textContent=m;d.style.cssText="position:fixed;bottom:12px;left:12px;right:12px;background:#000d;color:#fff;padding:12px;border-radius:12px;z-index:9";document.body.append(d);setTimeout(()=>d.remove(),3500)}

function solo(mode){
 let n=10,T=20,cats=S.cats,lv=S.lv,daily=false;
 if(mode=="riddle"){cats=[8,9,10];T=30}
 if(mode=="chrono")T=8;
 if(mode=="steps"){cats=CATS.map((_,i)=>i);lv=Math.min(3,(P.level-1)/3|0);T=Math.max(10,22-P.level)}
 if(mode=="daily"){let s=+new Date().toISOString().slice(0,10).replace(/-/g,"");rnd=()=>(s=(s*48271)%2147483647)/2147483647;cats=CATS.map((_,i)=>i);lv=1;daily=true}
 const qs=pick(n,cats,lv,daily);rnd=Math.random;
 const names={quick:"Quiz rapide",riddle:"Énigmes",chrono:"Chrono",steps:"Niveaux",daily:"Défi du jour"};
 play({qs,T,start:Date.now()+1000,g:"s"+Date.now(),mode,name:names[mode]});
}
function play(g){G={my:{},key:"",...g};clearInterval(G.timer);G.timer=setInterval(tick,200);tick()}
function stop(){if(G)clearInterval(G.timer);G=null}
const pts=(q,a,T)=>a&&a.c===q.r?100+Math.round(50*Math.max(0,1-a.ms/(T*1000))):0;
function scores(){
 const ans=R?.answers?.[G.g]||{};
 return Object.entries(G.players).map(([id,name])=>({id,name,s:G.qs.reduce((t,q,i)=>{const a=ans[i]?.[id];return t+pts(q,a&&{c:a.c,ms:a.t-(G.start+i*(G.T+4)*1000)},G.T)},0)})).sort((a,b)=>b.s-a.s);
}
const total=()=>G.qs.reduce((t,q,i)=>t+pts(q,G.my[i],G.T),0);
function tick(){
 if(!G)return;const t=now()-G.start,slot=(G.T+4)*1000;
 if(t<0){if(G.key!="wait"){G.key="wait";show("<h1>Prêts ?</h1>","")}return}
 const i=Math.floor(t/slot);if(i>=G.qs.length)return finish();
 const q=G.qs[i],left=G.T*1000-(t%slot),rev=left<=0,key=i+":"+rev+":"+(G.my[i]?.c);
 if(key!=G.key){G.key=key;const mine=G.my[i];
  show(`<p>Question ${i+1}/${G.qs.length}, ${esc(CATS[q.c])}</p><div class="bar"><i id="time"></i></div><h2 style="margin:18px 0">${esc(q.q)}</h2>${q.a.map((a,k)=>btn("ans:"+k,esc(a),rev?(k==q.r?"ok":mine?.c==k?"no":""):mine?.c==k?"on":"")).join("")}<p>${rev?(mine?.c==q.r?"Bonne réponse, +"+pts(q,mine,G.T):"La réponse était : "+esc(q.a[q.r])):mine?"Réponse envoyée":""}</p>${rev&&G.online?"<h2>Scores</h2>"+scores().map(p=>row(esc(p.name),p.s)).join(""):""}`,G.online?"":"menu");
 }
 const b=$("#time");if(b)b.style.width=Math.max(0,left/(G.T*10))+"%";
}
function answer(k){
 if(!G)return;const t=now()-G.start,slot=(G.T+4)*1000,i=Math.floor(t/slot),ms=t-i*slot;
 if(t<0||ms>=G.T*1000||G.my[i])return;
 G.my[i]={c:k,ms};if(load("ba.vib",true))navigator.vibrate?.(k==G.qs[i].r?40:[80,50,80]);
 if(G.online)ref.child(`answers/${G.g}/${i}/${uid}`).set({c:k,t:0}).catch(()=>{delete G?.my[i];toast("Réponse non envoyée")});
 else G.start-=G.T*1000-ms;
 tick();
}
function finish(){
 const g=G,s=total();let board="",won=false;
 if(g.online){const l=scores();won=l.length>1&&l[0].id==uid&&l[0].s>l[1].s;board=`<h2>${l[1]&&l[0].s==l[1].s?"Égalité !":esc(l[0].name)+" gagne !"}</h2>`+l.map((p,i)=>row(i+1+". "+esc(p.name),p.s+" pts")).join("");Object.keys(g.players).forEach(id=>id!=uid&&(P.friends[id]=1))}
 const good=g.qs.filter((q,i)=>g.my[i]?.c===q.r).length;
 if(!P.done.includes(g.g)){
  P.done=[g.g,...P.done].slice(0,30);P.games++;P.wins+=won;P.good+=good;P.total+=g.qs.length;P.xp+=good*10+(won?50:0);
  g.qs.forEach((q,i)=>{const c=P.cat[q.c]??=[0,0];c[0]+=g.my[i]?.c===q.r;c[1]++;seen.push(q.id)});seen=seen.slice(-600);save("ba.seen",seen);
  P.hist=[[new Date().toLocaleDateString("fr-FR"),g.name,s],...P.hist].slice(0,10);P.rec[g.name]=Math.max(s,P.rec[g.name]||0);
  if(g.mode=="steps"&&good>=7){P.level++;P.xp+=30}
  [["Première partie",1],["Sans faute",good==g.qs.length],["Champion",P.wins>=5],["Habitué",P.games>=25],["Cerveau d’or",P.good>=500]].forEach(([b,ok])=>ok&&!P.badges.includes(b)&&P.badges.push(b));
  save("ba.p",P);publish();
 }
 stop();show(`<h1>${s} pts</h1><p>${good}/${g.qs.length} bonnes réponses</p>${board}${g.online?btn("lobby","Revenir à la salle","go"):btn("run:"+g.mode,"Rejouer","go")}`);
}

function publish(){if(db&&uid&&P.name)db.ref("lb/"+uid).set({name:P.name,xp:P.xp,cat:P.cat}).catch(()=>{})}
const hostId=()=>{const p=R.players||{};return p[R.host]?.on?R.host:Object.keys(p).filter(k=>p[k].on).sort()[0]};
async function join(c,create){
 if(!uid)return toast("Connexion en cours, réessayez");
 c=(c||"").trim().toUpperCase();if(!/^[A-Z2-9]{5}$/.test(c))return toast("Le code contient 5 caractères");
 try{
  const r=db.ref("rooms/"+c);
  if(create)await r.child("host").set(uid);else if(!(await r.child("host").once("value")).exists())return toast("Salle introuvable");
  leave();code=c;ref=r;save("ba.room",c);
  const me=ref.child("players/"+uid);await me.update({name:P.name,ready:false,on:true});
  ref.on("value",s=>{R=s.val();if(!R)return;const g=R.game;
   if(g&&g.id!=G?.g&&!P.done.includes(g.id)&&offset+Date.now()<g.start+g.qs.length*(g.T+4)*1000){
    const my={};g.qs.forEach((q,i)=>{const a=R.answers?.[g.id]?.[i]?.[uid];if(a)my[i]={c:a.c,ms:a.t-(g.start+i*(g.T+4)*1000)}});
    play({qs:g.qs,T:g.T,start:g.start,g:g.id,players:g.players,online:true,name:"Salle privée",my})}
   else if(!G&&view=="leave")V.lobby()},()=>toast("Accès à la salle refusé"));
  view="leave";ref.once("value",()=>{if(!G)V.lobby()});
 }catch(e){toast("Erreur : "+e.message)}
}
function leave(){if(ref){ref.off();ref.child("players/"+uid+"/on").set(false)}ref=R=null}
function launch(){
 const players={};Object.entries(R?.players||{}).forEach(([id,p])=>{if(p.on&&(p.ready||id==uid))players[id]=p.name});
 if(Object.keys(players).length<2)return toast("Il faut au moins 2 joueurs prêts");
 const T=20,start=Math.round(now()+offset+4000),qs=pick(10,S.cats,S.lv);
 ref.child("game").set({id:"g"+start,start,T,qs,players}).catch(e=>toast(e.message));view="leave";
}

document.addEventListener("click",e=>{
 const b=e.target.closest("[data-a]");if(!b)return;const[a,x]=b.dataset.a.split(":");
 if(a=="saveName"){const n=$("#name").value.trim();if(!n)return toast("Choisissez un pseudo");P.name=n;save("ba.p",P);publish();V.menu();if(new URLSearchParams(location.search).get("salle"))V.joinscreen()}
 else if(a=="cat"){const i=+x;S.cats=S.cats.includes(i)?S.cats.filter(c=>c!=i):[...S.cats,i];if(!S.cats.length)S.cats=[i];V.setup()}
 else if(a=="lv"){S.lv=+x;V.difficulty()}
 else if(a=="run"){stop();solo(x)}
 else if(a=="ans")answer(+x);
 else if(a=="rank")V.ranking(x);
 else if(a=="newroom")join(Array.from({length:5},()=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.random()*32|0]).join(""),true);
 else if(a=="join")join(x||$("#code").value);
 else if(a=="ready")ref.child(`players/${uid}/ready`).set(!R.players[uid].ready);
 else if(a=="launch")launch();
 else if(a=="leave"){leave();save("ba.room","");V.menu()}
 else if(a=="lobby"){view="leave";V.lobby()}
 else if(a=="invite"){const url=location.origin+location.pathname+"?salle="+code;navigator.share?navigator.share({title:"BRAIN ARENA",text:"Code : "+code,url}).catch(()=>{}):navigator.clipboard.writeText(url).then(()=>toast("Lien copié"))}
 else if(a=="sound"){save("ba.vib",!load("ba.vib",true));V.settings()}
 else if(a=="forget"){seen=[];save("ba.seen",seen);toast("Historique des questions effacé")}
 else if(a=="reset"){if(confirm("Effacer votre profil sur ce téléphone ?")){localStorage.removeItem("ba.p");localStorage.removeItem("ba.seen");location.reload()}}
 else V[a]?.(x);
});

// Liaison avec le serveur (server.js)
let secret=load("ba.secret","");if(!secret){secret=Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,"0")).join("");save("ba.secret",secret)}
let lost=false;
async function api(op,path,value){
 const t0=Date.now();let d;
 try{d=await(await fetch("/api",{method:"POST",body:JSON.stringify({secret,op,path,value})})).json()}
 catch(e){if(!lost)toast("Connexion perdue, reconnexion…");lost=true;throw new Error("serveur injoignable")}
 lost=false;offset=d.now-(t0+Date.now())/2;uid=d.uid;
 if(d.error)throw new Error(d.error);return d.value;
}
const watch={},snap=v=>({val:()=>v,exists:()=>v!=null});
function node(path){return{
 child:p=>node(path+"/"+p),set:v=>api("set",path,v),update:v=>api("update",path,v),
 once:async(_,ok)=>{const s=snap(await api("get",path));ok?.(s);return s},
 on(_,cb){this.off();const w=watch[path]={};let last;const loop=async()=>{try{const v=await api("get",path),j=JSON.stringify(v);if(watch[path]!==w)return;if(j!==last){last=j;cb(snap(v))}}catch(e){}if(watch[path]===w)setTimeout(loop,1000)};loop()},
 off(){delete watch[path]},onDisconnect:()=>({update(){}}),orderByChild(){return this},limitToLast(){return this}
}}
async function online(){
 try{await api("get","lb");db={ref:node};publish()}catch(e){setTimeout(online,5000)}
}
V.home();online();
</script>
</body>
</html>
FIN_PAGE*/
