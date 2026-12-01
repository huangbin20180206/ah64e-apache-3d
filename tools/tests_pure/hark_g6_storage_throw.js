const fs=require('fs'),R=require('path').join(__dirname,'..','..','src','app')+'/';
// 模拟 Chrome「阻止所有 Cookie」/ sandbox iframe：访问 window.localStorage 本身抛 SecurityError
Object.defineProperty(globalThis,'localStorage',{get(){const e=new Error("Failed to read the 'localStorage' property from 'Window': Access is denied for this document.");e.name='SecurityError';throw e;},configurable:true});
const HOST={}; globalThis.toast=()=>{};
new Function('HOST',fs.readFileSync(R+'91-levels.js','utf8')+fs.readFileSync(R+'90-campaign.js','utf8')+fs.readFileSync(R+'92-progress.js','utf8')+fs.readFileSync(R+'83-arcade.js','utf8'))(HOST);
for (const k of ['makeArcade','makeCampaign','makeProgress']) {
  try { HOST[k](); console.log(k,'OK'); } catch(e) { console.log(k,'THROWS ->',e.name+':',e.message); }
}
