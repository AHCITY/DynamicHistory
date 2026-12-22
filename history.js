/* DynamicHistory — MIT */
"use strict";
{
  const summary=$("summary"), list=$("matches"), remove=$("remove"), scan=$("scan");
  let generation=0, snapshot, busy=false, selected=new Set();
  function invalidate(){
    generation++;
    selected.clear();
    list.replaceChildren();
    remove.disabled=true;
    summary.textContent="";
  }
  browser.storage.onChanged.addListener((changes,area)=>{
    if(area==="local" && changes[DH.KEY])invalidate();
  });
  function update(){
    remove.textContent="Remove selected ("+selected.size+")";
    remove.disabled=busy || dirty || !selected.size || saved?.mode!=="automatic";
  }
  function evaluateBatch(items){
    return new Promise((resolve,reject)=>{
      const worker=new Worker("matcher-worker.js");
      const stop=()=>{clearTimeout(timer);worker.terminate();};
      const fail=()=>{stop();reject(Error("Rule check failed or timed out. Try simpler patterns."));};
      const timer=setTimeout(fail,3000);
      worker.onerror=fail;
      worker.onmessage=event=>{stop();resolve(event.data);};
      worker.postMessage({options:snapshot,items});
    });
  }
  function row(item,result){
    const label=document.createElement("label"), box=document.createElement("input");
    box.type="checkbox";
    box.disabled=snapshot.mode!=="automatic";
    box.onchange=()=>{
      if(box.checked)selected.add(item);
      else selected.delete(item);
      update();
    };
    label.append(box,item.url+"\n"+result.reason+" "+result.target);
    list.append(label);
  }
  scan.onclick=async()=>{
    if(busy)return;
    invalidate();
    const token=generation;
    snapshot=saved;
    if(dirty || saving || DHMatcher.compile(snapshot).errors.length){
      summary.textContent="Finish saving valid rules first.";
      return;
    }
    busy=scan.disabled=true;
    summary.textContent="Checking history…";
    let count=0,endTime=Date.now(),limited=false;
    const seen=new Set();
    try{
      while(token===generation){
        const page=await browser.history.search({text:"",startTime:0,endTime,maxResults:1000});
        const items=page.filter(item=>{
          if(!item.url || seen.has(item.url))return false;
          seen.add(item.url);
          return true;
        });
        for(let i=0;i<items.length;i+=100){
          const batch=items.slice(i,i+100);
          const results=await evaluateBatch(batch);
          if(token!==generation)return;
          results.forEach((result,j)=>{
            if(result.status==="error")throw Error(result.reason);
            if(result.status==="matched"){
              if(count<300)row(batch[j],result);
              count++;
            }
          });
        }
        if(page.length<1000)break;
        const boundary=Math.min(...page.map(item=>item.lastVisitTime));
        if(!Number.isFinite(boundary)||boundary>=endTime || seen.size>=50000){limited=true;break;}
        endTime=boundary;
      }
      if(token===generation)summary.textContent=count+" matches in "+seen.size+" URLs."+
        (limited?" Partial scan.":"")+(count>300?" Showing the first 300.":"")+
        (snapshot.mode==="preview"?" Preview only. Enable auto-remove and scan again to delete.":"");
    }catch(error){
      invalidate();
      summary.textContent="Scan stopped. "+error.message;
    }finally{busy=scan.disabled=false;update();}
  };
  remove.onclick=async()=>{
    if(remove.disabled || busy)return;
    const token=generation, items=[...selected];
    if(!await confirmAction("Remove "+items.length+" URLs?","Firefox will erase every visit to the selected addresses. This cannot be undone."))return;
    busy=scan.disabled=list.inert=true;
    update();
    let done=0;
    try{
      for(const item of items){
        const current=await DH.getSettings();
        if(token!==generation || dirty || current.mode!=="automatic" || JSON.stringify(current)!==JSON.stringify(snapshot))break;
        const url=item.url;
        if(!(await browser.history.getVisits({url})).length)continue;
        if(token!==generation || dirty)break;
        await browser.history.deleteUrl({url});
        if((await browser.history.getVisits({url})).length)break;
        done++;
      }
    }catch(_){ /* Report only verified removals. */ }
    finally{
      invalidate();
      busy=scan.disabled=list.inert=false;
      update();
      summary.textContent="Verified "+done+" of "+items.length+" removals."+(done<items.length?" Scan again to check remaining visits.":"");
    }
  };
}
