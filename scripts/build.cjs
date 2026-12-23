'use strict';

// SKILL.md is the standalone source of the fixed questions and the key-answer table.
// Regenerate other entry points without npm, network access or runtime dependencies.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const checkOnly = process.argv.includes('--check');

function update(file, next) {
  const dest = path.join(root, file);
  if (fs.existsSync(dest) && read(file) === next) return;
  if (checkOnly) throw new Error(`${file} 與題庫不一致，請執行 node scripts/build.cjs`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, next);
  console.log('已同步', file);
}

const skill = read('skills/relationship-quiz/SKILL.md');
const body = skill.replace(/^---\n[\s\S]*?\n---\n+/, '');
assert.match(body, /^# 關係自測.* V1\.5\n/);
const bank = body.split('## 固定題庫\n')[1].split('## 版本與來源')[0];
const questions = Array.from(bank.matchAll(/^\*\*(\d+)\. (.+?)\*\*\n- A\. (.+)\n- B\. (.+)\n- C\. (.+)\n- D\. (.+)$/gm), (m, i) => {
  assert.equal(+m[1], i + 1, '題號須連續');
  return m.slice(2);
});
assert.equal(questions.length, 25);
const keyTable = body.split('### 關鍵回答與可選追問\n')[1].split('### 反例驗證與報告')[0];
const checks = {};
for (const [, number, label, prompt] of keyTable.matchAll(/^\| Q(\d+) \| ([^|\n]+) \| ([^|\n]+) \|$/gm)) {
  assert.ok(+number >= 1 && +number <= 25 && +number !== 19 && !checks[number]);
  checks[number] = [label, prompt];
}
assert.equal(Object.keys(checks).length, 13);
const json = value => JSON.stringify(value).replace(/</g, '\\u003c');
const data = [
  'const questions = [',
  questions.map(row => '  ' + json(row)).join(',\n'),
  '];',
  'const keyPrompts = {',
  Object.entries(checks).map(([n, row]) => `  ${n}: ${json(row)}`).join(',\n'),
  '};'
].join('\n');
const html = read('index.html');
const block = /\/\/ BEGIN QUIZ DATA\n[\s\S]*?\/\/ END QUIZ DATA/g;
assert.equal(html.match(block)?.length, 1, '找不到唯一的題庫區塊');
update('index.html', html.replace(block, () => `// BEGIN QUIZ DATA\n${data}\n// END QUIZ DATA`));
const intro = '請以繁體中文依下列 V1.5 規則主持關係自測，一次只問一件事。沒有具體對象或只想了解適合自己的伴侶時，進入獨立擇偶模式。一般測驗將 Q19 動機和計分分開，先核對關鍵回答和反例，再整理各面向。保留未知，不推定伴侶動機。';
update('關係自測-GPT提示詞.txt', intro + '\n\n' + body);
