const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function start() {
  const elements={}, handlers={};
  let focusCount=0;
  for(const [,id] of html.matchAll(/\bid="([\w-]+)"/g))elements[id]={innerHTML:'',querySelector:()=>({focus(){focusCount++}}),addEventListener:(t,h)=>{handlers[t]=h}};
  elements.panel.contains=()=>true;
  const context=vm.createContext({document:{getElementById:id=>elements[id]},window:{scrollTo(){},confirm:()=>true}});
  vm.runInContext(code,context);
  const read=x=>vm.runInContext(x,context);
  function click(id='',dataset={}){const target={id,dataset,closest:()=>target,hasAttribute:k=>Object.hasOwn(dataset,k.slice(5))};handlers.click({target,detail:0})}
  return {read,markup:()=>elements.panel.innerHTML,click,answer:v=>click('',{answer:String(v)}),edit:n=>click('',{edit:String(n)}),focusCount:()=>focusCount};
}
const finish=(app,values)=>values.forEach(v=>app.answer(v));
test('safety warning is outside optional disclosure and before the first answer, also after restart',()=>{
 const a=start(); const before=a.markup();
 assert.ok(before.indexOf('class="safety"')<before.indexOf('class="options"'));
 assert.match(before,/<p>若有暴力[\s\S]*?<\/p>\s*<details><summary aria-controls="safety-help">查看求助資源與安全說明/);
 assert.match(before,/<div id="safety-help">/);
 a.answer(0); assert.match(a.markup(),/class="safety-reminder"/);
 finish(a,Array(24).fill(0));
 assert.ok(a.markup().indexOf('class="safety"')<a.markup().indexOf('id="overview-heading"'));
 a.click('restart');assert.match(a.markup(),/class="safety"/);
});
test('overview is qualitative, five groups, neutral categorical segments; raw scores collapsed and accurate',()=>{
 const a=start();
 finish(a,[0,0,0,0,0,1,1,1,1,1,3,3,3,3,3,0,-1,-1,0,-1,0,0,0,0,0]);
 const out=a.markup(), overview=out.slice(out.indexOf('<div class="overview">'),out.indexOf('</section>',out.indexOf('<div class="overview">')));
 assert.deepEqual([...overview.matchAll(/趨勢：([^<]+)</g)].map(m=>m[1]),['較正向','混合或待協調','較多顧慮','資料不足','較正向']);
 assert.equal((overview.match(/data-overview-group=/g)||[]).length,5);
 assert.equal((overview.match(/class="trend-indicator" aria-hidden="true"/g)||[]).length,4);
 assert.equal((overview.match(/class="active"/g)||[]).length,4);
 assert.doesNotMatch(overview,/class="score"|width:|\d+\s*\/\s*\d+|%/);
 assert.match(out,/<details class="score-details" id="raw-scores"><summary aria-controls="score-content">查看本人原始分數/);
 assert.deepEqual([...out.matchAll(/class="score">([^<]+)/g)].map(m=>m[1]),['15 / 15','10 / 15','0 / 15','資料不足','15 / 15']);
 assert.ok(out.indexOf('id="overview-heading"')<out.indexOf('class="key-list"'));
 assert.match(out,/<section class="key-list" id="key-review" tabindex="-1">/);
 assert.ok(overview.includes('href="#key-review">本組另有關鍵回答待核對'));
 assert.ok(out.indexOf('class="key-list"')<out.indexOf('id="raw-scores"'));
});
test('single critical answer is visible in the collapsed summary, details are not dropped',()=>{
 const a=start();finish(a,[3,...Array(24).fill(0)]);
 const out=a.markup();
 assert.match(out,/<details class="check" data-key="1">\s*<summary>[\s\S]*?D · 完全不願意<\/strong><\/summary>/);
 assert.match(out,/有沒有哪次經驗，和你的第一印象不同/);
 assert.match(out,/修改第 1 題/);
 const rows=[...out.matchAll(/data-overview-group="(\d+)"[\s\S]*?(?=data-overview-group=|<\/section>)/g)];
 assert.deepEqual(rows.filter(x=>x[0].includes('本組另有關鍵回答待核對')).map(x=>x[1]),['1']);
 assert.match(rows[0][0],/趨勢：較正向/);
 a.edit(0);a.answer(0);assert.doesNotMatch(a.markup(),/data-key="1"/);
 assert.match(a.markup(),/回想一個不同的例子/);
});
test('question and result retain programmatic heading focus after answer and edit',()=>{
 const a=start();assert.equal(a.focusCount(),0);
 a.answer(0);assert.equal(a.focusCount(),1);
 assert.match(a.markup(),/<h1 tabindex="-1">/);
 finish(a,Array(24).fill(0)); assert.equal(a.focusCount(),25);
 assert.match(a.markup(),/<h1 tabindex="-1">你的關係自測結果/);
 a.edit(0);assert.equal(a.focusCount(),26);a.answer(2);assert.equal(a.focusCount(),27);
});
function luminance(hex){const vals=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*vals[0]+.7152*vals[1]+.0722*vals[2]}
function ratio(a,b){const [lo,hi]=[luminance(a),luminance(b)].sort((x,y)=>x-y);return (hi+.05)/(lo+.05)}
test('both semantic palettes meet 4.5:1 text / 3:1 focus and safety accent contrast',()=>{
 const palettes=[...html.matchAll(/:root\s*\{([^}]+)\}/g)].map(m=>Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6})\s*;/gi)].map(x=>[x[1],x[2].length===4?'#'+[...x[2].slice(1)].map(c=>c+c).join(''):x[2]])));
 assert.equal(palettes.length,2);
 for(const p of palettes){
  for(const [fg,bg] of [['text','bg'],['text','card'],['soft','bg'],['soft','card'],['accent','bg'],['accent','card'],['accent','subtle'],['primary-text','primary'],['safety-text','safety-bg'],['safety-text','bg']]) assert.ok(ratio(p[fg],p[bg])>=4.5,`${fg}/${bg}: ${ratio(p[fg],p[bg])}`);
  for(const [fg,bg] of [['safety-accent','safety-bg'],['accent','selection'],['fill','track'],['control-rule','card'],['control-rule','bg']])assert.ok(ratio(p[fg],p[bg])>=3,`${fg}/${bg}: ${ratio(p[fg],p[bg])}`);
 }
});
test('responsive CSS permits zoom, flexible choices, visible focus and reduced motion',()=>{
 assert.doesNotMatch(html,/maximum-scale|user-scalable\s*=\s*no/);
 assert.match(html,/\.choice\s*\{[^}]*min-height:\s*56px/);
 assert.match(html,/\.options\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\)/);
 assert.match(html,/button:focus-visible, summary:focus-visible, select:focus-visible, h1:focus-visible, a:focus-visible/);
 assert.match(html,/prefers-reduced-motion: reduce/);
 assert.match(html,/prefers-color-scheme: dark/);
});
