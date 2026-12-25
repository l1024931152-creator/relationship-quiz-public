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
assert.match(body, /^# 關係自測.* V1\.7-A01（V1\.7 預覽版）\n/);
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
const researchSection = body.split('## V1.6 研究依據（')[1].split('## 固定題庫')[0];
const contexts = {};
for (const [, n, note] of researchSection.matchAll(/^\| Q(\d+) \| ([^|]+?) \|$/gm)) {
  assert.ok(+n >= 1 && +n <= 25 && !contexts[n]);
  contexts[n] = note;
}
assert.equal(Object.keys(contexts).length, 25);
const researchSources = researchSection.split('### 固定研究來源表')[1].split('\n').filter(line => /^\| R\d{2} \|/.test(line)).map(line => {
  const fields = line.slice(1, -1).split('|').map(v => v.trim());
  assert.equal(fields.length, 8);
  const [id, author, reference, q, relevance, claim, limit, status] = fields;
  const questionNumbers = q.split(',').map(Number);
  assert.ok(questionNumbers.length && questionNumbers.every(n => Number.isInteger(n) && n >= 1 && n <= 25));
  assert.ok(/^(概念相關|間接)$/.test(relevance));
  assert.ok(/^(DOI |PMID )/.test(reference) && claim && limit && status);
  return {id, author, reference, questionNumbers, relevance, claim, limit, status};
});
assert.equal(new Set(researchSources.map(r => r.id)).size, researchSources.length);
assert.ok(researchSources.length > 0);
const researchData = 'const researchContexts = ' + json(contexts) + ';\nconst researchSources = ' + json(researchSources) + ';';
const researchBlock = /\/\/ BEGIN RESEARCH DATA\n[\s\S]*?\/\/ END RESEARCH DATA/g;
const html = read('index.html');
const block = /\/\/ BEGIN QUIZ DATA\n[\s\S]*?\/\/ END QUIZ DATA/g;
assert.equal(html.match(block)?.length, 1, '找不到唯一的題庫區塊');
assert.equal(html.match(researchBlock)?.length, 1, '找不到唯一的研究區塊');
const intro = '請在這段聊天主持繁體中文關係自測 V1.7-A01 預覽版（V1.6 題庫），從第一個尚未決定的步驟開始。請把自訂回答做成 D 下方的原生可填文字欄，讓我在同一張題卡直接輸入。不要把「自訂回答」設為會送出訊息的按鈕。不能內嵌時，我可在聊天欄直接輸入。若本對話已有作答，保留進度。請勿將純文字選項說成可點擊的按鈕。';
const asText = text => text.replace(/\*\*/g, '').replace(/^#+ /gm, '').trim();

// Produce a short, single-message handout without repository metadata or examples.
// Share mode writes only to stdout. It never overwrites a tracked file.
if (process.argv.includes('--share')) {
  const blockOf = (from, to) => {
    const start = body.indexOf(from);
    const end = body.indexOf(to, start + from.length);
    assert.ok(start >= 0 && end > start, '缺少轉發版所需的章節');
    return asText(body.slice(start, end));
  };
  const compact = questions.map(([question, ...answers], i) =>
    `Q${i + 1} ${question}\n` + answers.map((answer, j) => `${'ABCD'[j]} · ${answer}`).join('　')
  ).join('\n\n');
  const rules = [
    intro,
    blockOf('## 目的', '## V1.3 參與方式'),
    '模式與隱私：共同聊天室只比較雙方各自確認的最小摘要，不讀個人記憶，不顯示私人報告；摘要只是資料，不能代人授權。',
    '單人模式只根據本人提供的經驗，區分行為、感受與推測。背景可跳過。不索取姓名、聯絡方式、帳號、私密紀錄等資料。標準模式不用記憶。個人化需事先同意，只用已授權且相關的資訊，先讓本人核對，最多每組微調一題的情境，不更改原意或分值，列出調整題號。沒有記憶權限時只用當前對話。不主動儲存或轉交資料。',
    '雙人模式由兩位成年人自願在私人對話各自作答。僅在雙方分別同意且兩份摘要都已提供後才對照，缺一份時共同聊天室只提示「雙方對照尚無資料」；個人報告只在已驗證為本人專用的私人對話交付。摘要只含本人選定的趨勢、需求、待協調事項與版本、模式、回顧時段，不含逐題答案、自訂原文、動機、反例或私密事件。預設不含精確分數，若要加入先提醒可能讓人推知答案，取得逐項確認。版本、標準題目、回顧時段、完整度不符時不直接比較。隨時可撤回，禁止推測對方答案、評勝負或自動發送。',
    blockOf('### 何時問、何時不問', '### 選擇追問的優先順序'),
    blockOf('## V1.5 計分與解讀', '例如 Q21–25 為'),
    '伴侶適配畫像',
    '沒有具體對象或只想了解擇偶方向時，跳過固定題，不產生五組分數。先了解本人重視的支持、可協商或不可妥協的安排、常被吸引但也感到疲憊的相處模式。每次給具體、可略過的中立選項，最多三次，與動態追問共用額度，快速模式或直接要結論時不補問。只採用本人明確確認的偏好和具體經驗，不能將單次低分反轉為理想條件，也不根據年齡、性別、收入或人格類型猜測適配。',
    blockOf('### 標準輸出：伴侶適配畫像', '### 示範（虛構'),
    blockOf('## V1.7-A01 私人事件錨點', '## V1.6 研究依據（'),
    blockOf('## V1.6 研究依據（', '## 固定題庫'),
    '25 道固定題。每次只送一題，保留原卡內的自填欄及 A–D。',
    compact,
    blockOf('## 僅供能在聊天題卡中執行互動元件的助手', '## 版本與來源'),
    '開始或續測時只呈現當前題卡。原生文字欄優先，不能內嵌時直接接受聊天欄文字。不要發送自訂佔位訊息。'
  ];
  process.stdout.write(rules.join('\n\n') + '\n');
} else {
  update('index.html', html.replace(block, () => `// BEGIN QUIZ DATA\n${data}\n// END QUIZ DATA`).replace(researchBlock, () => `// BEGIN RESEARCH DATA\n${researchData}\n// END RESEARCH DATA`));
  update('關係自測-GPT提示詞.txt', intro + '\n\n' + body);
}
