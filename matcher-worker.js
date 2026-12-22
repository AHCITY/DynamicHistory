/* DynamicHistory — MIT */
"use strict";
importScripts("shared.js","matcher.js");
self.onmessage=event=>{
  const {options,url,text}=event.data;
  const compiled=DHMatcher.compile(options);
  if(event.data.items) {
    self.postMessage(event.data.items.map(item=>DHMatcher.evaluate(compiled,item.url,item.title||"")));
  } else self.postMessage(DHMatcher.evaluate(compiled,url,text));
};
