/* DynamicHistory — MIT, original copyright (c) 2017 Andy Bao. */
"use strict";
const states = new Map();
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let revision=0;
let rulesReady=DH.ensureSettings().then(DHMatcher.compile);
const pending=new Map();

function notifyPopup(){ browser.runtime.sendMessage({type:"statusChanged"}).catch(()=>{}); }
function stateFor(tabId, result, url, rev) {
  const state={...result,url,revision:rev};
  states.set(tabId,state);
  const opt = state.options || DH.DEFAULTS;
  const marked=state.status==="removed";
  const label=marked&&opt.doBadge?opt.badgeText:"";
  Promise.all([
    browser.browserAction.setBadgeText({tabId,text:label}),
    browser.browserAction.setBadgeBackgroundColor({tabId,color:opt.badgeColor})
  ]).catch(()=>{});
  notifyPopup(); return state;
}
async function checkedPage(request,sender) {
  if (!sender.tab || sender.frameId!==0 || typeof request.url!=="string" || request.url!==sender.url) return {status:"unsupported",reason:"No current top-level page."};
  const tabId=sender.tab.id;
  const serial=(pending.get(tabId)||0)+1;
  pending.set(tabId,serial);
  const current=()=>pending.get(tabId)===serial;
  const rev=revision;
  const compiled=await rulesReady;
  const tab=await browser.tabs.get(tabId).catch(()=>null);
  if (!tab || tab.url!==request.url || !current() || revision!==rev) return {status:"stale"};
  const result=await DHMatcher.evaluateAsync(compiled,request.url,typeof request.text==="string"?request.text:null);
  if (!current() || revision!==rev) return {status:"stale"};
  const options=compiled.options;
  if (result.status==="matched") {
    // Never delete existing history merely because a setting has changed.
    if (options.mode!=="automatic" || request.reviewOnly || tab.incognito || sender.tab.incognito) {
      result.status="preview";
      result.reason += request.reviewOnly && options.mode==="automatic"
        ? " Rules changed. Reload or apply to this page."
        : " Preview only. History is unchanged.";
    } else {
      // deleteUrl affects all visits to the exact URL; never issue a broad
      // range or domain deletion. Re-check current URL and configuration.
      try {
        const url=request.url;
        const visits=()=>browser.history.getVisits({url});
        let recorded=await visits();
        // Firefox may still be committing a navigation at document_idle.
        for (const delay of [150,500]) {
          if (recorded.length || states.get(tabId)?.status==="removed") break;
          await pause(delay);
          if (!current() || revision!==rev) return {status:"stale"};
          recorded=await visits();
        }
        const latest=await browser.tabs.get(tabId);
        if (latest.url!==url || latest.incognito || !current() || revision!==rev) return {status:"stale"};
        if (recorded.length) {
          await browser.history.deleteUrl({url});
          if ((await visits()).length) throw Error("Visits remain");
        } else if (states.get(tabId)?.status!=="removed") {
          return stateFor(tabId,{...result,options,status:"preview",reason:"Rule matched. No recorded visit was found."},url,rev);
        }
        result.status="removed";
        result.reason += " Firefox reports no remaining visits.";
      } catch (_) {
        result.status="error";
        result.reason="Could not verify removal. Check history and reload to retry.";
      }
    }
  }
  if (!current() || revision!==rev) return {status:"stale"};
  return stateFor(tabId,{...result,options},request.url,rev);
}
browser.runtime.onMessage.addListener((request,sender)=>{
  if (!request || typeof request!=="object") return;
  if (request.type==="settings") return rulesReady.then(c=>c.options);
  if (request.type==="evaluate") return checkedPage(request,sender).catch(()=>({status:"error",reason:"Unable to evaluate this page."}));
  if (request.type==="status") {
    return browser.tabs.query({active:true,currentWindow:true}).then(async tabs=>{
      const tab=tabs[0], opt=(await rulesReady).options;
      if (!tab || !DHMatcher.webURL(tab.url)) return {status:"unsupported",reason:"Firefox internal or restricted page.",options:opt};
      const entry=states.get(tab.id);
      return entry&&entry.url===tab.url&&entry.revision===revision?entry:
        {status:"pending",reason:"Waiting for the current page scan. Reload if the page was open before installation.",options:opt};
    });
  }
});
async function clearTab(tabId) {
  pending.set(tabId,(pending.get(tabId)||0)+1);
  states.delete(tabId);

  notifyPopup();
  await browser.browserAction.setBadgeText({tabId,text:""}).catch(()=>{});
}
browser.tabs.onUpdated.addListener((tabId,change)=>{
  if (change.status==="loading" || change.url) {
    clearTab(tabId);
    if (change.url) browser.tabs.sendMessage(tabId,{type:"navigation"}).catch(()=>{});
  }
});
browser.history.onVisited.addListener(item=>{
  // A late write (or a repeat visit) needs another current-page check.
  for (const [id,state] of states) {
    if (item.url===state.url && state.options.mode==="automatic" &&
        (state.status==="removed" || state.status==="preview"))
      browser.tabs.sendMessage(id,{type:"recheck"}).catch(()=>{});
  }
});
browser.tabs.onRemoved.addListener(tabId=>{ pending.delete(tabId); states.delete(tabId);  });
browser.storage.onChanged.addListener((changes,area)=>{
  if(area!=="local"||!changes[DH.KEY]) return;
  const {oldValue,newValue}=changes[DH.KEY];
  if(JSON.stringify(oldValue)===JSON.stringify(newValue))return;
  revision++;
  rulesReady=Promise.resolve(DHMatcher.compile(changes[DH.KEY].newValue));
  const previous=DH.normalize(oldValue), next=DH.normalize(newValue);
  const cosmetic=["theme","doOutline","outlineColor","doBadge","badgeColor","badgeText","doPrefix","prefixText","injectCss","cssCode"];
  if(Object.keys(previous).some(key=>!cosmetic.includes(key)&&previous[key]!==next[key])){
    for(const id of states.keys())clearTab(id);
  }
});
browser.runtime.onInstalled.addListener(async details=>{
  if(details.reason==="install") await browser.runtime.openOptionsPage().catch(()=>{});
});
