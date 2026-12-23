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

test('all 3,125 possible answer combinations per group', () => {
  const scoreSection = start().read('scoreSection');
  for (let n = 0; n < 5 ** 5; ++n) {
    const values = Array.from({length: 5}, (_, i) => Math.floor(n / (5 ** i)) % 5 - 1);
    const result = scoreSection(values);
    const counted = values.filter(v => v >= 0);
    assert.equal(result.count, counted.length);
    if (counted.length < 3) {
      assert.equal(result.score, null);
    } else {
      const expected = counted.map(v => [3, 2, 1, 0][v]).reduce((x, y) => x + y);
      assert.equal(result.score, expected);
      assert.equal(result.max, counted.length * 3);
      assert.equal(result.note, expected * 10 >= 23 * counted.length ? 0 :
                                expected * 10 >= 13 * counted.length ? 1 : 2);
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
  assert.equal((a.markup().match(/15 \/ 15/g) || []).length, 5);
  assert.equal((a.markup().match(/data-edit=/g) || []).length, 25);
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
