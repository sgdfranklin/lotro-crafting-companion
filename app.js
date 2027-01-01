(() => {
const KEY = "lotro-crafting-companion-v1";
const uid = () => Math.random().toString(36).slice(2,10);
const TIER_DATA = {
  1:{name:"Apprentice",proficiency:200,mastery:400},
  2:{name:"Journeyman",proficiency:280,mastery:560},
  3:{name:"Expert",proficiency:360,mastery:720},
  4:{name:"Artisan",proficiency:440,mastery:880},
  5:{name:"Master",proficiency:520,mastery:1040},
  6:{name:"Supreme",proficiency:600,mastery:1200},
  7:{name:"Westfold",proficiency:680,mastery:1360}
};
const tierLabel = tier => `${TIER_DATA[tier]?.name || "Unknown"} - Tier ${tier}`;

const defaultState = () => ({
  version:1,
  characters:[
    {id:"thul",name:"Thul",level:54,className:"Hunter",notes:"Primary gatherer and support crafter.",professions:[
      {id:uid(),name:"Forester",role:"support",tier:"",active:false},
      {id:uid(),name:"Woodworker",role:"support",tier:"",active:false},
      {id:uid(),name:"Tailor",role:"support",tier:"",active:false}
    ]},
    {id:"skar",name:"Skarding",level:41,className:"Dwarf Champion",notes:"Primary crafting progression character.",professions:[
      {id:uid(),name:"Metalsmith",role:"progression",tier:"",active:true},
      {id:uid(),name:"Weaponsmith",role:"progression",tier:"",active:true},
      {id:uid(),name:"Jeweller",role:"progression",tier:"",active:true}
    ]},
    {id:"gliclo",name:"Gliclo",level:13,className:"Hobbit Burglar",notes:"Prospecting is maintained mainly to gather lower-tier materials for other characters.",professions:[
      {id:uid(),name:"Farmer",role:"progression",tier:"Tier 2",active:true},
      {id:uid(),name:"Cook",role:"progression",tier:"Tier 2",active:true},
      {id:uid(),name:"Prospector",role:"utility",tier:"",active:false}
    ]},
    {id:"cathiath",name:"Cathiath",className:"Man Lore-master",notes:"Add professions when ready.",professions:[]}
  ],
  materials:[],
  transfers:[],
  projects:[],
  farming:{characterId:"gliclo",professionId:null,tier:"Tier 3",target:1080,fieldXp:6,cropXp:4,minYield:1,fields:0,harvested:0,processed:0,starting:0,selectedYield:3,history:[]}
});
let state;
try { state = JSON.parse(localStorage.getItem(KEY)) || defaultState(); } catch { state = defaultState(); }
// Safe roster migration: add missing professions and tier-anvil progress fields
// without overwriting existing user data.
const savedThul = state.characters?.find(c => c.id === "thul" || c.name?.toLowerCase() === "thul");
if (savedThul) {
  if (savedThul.id === "thul" || savedThul.name?.toLowerCase() === "thul") savedThul.name = "Thulolleg";
  savedThul.professions ||= [];
  if (!savedThul.professions.some(p => p.name?.toLowerCase() === "prospector")) {
    savedThul.professions.push({id:uid(),name:"Prospector",role:"support",tier:"",proficiency:0,mastery:0,active:false});
  }
}
state.characters?.forEach(c => {
  if (c.id === "skar") {
    if (c.name === "Skar") c.name = "Skarding";
    if (c.className === "Champion") c.className = "Dwarf Champion";
    if (c.level === undefined || c.level === null || c.level === "") c.level = 41;
  }
  if (c.id === "thul" && (c.level === undefined || c.level === null || c.level === "")) c.level = 54;
  if (c.id === "gliclo" && (c.level === undefined || c.level === null || c.level === "")) c.level = 13;
});
state.characters?.forEach(c => c.professions?.forEach(p => {
  if (p.proficiency === undefined) p.proficiency = 0;
  if (p.mastery === undefined) p.mastery = 0;
  const oldTier = Number(String(p.tier || "").match(/(?:Tier\s*)?(\d+)/i)?.[1]) || 1;
  p.currentTier = Number(p.currentTier) || (c.id === "skar" || c.id === "thul" ? 6 : oldTier);
  if (!p.tierProgress || typeof p.tierProgress !== "object") {
    p.tierProgress = {};
    if (c.id === "skar") {
      for (let t=1;t<=5;t++) p.tierProgress[String(t)] = {proficiencyXp:TIER_DATA[t].proficiency,masteryXp:TIER_DATA[t].mastery};
      p.tierProgress["6"] = {proficiencyXp:Number(p.proficiencyXp)||0,masteryXp:Number(p.masteryXp)||0};
    } else {
      const legacyProf = Number(p.proficiencyXp) || 0;
      const legacyMast = Number(p.masteryXp) || 0;
      for (let t=1;t<=7;t++) p.tierProgress[String(t)] = {proficiencyXp:0,masteryXp:0};
      if (c.id === "thul") for (let t=1;t<=5;t++) p.tierProgress[String(t)] = {proficiencyXp:TIER_DATA[t].proficiency,masteryXp:0};
      p.tierProgress[String(p.currentTier)] = {proficiencyXp:legacyProf,masteryXp:legacyMast};
    }
  }
  for (let t=1;t<=7;t++) {
    const key=String(t), row=p.tierProgress[key] || {};
    p.tierProgress[key]={proficiencyXp:Math.max(0,Number(row.proficiencyXp)||0),masteryXp:Math.max(0,Number(row.masteryXp)||0)};
  }
  // A character cannot unlock tier N without completing proficiency in tier N-1.
  for (let t=1;t<p.currentTier;t++) p.tierProgress[String(t)].proficiencyXp=TIER_DATA[t].proficiency;
  p.tier = tierLabel(p.currentTier);
  const active=p.tierProgress[String(p.currentTier)];
  p.proficiencyXp=active.proficiencyXp;
  p.proficiencyTargetXp=TIER_DATA[p.currentTier]?.proficiency || 0;
  p.masteryXp=active.masteryXp;
  p.masteryTargetXp=TIER_DATA[p.currentTier]?.mastery || 0;
}));
let currentView = "overview", modalSave = null, toastTimer;
let recipeLoadState = {status:"idle",error:"",count:0};
let recipeFilters = {query:"",profession:"",tier:"",page:0};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const save = () => { localStorage.setItem(KEY,JSON.stringify(state)); $("#saveState").textContent="Saved just now"; };
const toast = msg => { const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),2300); };
const char = id => state.characters.find(c=>c.id===id);
const matName = id => state.materials.find(m=>m.id===id)?.name || "Unknown material";
const allProfessions = () => state.characters.flatMap(c=>c.professions.map(p=>({...p,charId:c.id,charName:c.name})));
const roleLabel = r => ({progression:"Progression",support:"Support",utility:"Utility"}[r]||"Support");
const roleTag = r => `<span class="tag ${esc(r)}">${roleLabel(r)}</span>`;
const progressPct = (p, kind) => {
  const tier = Number(p.currentTier) || 1;
  const data = p.tierProgress?.[String(tier)];
  const earned = Number(data?.[`${kind}Xp`] ?? p[`${kind}Xp`]) || 0;
  const required = Number(TIER_DATA[tier]?.[kind] ?? p[`${kind}TargetXp`]) || 0;
  return required > 0 ? Math.max(0, Math.min(100, earned / required * 100)) : 0;
};
const progressBars = p => {
  const prof = progressPct(p, "proficiency"), mast = progressPct(p, "mastery");
  return `<div class="overview-anvils" title="Proficiency ${Math.round(prof)}%; Mastery ${Math.round(mast)}%"><div class="mini-track"><span class="mini-proficiency" style="width:${prof}%"></span></div><div class="mini-track"><span class="mini-mastery" style="width:${mast}%"></span></div></div>`;
};
const tierProgressDetails = p => {
  const current=Number(p.currentTier)||1;
  return Object.entries(TIER_DATA).filter(([key,t])=>{
    const n=Number(key); if(n>current) return false;
    const row=p.tierProgress?.[key]||{};
    return (Number(row.proficiencyXp)||0)<t.proficiency || (Number(row.masteryXp)||0)<t.mastery;
  }).map(([key,t])=>{
    const row=p.tierProgress?.[key]||{};
    const prof=Math.min(100,Math.max(0,(Number(row.proficiencyXp)||0)/t.proficiency*100));
    const mast=Math.min(100,Math.max(0,(Number(row.masteryXp)||0)/t.mastery*100));
    const profDone=prof>=100, mastDone=mast>=100;
    return `<div class="tier-progress-detail"><div class="tier-progress-heading"><strong>${t.name} · Tier ${key}</strong><span>${profDone&&mastDone?"Complete":""}</span></div>${!profDone?`<div class="tier-progress-line"><span>🟤 Proficiency · ${Math.round(prof)}%</span><div class="progress"><span style="width:${prof}%;background:#9a7449"></span></div></div>`:""}${!mastDone?`<div class="tier-progress-line"><span>🟡 Mastery · ${Math.round(mast)}%</span><div class="progress"><span style="width:${mast}%;background:#c59a32"></span></div></div>`:""}</div>`;
  }).join("")||'<div class="subtle">All unlocked tiers fully mastered.</div>';
};
function pageHead(kicker,title,desc,action=""){return `<div class="page-head"><div><div class="kicker">${kicker}</div><h1>${title}</h1><p>${desc}</p></div>${action}</div>`}
function render(){
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===currentView));
  const root=$("#viewRoot");
  root.innerHTML=({overview:overviewView,characters:charactersView,inventory:inventoryView,recipes:recipesView,projects:projectsView,calculator:calculatorView}[currentView])();
  bindView();
  if(currentView==="recipes" || currentView==="calculator" || (currentView==="projects" && state.projects.some(p=>p.recipeId||p.recipeSet))) ensureRecipeData();
}
function overviewView(){
 const profs=allProfessions(), progression=profs.filter(p=>p.role==="progression").length;
 const total=state.materials.reduce((a,m)=>a+m.stocks.reduce((x,s)=>x+s.qty,0),0);
 const pending=state.transfers.filter(t=>!t.done).length;
 return `${pageHead("YOUR CRAFTING WORKSPACE","A clearer view of the whole operation","Coordinate characters, professions and materials without sending the wrong character back across Middle-earth.")}<div class="grid stats">
 <div class="card"><div class="stat-label">Characters</div><div class="stat-value">${state.characters.length}</div><div class="stat-sub">Room to add more as you go</div></div>
 <div class="card"><div class="stat-label">Profession profiles</div><div class="stat-value">${profs.length}</div><div class="stat-sub">${progression} marked for progression</div></div>
 <div class="card"><div class="stat-label">Tracked material types</div><div class="stat-value">${state.materials.length}</div><div class="stat-sub">${total} total units recorded</div></div>
 <div class="card"><div class="stat-label">Pending transfers</div><div class="stat-value">${pending}</div><div class="stat-sub">Awaiting confirmation in game</div></div>
 </div>
 <div class="grid two-col">
  <div><div class="section-title"><div><h2>Character roster</h2><p>Profession roles distinguish levelling from supplying.</p></div><button class="button button-small" data-action="go-characters">Manage</button></div>
  <div class="grid character-grid">${state.characters.map(c=>`<article class="card character-card"><div class="character-top"><div><div class="character-name">${esc(c.name).toUpperCase()}</div><div class="subtle">${c.level?`Level ${Number(c.level)} `:""}${esc(c.className||"Class not set")}</div></div><span class="tag">${c.professions.length} professions</span></div><div class="overview-professions">${c.professions.map(p=>`<div class="overview-profession"><div class="overview-profession-head"><span><strong>${esc(p.name)}</strong> <span class="subtle">${esc(p.tier||"Tier not set")}</span></span>${roleTag(p.role)}</div>${tierProgressDetails(p)}</div>`).join("")||'<span class="subtle">No professions added yet</span>'}</div></article>`).join("")}</div></div>
  <div><div class="section-title"><div><h2>Workflow reminders</h2><p>Keep your next in-game session efficient.</p></div></div>
   <div class="card"><strong>1. Check roster inventory first</strong><p class="subtle">Materials held by Gliclo or Thul can save Skar a trip to an old zone.</p><hr style="border:0;border-top:1px solid var(--line);margin:14px 0"><strong>2. Plan transfers before travelling</strong><p class="subtle">Create a transfer list, then confirm it after you move the items in game.</p><hr style="border:0;border-top:1px solid var(--line);margin:14px 0"><strong>3. Keep projects separate</strong><p class="subtle">Allocate materials to a goal so the same stack isn't counted twice.</p></div>
   <div class="notice">This first release tracks your own inventory entries and project requirements. It does not connect to LOTRO or read character inventories automatically.</div>
  </div>
 </div>`;
}
function charactersView(){
 return `${pageHead("ROSTER","Characters & professions","Add characters whenever you need them. Each character can have multiple professions, each with its own role.",'<button class="button button-primary" data-action="add-character">+ Add character</button>')}
 <div class="grid character-grid">${state.characters.map(c=>`<article class="card character-card"><div class="character-top"><div><div class="character-name">${esc(c.name).toUpperCase()}</div><div class="subtle">${c.level?`Level ${Number(c.level)} `:""}${esc(c.className||"Class not set")}</div></div><button class="button button-small" data-action="edit-character" data-id="${c.id}">Edit</button></div><p class="subtle">${esc(c.notes||"No notes.")}</p><div class="section-title"><h2 style="font-size:15px">Professions</h2><button class="button button-small" data-action="add-profession" data-id="${c.id}">+ Add</button></div>
 ${c.professions.map(p=>`<div class="profession-row" style="padding:11px 0;border-top:1px solid var(--line)"><div class="split"><div><strong>${esc(p.name)}</strong><div class="subtle">${esc(p.tier||"Current tier not set")}</div></div><div style="display:flex;align-items:center;gap:7px">${roleTag(p.role)}<button class="button button-small" data-action="edit-profession" data-char="${c.id}" data-id="${p.id}">Edit</button></div></div><div class="anvil-progress tier-progress-all">${tierProgressDetails(p)}</div></div>`).join("")||'<div class="empty">No professions added.</div>'}
 </article>`).join("")}</div>`;
}
function inventoryView(){
 const names=state.characters.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("");
 return `${pageHead("MATERIALS","Materials & character inventory","Record what each character actually holds. The roster-wide view helps identify materials that can be transferred instead of gathered again.",'<button class="button button-primary" data-action="add-material">+ Add material</button>')}
 <div class="card"><div class="section-title" style="margin-top:0"><div><h2>Material ledger</h2><p>One material can have stock recorded against several characters.</p></div></div>
 ${state.materials.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Material</th><th>Tier / category</th><th>Character holdings</th><th class="num">Total</th><th></th></tr></thead><tbody>${state.materials.map(m=>`<tr><td><strong>${esc(m.name)}</strong></td><td>${esc(m.tier||"—")}</td><td>${m.stocks.filter(s=>s.qty>0).map(s=>`${esc(char(s.charId)?.name||"Unknown")}: ${s.qty}`).join(" · ")||"No stock recorded"}</td><td class="num">${m.stocks.reduce((a,s)=>a+s.qty,0)}</td><td><button class="button button-small" data-action="edit-stock" data-id="${m.id}">Update</button> <button class="button button-small" data-action="edit-material" data-id="${m.id}">Edit</button></td></tr>`).join("")}</tbody></table></div>`:'<div class="empty">No materials yet. Add a material to start recording character inventories.</div>'}
 </div>
 <div class="section-title"><div><h2>Transfers</h2><p>Generated transfer plans stay pending until you confirm the in-game move.</p></div><button class="button button-primary" data-action="new-transfer">+ Plan transfer</button></div>
 <div class="card">${state.transfers.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Material</th><th>From → To</th><th class="num">Quantity</th><th>Status</th><th></th></tr></thead><tbody>${state.transfers.map(t=>`<tr><td>${esc(matName(t.materialId))}</td><td>${esc(char(t.fromId)?.name||"?")} → ${esc(char(t.toId)?.name||"?")}</td><td class="num">${t.qty}</td><td>${t.done?'<span class="tag primary">Completed</span>':'<span class="tag utility">Pending</span>'}</td><td>${t.done?"":`<button class="button button-small" data-action="complete-transfer" data-id="${t.id}">Confirm moved</button>`}</td></tr>`).join("")}</tbody></table></div>`:'<div class="empty">No transfers planned yet.</div>'}</div>`;
}
function recipesView(){
 const professions=["COOK","FARMER","FORESTER","JEWELLER","METALSMITH","PROSPECTOR","SCHOLAR","TAILOR","WEAPONSMITH","WOODWORKER"];
 const pretty=p=>p.charAt(0)+p.slice(1).toLowerCase();
 const list=window.LotroRecipeEngine?.search(recipeFilters)||[];
 const pageSize=30, pages=Math.max(1,Math.ceil(list.length/pageSize)), page=Math.min(recipeFilters.page,pages-1);
 const visible=list.slice(page*pageSize,(page+1)*pageSize);
 const status=recipeLoadState.status==="loading"?"Loading the current recipe catalogue…":recipeLoadState.status==="error"?`Could not load the recipe catalogue: ${esc(recipeLoadState.error)}`:recipeLoadState.status==="ready"?`${recipeLoadState.count.toLocaleString()} recipes loaded · Tiers 1–6`:"Recipe catalogue has not been loaded yet.";
 return `${pageHead("CRAFTING REFERENCE","Recipe library","Search recipes across all ten professions and Tiers 1–6 (Apprentice through Supreme). Choose a recipe to build a project with its ingredients and crafting chain.")}
 <div class="card recipe-search-card"><div class="recipe-source-line"><span class="tag ${recipeLoadState.status==="ready"?"primary":"utility"}">${recipeLoadState.status==="ready"?"Source loaded":"Live source"}</span><span class="subtle">${status}</span><button class="button button-small" data-action="reload-recipes">Refresh data</button></div>
 <div class="form-grid recipe-filters"><div class="field"><label>Search recipe or item</label><input id="recipeSearch" value="${esc(recipeFilters.query)}" placeholder="e.g. Dwarf-steel ingot"></div><div class="field"><label>Profession</label><select id="recipeProfession"><option value="">All professions</option>${professions.map(x=>`<option value="${x}" ${recipeFilters.profession===x?"selected":""}>${pretty(x)}</option>`).join("")}</select></div><div class="field"><label>Tier</label><select id="recipeTier"><option value="">All tiers 1–6</option>${[1,2,3,4,5,6].map(t=>`<option value="${t}" ${String(recipeFilters.tier)===String(t)?"selected":""}>Tier ${t} · ${window.LotroRecipeEngine?.TIER_NAMES[t]||""}</option>`).join("")}</select></div></div></div>
 ${recipeLoadState.status==="error"?'<div class="notice">The recipe source is hosted by a public GitHub repository. Check your internet connection and try Refresh data. The rest of your app and saved game data remain available.</div>':""}
 ${recipeLoadState.status==="ready"?`<div class="section-title"><div><h2>${list.length.toLocaleString()} matching recipes</h2><p>Showing ${list.length? page*pageSize+1:0}–${Math.min((page+1)*pageSize,list.length)} of ${list.length.toLocaleString()}</p></div><div class="recipe-pager"><button class="button button-small" data-action="recipe-prev" ${page===0?"disabled":""}>Previous</button><span class="subtle">Page ${page+1} / ${pages}</span><button class="button button-small" data-action="recipe-next" ${page>=pages-1?"disabled":""}>Next</button></div></div>
 <div class="recipe-list">${visible.map(r=>{const out=window.LotroRecipeEngine.outputs(r)[0];return `<article class="card recipe-row"><div class="recipe-row-main"><div><strong>${esc(r.name)}</strong><div class="subtle">${pretty(r.profession)} · Tier ${r.tier} ${esc(r.tierName)} · ${r.xp} crafting XP${r.cooldown?` · Cooldown ${esc(r.cooldown)}`:""}</div><div class="subtle">Makes: ${esc(out?.name||"Output not listed")}${out?.quantity>1?` × ${out.quantity}`:""}${r.singleUse?" · Single-use recipe":""}</div></div><div class="recipe-buttons"><button class="button button-small" data-action="recipe-details" data-id="${r.id}">Details</button><button class="button button-primary button-small" data-action="use-recipe" data-id="${r.id}">Use recipe</button></div></div></article>`}).join("")||'<div class="card empty">No recipes match those filters.</div>'}</div>`:'<div class="card empty">Open this page while online to load the recipe catalogue. It will load only once per app session.</div>'}`;
}
function ensureRecipeData(force=false){
 if(!window.LotroRecipeEngine)return;
 if(recipeLoadState.status==="loading"&&!force)return;
 if(recipeLoadState.status==="ready"&&!force)return;
 recipeLoadState={...recipeLoadState,status:"loading",error:""};
 const root=$("#viewRoot"); if(currentView==="recipes"&&root)root.innerHTML=recipesView();
 window.LotroRecipeEngine.load(force).then(data=>{
  recipeLoadState={status:"ready",error:"",count:data.recipes.length};
  if(currentView==="recipes"||currentView==="projects"||currentView==="calculator")render();
 }).catch(err=>{
  recipeLoadState={status:"error",error:err.message||String(err),count:0};
  if(currentView==="recipes"||currentView==="projects"||currentView==="calculator")render();
 });
}
function materialForItem(item,tier=""){
 let m=state.materials.find(x=>x.lotroItemId===String(item.itemId)) || state.materials.find(x=>x.name?.toLowerCase()===String(item.name||"").toLowerCase());
 if(!m){m={id:"item-"+String(item.itemId||uid()),lotroItemId:String(item.itemId||""),name:item.name||"Unknown item",tier:tier?`Tier ${tier}`:"",category:"Crafting material",stocks:[]};state.materials.push(m);}
 else if(!m.lotroItemId&&item.itemId)m.lotroItemId=String(item.itemId);
 return m;
}
function availableStockByItem(){
 const reserved=new Map();
 for(const status of reservationLedger().values())for(const a of status.allocations){const m=state.materials.find(x=>x.id===a.materialId);if(m?.lotroItemId)reserved.set(m.lotroItemId,(reserved.get(m.lotroItemId)||0)+a.qty);}
 const result={};for(const m of state.materials){if(!m.lotroItemId)continue;const total=(m.stocks||[]).reduce((n,x)=>n+(Number(x.qty)||0),0);result[m.lotroItemId]=Math.max(0,total-(reserved.get(m.lotroItemId)||0));}
 return result;
}
function showRecipeDetails(recipeId){
 const r=window.LotroRecipeEngine?.find(recipeId);if(!r)return;
 const groups=r.requiredIngredients.map(g=>`<li>${esc(g.choices[0].name)} × ${g.quantity}</li>`).join("");
 const optional=r.optionalIngredients.map(g=>`<li>${esc(g.choices[0].name)}${g.criticalChanceBonus?` · +${g.criticalChanceBonus}% critical chance`:""}</li>`).join("");
 const packs=r.packs.map(g=>`<li>${esc(g.item.name)} × ${g.quantity}</li>`).join("");
 const outputs=r.results.map(g=>`<li>${g.critical?"Critical: ":"Normal: "}${g.items.map(i=>esc(i.name)).join(" / ")} × ${g.quantity}</li>`).join("");
 const primary=window.LotroRecipeEngine.outputs(r)[0];
 const alternatives=primary?window.LotroRecipeEngine.alternatives(primary.itemId,1,{availableByItem:availableStockByItem()}):[];
 const routes=alternatives.length>1?`<h3 class="recipe-detail-heading">Alternative production routes</h3><p class="help">Compared using recorded inventory, remaining raw-material units, crafting actions and XP. Raw material types have no assigned market value, so this is a practical comparison—not a universal gold-cost ranking.</p><ul>${alternatives.map(x=>`<li><strong>${esc(x.recipe.name)}</strong> · ${x.recipe.profession} T${x.recipe.tier} · ${x.rawUnits} raw units · ${x.stockUnits} from stock · ${x.crafts} craft actions · ${x.xp} XP${x.recipe.id===r.id?" (selected)":""}</li>`).join("")}</ul>`:"";
 openModal(r.name,`<p class="subtle">${r.profession} · Tier ${r.tier} ${r.tierName} · ${r.xp} XP${r.singleUse?" · Single-use": ""}${r.cooldown?` · Cooldown ${esc(r.cooldown)}`:""}</p><h3 class="recipe-detail-heading">Required ingredients</h3><ul>${groups||"<li>Not listed</li>"}${packs}</ul><h3 class="recipe-detail-heading">Optional ingredients</h3><ul>${optional||"<li>None recorded</li>"}</ul><h3 class="recipe-detail-heading">Outputs</h3><ul>${outputs||"<li>Not listed</li>"}</ul>${routes}<p class="help">Recipe scroll: ${esc(r.scroll?.name||"Not recorded in source")}</p><div class="modal-inline-actions"><button class="button button-primary" type="button" id="detailUseRecipe">Create project from this recipe</button></div>`,()=>true);
 $("#detailUseRecipe").onclick=()=>{$("#modal").close();useRecipe(recipeId);};
}
function useRecipe(recipeId){
 const recipe=window.LotroRecipeEngine?.find(recipeId);if(!recipe){toast("Recipe data is not available.");return;}
 const chars=state.characters.map(c=>({value:c.id,label:c.name}));
 const eligible=state.characters.flatMap(c=>c.professions.filter(p=>p.name.toUpperCase()===recipe.profession).map(p=>({value:c.id+"|"+p.id,label:`${c.name} · ${p.name}`})));
 const defaultChar=eligible[0]?.value||state.characters[0]?.id||"";
 openModal("Create project from recipe",`<p class="subtle"><strong>${esc(recipe.name)}</strong> · ${recipe.tierName} ${recipe.profession}</p><div class="form-grid">${selectField("Crafting character / profession","owner",eligible.length?eligible:chars,defaultChar)}${field("Desired output quantity","quantity",1,"number",'min="1" step="1"')}</div><div class="help">The project will include mandatory ingredients and recursively expand any ingredients with a known crafting recipe. Optional ingredients are shown separately and are not counted as required.</div>`,()=>{
  const f=$("#modalBody"),owner=f.querySelector('[name="owner"]').value.split("|"),qty=Math.max(1,Number(f.querySelector('[name="quantity"]').value)||1);
  const characterId=owner[0],prof=owner[1]?char(characterId)?.professions.find(x=>x.id===owner[1]):null;
  const plan=window.LotroRecipeEngine.expand(recipe.id,qty,{preferredProfession:recipe.profession,availableByItem:availableStockByItem()});
  const plannedItems=[...(plan.stockUsed||[]),...(plan.rawMaterials||[])];
  const req=plannedItems.map(x=>{const m=materialForItem(x);return {materialId:m.id,qty:x.quantity};});
  const output=window.LotroRecipeEngine.outputs(recipe)[0];
  state.projects.push({id:uid(),name:`${qty} × ${recipe.name}`,charId:characterId,profession:prof?.name||recipe.profession,notes:"Created from recipe library.",requirements:req,status:"Planning",recipeId:recipe.id,recipeQuantity:qty,recipeOutput:output?{itemId:output.itemId,name:output.name,quantity:Math.ceil(qty/Math.max(1,output.quantity))*output.quantity}:null,recipePlan:plan,createdAt:Date.now()});
  currentView="projects";toast("Recipe project created with its ingredient breakdown.");return true;
 });
}
function createArmourSetProject(){
 if(recipeLoadState.status!=='ready'){if(recipeLoadState.status==='loading'){toast('Recipe catalogue is still loading.');return;}recipeLoadState={status:'loading',error:'',count:0};window.LotroRecipeEngine.load().then(data=>{recipeLoadState={status:'ready',error:'',count:data.recipes.length};render();createArmourSetProject();}).catch(err=>{recipeLoadState={status:'error',error:err.message||String(err),count:0};toast('Could not load recipes: '+recipeLoadState.error);render();});toast('Loading the recipe catalogue…');return;}
 const pieces=['Helm','Gloves','Armour','Leggings','Boots','Shoulder Guards'];
 const recipes=pieces.map(piece=>window.LotroRecipeEngine.all().find(r=>r.name==='Elven Soldier\'s '+piece));
 if(recipes.some(x=>!x)){toast('One or more Elven Soldier armour recipes were not found in the current catalogue.');return;}
 const skar=char('skar')||state.characters.find(c=>c.name.toLowerCase()==='skarding');
 const metalsmith=skar?.professions.find(p=>p.name.toUpperCase()==='METALSMITH');
 if(!skar||!metalsmith){toast('Skar Metalsmith profile is missing.');return;}
 const owners=[{value:skar.id+'|'+metalsmith.id,label:skar.name+' · Metalsmith'}];
 openModal('Create Skar’s full armour set','<p class="subtle">Tier 5 Master · Elven Soldier’s Heavy Armour · six pieces</p><div class="form-grid">'+selectField('Crafting character / profession','owner',owners,owners[0].value)+field('Number of complete sets','sets',1,'number','min="1" max="20" step="1"')+'</div><p class="help">Each set requires 12 Ancient Iron Ingots before optional critical-crafting ingredients. The project tracks all six pieces together.</p>',()=>{
  const f=$('#modalBody'),sets=Math.max(1,Math.min(20,Number(f.querySelector('[name="sets"]').value)||1));
  const remaining=availableStockByItem(),plans=[];
  for(const recipe of recipes){const plan=window.LotroRecipeEngine.expand(recipe.id,sets,{preferredProfession:'METALSMITH',availableByItem:remaining});for(const x of plan.stockUsed||[])if(x.itemId)remaining[x.itemId]=Math.max(0,(Number(remaining[x.itemId])||0)-x.quantity);plans.push({recipe,plan});}
  const totals=new Map();for(const entry of plans)for(const x of [...entry.plan.stockUsed,...entry.plan.rawMaterials]){const key=x.itemId||x.name;const old=totals.get(key)||{...x,quantity:0};old.quantity+=x.quantity;totals.set(key,old);}
  const requirements=[...totals.values()].map(x=>({materialId:materialForItem(x).id,qty:x.quantity}));
  const outputs=plans.map(entry=>{const item=window.LotroRecipeEngine.outputs(entry.recipe)[0];return {itemId:item.itemId,name:item.name,quantity:item.quantity*sets};});
  const recipeSet=plans.map(entry=>({recipeId:entry.recipe.id,name:entry.recipe.name,quantity:sets}));
  const allSteps=plans.flatMap(x=>x.plan.steps);
  const recipePlan={steps:allSteps,totalXp:plans.reduce((n,x)=>n+x.plan.totalXp,0),warnings:plans.flatMap(x=>x.plan.warnings)};
  state.projects.push({id:uid(),name:'Level 42 Elven Soldier Heavy Armour · '+sets+' set'+(sets>1?'s':''),charId:skar.id,profession:'Metalsmith',notes:'Six-piece Tier 5 Master armour set. Optional critical ingredients are not included in required materials.',requirements,status:'Planning',recipeSet,recipePlans:plans.map(x=>({recipeId:x.recipe.id,plan:x.plan})),recipePlan,recipeOutputs:outputs,createdAt:Date.now()});
  toast('Full six-piece armour project created.');return true;
 });
}
function reservationLedger(){
 const used=new Map(),byProject=new Map();
 state.projects.filter(p=>p.status!=="Complete").forEach(p=>{
  const allocations=[],shortages=[];
  for(const req of p.requirements||[]){
   const m=state.materials.find(x=>x.id===req.materialId);if(!m){shortages.push({materialId:req.materialId,qty:req.qty});continue;}
   let need=Math.max(0,Number(req.qty)||0);
   const stocks=[...(m.stocks||[])].sort((a,b)=>(a.charId===p.charId?-1:0)-(b.charId===p.charId?-1:0));
   for(const stock of stocks){if(need<=0)break;const key=m.id+"|"+stock.charId;const already=used.get(key)||0;const available=Math.max(0,(Number(stock.qty)||0)-already);const take=Math.min(need,available);if(take>0){allocations.push({materialId:m.id,charId:stock.charId,qty:take});used.set(key,already+take);need-=take;}}
   if(need>0)shortages.push({materialId:m.id,qty:need});
  }
  byProject.set(p.id,{allocations,shortages,covered:allocations.reduce((n,x)=>n+x.qty,0),required:(p.requirements||[]).reduce((n,x)=>n+(Number(x.qty)||0),0)});
 });
 return byProject;
}
function projectsView(){
 const ledger=reservationLedger();
 return `${pageHead("CRAFTING GOALS","Projects","Recipe-based and manual projects. Active projects reserve recorded stock so two projects cannot claim the same materials.",'<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="button button-primary" data-action="create-armour-set">+ Create Skar’s armour set</button><button class="button" data-action="add-project">+ New manual project</button></div>')}
 <div class="notice">Reservations are calculated automatically in project creation order. Completing a recipe project consumes its required stock from the crafting character; move materials to that character first.</div>
 <div class="grid character-grid">${state.projects.map(p=>{const c=char(p.charId),s=ledger.get(p.id)||{allocations:[],shortages:[],covered:0,required:0};const pct=s.required?Math.min(100,s.covered/s.required*100):0;const shortageText=s.shortages.map(x=>`${esc(matName(x.materialId))}: ${x.qty}`).join(" · ");const steps=p.recipePlan?.steps||[];return `<article class="card"><div class="character-top"><div><div class="character-name" style="font-size:19px">${esc(p.name)}</div><div class="subtle">${esc(c?.name||"No character")} · ${esc(p.profession||"Profession not set")}</div></div><span class="tag ${p.status==="Complete"?"primary":"support"}">${esc(p.status)}</span></div><p class="subtle">${esc(p.notes||"")}</p>${p.recipeId||p.recipeSet?`<div class="recipe-project-meta"><span class="tag">${p.recipeSet?"Multi-item set":"Recipe-driven"}</span><span class="subtle">${steps.length} crafting steps · ${p.recipePlan?.totalXp||0} estimated crafting XP</span></div>${p.recipeSet?`<ul class="subtle">${p.recipeSet.map(x=>`<li>${esc(x.name)} × ${x.quantity}</li>`).join("")}</ul>`:""}<details class="recipe-chain"><summary>View crafting chain</summary><ol>${steps.map(x=>`<li>${esc(x.name)} · ${esc(x.profession)} T${x.tier} · ${x.crafts} craft(s)</li>`).join("")}</ol></details>`:""}<div class="split"><strong class="subtle">Materials reserved</strong><strong>${Math.round(pct)}%</strong></div><div class="progress"><span style="width:${pct}%"></span></div><div class="subtle">${s.covered} of ${s.required} units allocated · ${s.shortages.length} material shortages</div>${shortageText?`<p class="subtle shortage-text">Still needed: ${shortageText}</p>`:""}${p.recipePlan?.warnings?.length?`<p class="subtle">${p.recipePlan.warnings.map(esc).join("; ")}</p>`:""}<div class="card-actions">${p.recipeId||p.recipeSet?`<button class="button button-small" data-action="recalculate-project" data-id="${p.id}" ${p.status==="Complete"?"disabled":""}>Recalculate</button>`:""}<button class="button button-small" data-action="edit-project" data-id="${p.id}">Edit requirements</button><button class="button button-small" data-action="project-transfer" data-id="${p.id}" ${p.status==="Complete"?"disabled":""}>Plan transfers</button><button class="button button-primary button-small" data-action="toggle-project" data-id="${p.id}">${p.status==="Complete"?"Reopen":"Complete & consume"}</button></div></article>`}).join("")||'<div class="card empty">No projects yet. Create a manual project or start from a recipe in the Recipe Library.</div>'}</div>`;
}
function addProfessionXp(profession,tier,amount){
 const key=String(tier), row=profession.tierProgress?.[key];
 if(!row||!TIER_DATA[tier]) return;
 let xp=Math.max(0,Number(amount)||0);
 const profLeft=Math.max(0,TIER_DATA[tier].proficiency-(Number(row.proficiencyXp)||0));
 const toProf=Math.min(xp,profLeft);
 row.proficiencyXp=(Number(row.proficiencyXp)||0)+toProf;
 xp-=toProf;
 if(xp>0) row.masteryXp=Math.min(TIER_DATA[tier].mastery,(Number(row.masteryXp)||0)+xp);
 if(Number(profession.currentTier)===Number(tier)){
  profession.proficiencyXp=row.proficiencyXp;
  profession.masteryXp=row.masteryXp;
 }
}
 function reverseProcessingRecipe(engine,a,candidates){if(!a)return null;const input=a.requiredIngredients?.[0]?.choices?.[0],output=engine?.outputs(a)?.[0];if(!input?.itemId||!output?.itemId)return null;return candidates.find(r=>r.id!==a.id&&r.requiredIngredients?.some(g=>g.choices?.some(x=>x.itemId===output.itemId))&&engine?.outputs(r)?.some(x=>x.itemId===input.itemId))||null;}
function calculateProcessingCycle(engine,a,b,startingQty){
 if(!a||!b||a.requiredIngredients?.length!==1||b.requiredIngredients?.length!==1)return {valid:false};
 const ai=a.requiredIngredients[0],bi=b.requiredIngredients[0],aItem=ai.choices?.[0],bItem=bi.choices?.[0],ao=engine.outputs(a)?.[0],bo=engine.outputs(b)?.[0];
 if(!aItem?.itemId||!ao?.itemId||!bItem?.itemId||!bo?.itemId||aItem.itemId!==bo.itemId||ao.itemId!==bItem.itemId)return {valid:false};
 let start=Math.max(0,Math.floor(Number(startingQty)||0)),middle=0,craftsA=0,craftsB=0,passes=0;
 const startQty=start,needA=Math.max(1,Number(ai.quantity)||1),outA=Math.max(1,Number(ao.quantity)||1),needB=Math.max(1,Number(bi.quantity)||1),outB=Math.max(1,Number(bo.quantity)||1);
 while(passes++<10000){const runA=Math.floor(start/needA);if(runA){start-=runA*needA;middle+=runA*outA;craftsA+=runA;}const runB=Math.floor(middle/needB);if(runB){middle-=runB*needB;start+=runB*outB;craftsB+=runB;}if(!runA&&!runB)break;}
 return {valid:true,craftsA,craftsB,xp:craftsA*a.xp+craftsB*b.xp,startItem:aItem.name,middleItem:ao.name,returnItem:bo.name,startQty,middleQty:middle,remainingStart:start,totalCrafts:craftsA+craftsB};
}
function calculatorView(){
 const f=state.farming,c=state.characters.find(x=>x.id===f.characterId)||state.characters[0],ps=c?.professions||[];
 const p=ps.find(x=>x.id===f.professionId)||ps.find(x=>x.name==="Farmer")||ps[0];if(p)f.professionId=p.id;
 const tier=Number(f.tierNumber)||Number(p?.currentTier)||1,pr=p?.tierProgress?.[String(tier)]||{},t=TIER_DATA[tier]||TIER_DATA[1];
 const prof=Math.min(t.proficiency,Number(pr.proficiencyXp)||0),mast=Math.min(t.mastery,Number(pr.masteryXp)||0),rp=t.proficiency-prof,rm=t.mastery-mast,remaining=rp+rm;
 const chars=state.characters.map(x=>'<option value="'+x.id+'" '+(x.id===c?.id?'selected':'')+'>'+esc(x.name)+'</option>').join("");
 const profs=ps.map(x=>'<option value="'+x.id+'" '+(x.id===p?.id?'selected':'')+'>'+esc(x.name)+'</option>').join("");
 const tiers=Object.entries(TIER_DATA).map(([n,x])=>'<option value="'+n+'" '+(Number(n)===tier?'selected':'')+'>Tier '+n+' · '+x.name+'</option>').join("");
 const name=p?.name||"",mode=name==="Farmer"?"farmer":name==="Cook"?"cook":name==="Prospector"?"prospector":name==="Forester"?"forester":name==="Jeweller"?"jeweller":["Woodworker","Tailor","Weaponsmith","Metalsmith"].includes(name)?"processing":"generic";
 const eng=window.LotroRecipeEngine,all=eng?.all()||[],rx={prospector:/(?:ingot|shavings?)/i,woodworker:/(?:board|wood shavings?|shaft|plank)/i,tailor:/(?:brushed .* leather|leather shavings?|bolt of .* cloth|spool of .* thread)/i,forester:/(?:brushed .* leather|board|wood shavings?|shaft|plank)/i,weaponsmith:/(?:ingot|shavings?)/i,metalsmith:/(?:ingot|shavings?)/i,jeweller:/(?:polished |ingot|shavings?)/i};
 const candidates=all.filter(r=>r.profession===name.toUpperCase()&&r.tier===tier&&(mode==="cook"||mode==="generic"||rx[name.toLowerCase()]?.test(r.name+" "+eng.outputs(r).map(x=>x.name).join(" ")))).sort((a,b)=>a.name.localeCompare(b.name));
 const calc=state.calculator||(state.calculator={recipeA:"",recipeB:"",craftsA:1,craftsB:1});
 const savedA=candidates.find(x=>x.id===calc.recipeA),savedB=candidates.find(x=>x.id===calc.recipeB);
 const a=(savedA&&reverseProcessingRecipe(eng,savedA,candidates))?savedA:(candidates.find(x=>reverseProcessingRecipe(eng,x,candidates))||savedA||candidates[0]);
 const autoB=reverseProcessingRecipe(eng,a,candidates),b=savedB||autoB;
 if(a&&calc.recipeA!==a.id)calc.recipeA=a.id;
 if(b&&calc.recipeB!==b.id)calc.recipeB=b.id;
 const optionLabel=x=>{const input=x.requiredIngredients?.[0]?.choices?.[0]?.name||"Material",output=eng.outputs(x)?.[0]?.name||"Output";return x.name+" · "+input+" → "+output+" · "+x.xp+" XP";};
 const opts=candidates.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===a?.id?'selected':'')+'">'+esc(optionLabel(x))+'</option>').join("");
 const optsB=candidates.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===b?.id?'selected':'')+'">'+esc(optionLabel(x))+'</option>').join("");
 const cycle=calculateProcessingCycle(eng,a,b,calc.startingQty),na=cycle.valid?cycle.craftsA:Math.max(1,Number(calc.craftsA)||1),nb=cycle.valid?cycle.craftsB:Math.max(1,Number(calc.craftsB)||1);
 const detail=(r,n)=>{if(!r)return '<p class="subtle">Select a recipe.</p>';const o=eng.outputs(r)[0],ins=r.requiredIngredients.map(g=>esc(g.choices[0]?.name||"Material")+' × '+g.quantity*n).join(' · ');return '<p class="subtle">'+esc(r.name)+' · '+r.xp+' XP per action</p><div class="split"><span>Ingredients</span><strong>'+ins+'</strong></div><div class="split"><span>Normal output</span><strong>'+esc(o?.name||"Unknown")+' × '+((o?.quantity||1)*n)+'</strong></div><div class="split"><span>XP</span><strong>'+(r.xp*n).toLocaleString()+'</strong></div>';};
 let workflow="";
 if(mode==="farmer"){
  const avail=Math.max(0,f.starting+f.harvested-f.processed),pipeline=avail*f.cropXp,fields=remaining<=pipeline?0:Math.ceil((remaining-pipeline)/(f.fieldXp+f.minYield*f.cropXp));
  const yields=[1,2,3,4].map(n=>({yield:n,count:(f.history||[]).filter(x=>Number(x)===n).length})),yieldSummary=yields.filter(x=>x.count).map(x=>x.count+' field'+(x.count===1?'':'s')+' × '+x.yield+' crop'+(x.yield===1?'':'s')).join(' · ')||'No fields recorded yet';
  const plantedXp=f.fields*f.fieldXp,harvestXp=f.harvested*f.cropXp,processedXp=f.processed*f.cropXp;
  workflow='<h2>Farming · Field planner</h2><p class="subtle">Record the actual crop yield from each field. The planner keeps the harvest count because fields can produce different quantities; it does not treat every field as a fixed yield.</p><div class="inline-form"><div class="field"><label>Actual yield from this field</label><select id="yieldSelect">'+[1,2,3,4].map(n=>'<option value="'+n+'" '+(f.selectedYield===n?'selected':'')+'>'+n+' crops</option>').join("")+'</select></div><button class="button button-primary" data-action="record-field">Record field</button></div><div class="result-box"><div class="muted">FIELDS RECORDED · CROPS HARVESTED</div><div class="result-number">'+f.fields+' · '+f.harvested+'</div><p>'+yieldSummary+'</p><div class="split"><span>Planting XP already earned</span><strong>'+plantedXp.toLocaleString()+'</strong></div><div class="split"><span>Processing XP already earned</span><strong>'+processedXp.toLocaleString()+'</strong></div></div><div class="split"><span>Crops awaiting processing</span><strong>'+avail+'</strong></div><div class="split"><span>Potential XP from those crops</span><strong>'+pipeline.toLocaleString()+'</strong></div><div class="card-actions"><button class="button button-small" data-action="process-one" '+(!avail?'disabled':'')+'>Process 1</button><button class="button button-small" data-action="process-five" '+(avail<1?'disabled':'')+'>Process 5</button><button class="button button-primary button-small" data-action="process-all" '+(!avail?'disabled':'')+'>Process all</button></div><div class="result-box"><div class="muted">ESTIMATED FIELDS STILL NEEDED FOR MASTERY</div><div class="result-number">'+fields+'</div><p>Based on '+f.fieldXp+' XP per planted field, at least '+f.minYield+' crop per future field, and '+f.cropXp+' XP per processed crop. Actual higher yields reduce the number of fields needed.</p><div class="split"><span>XP still needed</span><strong>'+remaining.toLocaleString()+'</strong></div><div class="split"><span>XP covered by current unprocessed crops</span><strong>'+Math.min(remaining,pipeline).toLocaleString()+'</strong></div></div><div class="form-grid"><div class="field"><label>XP per field planted</label><input id="farmFieldXp" type="number" value="'+f.fieldXp+'"></div><div class="field"><label>XP per crop processed</label><input id="farmCropXp" type="number" value="'+f.cropXp+'"></div><div class="field"><label>Minimum future field yield</label><input id="farmMinYield" type="number" value="'+f.minYield+'"></div><div class="field"><label>Starting unprocessed crops</label><input id="farmStarting" type="number" value="'+f.starting+'"></div></div><button class="button button-primary" data-action="save-farm-settings">Update farming settings</button><button class="button button-danger button-small" data-action="reset-farm">Clear field log</button>';
 }else{
  if(recipeLoadState.status!=="ready")ensureRecipeData();
  const cook=mode==="cook",estimate=cycle.valid?cycle.xp:(a?.xp||0)*na+(b?.xp||0)*(cook?0:nb);
  workflow=recipeLoadState.status!=="ready"?'<div class="notice">Loading recipe database…</div>':!candidates.length?'<div class="notice">No matching processing recipes found for '+esc(name)+' Tier '+tier+'. Refresh the recipe library to check for updated data.</div>':'<h2>'+(cook?'Recipe grinding':'Processing')+'</h2><p class="subtle">'+(cook?'Select a recipe to repeat.':'Select one or two conversion recipes. The second direction supports repeatable shavings, wood and leather cycles.')+'</p><div class="field"><label>'+(cook?'Recipe':'First processing recipe')+'</label><select id="calcRecipeA">'+opts+'</select></div><div class="field"><label>Crafting actions</label><input id="calcCraftsA" type="number" min="1" value="'+na+'"></div><div class="card" style="background:var(--surface-2)">'+detail(a,na)+'</div>'+(cook?'':'<div class="field"><label>Starting quantity of first material</label><input id="calcStartingQty" type="number" min="0" value="'+(Number(calc.startingQty)||0)+'"></div>'+(cycle.valid?'<div class="notice">Cycle calculation: '+cycle.craftsA+' first crafts → '+cycle.middleQty+' '+esc(cycle.middleItem)+' → '+cycle.craftsB+' return crafts → '+cycle.remainingStart+' '+esc(cycle.returnItem)+'.</div>':'')+'<details open><summary>Second direction / return conversion</summary><div class="field"><label>Second recipe</label><select id="calcRecipeB"><option value="">No second recipe</option>'+optsB+'</select></div><div class="field"><label>Crafting actions</label><input id="calcCraftsB" type="number" min="1" value="'+nb+'"></div><div class="card" style="background:var(--surface-2)">'+detail(b,nb)+'</div></details>')+'<div class="result-box"><div class="muted">ESTIMATED XP</div><div class="result-number">'+estimate.toLocaleString()+'</div><small>Estimate only; progression is unchanged until you record completed crafts.</small></div><button class="button button-primary" data-action="record-crafts" '+(!a?'disabled':'')+'>Record completed crafts</button>';
  if(recipeLoadState.status==="ready" && candidates.length){
   const xpNeeded=rp+rm;
   if(mode==="processing"&&cycle.valid){
    let high=1,plan=null;
    while(high<100000000&&calculateProcessingCycle(eng,a,b,high).xp<xpNeeded)high*=2;
    if(xpNeeded===0)high=0;
    if(high>0&&calculateProcessingCycle(eng,a,b,high).xp>=xpNeeded){let low=0;while(low<high){const mid=Math.floor((low+high)/2);if(calculateProcessingCycle(eng,a,b,mid).xp>=xpNeeded)high=mid;else low=mid+1;}plan=calculateProcessingCycle(eng,a,b,low);}else if(xpNeeded===0)plan=calculateProcessingCycle(eng,a,b,0);
    const qty=plan?.startQty||0,earned=plan?.xp||0;
    const rows='<div class="split"><span>XP remaining to mastery</span><strong>'+xpNeeded.toLocaleString()+'</strong></div><div class="split"><span>First-direction crafts</span><strong>'+(plan?.craftsA||0).toLocaleString()+'</strong></div><div class="split"><span>Return-direction crafts</span><strong>'+(plan?.craftsB||0).toLocaleString()+'</strong></div><div class="split"><strong>Total planned crafts</strong><strong>'+(plan?.totalCrafts||0).toLocaleString()+' · '+earned.toLocaleString()+' XP</strong></div>';
    workflow+='<section class="resource-planner"><h2>Plan resources to mastery</h2><p class="subtle">Uses both selected processing recipes and repeats the return conversion until neither recipe can be crafted. Finds the smallest starting quantity that reaches your remaining proficiency and mastery XP.</p>'+rows+'<div class="result-box"><div class="muted">STARTING MATERIAL TO GATHER</div><div class="result-number">'+qty.toLocaleString()+'</div><div>'+esc(plan?.startItem||"Starting material")+'</div><p class="help">Expected leftovers: '+(plan?.remainingStart||0).toLocaleString()+' '+esc(plan?.startItem||"starting material")+' and '+(plan?.middleQty||0).toLocaleString()+' '+esc(plan?.middleItem||"intermediate material")+'.</p></div><p class="help">Normal outputs only; critical successes and optional ingredients are excluded. Inventory is not read or deducted.</p></section>';
   }else{
    const defaultPlan=name==="Tailor"&&b?b:a,planRecipe=candidates.find(x=>x.id===calc.planRecipeId)||defaultPlan;
    if(planRecipe)calc.planRecipeId=planRecipe.id;
    const xpPer=Math.max(0,Number(planRecipe?.xp)||0),profCrafts=xpPer>0?Math.ceil(rp/xpPer):0,spill=Math.max(0,profCrafts*xpPer-rp),masteryCrafts=xpPer>0?Math.ceil(Math.max(0,rm-spill)/xpPer):0,totalPlanCrafts=profCrafts+masteryCrafts,output=planRecipe?eng.outputs(planRecipe)[0]:null;
    const preferred=name==="Tailor"?"FORESTER":name.toUpperCase(),resourcePlan=planRecipe&&totalPlanCrafts>0&&output?eng.expand(planRecipe.id,totalPlanCrafts*Math.max(1,output.quantity||1),{preferredProfession:preferred}):null,rawRows=resourcePlan?.rawMaterials||[];
    const rawHtml=rawRows.length?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Gather / acquire</th><th class="num">Quantity</th></tr></thead><tbody>'+rawRows.map(x=>'<tr><td>'+esc(x.name)+'</td><td class="num">'+x.quantity.toLocaleString()+'</td></tr>').join("")+'</tbody></table></div>':'<p class="subtle">'+(totalPlanCrafts===0?'No XP remains in this tier.':'No raw materials calculated; check recipe warnings.')+'</p>';
    const warningHtml=resourcePlan?.warnings?.length?'<div class="notice">'+resourcePlan.warnings.map(esc).join('; ')+'</div>':'';
    const xpRows='<div class="split"><span>To proficiency</span><strong>'+rp.toLocaleString()+' XP · '+profCrafts+' crafts</strong></div><div class="split"><span>Then to mastery</span><strong>'+rm.toLocaleString()+' XP · '+masteryCrafts+' additional crafts</strong></div><div class="split"><strong>Total planned crafts</strong><strong>'+totalPlanCrafts.toLocaleString()+' · '+(totalPlanCrafts*xpPer).toLocaleString()+' XP earned</strong></div>';
    workflow+='<section class="resource-planner"><h2>Plan resources to mastery</h2><p class="subtle">Choose a recipe to repeat. Ingredients are expanded to raw materials. No inventory is assumed or deducted.</p><div class="field"><label>Recipe used for progression</label><select id="calcPlanRecipe">'+candidates.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===planRecipe?.id?'selected':'')+'>'+esc(x.name)+' · '+x.xp+' XP/action · '+esc(eng.outputs(x)[0]?.name||"Output")+'</option>').join("")+'</select></div>'+xpRows+'<div class="result-box"><div class="muted">RAW MATERIALS TO GATHER</div><div class="result-number">'+rawRows.reduce((n,x)=>n+x.quantity,0).toLocaleString()+'</div>'+rawHtml+'</div>'+warningHtml+'<p class="help">Normal outputs only; critical successes and optional ingredients are excluded.</p></section>';
   }
  }
 }
 return pageHead("PROFESSION PROGRESSION","Crafting calculator","The calculator adapts to the selected profession and reads XP from your saved character progression.")+'<div class="card"><div class="section-title" style="margin-top:0"><div><h2>Progression target</h2><p>XP fills proficiency first, then mastery.</p></div><span class="tag primary">'+esc(t.name)+'</span></div><div class="form-grid"><div class="field"><label>Character</label><select id="farmChar">'+chars+'</select></div><div class="field"><label>Profession</label><select id="farmProfession">'+profs+'</select></div><div class="field"><label>Tier</label><select id="farmTierNumber">'+tiers+'</select></div></div><div class="split"><span>Proficiency</span><strong>'+prof+' / '+t.proficiency+' · '+rp+' remaining</strong></div><div class="progress"><span style="width:'+(prof/t.proficiency*100)+'%;background:#9a7449"></span></div><div class="split" style="margin-top:9px"><span>Mastery</span><strong>'+mast+' / '+t.mastery+' · '+rm+' remaining</strong></div><div class="progress"><span style="width:'+(mast/t.mastery*100)+'%;background:#c59a32"></span></div><div class="split" style="margin-top:12px"><strong>Total XP remaining</strong><strong>'+remaining.toLocaleString()+'</strong></div></div><div class="card" style="margin-top:16px">'+workflow+'</div><div class="card" style="margin-top:16px"><p class="subtle">Recipe data supplies XP per action, required ingredients and normal output. Estimates never change progression. Only record crafts after completing them in game.</p></div>';
}
function bindView(){
 $("#nav").onclick=e=>{const b=e.target.closest("[data-view]");if(b){currentView=b.dataset.view;render();}};
 document.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",()=>action(b.dataset.action,b.dataset)));
 const farmInputs=["farmChar","farmProfession","farmTierNumber","farmFieldXp","farmCropXp","farmMinYield","farmStarting","yieldSelect","calcRecipeA","calcRecipeB","calcCraftsA","calcCraftsB","calcStartingQty","calcPlanRecipe"];
 farmInputs.forEach(id=>{const el=$("#"+id);if(el)el.addEventListener("change",()=>{if(id==="yieldSelect")state.farming.selectedYield=Number(el.value); else if(id==="farmChar"){state.farming.characterId=el.value;state.farming.professionId=null;state.farming.tierNumber=null;save();render();} else if(id==="farmProfession"){state.farming.professionId=el.value;state.farming.tierNumber=null;state.calculator={recipeA:"",recipeB:"",craftsA:1,craftsB:1};save();render();} else if(id==="farmTierNumber"){state.farming.tierNumber=Number(el.value);state.farming.tier="Tier "+el.value;state.calculator={recipeA:"",recipeB:"",craftsA:1,craftsB:1};save();render();} else if(id==="calcRecipeA"){state.calculator.recipeA=el.value;state.calculator.recipeB="";save();render();} else if(id==="calcRecipeB"){state.calculator.recipeB=el.value;save();render();} else if(id==="calcCraftsA"){state.calculator.craftsA=Math.max(1,Number(el.value)||1);save();render();} else if(id==="calcCraftsB"){state.calculator.craftsB=Math.max(1,Number(el.value)||1);save();render();} else if(id==="calcStartingQty"){state.calculator.startingQty=Math.max(0,Number(el.value)||0);save();render();} else if(id==="calcPlanRecipe"){state.calculator.planRecipeId=el.value;save();render();}});});
 ["recipeSearch","recipeProfession","recipeTier"].forEach(id=>{const el=$("#"+id);if(el)el.addEventListener(id==="recipeSearch"?"input":"change",()=>{recipeFilters.query=$("#recipeSearch")?.value||"";recipeFilters.profession=$("#recipeProfession")?.value||"";recipeFilters.tier=$("#recipeTier")?.value||"";recipeFilters.page=0;const y=window.scrollY;render();window.scrollTo(0,y);});});
}
function openModal(title,html,onSave){$("#modalTitle").textContent=title;$("#modalBody").innerHTML=html;modalSave=onSave;$("#modal").showModal();}
// Use an explicit click handler rather than relying on dialog-form submit semantics.
$("#modalSave").addEventListener("click",e=>{
 e.preventDefault();
 if(modalSave && modalSave()!==false){save();$("#modal").close();render();}
});
document.querySelectorAll('#modalForm [value="cancel"]').forEach(b=>b.addEventListener("click",e=>{e.preventDefault();$("#modal").close();}));
const field=(label,name,value="",type="text",extra="")=>`<div class="field"><label>${label}</label><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></div>`;
const selectField=(label,name,options,value)=>`<div class="field"><label>${label}</label><select name="${name}">${options.map(o=>`<option value="${esc(o.value)}" ${o.value===value?"selected":""}>${esc(o.label)}</option>`).join("")}</select></div>`;
function action(a,d){
 if(a==="go-characters"){currentView="characters";render();return;}
 if(a==="reload-recipes"){recipeLoadState={status:"idle",error:"",count:0};ensureRecipeData(true);return;}
 if(a==="recipe-prev"){recipeFilters.page=Math.max(0,recipeFilters.page-1);render();return;}
 if(a==="recipe-next"){recipeFilters.page++;render();return;}
 if(a==="use-recipe"){if(recipeLoadState.status!=="ready"){toast("Load the recipe library first.");return;}useRecipe(d.id);return;}
 if(a==="create-armour-set"){createArmourSetProject();return;}
 if(a==="recipe-details"){showRecipeDetails(d.id);return;}
 if(a==="add-character"||a==="edit-character"){
  const c=a==="edit-character"?char(d.id):{name:"",level:"",className:"",notes:""};
  openModal(a==="edit-character"?"Edit character":"Add character",`<div class="form-grid">${field("Character name","name",c.name)}${field("Character level","level",c.level??"","number",'min="1" max="150" step="1" placeholder="e.g. 41"')}${field("Class / race","className",c.className)}<div class="field full"><label>Notes</label><textarea name="notes">${esc(c.notes)}</textarea></div></div>`,()=>{const f=$("#modalBody");const v=n=>f.querySelector(`[name=${n}]`).value.trim();if(!v("name")){toast("Enter a character name.");return false;}if(a==="edit-character")Object.assign(c,{name:v("name"),level:v("level")?Math.max(1,Math.min(150,Number(v("level")))):null,className:v("className"),notes:v("notes")});else state.characters.push({id:uid(),name:v("name"),level:v("level")?Math.max(1,Math.min(150,Number(v("level")))):null,className:v("className"),notes:v("notes"),professions:[]});return true;});return;
 }
 if(a==="add-profession"||a==="edit-profession"){
  const c=char(d.char),p=a==="edit-profession"?c.professions.find(x=>x.id===d.id):{name:"",role:"support",currentTier:1,tierProgress:{}};
  const currentTier=Number(p.currentTier)||1;
  const tierRows=Object.entries(TIER_DATA).map(([key,t])=>{
    const row=p.tierProgress?.[key]||{};
    return `<div class="tier-xp-row"><strong>${t.name}<span class="subtle"> · Tier ${key}</span></strong><label>🟤 <input type="number" min="0" step="1" name="profXp_${key}" value="${Number(row.proficiencyXp)||0}"> / ${t.proficiency}</label><label>🟡 <input type="number" min="0" step="1" name="mastXp_${key}" value="${Number(row.masteryXp)||0}"> / ${t.mastery}</label></div>`;
  }).join("");
  openModal(a==="edit-profession"?"Edit profession":"Add profession",`<div class="form-grid"><div class="field"><label>Profession</label><input name="name" value="${esc(p.name)}"></div><div class="field"><label>Current unlocked tier</label><select name="currentTier">${Object.entries(TIER_DATA).map(([key,t])=>`<option value="${key}" ${Number(key)===currentTier?"selected":""}>${t.name} - Tier ${key}</option>`).join("")}</select></div>${selectField("Role","role",[{value:"progression",label:"Primary progression"},{value:"support",label:"Support"},{value:"utility",label:"Utility"}],p.role||"support")}</div><div class="xp-section"><h3>Crafting progress by tier</h3><p class="help">Enter the XP currently shown for each bronze and gold anvil. XP targets are filled in automatically. Proficiency unlocks the next tier; mastery is tracked separately.</p><div class="tier-xp-table">${tierRows}</div></div><p class="help">The tier dropdown records the highest tier currently unlocked. Each tier keeps its own proficiency and mastery XP, so you can work ahead in proficiency without losing track of earlier mastery.</p><p class="help">Progression means actively levelling. Support means supplying another character. Utility means maintained for convenience, not necessarily levelled.</p>`,()=>{
    const f=$("#modalBody"),v=n=>f.querySelector(`[name="${n}"]`).value.trim(),num=n=>Math.max(0,Number(v(n))||0);
    if(!v("name")){toast("Enter a profession.");return false;}
    const selectedTier=Number(v("currentTier"))||1, tierProgress={};
    for(let t=1;t<=7;t++) tierProgress[String(t)]={proficiencyXp:num(`profXp_${t}`),masteryXp:num(`mastXp_${t}`)};
    const active=tierProgress[String(selectedTier)];
    const updates={name:v("name"),currentTier:selectedTier,tier:tierLabel(selectedTier),role:v("role"),tierProgress,proficiencyXp:active.proficiencyXp,proficiencyTargetXp:TIER_DATA[selectedTier].proficiency,masteryXp:active.masteryXp,masteryTargetXp:TIER_DATA[selectedTier].mastery};
    if(a==="edit-profession")Object.assign(p,updates);else c.professions.push({id:uid(),...updates,proficiency:0,mastery:0,active:v("role")==="progression"});
    return true;
  });return;
 }
 if(a==="add-material"||a==="edit-material"){
  const m=a==="edit-material"?state.materials.find(x=>x.id===d.id):{name:"",tier:"",category:""};
  openModal(a==="edit-material"?"Edit material":"Add material",`<div class="form-grid">${field("Material name","name",m.name)}${field("Tier","tier",m.tier)}${field("Category (ore, wood, hide, food…)","category",m.category)}</div>`,()=>{const f=$("#modalBody"),v=n=>f.querySelector(`[name=${n}]`).value.trim();if(!v("name")){toast("Enter a material name.");return false;}if(a==="edit-material")Object.assign(m,{name:v("name"),tier:v("tier"),category:v("category")});else state.materials.push({id:uid(),name:v("name"),tier:v("tier"),category:v("category"),stocks:[]});return true;});return;
 }
 if(a==="edit-stock"){
  const m=state.materials.find(x=>x.id===d.id);
  openModal("Update character holdings",`<p class="subtle">${esc(m.name)} · Enter the quantity currently held by each character.</p>${state.characters.map(c=>{const s=m.stocks.find(x=>x.charId===c.id);return `<div class="field"><label>${esc(c.name)}</label><input type="number" min="0" name="stock_${c.id}" value="${s?.qty||0}"></div>`}).join("")}`,()=>{state.characters.forEach(c=>{const qty=Math.max(0,Number($("#modalBody").querySelector(`[name="stock_${c.id}"]`).value)||0);let s=m.stocks.find(x=>x.charId===c.id);if(!s){s={charId:c.id,qty:0};m.stocks.push(s);}s.qty=qty;});return true;});return;
 }
 if(a==="new-transfer"){
  if(!state.materials.length){toast("Add a material first.");return;}
  openTransferModal();return;
 }
 if(a==="complete-transfer"){
  const t=state.transfers.find(x=>x.id===d.id),m=state.materials.find(x=>x.id===t.materialId);
  const from=m?.stocks.find(x=>x.charId===t.fromId),to=m?.stocks.find(x=>x.charId===t.toId);
  if(!from||from.qty<t.qty){toast("Source inventory is lower than the planned transfer. Update stock first.");return;}
  from.qty-=t.qty;if(!to)m.stocks.push({charId:t.toId,qty:t.qty});else to.qty+=t.qty;t.done=true;save();render();toast("Transfer recorded and inventories updated.");return;
 }
 if(a==="add-project"||a==="edit-project"){
  const p=a==="edit-project"?state.projects.find(x=>x.id===d.id):{name:"",charId:state.characters[0]?.id,profession:"",notes:"",requirements:[],status:"Planning"};
  openProjectModal(p,a==="edit-project");return;
 }
 if(a==="project-transfer"){const p=state.projects.find(x=>x.id===d.id);planProjectTransfers(p);return;}
 if(a==="recalculate-project"){const p=state.projects.find(x=>x.id===d.id);if(p.recipeSet){const remaining=availableStockByItem(),plans=[];for(const item of p.recipeSet){const recipe=window.LotroRecipeEngine?.find(item.recipeId);if(!recipe){ensureRecipeData();toast("Loading recipe data; try again in a moment.");return;}const plan=window.LotroRecipeEngine.expand(item.recipeId,item.quantity,{preferredProfession:"METALSMITH",availableByItem:remaining});for(const x of plan.stockUsed||[])if(x.itemId)remaining[x.itemId]=Math.max(0,(Number(remaining[x.itemId])||0)-x.quantity);plans.push({name:item.name,plan});}p.recipePlans=plans;p.recipePlan={steps:plans.flatMap(x=>x.plan.steps),totalXp:plans.reduce((n,x)=>n+x.plan.totalXp,0),warnings:plans.flatMap(x=>x.plan.warnings)};const totals=new Map();for(const entry of plans)for(const x of [...entry.plan.stockUsed,...entry.plan.rawMaterials]){const key=x.itemId||x.name;const old=totals.get(key)||{...x,quantity:0};old.quantity+=x.quantity;totals.set(key,old);}p.requirements=[...totals.values()].map(x=>({materialId:materialForItem(x).id,qty:x.quantity}));}else{if(!window.LotroRecipeEngine?.find(p.recipeId)){ensureRecipeData();toast("Loading recipe data; try again in a moment.");return;}const plan=window.LotroRecipeEngine.expand(p.recipeId,p.recipeQuantity||1,{preferredProfession:p.profession,availableByItem:availableStockByItem()});p.recipePlan=plan;p.requirements=[...(plan.stockUsed||[]),...(plan.rawMaterials||[])].map(x=>({materialId:materialForItem(x).id,qty:x.quantity}));}save();render();toast("Project ingredient plan recalculated against current inventory and reservations.");return;}
 if(a==="toggle-project"){const p=state.projects.find(x=>x.id===d.id);if(p.status==="Complete"){p.status="Planning";save();render();return;}const missing=[];for(const req of p.requirements||[]){const m=state.materials.find(x=>x.id===req.materialId);const qty=m?.stocks.find(x=>x.charId===p.charId)?.qty||0;if(qty<req.qty)missing.push(`${m?.name||"Material"}: ${req.qty-qty}`);}if(missing.length){toast("Move all required materials to the crafting character first.");return;}for(const req of p.requirements||[]){const m=state.materials.find(x=>x.id===req.materialId);const stock=m.stocks.find(x=>x.charId===p.charId);stock.qty-=req.qty;}const outputs=p.recipeOutputs||(p.recipeOutput?[p.recipeOutput]:[]);for(const output of outputs){const item={itemId:output.itemId,name:output.name};const m=materialForItem(item);let stock=m.stocks.find(x=>x.charId===p.charId);if(!stock){stock={charId:p.charId,qty:0};m.stocks.push(stock);}stock.qty+=output.quantity;}p.status="Complete";save();render();toast("Project completed; materials consumed and output added to inventory.");return;}
 if(a==="record-crafts"){
  const f=state.farming,c=state.characters.find(x=>x.id===f.characterId),p=c?.professions.find(x=>x.id===f.professionId),eng=window.LotroRecipeEngine,calc=state.calculator||{};
  const ra=eng?.find(calc.recipeA),rb=eng?.find(calc.recipeB),cycle=calculateProcessingCycle(eng,ra,rb,calc.startingQty),na=cycle.valid?cycle.craftsA:Math.max(1,Number(calc.craftsA)||1),nb=rb?(cycle.valid?cycle.craftsB:Math.max(1,Number(calc.craftsB)||1)):0;
  if(!p||!ra){toast("Choose a character, profession and valid recipe.");return;}
  if(cycle.valid&&na===0){toast("Starting material quantity is too low for one processing action.");return;}
  const xp=cycle.valid?cycle.xp:ra.xp*na+(rb?rb.xp*nb:0);addProfessionXp(p,Number(f.tierNumber)||1,xp);
  calc.history||=[];calc.history.push({date:new Date().toISOString(),profession:p.name,tier:Number(f.tierNumber)||1,recipeA:ra.name,craftsA:na,recipeB:rb?.name||"",craftsB:nb,xp});
  save();render();toast("Recorded "+xp+" actual crafting XP.");return;
 }
 if(a==="save-farm-settings"){
  const f=state.farming;f.characterId=$("#farmChar").value;f.professionId=$("#farmProfession")?.value||null;f.tierNumber=Number($("#farmTierNumber").value)||1;f.tier="Tier "+f.tierNumber;f.fieldXp=Math.max(0,Number($("#farmFieldXp").value)||0);f.cropXp=Math.max(0,Number($("#farmCropXp").value)||0);f.minYield=Math.max(1,Number($("#farmMinYield").value)||1);f.starting=Math.max(0,Number($("#farmStarting").value)||0);save();render();toast("Calculator settings updated.");return;
 }
 if(a==="record-field"){const f=state.farming,y=Number($("#yieldSelect").value);const c=state.characters.find(x=>x.id===f.characterId);const p=c?.professions.find(x=>x.id===f.professionId);if(!p){toast("Choose a character and profession first.");return;}addProfessionXp(p,Number(f.tierNumber)||1,f.fieldXp);f.fields++;f.harvested+=y;f.history.push(y);f.selectedYield=y;save();render();return;}
 if(a==="process-one"||a==="process-five"||a==="process-all"){const f=state.farming,avail=Math.max(0,f.starting+f.harvested-f.processed);const n=Math.min(a==="process-one"?1:a==="process-five"?5:avail,avail);const c=state.characters.find(x=>x.id===f.characterId);const p=c?.professions.find(x=>x.id===f.professionId);if(!p){toast("Choose a character and profession first.");return;}f.processed+=n;addProfessionXp(p,Number(f.tierNumber)||1,n*f.cropXp);save();render();return;}
 if(a==="reset-farm"){if(confirm("Clear the field log and crop counts? XP already recorded on the character will remain.")){const f=state.farming;f.fields=0;f.harvested=0;f.processed=0;f.starting=0;f.history=[];save();render();}return;}
}
function openTransferModal(prefill={}){
 const matOpts=state.materials.map(m=>({value:m.id,label:m.name})),charOpts=state.characters.map(c=>({value:c.id,label:c.name}));
 const first=state.materials[0];
 openModal("Plan a material transfer",`<div class="form-grid">${selectField("Material","materialId",matOpts,prefill.materialId||first?.id)}${field("Quantity","qty",prefill.qty||1,"number",'min="1"')}${selectField("From character","fromId",charOpts,prefill.fromId||state.characters[0]?.id)}${selectField("To character","toId",charOpts,prefill.toId||state.characters[1]?.id||state.characters[0]?.id)}</div><p class="help">Planning does not change inventory. Confirm the transfer after moving the items in game.</p>`,()=>{const f=$("#modalBody"),v=n=>f.querySelector(`[name=${n}]`).value;const t={id:uid(),materialId:v("materialId"),qty:Math.max(1,Number(v("qty"))||1),fromId:v("fromId"),toId:v("toId"),done:false};if(t.fromId===t.toId){toast("Choose two different characters.");return false;}state.transfers.push(t);return true;});
}
function openProjectModal(p,editing){
 const charOpts=state.characters.map(c=>({value:c.id,label:c.name}));
 const mats=state.materials.map(m=>({value:m.id,label:m.name}));
 openModal(editing?"Edit crafting project":"New crafting project",`<div class="form-grid">${field("Project name","name",p.name)}${selectField("Character","charId",charOpts,p.charId)}${field("Profession","profession",p.profession)}${selectField("Status","status",[{value:"Planning",label:"Planning"},{value:"In progress",label:"In progress"},{value:"Complete",label:"Complete"}],p.status||"Planning")}<div class="field full"><label>Notes</label><textarea name="notes">${esc(p.notes)}</textarea></div></div><div class="section-title"><h2 style="font-size:16px">Material requirements</h2></div><div id="reqRows">${p.requirements.map(r=>requirementRow(r,mats)).join("")}</div><button type="button" class="button button-small" id="addReq">+ Add material requirement</button><p class="help">Requirements are the total quantities this project needs, not just the remaining amount.</p>`,()=>{const f=$("#modalBody"),v=n=>f.querySelector(`[name=${n}]`).value.trim();const req=[...f.querySelectorAll(".req-row")].map(row=>({materialId:row.querySelector("[name=materialId]").value,qty:Math.max(0,Number(row.querySelector("[name=reqQty]").value)||0)})).filter(r=>r.materialId&&r.qty>0);Object.assign(p,{name:v("name"),charId:v("charId"),profession:v("profession"),status:v("status"),notes:v("notes"),requirements:req});if(!editing)state.projects.push(p);return true;});
 $("#addReq").onclick=()=>{$("#reqRows").insertAdjacentHTML("beforeend",requirementRow({materialId:mats[0]?.value,qty:1},mats));};
}
function requirementRow(r,mats){return `<div class="req-row form-grid" style="grid-template-columns:1fr 110px;gap:8px">${selectField("Material","materialId",mats,r.materialId)}${field("Qty","reqQty",r.qty,"number",'min="1"')}</div>`;}
function planProjectTransfers(p){
 const target=char(p.charId);if(!target){toast("Choose a project character first.");return;}
 const status=reservationLedger().get(p.id);if(!status){toast("No project reservation data available.");return;}
 const planned=[];
 for(const a of status.allocations.filter(x=>x.charId!==p.charId)){const already=state.transfers.filter(t=>!t.done&&t.materialId===a.materialId&&t.fromId===a.charId&&t.toId===p.charId).reduce((n,t)=>n+t.qty,0);const qty=Math.max(0,a.qty-already);if(qty>0)planned.push({materialId:a.materialId,fromId:a.charId,toId:p.charId,qty,done:false,id:uid(),projectId:p.id});}
 if(!planned.length){toast(status.shortages.length?"Some materials are not recorded anywhere in the roster yet.":"No transfers needed; required stock is already with the crafting character.");return;}
 state.transfers.push(...planned);save();render();toast(`${planned.length} transfer line(s) added. Confirm after moving them in game.`);
}
$("#exportBtn").onclick=()=>{const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="lotro-crafting-backup-"+new Date().toISOString().slice(0,10)+".json";a.click();URL.revokeObjectURL(a.href);toast("Backup exported.");};
$("#importBtn").onclick=()=>$("#importFile").click();
$("#importFile").onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const incoming=JSON.parse(await file.text());if(!incoming.characters||!incoming.materials||!incoming.farming)throw new Error();if(!confirm("Importing replaces the data currently saved in this browser. Export a backup first if you want to keep it. Continue?"))return;state=incoming;save();render();toast("Backup imported.");}catch{toast("That file doesn't look like a valid companion backup.");}e.target.value="";};
window.addEventListener("beforeunload",()=>localStorage.setItem(KEY,JSON.stringify(state)));
render();
})();