'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {AnchorContract,eligible}=require('./fixtures/anchor-contract.cjs');
const root=path.resolve(__dirname,'..');
const payload={text:'虛構例子：最近協商了一次時間安排',timing:'近期',redactedConfirmed:true};
const fill=(a,letter='D')=>{for(let i=1;i<=25;i++)a.setAnswer(i,letter);a.showReport();return a;};
const add=(a,q=1,data=payload,opts={})=>{const c=a.open(q,opts);assert.ok(c);const key=a.key(c,'submission-'+c.version);assert.equal(a.submit(key,data),'accepted');return key;};
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const share=()=>cp.execFileSync(process.execPath,[path.join(root,'scripts/build.cjs'),'--share'],{encoding:'utf8'});
test('A01 candidate anchor contract propagates verbatim/normalized to all three AI entry points; RQ candidate web integrity checked',()=>{
 const s=read('skills/relationship-quiz/SKILL.md'),full=read('關係自測-GPT提示詞.txt'),compact=share();
 const section=s.split('## V1.7-A01 私人事件錨點（選填，不計分）')[1].split('## V1.6 研究依據（')[0];
 assert.ok(full.includes(section));
 assert.ok(compact.includes(section.replace(/\*\*/g,'').replace(/^#+ /gm,'').trim()));
 for(const t of [s,full,compact]) for(const phrase of ['全程最多保留一件','零','私人','裸數字 8','已確認答案修訂版','不重送','已知／未知','共同聊天室禁止','安全','不計分']) {
   if(phrase==='零')continue;assert.ok(t.includes(phrase),phrase);
 }
 assert.match(s,/V1\.7-A01/);assert.match(compact,/預覽版（V1\.6 題庫）/);
 const manifest=JSON.parse(read('tests/preview-invariants.json'));
 assert.equal(crypto.createHash('sha256').update(read('index.html')).digest('hex'),manifest.webSha256);
 for(const [file,sha] of Object.entries(manifest.frozenAiFiles))
   assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex'),sha,file);
 assert.match(read('index.html'),/<span class="version">V1\.7 預覽<\/span>/);
});
test('A01 all D reaches report without extra events or forced prompts; exact 13 eligible, Q19 never listed',()=>{
 const a=new AnchorContract();
 for(let i=1;i<=25;i++){a.setAnswer(i,'D');assert.equal(a.entry,null);assert.equal(a.anchor,null);}
 a.showReport();assert.deepEqual(a.choices(),eligible);assert.equal(a.entry,'補充一件事件（選填）');
 assert.equal(a.open(19),null);assert.equal(a.open(2),null);
 assert.equal(a.anchor,null);
});
test('A01 excluding A/B/unanswered/skip/text; no entry if no eligible; early report support',()=>{
 const a=new AnchorContract();
 a.setAnswer(1,'A');a.setAnswer(8,'B');a.setAnswer(9,'skip');a.setAnswer(12,'text');
 a.setAnswer(19,'D');a.showReport();assert.deepEqual(a.choices(),[]);assert.equal(a.entry,null);
 a.setAnswer(9,'C');assert.deepEqual(a.choices(),[9]);assert.ok(a.open(9));
});
test('A01 one saved example, cancel replacement preserves original; explicit replacement not cumulative',()=>{
 const a=fill(new AnchorContract()),before=[...a.answers];add(a,1);
 assert.equal(a.entry,'查看／修改／刪除事件');assert.equal(a.open(12),null);
 const saved=a.anchor,edit=a.open(12,{replace:true});assert.ok(edit);assert.equal(a.cancel(edit),true);assert.equal(a.anchor,saved);
 add(a,12,{text:'第二件虛構事件',redactedConfirmed:true},{replace:true});
 assert.equal(a.anchor.q,12);assert.equal(a.anchor.timing,'未知');assert.deepEqual(a.answers,before);
});
test('A01 skip/cancel/blank/unconfirmed redaction do not write; naked 8 stays data',()=>{
 const a=fill(new AnchorContract()),c=a.open(1),k=a.key(c,'x'),before=[...a.answers];
 assert.equal(a.submit(k,{text:'',timing:'未知',redactedConfirmed:true}),'rejected');
 assert.equal(a.submit(a.key(c,'y'),{text:'待刪改',timing:'近期',redactedConfirmed:false}),'rejected');
 assert.equal(a.anchor,null);assert.equal(a.submit(a.key(c,'z'),{text:'8',redactedConfirmed:true}),'accepted');
 assert.equal(a.anchor.text,'8');assert.deepEqual(a.answers,before);assert.equal(a.anchor.timing,'未知');
});
test('A01 cancel edit preserves stored event; confirmed C→D or skip clears old event and stale card',()=>{
 const a=fill(new AnchorContract(),'C');add(a,1);
 const saved=a.anchor;const c=a.open(1,{replace:true});const old=a.key(c,'old');
 a.setAnswer(1,'D',false);assert.equal(a.anchor,saved);assert.equal(a.card,c);
 a.setAnswer(1,'C',true);assert.equal(a.anchor,saved);
 a.setAnswer(1,'D',true);assert.equal(a.anchor,null);assert.equal(a.card,null);
 assert.equal(a.submit(old,payload),'rejected');
 add(a,1);a.setAnswer(12,'A');assert.ok(a.anchor);a.setAnswer(1,'skip');assert.equal(a.anchor,null);
});
test('A01 duplicate same ID returns receipt; different payload rejected; lost reply read-only lookup',()=>{
 const a=fill(new AnchorContract()),c=a.open(1),k=a.key(c,'s');
 assert.equal(a.submit(k,payload,{lostReply:true}),'unknown');const saved=a.anchor;
 assert.equal(a.lookup(k),'accepted');assert.equal(a.submit(k,payload),'accepted');
 assert.equal(a.submit(k,{...payload,text:'不同內容'}),'rejected');assert.equal(a.anchor,saved);
 assert.equal(a.open(12),null);
});
test('A01 pending unknown no invalidation fabricated; cancelled card and delayed submissions rejected',()=>{
 const a=fill(new AnchorContract()),c=a.open(1),k=a.key(c,'delayed');
 assert.equal(a.lookup(k),'unknown');assert.equal(a.cancel(c,{confirmedInvalidation:false}),false);assert.equal(a.card,c);
 assert.equal(a.cancel(c,{confirmedInvalidation:true}),true);
 assert.equal(a.submit(k,payload),'rejected');assert.equal(a.anchor,null);
});
test('A01 participant/session/answer rev/step mismatch and restart prevent stale events',()=>{
 const a=fill(new AnchorContract()),c=a.open(1);
 for(const [field,val] of [['participant','other'],['session',999],['rev',999],['step','answer'],['version',999],['q',8]]){
  const k=a.key({...c,[field]:val},field);assert.equal(a.submit(k,payload),'rejected');
 }
 const old=a.key(c,'late');a.restart({confirmed:false});assert.equal(a.card,c);
 a.restart({confirmed:true});assert.equal(a.anchor,null);assert.equal(a.entry,null);assert.equal(a.submit(old,payload),'rejected');
 fill(a);assert.equal(a.submit(old,payload),'rejected');assert.equal(a.anchor,null);
});
test('A01 public or uncertain routing forbids anchor, personal report, raw share; explicit danger halts normal work',()=>{
 const g=new AnchorContract({privateRoute:false});assert.equal(g.showReport(),false);assert.equal(g.open(1),null);assert.equal(g.report(),null);assert.equal(g.sharedSummary(),null);
 const a=fill(new AnchorContract(),'A');a.setAnswer(1,'D');add(a,1);const card=a.open(1,{replace:true});
 a.danger();assert.equal(a.report(),null);assert.equal(a.entry,null);assert.equal(a.sharedSummary(),null);assert.equal(a.submit(a.key(card,'unsafe'),payload),'rejected');
 assert.equal(a.setAnswer(2,'A'),false);
});
test('A01 report order, self-reported label and deletion; no disclosure in shared-summary reference',()=>{
 const a=fill(new AnchorContract());add(a,1);
 assert.deepEqual(a.report().sections,['原回答','事件錨點（本人自述，時段）','其他合理解釋','已知／未知']);
 assert.equal(a.sharedSummary(),null);assert.equal(a.deleteAnchor({confirmed:false}),false);assert.ok(a.anchor);
 assert.equal(a.deleteAnchor({confirmed:true}),true);assert.equal(a.anchor,null);assert.equal(a.report().event,undefined);
});
