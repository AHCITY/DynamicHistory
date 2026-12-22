/* DynamicHistory — MIT, original copyright (c) 2017 Andy Bao. */
"use strict";
const $=id=>document.getElementById(id);
const keys=Object.keys(DH.DEFAULTS);
let saved=null, dirty=false;
function readForm(){
  const result={};
  for(const key of keys){
    const field=$(key);
    result[key]=field.type==="checkbox"?field.checked:field.value;
  }
  return DH.normalize(result);
}
function writeForm(settings){
  for(const key of keys){const field=$(key);if(field.type==="checkbox")field.checked=settings[key];else field.value=settings[key];}
  refresh();
}
function refresh(){
  const value=readForm(), compiled=DHMatcher.compile(value);
  DH.applyTheme(value.theme);
  for(const [toggle,fields] of [["doOutline",["outlineColor"]],["doPrefix",["prefixText"]],["doBadge",["badgeText","badgeColor"]],["injectCss",["cssCode"]]])for(const id of fields)$(id).disabled=!value[toggle];
  $("wholeWords").disabled=value.doRegexDangerKeywords;
  $("caseSensitive").disabled=value.doRegexDangerKeywords;
  $("outline-demo").style.borderColor=value.doOutline?value.outlineColor:"transparent";
  $("rule-count").textContent=["safeDomains","dangerDomains","badWords"].reduce((n,k)=>n+DHMatcher.lines(value[k]).length,0)+" rules";
  const errors=$("errors");errors.hidden=!compiled.errors.length;
  errors.textContent=compiled.errors.map(e=>e.field+": "+e.rule+" — "+e.message).join("\n");
  dirty=saved!==null&&JSON.stringify(saved)!==JSON.stringify(value);
  $("mode-note").textContent=value.mode==="preview"?"Dashed border on matches. History stays intact.":"Removes all visits to each matching URL on navigation.";
  $("host-hint").textContent="One rule per line. Always keep wins. "+(value.doCheckEntireUrl?"Use complete URLs.":"Plain domains include www and both HTTP and HTTPS.");
  $("outline-demo").style.borderStyle=value.mode==="preview"?"dashed":"solid";
  $("retry").hidden=true;
  $("save-status").textContent=compiled.errors.length?"Rules need attention":dirty?"Editing":"Saved";
  $("save-detail").textContent=dirty?"Leave the field to save.":"";
  return compiled;
}
async function confirmAction(title,message){
  $("confirm-title").textContent=title;$("confirm-text").textContent=message;
  const dialog=$("confirm-dialog");
  return new Promise(resolve=>{
    dialog.addEventListener("close",()=>resolve(dialog.returnValue==="confirm"),{once:true});
    dialog.returnValue="cancel";dialog.showModal();
  });
}
let saving=false,queued=false;
async function apply(){
  if(!saved)return;
  if(saving){queued=true;return;}
  const result=refresh();
  if(result.errors.length||!dirty)return;
  saving=true;
  try {
    const value=result.options;
    if(value.mode==="automatic" && saved.mode!=="automatic" &&
       !await confirmAction("Enable automatic removal?","Firefox removes all visits to each matching URL. Reload open pages to apply new rules.")){
      $("mode").value="preview";
      refresh();
      queued=dirty;
      return;
    }
    $("save-status").textContent="Saving…";
    if(JSON.stringify(await DH.getSettings())!==JSON.stringify(saved))
      throw Error("Settings changed elsewhere. Export your edits and reload.");
    saved=await DH.saveSettings(value);
    refresh();
  }catch(error){
    $("save-status").textContent="Not saved";
    $("save-detail").textContent=error.message;
    $("retry").hidden=false;
  }finally{
    saving=false;
    if(queued){queued=false;apply();}
  }
}
function navigate(){
  const panels=[...document.querySelectorAll("main section")];
  const active=panels.find(p=>"#"+p.id===location.hash)||$("rules");
  for(const panel of panels)panel.hidden=panel!==active;
  for(const link of document.querySelectorAll("nav a"))
    link.setAttribute("aria-current",link.hash==="#"+active.id?"page":"false");
}
addEventListener("hashchange",navigate);
navigate();
for(const key of keys){
  $(key).addEventListener("input",refresh);
  $(key).addEventListener("change",apply);
}
$("retry").addEventListener("click",apply);
document.addEventListener("keydown",event=>{if((event.ctrlKey||event.metaKey)&&event.key==="s"){event.preventDefault();apply();}});
addEventListener("beforeunload",event=>{if(dirty){event.preventDefault();event.returnValue="";}});
$("test").addEventListener("click",async()=>{
  const result=await DHMatcher.evaluateAsync(refresh(),$("test-url").value,$("test-text").value);
  const box=$("test-result");box.hidden=false;box.dataset.status=result.status;
  box.textContent=result.reason+(result.target?"\nRule: "+result.target:"")+"\nNo history was changed.";
});
$("backup").addEventListener("click",()=>{
  const blob=new Blob([JSON.stringify(readForm(),null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="DynamicHistory-settings-"+new Date().toISOString().slice(0,10)+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$("restore").addEventListener("click",()=>{$("file-input").value="";$("file-input").click();});
$("file-input").addEventListener("change",async()=>{
  const file=$("file-input").files[0];if(!file)return;
  try{
    if(file.size>1024*1024)throw Error("Backup exceeds 1 MB");
    const value=JSON.parse(await file.text());
    if(!value||typeof value!=="object"||Array.isArray(value)||!["dangerDomains","badWords","safeDomains"].some(k=>typeof value[k]==="string")||keys.some(k=>Object.hasOwn(value,k)&&typeof value[k]!==typeof DH.DEFAULTS[k]))throw Error("Not a DynamicHistory settings backup");
    const imported=DH.normalize({...saved,...value,mode:"preview"});
    if(DHMatcher.compile(imported).errors.length)throw Error("Invalid rules in backup. Your saved settings are unchanged.");
    if(await confirmAction("Replace current settings?","The backup will open in preview mode.")){
      writeForm(imported);
      await apply();
    }
  }catch(error){$("save-status").textContent="Import failed";$("save-detail").textContent=error.message;}
});
$("reset").addEventListener("click",async()=>{
  if(!await confirmAction("Reset settings?","Remove your rules and restore default settings?"))return;
  writeForm(DH.DEFAULTS);await apply();
});
async function init(){
  try {
    saved=await DH.getSettings();
    writeForm(saved);
    document.querySelector("main").inert=false;
  } catch (_) {
    $("save-status").textContent="Unable to load settings";$("save-detail").textContent="Reload this page before editing.";
  }
}
init();
