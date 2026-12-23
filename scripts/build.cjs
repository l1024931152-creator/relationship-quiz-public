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
assert.match(body, /^# 關係自測.* V1\.5\.1\n/);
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
const intro = '請在這段聊天主持繁體中文關係自測 V1.5.1，從第一個尚未決定的步驟開始。優先使用平台原生單選按鈕或快捷回覆，等待實際選擇再前進。只有自訂時才要求文字輸入。請勿將純文字選項說成可點擊的按鈕。';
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
    '模式與隱私',
    '單人模式只根據本人提供的經驗，區分行為、感受與推測。背景可跳過。不索取姓名、聯絡方式、帳號、私密紀錄等資料。標準模式不用記憶。個人化需事先同意，只用已授權且相關的資訊，先讓本人核對，最多每組微調一題的情境，不更改原意或分值，列出調整題號。沒有記憶權限時只用當前對話。不主動儲存或轉交資料。',
    '雙人模式由兩位成年人自願在私人對話各自作答。僅在雙方分別同意且兩份摘要都已提供後才對照，缺一份只交付個人報告。摘要只含本人選定的趨勢、需求、待協調事項與版本、模式、回顧時段，不含逐題答案、自訂原文、動機、反例或私密事件。預設不含精確分數，若要加入先提醒可能讓人推知答案，取得逐項確認。版本、標準題目、回顧時段、完整度不符時不直接比較。隨時可撤回，禁止推測對方答案、評勝負或自動發送。',
    blockOf('### 何時問、何時不問', '### 選擇追問的優先順序'),
    blockOf('## V1.5 計分與解讀', '例如 Q21–25 為'),
    '伴侶適配畫像',
    '沒有具體對象或只想了解擇偶方向時，跳過固定題，不產生五組分數。先了解本人重視的支持、可協商或不可妥協的安排、常被吸引但也感到疲憊的相處模式。每次給具體、可略過的中立選項，最多三次，與動態追問共用額度，快速模式或直接要結論時不補問。只採用本人明確確認的偏好和具體經驗，不能將單次低分反轉為理想條件，也不根據年齡、性別、收入或人格類型猜測適配。',
    blockOf('### 標準輸出：伴侶適配畫像', '### 示範（虛構'),
    '25 道固定題。逐題建立單選卡，不要一次把題庫傳給作答者。',
    compact,
    '開始時只送出當前步驟的互動選項，等待選擇。'
  ];
  process.stdout.write(rules.join('\n\n') + '\n');
} else {
  update('index.html', html.replace(block, () => `// BEGIN QUIZ DATA\n${data}\n// END QUIZ DATA`));
  update('關係自測-GPT提示詞.txt', intro + '\n\n' + body);
}
