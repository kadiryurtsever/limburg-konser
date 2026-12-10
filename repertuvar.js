"use strict";
const byId = id => document.getElementById(id);
const make = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
const key = "limburg-konser-prova-v1";
let changes = { edits: {}, extra: [], notes: {} };
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved && saved.edits && Array.isArray(saved.extra) && saved.notes) changes = saved;
} catch { /* The catalog also works with browser storage disabled. */ }
let base = JSON.parse(byId("catalog").textContent);
const requestedSong = new URLSearchParams(location.search).get("sarki");
let active = base.find(s=>s.id===requestedSong)?.id || base[0].id;
let filter = "all";
let font = 2.6;
let dialogAction;
const fold = s => s.toLocaleLowerCase("tr").replaceAll("ı","i").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const songs = () => [...base,...changes.extra].map(song => ({...song,...changes.edits[song.id]}));
const current = () => songs().find(song => song.id === active);
const visible = () => {
  const term = fold(byId("find").value.trim());
  return songs().filter(s =>
    (filter !== "stage" || s.sozler.length) && (filter !== "notes" || changes.notes[s.id]) &&
    fold([s.baslik,s.surum,s.icraciNotu,s.ton,s.makam,s.sahneNotu,...s.sozler.flat()].filter(Boolean).join(" ")).includes(term)
  );
};
function notify(message) {
  const el = byId("toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => { el.hidden = true; },4000);
}
function persist() {
  try { localStorage.setItem(key,JSON.stringify(changes)); }
  catch { notify("Tarayıcı kayda izin vermedi. Değişiklikler yalnızca bu oturumda."); }
}
function link(text,url,cls) {
  const a = make("a",text,cls);
  a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
  return a;
}
function drawList() {
  const list = byId("list");
  list.replaceChildren();
  const all = songs();
  const found = visible();
  byId("count").textContent = found.length === all.length ? all.length + " parça" : found.length + " / " + all.length;
  for (const song of found) {
    const b = make("button",undefined,"item");
    b.setAttribute("aria-current",String(song.id === active));
    b.append(make("span",String(all.findIndex(s=>s.id===song.id)+1).padStart(2,"0"),"idx"),make("span",song.baslik));
    b.onclick = () => choose(song.id);
    list.append(b);
  }
  if (!found.length) list.append(make("p","Bu seçimde şarkı bulunamadı.","minor"));
  const i = found.findIndex(s=>s.id===active);
  byId("prev").disabled = i<=0;
  byId("next").disabled = i<0 || i>=found.length-1;
}
function choose(id) {
  active = id;
  document.body.classList.remove("browse");
  byId("card").hidden=false;
  draw();
  document.querySelector(".reader").scrollTop = 0;
  byId("list").querySelector('[aria-current=true]')?.scrollIntoView({block:"nearest"});
}
const audioPlayer = byId("backingAudio");
const karaoke = createKaraoke();
function showBackingTrack(song) {
  karaoke.select(song);
  const src = song?.sesDosyasi;
  byId("backingTrack").hidden = !src;
  if (src) byId("trackLabel").textContent = song.eslikAdi || "Şarkı eşliği";
  if ((src || null) === audioPlayer.getAttribute("src")) return;
  audioPlayer.pause();
  if (src) audioPlayer.setAttribute("src",src);
  else audioPlayer.removeAttribute("src");
  audioPlayer.load();
}
function seekTrack(seconds) {
  if (Number.isFinite(audioPlayer.duration)) {
    audioPlayer.currentTime = Math.max(0,Math.min(audioPlayer.duration,audioPlayer.currentTime + seconds));
  }
}
byId("rewindTrack").onclick = () => seekTrack(-10);
byId("forwardTrack").onclick = () => seekTrack(10);
byId("stopTrack").onclick = () => {
  audioPlayer.pause();
  audioPlayer.currentTime = 0;
};
function draw() {
  drawList();
  const s = current();
  showBackingTrack(byId("card").hidden ? null : s);
  if (!s) return;
  const i = songs().findIndex(song=>song.id===active)+1;
  byId("position").textContent = i + " / " + songs().length;
  byId("state").textContent = changes.notes[active] ? "Düzeltme istendi" :
    (s.sozler.length ? "Sözleri yüklü" : s.sozGorunumu ? "Çevrimiçi sözler" : "Söz bekleniyor");
  byId("title").textContent = s.baslik;
  byId("version").textContent = s.surum || "";
  byId("version").hidden = !s.surum;
  const meta = byId("metadata"); meta.replaceChildren();
  for (const val of [s.ton && "Ton · "+s.ton,s.makam && "Makam · "+s.makam,s.icraciNotu]) {
    if (val) meta.append(make("span",val));
  }
  byId("note").textContent = [s.sahneNotu,changes.notes[active] && "Düzeltme · "+changes.notes[active]].filter(Boolean).join(" ");
  byId("note").hidden = !byId("note").textContent;
  byId("stage").disabled = !s.sozler.length && !s.sozGorunumu;
  const lyrics = byId("lyrics");
  if (s.sozler.length || !s.sozGorunumu || lyrics.firstElementChild?.getAttribute("src") !== s.sozGorunumu) {
    lyrics.replaceChildren();
  }
  for (const [k,block] of s.sozler.entries()) {
    if (s.bolumBasliklari?.[k]) lyrics.append(make("h3",s.bolumBasliklari[k],"group-title"));
    lyrics.append(make("p",block.join("\n"),"stanza"));
  }
  if (!s.sozler.length && s.sozGorunumu && !lyrics.firstElementChild) {
    const frame = make("iframe", undefined, "song-sheet");
    frame.title = s.baslik + " · Şarkı sözleri";
    frame.referrerPolicy = "no-referrer";
    if (!new URL(s.sozGorunumu).pathname.endsWith(".pdf")) {
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    }
    frame.src = s.sozGorunumu;
    lyrics.append(frame);
  }
  if (s.akis) {
    lyrics.querySelector("details")?.remove();
    const details=make("details"); details.open=true;
    details.append(make("summary","Onaylanan kayıt için sahne akışı"));
    const ol=make("ol",undefined,"flow");
    for (const step of s.akis) ol.append(make("li",step.bolum || (step.kita+". kıta · "+step.konu+" · giriş ×"+step.girisTekrari+", kapanış ×"+step.kapanisTekrari)));
    details.append(ol); lyrics.append(details);
  }
  const sources=byId("sources"); sources.replaceChildren();
  if (s.sozKaynagi) sources.append(link(s.id==="ham-cokelek"?"Atilla Taş yorumunun sözleri":"Söz kaynağı",s.sozKaynagi));
  if (s.referansKayit) sources.append(link("Referans kaydı",s.referansKayit));
  if (s.eslikKaynagi) sources.append(link("Karaoke kaynağı",s.eslikKaynagi));
  if (s.akisKaynagi) sources.append(link("Tekrar düzeni",s.akisKaynagi));
  for (const credit of s.atiflar || []) {
    const p=make("p",undefined,"minor");
    p.append(link(credit.ad,credit.url)," · "+credit.katki+" · ",link(credit.lisans,credit.lisansUrl)," · Sahne için biçimlendirildi.");
    sources.append(p);
  }
}
function refreshFilter() {
  const found=visible();
  if (found.length && !found.some(s=>s.id===active)) {
    active=found[0].id;
    document.querySelector(".reader").scrollTop=0;
  }
  byId("card").hidden=!found.length;
  draw();
  if (!found.length) byId("position").textContent="0 sonuç";
}
function move(by) {
  const found=visible();
  const i=found.findIndex(s=>s.id===active);
  if (i>=0 && found[i+by]) choose(found[i+by].id);
}
function stage(on) {
  document.body.classList.toggle("perform",on);
  byId("stageTools").hidden=!on;
  document.querySelector(".reader").scrollTop=0;
  (on?byId("exit"):byId("stage")).focus();
}
function openDialog(title,button,action) {
  byId("dialogTitle").textContent=title;
  byId("save").textContent=button;
  byId("fields").replaceChildren();
  dialogAction=action;
}
function field(label,name,value,multiline=false,required=false) {
  const wrap=make("label",label);
  const input=make(multiline?"textarea":"input");
  input.name=name; input.value=value || ""; input.required=required;
  if (name==="lyrics") input.rows=9;
  wrap.append(input); byId("fields").append(wrap);
}
function editor(isNew) {
  const s=isNew?{sozler:[]}:current();
  const initial=s.sozler.map(b=>b.join("\n")).join("\n\n");
  openDialog(isNew?"Şarkı ekle":"Şarkıyı düzenle","Bu cihazda kaydet",data=>{
    const name=data.get("title").trim();
    if (!name) {notify("Şarkı adını gir.");return false;}
    const fields={baslik:name,ton:data.get("tone").trim(),makam:data.get("mode").trim(),icraciNotu:data.get("people").trim()};
    const txt=data.get("lyrics").trim();
    if (isNew || txt!==initial) {
      fields.sozler=txt?txt.split(/\n\s*\n/).map(b=>b.split("\n").map(v=>v.trim()).filter(Boolean)):[];
      fields.bolumBasliklari={};
      fields.sozDurumu=txt?"Yerel sahne metni":"Tam metin bekleniyor";
    }
    if (isNew) {
      active="yerel-"+crypto.randomUUID();
      changes.extra.push({id:active,...fields});
    } else changes.edits[s.id]={...changes.edits[s.id],...fields};
    persist(); resetFilters(); choose(active);
  });
  field("Şarkı adı","title",s.baslik,false,true); field("Ton","tone",s.ton);
  field("Makam","mode",s.makam); field("Kim söyleyecek?","people",s.icraciNotu);
  field("Sahne sözleri · Kıtalar arasında boş satır bırak","lyrics",initial,true);
  byId("dialog").showModal();
}
function resetFilters() {
  filter="all"; byId("find").value="";
  for (const b of byId("filters").children) b.setAttribute("aria-pressed",String(b.dataset.filter===filter));
}
byId("flag").onclick=()=>{
  const s=current();
  openDialog(s.baslik+" · Düzeltme","Notu kaydet",data=>{
    const value=data.get("fix").trim();
    if (value) changes.notes[s.id]=value; else delete changes.notes[s.id];
    persist(); refreshFilter();
  });
  field("Neyi değiştirelim?","fix",changes.notes[s.id],true);
  byId("dialog").showModal();
};
byId("review").onclick=()=>{
  const notes=songs().map((s,i)=>changes.notes[s.id] && (i+1)+". "+s.baslik+" — "+changes.notes[s.id]).filter(Boolean);
  openDialog("Düzeltme notları","Kapat",()=>{});
  if (notes.length) {
    field("Sohbette paylaşmak için notları kopyala","summary",notes.join("\n\n"),true);
    byId("fields").querySelector("textarea").readOnly=true;
  } else byId("fields").append(make("p","Bir şarkıyı açıp “Düzeltme notu” ile istediğin değişikliği yazabilirsin."));
  byId("dialog").showModal();
};
byId("form").onsubmit=e=>{
  e.preventDefault();
  if (dialogAction(new FormData(e.target))!==false) byId("dialog").close();
};
byId("closeDialog").onclick=()=>byId("dialog").close();
byId("edit").onclick=()=>editor(false); byId("add").onclick=()=>editor(true);
byId("prev").onclick=()=>move(-1); byId("next").onclick=()=>move(1);
byId("find").oninput=refreshFilter;
byId("filters").onclick=e=>{
  if (!e.target.dataset.filter) return;
  filter=e.target.dataset.filter;
  for (const b of byId("filters").children) b.setAttribute("aria-pressed",String(b===e.target));
  refreshFilter();
};
byId("mobileList").onclick=()=>{document.body.classList.add("browse");byId("find").focus();};
byId("stage").onclick=()=>stage(true); byId("exit").onclick=()=>stage(false);
for (const [id,delta] of [["smaller",-.2],["larger",.2]]) byId(id).onclick=()=>{
  font=Math.max(1.3,Math.min(5.5,font+delta));
  document.documentElement.style.setProperty("--size",font+"rem");
  document.documentElement.style.setProperty("--sheet-zoom",String(font/2));
};
document.addEventListener("keydown",e=>{
  if (byId("dialog").open || byId("karaokeRoom").open || ["INPUT","TEXTAREA","AUDIO"].includes(e.target.tagName)) return;
  if (document.body.classList.contains("perform")) {
    if (e.key==="Escape") stage(false);
    if (["PageDown","PageUp"].includes(e.key)) {
      e.preventDefault(); const r=document.querySelector(".reader");r.scrollBy(0,(e.key==="PageDown"?1:-1)*r.clientHeight*.8);
    }
  } else if (e.key==="ArrowLeft") move(-1);
  else if (e.key==="ArrowRight") move(1);
});
draw();
