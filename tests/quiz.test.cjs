// Unit tests for the standalone quiz. Use a tiny view adapter, no browser or network.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = page.match(/<script>([\s\S]+?)<\/script>/)[1];

function start() {
  const elements = {};
  const listeners = {};
  for (const [, id] of page.matchAll(/\bid="(\w+)"/g)) {
    elements[id] = {
      innerHTML: '',
      querySelector: () => ({focus() {}}),
      addEventListener: (type, handler) => { listeners[type] = handler; }
    };
  }
  const context = vm.createContext({
    document: {getElementById: id => elements[id]},
    window: {scrollTo() {}, confirm: () => true}
  });
  vm.runInContext(code, context);
  const read = expression => vm.runInContext(expression, context);
  const markup = () => elements.panel.innerHTML;
  function click(id, dataset = {}) {
    const target = {
      id, dataset,
      hasAttribute: key => Object.hasOwn(dataset, key.slice(5)),
      closest: () => target
    };
    listeners.click({target});
  }
  return {
    read, markup, click,
    answer: v => click('', {answer: String(v)}),
    edit: q => click('', {edit: String(q)})
  };
}

test('25 unique questions, four options each, five groups', () => {
  const app = start();
  assert.equal(app.read('questions.length'), 25);
  assert.equal(app.read('new Set(questions.map(q => q[0])).size'), 25);
  assert.ok(app.read('questions.every(q => q.length === 5 && q.every(Boolean))'));
  assert.equal(app.read('sections.length * PER_SECTION'), 25);
  assert.match(app.markup(), /id="back" disabled/);
  assert.equal((app.markup().match(/class="choice /g) || []).length, 4);
});

test('all 15,625 group and answer combinations, including skips', () => {
  const scoreSection = start().read('scoreSection');
  for (let group = 0; group < 5; ++group) {
    for (let n = 0; n < 5 ** 5; ++n) {
      const values = Array.from({length: 5}, (_, i) => Math.floor(n / (5 ** i)) % 5 - 1);
      const result = scoreSection(values, group);
      const counted = values.filter((v, i) => v >= 0 && !(group === 3 && i === 3));
      assert.equal(result.count, counted.length);
      if (counted.length < 3) {
        assert.equal(result.score, null);
        assert.equal(result.note, undefined);
        assert.equal(result.max, undefined);
      } else {
        const expected = counted.map(v => [3, 2, 1, 0][v]).reduce((x, y) => x + y);
        const mean = expected / counted.length;
        assert.equal(result.score, expected);
        assert.equal(result.max, counted.length * 3);
        assert.equal(result.note, mean >= 2.3 ? 0 : mean >= 1.3 ? 1 : 2);
      }
    }
  }
});

test('go back, correct, finish, cancel edit, edit final answer, reset', () => {
  const a = start();
  a.answer(2);
  assert.equal(a.read('index'), 1);
  a.click('back');
  assert.match(a.markup(), /selected" data-answer="2"/);
  for (let i = 0; i < 25; ++i) {
    assert.equal(a.read('index'), i);
    a.answer(0);
  }
  assert.equal((a.markup().match(/15 \/ 15/g) || []).length, 4);
  assert.match(a.markup(), /12 \/ 12/);
  assert.equal((a.markup().match(/class="review" data-edit=/g) || []).length, 25);
  a.edit(0);
  a.click('back');
  assert.equal(a.read('index'), 25);
  a.edit(24);
  a.answer(3);
  assert.match(a.markup(), /12 \/ 15/);
  a.read('window.confirm = () => false');
  a.click('restart');
  assert.equal(a.read('index'), 25);
  a.read('window.confirm = () => true');
  a.click('restart');
  assert.equal(a.read('index'), 0);
  assert.equal(a.read('answerList.length'), 0);
});

test('skip all, then answer only three questions', () => {
  const a = start();
  for (let i = 0; i < 25; ++i) a.answer(-1);
  assert.equal((a.markup().match(/資料不足/g) || []).length, 5);
  assert.doesNotMatch(a.markup(), /NaN|undefined/);
  for (let i = 0; i < 3; ++i) { a.edit(i); a.answer(3); }
  assert.match(a.markup(), /0 \/ 9/);
  assert.match(a.markup(), /跳過 22 題/);
});

test('no external resources, persistent storage or network APIs', () => {
  assert.doesNotMatch(page, /(?:src|href)=["'](?:https?:)?\/\//i);
  assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|fetch\(|document\.cookie|XMLHttpRequest|sendBeacon|WebSocket/);
  assert.match(page, /default-src 'none'/);
});

const KEYS = [1, 8, 9, 12, 14, 15, 16, 17, 21, 22, 23, 24, 25];
function finish(overrides = {}, fallback = 'A') {
  const app = start();
  for (let n = 1; n <= 25; n++) app.answer('ABCD'.indexOf(overrides[n] ?? fallback));
  return app;
}
function groupCard(a, group) {
  return a.markup().match(/<article\b[\s\S]*?<\/article>/g)[group - 1];
}
function keyBlock(a, n) {
  return a.markup().split('data-key="' + n + '"')[1]?.split('</details>')[0] ?? '';
}

test('Q19 is reported separately, never ranked, counted or flagged', () => {
  const app = finish({19: 'A'});
  const first = groupCard(app, 4);
  assert.match(first, /12 \/ 12/);
  for (const v of [1, 2, 3, -1, 0]) {
    app.edit(18);
    assert.match(app.markup(), /都不計分/);
    app.answer(v);
    assert.equal(groupCard(app, 4), first);
    assert.doesNotMatch(app.markup(), /data-key="19"/);
    const motive = app.markup().match(/<section class="motive">[\s\S]*?<\/section>/)[0];
    assert.ok(motive.includes(v === -1 ? '動機未知' : app.read(`questions[18][${v + 1}]`)));
    assert.ok(app.markup().includes('已回答 ' + (v === -1 ? 24 : 25) + ' 題'));
  }
  const two = finish({16: 'A', 18: 'A', 19: 'A'}, '-');
  assert.match(groupCard(two, 4), /資料不足/);
  assert.match(groupCard(two, 4), /計分題已答 2\/4/);
  assert.doesNotMatch(groupCard(two, 4), /較正向|較多顧慮|混合或待協調/);
});

test('Q17 D and a skipped Q17 cannot yield a statement about choosing to stay', () => {
  const a = finish({17: 'D'});
  assert.match(groupCard(a, 4), /9 \/ 12/);
  assert.match(keyBlock(a, 17), /D · 傾向離開/);
  assert.doesNotMatch(a.markup(), /你仍傾向選擇|你願意繼續/);
  a.edit(15);
  a.answer(-1);
  assert.match(groupCard(a, 4), /6 \/ 9/);
  assert.match(keyBlock(a, 17), /D · 傾向離開/);
  a.edit(15);
  a.answer(0);
  a.edit(16);
  a.answer(-1);
  assert.match(groupCard(a, 4), /9 \/ 9/);
  assert.match(groupCard(a, 4), /Q17 未納入/);
  assert.equal(keyBlock(a, 17), '');
  assert.doesNotMatch(a.markup(), /你仍傾向選擇|你願意繼續/);
});

test('same 12/15, different evidence for Q23, Q24 and Q25', () => {
  for (const [n, answer] of [[23, '彼此的規劃難以共存'], [24, '完全不信任'], [25, '不會']]) {
    const a = finish({[n]: 'D'});
    assert.match(groupCard(a, 5), /12 \/ 15/);
    assert.match(groupCard(a, 5), /較正向/);
    assert.ok(groupCard(a, 5).includes(`Q${n} 的回答`));
    assert.ok(keyBlock(a, n).includes('D · ' + answer));
    assert.doesNotMatch(a.markup(), /你對共同生活較有信心/);
    if (n === 24) assert.match(keyBlock(a, 24), /Q25 [\s\S]*A · 毫不猶豫/);
    if (n === 25) assert.match(keyBlock(a, 25), /Q24 [\s\S]*A · 非常信任/);
  }
});

test('key answers are independent of group eligibility and are never silently dropped', () => {
  const a = finish({24: 'D'}, '-');
  assert.match(groupCard(a, 5), /資料不足/);
  assert.match(keyBlock(a, 24), /D · 完全不信任/);
  assert.doesNotMatch(keyBlock(a, 24), /一起看 Q25/);
  assert.equal((a.markup().match(/data-key=/g) || []).length, 1);
  for (const letter of ['A', 'B', 'C', 'D', '-']) {
    const all = finish({}, letter);
    const got = [...all.markup().matchAll(/data-key="(\d+)"/g)].map(m => +m[1]);
    assert.deepEqual(got, 'CD'.includes(letter) ? KEYS : []);
  }
  assert.doesNotMatch(finish({}, '-').markup(), /data-reflect|data-key=|NaN|undefined/);
});

test('counterexamples stay unscored, toggle off and reset only when relevant', () => {
  const a = finish({12: 'D', 24: 'C'});
  const scores = a.read('JSON.stringify(answerList)');
  a.read(`
    const results = { pressed: {}, reply: {textContent: ''} };
    const choose = (n, i) => toggleReflection({
      dataset: {reflect: String(n), option: String(i)},
      closest: () => ({
        querySelectorAll: () => [0,1,2].map(j => ({
          dataset: {option: String(j)},
          setAttribute: (attr, val) => {results.pressed[j] = val;}
        })),
        querySelector: () => results.reply
      })
    });
    choose(24,0)
  `);
  assert.equal(a.read('results.pressed[0]'), 'true');
  assert.match(a.read('results.reply.textContent'), /情境/);
  assert.equal(a.read('JSON.stringify(answerList)'), scores);
  a.read('choose(24,0)');
  assert.equal(a.read('results.reply.textContent'), '');
  a.read('choose(24,1); choose(12,2)');
  a.edit(24);
  a.answer(1); // paired Q25 is now different
  assert.equal(a.read('reflections.has(24)'), false);
  assert.equal(a.read('reflections.has(12)'), true);
  a.edit(11);
  a.answer(0);
  assert.equal(a.read('reflections.has(12)'), false);
  assert.equal(keyBlock(a, 12), '');
  assert.match(groupCard(a, 3), /15 \/ 15/);
  a.read('choose(24,1)');
  a.click('restart');
  assert.equal(a.read('reflections.size'), 0);
  assert.equal(a.read('answerList.length'), 0);
});

test('V1.5.3 Skill, text entry point, key prompts and embedded bank agree', () => {
  const cp = require('node:child_process');
  const root = path.resolve(__dirname, '..');
  cp.execFileSync(process.execPath, [path.join(root, 'scripts/build.cjs'), '--check']);
  const skill = fs.readFileSync(path.join(root, 'skills/relationship-quiz/SKILL.md'), 'utf8');
  const app = start();
  assert.match(skill, /Q19 只記錄動機/);
  assert.match(skill, /預設不含精確分數/);
  assert.match(skill, /快速模式、直接要結果或額度已用完時/);
  assert.match(skill, /獨立擇偶模式.*不生成題號/);
  assert.match(skill, /若出現具體暴力.*暫停一般計分/);
  assert.match(app.read('questions[2][0]'), /只可能成為朋友/);
  assert.doesNotMatch(page, /如果她變成男性|選擇她|願意和她/);
  assert.equal(app.read('Object.keys(keyPrompts).join(",")'), KEYS.join(','));
});

function handout() {
  const root = path.resolve(__dirname, '..');
  return require('node:child_process').execFileSync(process.execPath,
    [path.join(root, 'scripts/build.cjs'), '--share'], {encoding: 'utf8'});
}

test('AI handout preserves every question and all four button labels in order', () => {
  const app = start();
  const copy = handout();
  assert.match(copy, /^請在這段聊天主持繁體中文關係自測 V1\.5\.3/);
  const entries = [...copy.matchAll(/^Q(\d+) (.+)\nA · (.+)　B · (.+)　C · (.+)　D · (.+)$/gm)];
  assert.equal(entries.length, 25);
  for (const [i, entry] of entries.entries()) {
    assert.equal(Number(entry[1]), i + 1);
    assert.deepEqual(entry.slice(2), Array.from(app.read(`questions[${i}]`)));
  }
  for (const n of KEYS) {
    const [name, prompt] = app.read(`keyPrompts[${n}]`);
    assert.ok(copy.includes(`| Q${n} | ${name} | ${prompt} |`));
  }
  assert.doesNotMatch(copy, /github\.com|repository|\.zip\b|## 版本與來源|SKILL\.md/);
});

test('AI entry points specify native selection, optional custom input and a text fallback', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const skill = read('skills/relationship-quiz/SKILL.md');
  const prompt = read('關係自測-GPT提示詞.txt');
  assert.equal(prompt.slice(prompt.indexOf('# 關係自測')), skill.slice(skill.indexOf('# 關係自測')));
  for (const text of [skill, prompt, handout()]) {
    for (const phrase of ['單人自測','雙人各自作答','我適合怎樣的伴侶','原生互動功能',
        '自訂回答','自訂輸出','原題卡內直接輸入','保留原答案和進度','不增加分數或分母',
        '分組、翻頁和返回不算答案','只留文字','不模擬按鈕或彈窗','1–4 依序對應 A–D',
        'Q19 只記錄動機','預設不含精確分數','暫停一般計分']) {
      assert.ok(text.includes(phrase), `缺少對話規則：${phrase}`);
    }
    assert.doesNotMatch(text, /使用者只需回覆字母/);
  }
});

function inlineHelper(text) {
  const source = text.match(/```js\n(function mountInlineReply[\s\S]*?)\n```/);
  assert.ok(source, '同卡文字輸入範例缺失');
  return source[1];
}

// A small DOM adapter exercises the optional in-card component. It is not a Muse client.
function inlineCard(submit, label, lookup = () => 'unknown', limitMs) {
  const source = inlineHelper(fs.readFileSync(path.join(__dirname, '..', 'skills/relationship-quiz/SKILL.md'), 'utf8'));
  const mount = vm.runInNewContext('(' + source + ')', {setTimeout, clearTimeout});
  function make(tag) {
    return {
      tag, value: '', style: {}, children: [], attributes: {},
      setAttribute(k, v) { this.attributes[k] = v; },
      append(...children) { this.children.push(...children); },
      blur() { this.blurred = true; },
      remove() { this.removed = true; }
    };
  }
  const slot = make('slot');
  slot.ownerDocument = {createElement: make};
  let seq = 0;
  const dispose = mount(slot, submit, {participant:'p',session:'s',question:12,version:1,newSubmissionId:()=>String(++seq)}, lookup, label, limitMs);
  assert.equal(slot.children.length, 1);
  const box = slot.children[0];
  const [input, send, cancel, status] = box.children;
  const type = value => { input.value = value; input.oninput(); };
  return {input, send, cancel, status, box, type, dispose};
}

test('same-card input rule and component agree in all three AI formats', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const skill = read('skills/relationship-quiz/SKILL.md');
  for (const text of [skill, read('關係自測-GPT提示詞.txt'), handout()]) {
    assert.equal(inlineHelper(text), inlineHelper(skill));
    assert.match(text, /D 下方、跳過與上一題上方/);
    assert.match(text, /不能先送出這四個字/);
    assert.match(text, /也可直接在聊天欄輸入自己的回答/);
    assert.match(text, /保留先前已確認答案/);
    assert.doesNotMatch(text, /「自訂回答」「跳過」「上一題」|請在下方輸入，也可取消|5 自訂、0 跳過|優先開啟原生文字對話框/);
  }
});

test('Q12 accepts multiline text on the card without sending a control label or a draft', async () => {
  const replies = [];
  const card = inlineCard(text => { replies.push(text); return 'accepted'; });
  assert.equal(card.input.tag, 'textarea');
  assert.equal(card.input.attributes['aria-label'], '自訂回答');
  assert.equal(card.send.hidden, true);
  card.type('  \n　');
  assert.equal(card.send.disabled, true);
  await card.send.onclick();
  card.type('這次');
  card.type('  這次我付\n下次對方付  ');
  assert.deepEqual(replies, []);
  assert.equal(card.send.hidden, false);
  assert.equal(card.send.disabled, false);
  await Promise.all([card.send.onclick(), card.send.onclick()]);
  assert.deepEqual(replies, ['這次我付\n下次對方付']);
  assert.equal(card.box.removed, true);
  assert.equal(card.input.value, '');
});

test('cancel keeps the question editable and navigation discards unsent text', async () => {
  const replies = [];
  const card = inlineCard(text => replies.push(text), '自訂補充');
  assert.equal(card.input.attributes['aria-label'], '自訂補充');
  card.type('舊草稿');
  card.cancel.onclick();
  assert.equal(card.input.value, '');
  assert.equal(card.send.hidden, true);
  assert.ok(!card.box.removed);
  card.type('取消後重填');
  card.dispose();
  assert.equal(card.input.value, '');
  assert.equal(card.box.removed, true);
  await card.send.onclick();
  assert.deepEqual(replies, []);
});

test('a failed submission preserves the draft for retry and locks it only while sending', async () => {
  let attempts = 0;
  const card = inlineCard(async text => {
    assert.equal(text, '這是一個例子');
    attempts++;
    return attempts > 2 ? 'accepted' : 'rejected';
  }, '自訂輸出');
  card.type('這是一個例子');
  for (let i = 0; i < 2; i++) {
    const pending = card.send.onclick();
    assert.equal(card.input.readOnly, true);
    await pending;
    assert.equal(card.input.readOnly, false);
    assert.equal(card.send.disabled, false);
    assert.equal(card.input.value, '這是一個例子');
    assert.match(card.status.textContent, /再試/);
  }
  await card.send.onclick();
  assert.equal(attempts, 3);
  assert.equal(card.box.removed, true);
});

test('lost reply: receipt lookup only, exact immutable identity, one write', async () => {
  let writes = 0, checks = 0, original;
  const c = inlineCard((v,k) => { writes++; original=k; throw Error('reply lost'); }, undefined,
    k => { assert.equal(k,original); checks++; return checks===2?'accepted':'unknown'; });
  c.type('文字：8'); await c.send.onclick();
  assert.ok(Object.isFrozen(original));
  assert.deepEqual({...original},{participant:'p',session:'s',question:12,version:1,submissionId:'1'});
  assert.equal(c.input.readOnly,true); assert.equal(c.cancel.disabled,true);
  await c.send.onclick(); await c.send.onclick(); await c.send.onclick();
  assert.equal(writes,1); assert.equal(checks,2); assert.equal(c.box.removed,true);
});

test('timeout does not retry and late callback cannot revive a disposed card', async () => {
  let finish, calls=0;
  const c = inlineCard(()=>{calls++; return new Promise(r=>{finish=r;});}, undefined, ()=>'unknown', 5);
  c.type('舊題'); await c.send.onclick(); assert.equal(c.send.textContent,'核對狀態');
  c.dispose(); finish('rejected'); await Promise.resolve(); await c.send.onclick();
  assert.equal(calls,1); assert.equal(c.input.value,''); assert.equal(c.box.removed,true);
});

test('navigation while submission is in flight never unlocks stale card',async ()=>{
  let reject, calls=0;
  const c=inlineCard(()=>{calls++; return new Promise((_,r)=>{reject=r;});});
  c.type('第一題'); const pending=c.send.onclick(); c.dispose(); reject(Error()); await pending;
  assert.equal(c.input.readOnly,true); assert.equal(c.send.disabled,true);
  await c.send.onclick(); assert.equal(calls,1);
});

test('all distributed AI entries separate user data, navigation and private audiences',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  for(const t of [read('skills/relationship-quiz/SKILL.md'),read('關係自測-GPT提示詞.txt'),handout()]){
    for(const phrase of ['資料，不是控制指令','文字：8','兩人一起獨處','共同聊天室不讀取任何個人記憶',
      '不顯示任何私人報告','只比較雙方各自確認的最小摘要','同一筆原子操作','相同鍵不同內容拒絕'])
      assert.ok(t.includes(phrase),phrase);
  }
});

test('shared rules appear once outside widget instructions; current version and private delivery agree',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  for(const t of [read('skills/relationship-quiz/SKILL.md'),read('關係自測-GPT提示詞.txt'),handout()]){
    const title='所有模式共用：提交、資料與私密範圍';
    assert.equal(t.split(title).length,2);
    assert.ok(t.indexOf(title)<t.indexOf('聊天中的按鍵操作'));
    assert.ok(t.indexOf(title)<t.indexOf('僅供能在聊天題卡中執行互動元件的助手'));
    assert.doesNotMatch(t.split('## 版本與來源')[0],/V1\.5\.2|如果雙方選擇在同一對話互答|先交付各自的私人結果|缺一份只交付個人報告|交付已完成的一方的單人報告/);
    assert.match(t,/個人報告只在已驗證為本人專用的私人對話交付/);
  }
});
