const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = page.match(/<script>([\s\S]+?)<\/script>/)[1];

// Model actual event delivery, including replacement of the panel's DOM after render.
function start() {
  const elements = {}, listeners = {};
  let revision = 0;
  for (const [, id] of page.matchAll(/\bid="([\w-]+)"/g)) {
    elements[id] = {innerHTML: '', querySelector:()=>({focus(){}}), addEventListener:(type, fn)=>{listeners[type]=fn;}};
  }
  let html = '';
  Object.defineProperty(elements.panel, 'innerHTML', {get:()=>html, set:v=>{html=v; revision++;}});
  elements.panel.contains = button => button.revision===revision;
  const context = vm.createContext({document:{getElementById:id=>elements[id]},window:{scrollTo(){},confirm:()=>true}});
  vm.runInContext(code,context);
  const read = expression=>vm.runInContext(expression, context);
  const button = (id='', dataset={})=>{
    const target={id,dataset,revision,hasAttribute:k=>Object.hasOwn(dataset,k.slice(5)),closest:()=>target};
    return target;
  };
  const dispatch=(target,event={})=>listeners.click({target,...event});
  const tap=(value,t,x=150,y=260)=>dispatch(button('',{answer:String(value)}),{detail:1,timeStamp:t,clientX:x,clientY:y,pointerType:'touch'});
  const keyboard=value=>dispatch(button('',{answer:String(value)}),{detail:0,timeStamp:0,clientX:0,clientY:0});
  const nav=id=>dispatch(button(id),{detail:0});
  const edit=q=>dispatch(button('',{edit:String(q)}),{detail:0});
  const state=()=>({index:read('index'),answers:JSON.parse(read('JSON.stringify(answerList)')),editing:read('editing')});
  return {read,button,dispatch,tap,keyboard,nav,edit,state};
}

test('mobile double-tap near the same location does not accidentally answer next question', ()=>{
  const a=start();
  a.tap(0,1000); a.tap(0,1110,153,262);
  assert.deepEqual(a.state(),{index:1,answers:[0],editing:false});
  a.tap(2,1460);
  assert.deepEqual(a.state(),{index:2,answers:[0,2],editing:false});
});

test('duplicate old control delivery after re-render does not submit to a new question', ()=>{
  const a=start();
  const previous=a.button('',{answer:'3'});
  a.dispatch(previous,{detail:0});
  a.dispatch(previous,{detail:0});
  assert.deepEqual(a.state(),{index:1,answers:[3],editing:false});
});

test('fast deliberate taps at different positions and keyboard answers still advance', ()=>{
  const a=start();
  a.tap(0,1000,150,250); a.tap(1,1100,150,337);
  assert.deepEqual(a.state(),{index:2,answers:[0,1],editing:false});
  a.keyboard(2); a.keyboard(3);
  assert.deepEqual(a.state(),{index:4,answers:[0,1,2,3],editing:false});
});

test('explicit navigation clears tap history and permits intentional immediate edit', ()=>{
  const a=start();
  a.tap(0,1000); a.nav('back'); a.tap(3,1120);
  assert.deepEqual(a.state(),{index:1,answers:[3],editing:false});
  for(let i=1;i<25;i++) a.keyboard(0);
  a.edit(0); a.tap(1,1200); a.edit(0); a.tap(2,1250);
  assert.equal(a.state().index,25);
  assert.equal(a.state().answers[0],2);
  assert.equal(a.state().answers.length,25);
});

test('duplicate edit card answer cannot mutate beyond last question or change report scores', ()=>{
  const a=start();
  for(let i=0;i<25;i++)a.keyboard(0);
  a.edit(18);
  const old=a.button('',{answer:'3'});
  a.dispatch(old,{detail:0});
  a.dispatch(old,{detail:0});
  assert.equal(a.state().index,25);
  assert.equal(a.state().answers.length,25);
  assert.equal(a.state().answers[18],3);
  assert.equal(a.read('scoreSection(answerList.slice(15,20),3).score'),12);
});

test('rapid duplicate skip protects unanswered state', ()=>{
  const a=start();
  a.tap(-1,1000); a.tap(-1,1100);
  assert.deepEqual(a.state(),{index:1,answers:[-1],editing:false});
});

test('restart clears navigation guard and answer history', ()=>{
  const a=start();
  for(let i=0;i<24;i++)a.keyboard(0);
  a.tap(0,1000); a.nav('restart'); a.tap(3,1120);
  assert.deepEqual(a.state(),{index:1,answers:[3],editing:false});
});

test('sustained stationary triple tap and skip burst only commit once until quiet interval', ()=>{
  for(const value of [0,-1]){
    const a=start();
    a.tap(value,1000);a.tap(value,1200);a.tap(value,1400);
    assert.deepEqual(a.state(),{index:1,answers:[value],editing:false});
    a.tap(2,1750);
    assert.deepEqual(a.state(),{index:2,answers:[value,2],editing:false});
  }
});

test('malformed answer or edit tokens are not coerced to valid values', ()=>{
  const a=start();
  for(const value of ['', ' ', ' 0', '0x0', '1e0', '01', '-0', '4', 'NaN']){
    a.dispatch(a.button('',{answer:value}),{detail:0});
    assert.deepEqual(a.state(),{index:0,answers:[],editing:false},value);
  }
  for(let i=0;i<25;i++)a.keyboard(0);
  for(const value of ['', ' ', ' 0','0x0','1e0','01','-0','-1','25','NaN']){
    a.dispatch(a.button('',{edit:value}),{detail:0});
    assert.equal(a.state().index,25,value);
  }
  a.edit(0);a.keyboard(3);assert.equal(a.state().answers[0],3);
});

test('write primitive rejects invalid indices before mutating answers', ()=>{
  const a=start();
  for(const x of ['25','-1','0.5','NaN','Infinity','"0"']){
    a.read('saveAnswer('+x+',2)');
    assert.deepEqual(a.state(),{index:0,answers:[],editing:false},x);
  }
  a.keyboard(2);assert.deepEqual(a.state(),{index:1,answers:[2],editing:false});
});

test('out-of-order physical events cannot advance; later valid tap and keyboard still work', ()=>{
  const a=start();
  a.tap(0,1000); a.tap(2,999,150,400);
  assert.deepEqual(a.state(),{index:1,answers:[0],editing:false});
  a.tap(1,1050,150,400);a.keyboard(2);a.tap(3,1060,150,400);
  assert.deepEqual(a.state(),{index:4,answers:[0,1,2,3],editing:false});
});
