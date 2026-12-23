/* LOTRO recipe data adapter.
 * Source: LotroCompanion/lotro-data lore/recipes.xml (public game-data export).
 * The app filters the source to crafting tiers 1-7 (Westfold) in the browser.
 */
(() => {
  const SOURCE_URL = "https://raw.githubusercontent.com/LotroCompanion/lotro-data/master/lore/recipes.xml";
  const TIER_NAMES = {1:"Apprentice",2:"Journeyman",3:"Expert",4:"Artisan",5:"Master",6:"Supreme",7:"Westfold"};
  let recipes = null;
  let loading = null;
  let sourceInfo = null;
  const DB_NAME="lotro-crafting-recipe-cache";
  const STORE_NAME="source";
  function openCache(){return new Promise((resolve,reject)=>{if(!("indexedDB" in window)){resolve(null);return;}const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE_NAME))req.result.createObjectStore(STORE_NAME);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
  async function readCache(){try{const db=await openCache();if(!db)return null;return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE_NAME,"readonly"),req=tx.objectStore(STORE_NAME).get("recipesXml");req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);});}catch{return null;}}
  async function writeCache(xml){try{const db=await openCache();if(!db)return;await new Promise((resolve,reject)=>{const tx=db.transaction(STORE_NAME,"readwrite");tx.objectStore(STORE_NAME).put(xml,"recipesXml");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}catch{/* cache is optional */}}
  const attr = (el, key, fallback="") => el?.getAttribute(key) ?? fallback;
  const num = (value, fallback=1) => value === null || value === "" ? fallback : (Number(value) || 0);
  const itemFrom = el => ({itemId:attr(el,"itemId"),name:attr(el,"name","Unnamed item"),icon:attr(el,"icon")});

  function parse(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("The recipe source returned invalid XML.");
    const out = [...doc.querySelectorAll("recipe")].map(el => {
      const tier = Number(attr(el,"tier",0));
      if (tier < 1 || tier > 7) return null;
      const rr = el.querySelector("recipeResult");
      const ingredients = [...(rr?.querySelectorAll(":scope > ingredient") || [])].map(group => ({
        quantity:num(attr(group,"quantity"),1), optional:attr(group,"optional")==="true",
        criticalChanceBonus:num(attr(group,"criticalChanceBonus"),0),
        choices:[...group.querySelectorAll("ingredientItem")].map(itemFrom)
      })).filter(x=>x.choices.length);
      const packs = [...el.querySelectorAll(":scope > ingredientPack")].map(pack=>({
        quantity:num(attr(pack,"count"),1), item:{itemId:attr(pack,"itemId"),name:attr(pack,"name","Ingredient Pack")}
      }));
      const results = [...(rr?.querySelectorAll(":scope > result") || [])].map(group=>({
        quantity:num(attr(group,"quantity"),1),critical:attr(group,"critical")==="true",
        items:[...group.querySelectorAll("resultItem")].map(itemFrom)
      })).filter(x=>x.items.length);
      const scroll = el.querySelector(":scope > scrollItem");
      return {
        id:attr(el,"id"),name:attr(el,"name","Unnamed recipe"),profession:attr(el,"profession"),tier,
        tierName:TIER_NAMES[tier],category:attr(el,"category"),xp:num(attr(el,"xp"),0),
        cooldown:attr(el,"cooldown"),singleUse:attr(el,"singleUse")==="true",guild:attr(el,"guild"),
        scroll:scroll?itemFrom(scroll):null,ingredients,packs,results,
        normalResults:results.filter(x=>!x.critical),criticalResults:results.filter(x=>x.critical),
        optionalIngredients:ingredients.filter(x=>x.optional),
        requiredIngredients:ingredients.filter(x=>!x.optional)
      };
    }).filter(Boolean);
    const byOutput = new Map();
    for (const recipe of out) for (const result of recipe.normalResults) for (const item of result.items) {
      if (!item.itemId) continue;
      if (!byOutput.has(item.itemId)) byOutput.set(item.itemId, []);
      byOutput.get(item.itemId).push(recipe);
    }
    return {recipes:out,byOutput};
  }

  async function load(force=false) {
    if (recipes && !force) return recipes;
    if (loading && !force) return loading;
    loading = (async()=>{
      if(!force){
        const cached=await readCache();
        if(cached){try{recipes=parse(cached);sourceInfo={url:SOURCE_URL,loadedAt:new Date().toISOString(),recipeCount:recipes.recipes.length,sourceBytes:cached.length,cached:true};return recipes;}catch{/* discard malformed cache and fetch fresh */}}
      }
      const response = await fetch(SOURCE_URL,{cache:force?"no-cache":"default"});
      if (!response.ok) throw new Error(`Recipe source returned HTTP ${response.status}.`);
      const xml = await response.text();
      const parsed = parse(xml);
      recipes = parsed;
      sourceInfo = {url:SOURCE_URL,loadedAt:new Date().toISOString(),recipeCount:recipes.recipes.length,sourceBytes:xml.length,cached:false};
      writeCache(xml);
      return recipes;
    })();
    try { return await loading; } finally { loading=null; }
  }

  function all(){ return recipes?.recipes || []; }
  function info(){ return sourceInfo; }
  function find(id){ return all().find(r=>r.id===String(id)) || null; }
  function outputs(recipe){ return recipe.normalResults.flatMap(group=>group.items.map(item=>({...item,quantity:group.quantity}))); }
  function outputName(recipe){ return outputs(recipe)[0]?.name || recipe.name; }
  function search({query="",profession="",tier=""}={}) {
    const q=query.trim().toLowerCase();
    return all().filter(r=>(!profession||r.profession===profession)&&(!tier||String(r.tier)===String(tier))&&(!q||r.name.toLowerCase().includes(q)||outputName(r).toLowerCase().includes(q)||r.id===q));
  }
  function chooseRecipe(itemId, preferredProfession="") {
    const options=recipes?.byOutput.get(String(itemId)) || [];
    if (!options.length) return null;
    return [...options].sort((a,b)=>{
      const ap=preferredProfession&&a.profession===preferredProfession?0:1;
      const bp=preferredProfession&&b.profession===preferredProfession?0:1;
      return ap-bp || a.tier-b.tier || a.requiredIngredients.length-b.requiredIngredients.length || a.name.localeCompare(b.name);
    })[0];
  }
  function alternatives(itemId, desiredOutput=1, options={}) {
    const candidates=recipes?.byOutput.get(String(itemId)) || [];
    return candidates.map(recipe=>{
      const plan=expand(recipe.id,desiredOutput,options);
      const rawUnits=plan?.rawMaterials.reduce((n,x)=>n+x.quantity,0)||0;
      const stockUnits=plan?.stockUsed.reduce((n,x)=>n+x.quantity,0)||0;
      return {recipe,plan,rawUnits,stockUnits,crafts:plan?.totalCrafts||0,xp:plan?.totalXp||0};
    }).sort((a,b)=>b.stockUnits-a.stockUnits||a.rawUnits-b.rawUnits||a.crafts-b.crafts||a.xp-b.xp);
  }
  function expand(recipeId, desiredOutput=1, options={}) {
    const root=find(recipeId); if(!root) return null;
    const steps=[]; const raw=new Map(); const stockUsed=new Map(); const visiting=new Set(); const warnings=[];
    const preferred=options.preferredProfession||"";
    const available={...(options.availableByItem||{})};
    const addTo=(map,item,qty)=>{const key=item.itemId||item.name;const old=map.get(key)||{itemId:item.itemId,name:item.name,quantity:0};old.quantity+=qty;map.set(key,old);};
    const useOrExpand=(item,qty,depth)=>{
      const key=String(item.itemId||"");const have=key?Math.max(0,Number(available[key])||0):0;const use=Math.min(qty,have);
      if(use>0){addTo(stockUsed,item,use);available[key]=have-use;}
      const remaining=qty-use;if(remaining<=0)return;
      const sub=key?chooseRecipe(key,preferred):null;
      if(sub)walk(sub,remaining,depth+1);else addTo(raw,item,remaining);
    };
    function walk(recipe, targetQty, depth=0){
      if(depth>12){warnings.push(`Expansion depth limit reached at ${recipe.name}.`);return;}
      const primary=outputs(recipe)[0]; if(!primary){warnings.push(`No standard output recorded for ${recipe.name}.`);return;}
      const crafts=Math.ceil(targetQty/Math.max(1,primary.quantity));
      if(visiting.has(primary.itemId)){warnings.push(`Circular recipe chain detected for ${primary.name}.`);addRaw(primary,targetQty);return;}
      visiting.add(primary.itemId);
      steps.push({recipeId:recipe.id,name:recipe.name,profession:recipe.profession,tier:recipe.tier,tierName:recipe.tierName,crafts,xp:recipe.xp*crafts,output:primary.name,outputQty:primary.quantity*crafts});
      for(const group of recipe.requiredIngredients){
        const item=group.choices[0]; const qty=group.quantity*crafts;
        useOrExpand(item,qty,depth);
      }
      for(const pack of recipe.packs) useOrExpand(pack.item,pack.quantity*crafts,depth);
      visiting.delete(primary.itemId);
    }
    walk(root,Math.max(1,Number(desiredOutput)||1));
    return {recipeId:root.id,recipeName:root.name,desiredOutput:Math.max(1,Number(desiredOutput)||1),steps,rawMaterials:[...raw.values()],stockUsed:[...stockUsed.values()],warnings,totalCrafts:steps.reduce((n,s)=>n+s.crafts,0),totalXp:steps.reduce((n,s)=>n+s.xp,0)};
  }

  window.LotroRecipeEngine={load,all,info,find,search,outputs,outputName,alternatives,expand,TIER_NAMES,SOURCE_URL};
})();
