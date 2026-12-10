"use strict";

function createKaraoke() {
  const room = byId("karaokeRoom");
  const audio = byId("karaokeAudio");
  const linesBox = byId("karaokeLines");
  const publishBox = byId("karaokePublish");
  const message = byId("karaokeMessage");
  const api = "https://api.github.com/repos/kadiryurtsever/limburg-konser/contents/";
  const memory = new Map();
  let song, published, shared, draft, rows, buttons, mode, timeline, currentIndex;
  let busy = false;
  let sessionToken = "";
  let loadFailed = false;

  const path = id => "karaoke/" + encodeURIComponent(id) + ".json";
  const storageKey = id => "limburg-karaoke-v1/" + id;
  function encode(value) {
    return btoa(Array.from(new TextEncoder().encode(JSON.stringify(value)), b => String.fromCharCode(b)).join(""));
  }
  function decode(value) {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value), c => c.charCodeAt(0))));
  }
  function valid(sheet, track) {
    return sheet?.track === track && Array.isArray(sheet.events) && sheet.events.every(c =>
      Number.isSafeInteger(c.ms) && c.ms >= 0 && Number.isInteger(c.line) && typeof c.text === "string" && c.text.length);
  }
  function readDraft(s) {
    try {
      const saved = memory.get(s.id) || JSON.parse(localStorage.getItem(storageKey(s.id)));
      return valid(saved,s.sesDosyasi) ? saved : null;
    } catch { return null; }
  }
  function storeDraft() {
    memory.set(song.id,draft);
    try { localStorage.setItem(storageKey(song.id),JSON.stringify(draft)); return true; }
    catch { return false; }
  }
  function sharedSheet(s) {
    if (new URLSearchParams(location.search).get("sarki") !== s.id || !location.hash.startsWith("#karaoke=")) return null;
    try {
      const [track, marks] = decode(decodeURIComponent(location.hash.slice("#karaoke=".length)));
      const lyrics = base.find(item => item.id === s.id).sozler.flat();
      const events = marks.map(([ms, line, text]) => ({ms, line, text:text ?? lyrics[line]}));
      const sheet = {track,events};
      return valid(sheet,s.sesDosyasi) ? sheet : null;
    } catch { return null; }
  }
  function playable() {
    return shared || (draft?.saved && draft.events.length ? draft : published);
  }
  function refreshCard() {
    const hasLyrics = Boolean(song?.sozler?.some(verse => verse.length));
    byId("karaokeEdit").textContent = hasLyrics ? "Karaoke edit modu" : "Söz ekle";
    const ready = Boolean(playable()?.events.length);
    byId("karaokeListen").disabled = !ready;
    byId("karaokeState").textContent = shared ? "Paylaşılan karaoke kaydı" :
      draft?.saved && draft.events.length ? "Bu cihazdaki zamanlama hazır" :
      published?.events.length ? "Karaoke hazır" : loadFailed ? "Ortak zamanlama yüklenemedi." :
      draft?.events.length ? "Bu cihazda düzenleme taslağın var." :
      hasLyrics ? "İlk zamanlamayı edit modunda oluştur." : "Zamanlama için önce sözleri ekle.";
  }
  async function select(s) {
    const supported = Boolean(s?.sesDosyasi);
    byId("karaokeActions").hidden = !supported;
    if (!supported) { song = null; return; }
    if (song?.id === s.id && song.sesDosyasi === s.sesDosyasi) { song = s; refreshCard(); return; }
    song = s; published = null; loadFailed = false;
    draft = readDraft(s); shared = sharedSheet(s);
    refreshCard();
    byId("karaokeEdit").disabled = true;
    try {
      const response = await fetch(path(s.id),{cache:"no-store"});
      if (response.status !== 404) {
        if (!response.ok) throw Error();
        const sheet = await response.json();
        if (!valid(sheet,s.sesDosyasi)) throw Error();
        if (song?.id === s.id) published = sheet;
      }
    } catch { if (song?.id === s.id) loadFailed = true; }
    if (song?.id === s.id) { byId("karaokeEdit").disabled = false; refreshCard(); }
  }
  function time(ms) {
    const secs = Math.floor(ms / 1000);
    return Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2,"0");
  }
  function openMode(edit) {
    if (!song || busy) return;
    byId("backingAudio").pause();
    mode = edit ? "edit" : "play";
    rows = song.sozler.flat();
    room.classList.toggle("playing",!edit);
    byId("karaokeHeading").textContent = song.baslik;
    byId("karaokeMode").textContent = edit ? "Karaoke edit modu" : "Karaoke";
    linesBox.hidden = !edit;
    byId("karaokeScreen").hidden = edit;
    byId("karaokeTools").hidden = !edit;
    byId("karaokeFull").hidden = edit || !room.requestFullscreen || !document.fullscreenEnabled;
    publishBox.hidden = true;
    byId("karaokeUseLatest").hidden = true;
    message.textContent = "";
    audio.src = song.sesDosyasi;
    if (!room.open) room.showModal();
    if (edit) {
      draft ??= {track:song.sesDosyasi, revision:published?.revision ?? null, saved:false,
        events:(published?.events || []).map(c => ({...c}))};
      buildLines();
      updateLines(false);
      message.textContent = "Her satır başladığında dokun. Nakarat tekrarlanınca aynı satıra yeniden dokunabilirsin.";
    } else {
      timeline = [...playable().events].sort((a,b) => a.ms - b.ms);
      currentIndex = null;
      renderScreen();
    }
    audio.play().catch(() => { if (room.open && audio.paused) message.textContent = "Başlamak için ses oynatıcısında oynata bas."; });
  }
  function buildLines() {
    linesBox.inert = false;
    linesBox.replaceChildren();
    buttons = [];
    for (const verse of song.sozler) {
      const block = make("div",undefined,"cue-block");
      for (const text of verse) {
        const index = buttons.length;
        const button = make("button",undefined,"cue-line");
        button.append(make("span",text),make("small"));
        button.onclick = () => mark(index);
        buttons.push(button);
        block.append(button);
      }
      linesBox.append(block);
    }
  }
  function updateLines(scroll) {
    const counts = new Map();
    for (const c of draft.events) {
      const stats = counts.get(c.line) || {count:0};
      stats.count++; stats.ms = c.ms; counts.set(c.line,stats);
    }
    const next = (draft.events.at(-1)?.line ?? -1) + 1;
    buttons.forEach((b,i) => {
      const stats = counts.get(i);
      b.dataset.marked = String(Boolean(stats));
      b.dataset.next = String(i === next);
      b.lastChild.textContent = stats ? (stats.count > 1 ? stats.count + "× · " : "") + time(stats.ms) : "";
    });
    if (scroll) buttons[next]?.scrollIntoView({block:"nearest"});
    for (const id of ["karaokeUndo","karaokeSave","karaokeClear"]) byId(id).disabled = !draft.events.length;
  }
  function changed() {
    draft.saved = false;
    const stored = storeDraft();
    updateLines(true);
    refreshCard();
    message.textContent = draft.events.length + " işaret" + (stored ? "" : " · Taslak yalnızca bu sekmede tutuluyor.");
  }
  function mark(line) {
    if (!publishBox.hidden || busy) return;
    if (audio.paused || audio.ended || !audio.readyState) {
      message.textContent = "İşaretlemek için önce kaydı oynat."; return;
    }
    draft.events.push({ms:Math.round(audio.currentTime * 1000),line,text:rows[line]});
    changed();
  }
  const screen = byId("karaokeScreen");
  const nowLine = byId("karaokeNow");
  const nextLine = byId("karaokeNext");
  const leavingLine = byId("karaokeLeaving");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function stopRoll() {
    for (const effect of screen.getAnimations({subtree:true})) effect.cancel();
    leavingLine.textContent = "";
    leavingLine.hidden = true;
  }
  function renderScreen(event) {
    if (mode !== "play") return;
    const ms = audio.currentTime * 1000;
    let i = timeline.length - 1;
    while (i >= 0 && timeline[i].ms > ms) i--;
    const key = audio.ended ? "end" : i;
    const seeking = audio.seeking || event?.type === "seeking" || event?.type === "seeked";
    if (key === currentIndex) {
      if (seeking) stopRoll();
      return;
    }
    const roll = typeof currentIndex === "number" && key === currentIndex + 1 &&
      !seeking && !audio.paused && !reducedMotion.matches;
    stopRoll();
    if (roll) {
      const old = nowLine.getBoundingClientRect();
      leavingLine.style.top = (old.top - screen.getBoundingClientRect().top + screen.scrollTop) + "px";
      leavingLine.style.width = old.width + "px";
      leavingLine.textContent = nowLine.textContent;
    }
    const preview = roll && nextLine.getBoundingClientRect();
    currentIndex = key;
    nowLine.textContent = audio.ended ? "Şarkı bitti" : i < 0 ? "Müzik girişi" : timeline[i].text;
    nextLine.textContent = audio.ended ? "" : timeline[i + 1]?.text || "";
    if (!roll) return;

    // Start the active line at the preview's former center, including wrapped lines.
    const activeBox = nowLine.getBoundingClientRect();
    const rise = Math.max(0,preview.top + preview.height/2 - activeBox.top - activeBox.height/2);
    const scale = parseFloat(getComputedStyle(nextLine).fontSize) / parseFloat(getComputedStyle(nowLine).fontSize);
    const remaining = ((timeline[i + 1]?.ms ?? Infinity) - ms) / audio.playbackRate;
    const timing = {duration:Math.min(460,remaining),easing:"cubic-bezier(.22,.68,.23,1)"};
    leavingLine.hidden = false;
    leavingLine.animate([{opacity:1,transform:"translateY(0)"},{opacity:0,transform:"translateY(-" + rise + "px)"}],timing);
    nowLine.animate([{transform:"translateY(" + rise + "px) scale(" + scale + ")",color:getComputedStyle(nextLine).color},
      {transform:"none",color:getComputedStyle(nowLine).color}],timing);
    nextLine.animate([{opacity:0,transform:"translateY(90%)"},{opacity:1,transform:"none"}],timing);
  }
  let animation;
  function animate() {
    cancelAnimationFrame(animation);
    if (!room.open || mode !== "play") return;
    renderScreen();
    if (!audio.paused) animation = requestAnimationFrame(animate);
  }
  audio.addEventListener("playing",animate);
  for (const event of ["timeupdate","seeking","seeked","pause","ended"]) audio.addEventListener(event,renderScreen);
  audio.addEventListener("ended",() => {
    if (mode === "edit") message.textContent = "Şarkı bitti. Zamanlamayı kaydedebilirsin.";
  });
  function close() {
    if (busy) return;
    room.close();
  }
  room.addEventListener("cancel",e => { if (busy) e.preventDefault(); });
  room.addEventListener("close",() => {
    stopRoll();
    mode = null; audio.pause(); audio.removeAttribute("src"); audio.load();
    cancelAnimationFrame(animation);
    byId("karaokeToken").value = "";
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    refreshCard();
  });
  byId("karaokeClose").onclick = close;
  byId("karaokeEdit").onclick = () => {
    if (song?.sozler?.some(verse => verse.length)) openMode(true);
    else byId("edit").click();
  };
  byId("karaokeListen").onclick = () => openMode(false);
  byId("karaokeFull").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen();
    } catch { message.textContent = "Tarayıcı tam ekrana geçemedi."; }
  };
  document.addEventListener("fullscreenchange",() => {
    byId("karaokeFull").textContent = document.fullscreenElement ? "Tam ekrandan çık" : "Tam ekran";
  });
  byId("karaokeUndo").onclick = () => { draft.events.pop(); changed(); };
  byId("karaokeClear").onclick = () => {
    if (!confirm("Bu çalışmadaki tüm işaretler silinsin mi?")) return;
    draft.events = []; audio.currentTime = 0; changed();
    audio.play().catch(() => {});
  };
  byId("karaokeSave").onclick = () => {
    audio.pause();
    draft.saved = true;
    const stored = storeDraft();
    refreshCard();
    publishBox.hidden = false;
    linesBox.inert = true;
    byId("karaokeTools").hidden = true;
    message.textContent = stored ? "Bu cihazda kaydedildi. Herkesin şarkı sayfasından açabilmesi için yayımla." :
      "Bu sekmede hazır. Saklamak için yayımla veya oynatma linkini kopyala.";
    if (sessionToken) publish(); else byId("karaokeToken").focus();
  };
  byId("karaokePreview").onclick = () => { shared = null; openMode(false); };
  byId("karaokeShare").onclick = async () => {
    const original = base.find(s => s.id === song.id).sozler.flat();
    const marks = draft.events.map(c => original[c.line] === c.text ? [c.ms,c.line] : [c.ms,c.line,c.text]);
    const url = new URL(location.pathname,location.origin);
    url.searchParams.set("sarki",song.id);
    url.hash = "karaoke=" + encodeURIComponent(encode([draft.track,marks]));
    try { await navigator.clipboard.writeText(url.href); message.textContent = "Oynatma linki kopyalandı."; }
    catch { window.prompt("Oynatma linkini kopyala",url.href); }
  };
  async function publish() {
    if (busy) return;
    const token = byId("karaokeToken").value.trim() || sessionToken;
    if (!token) { message.textContent = "Yayımlamak için GitHub yayın anahtarını gir."; return; }
    busy = true;
    const controls = [...publishBox.querySelectorAll("input,button"),byId("karaokeClose")];
    controls.forEach(b => b.disabled = true);
    message.textContent = "Zamanlama yayımlanıyor…";
    const headers = {Authorization:"Bearer " + token,Accept:"application/vnd.github+json"};
    const endpoint = api + path(song.id);
    try {
      const res = await fetch(endpoint + "?ref=main",{headers,cache:"no-store",redirect:"error"});
      let sha, revision = null;
      if (res.ok) {
        const file = await res.json();
        sha = file.sha;
        const latest = decode(file.content);
        if (!valid(latest,song.sesDosyasi)) throw Error("track");
        revision = latest.revision;
        if (revision !== draft.revision) {
          published = latest;
          byId("karaokeUseLatest").hidden = false;
        }
      } else if (res.status !== 404) throw Error(String(res.status));
      if (revision !== draft.revision) throw Error("409");
      const sheet = {track:draft.track,revision:crypto.randomUUID(),events:[...draft.events].sort((a,b) => a.ms-b.ms)};
      const write = await fetch(endpoint,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},redirect:"error",
        body:JSON.stringify({branch:"main",sha,message:"Karaoke zamanlaması · " + song.baslik,content:encode(sheet)})});
      if (!write.ok) throw Error(String(write.status));
      sessionToken = token; published = sheet; shared = null;
      draft = null;
      memory.delete(song.id);
      try { localStorage.removeItem(storageKey(song.id)); } catch {}
      refreshCard();
      byId("karaokeToken").value = "";
      publishBox.hidden = true;
      linesBox.inert = true;
      message.textContent = "Yayımlandı. GitHub Pages güncellenince herkes şarkı sayfasından oynatabilir.";
    } catch (e) {
      sessionToken = "";
      message.textContent = e.message === "409" || e.message === "422" ?
        "Ortak kayıt değişti. Taslağın korunuyor. Oynatma linkini kopyalayabilirsin." :
        "Yayımlanamadı. Bağlantıyı ve anahtarın depo yazma iznini kontrol edip tekrar dene.";
    } finally { busy = false; controls.forEach(b => b.disabled = false); }
  }
  byId("karaokeSend").onclick = publish;
  byId("karaokeUseLatest").onclick = () => {
    if (!confirm("Bu cihazdaki işaretler ortak sürümle değiştirilsin mi?")) return;
    draft = {...published,saved:false,events:published.events.map(c => ({...c}))};
    storeDraft(); refreshCard(); openMode(true);
  };
  return {select};
}
