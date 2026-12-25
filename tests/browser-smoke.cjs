// Optional local integration smoke: uses existing Playwright + Chromium; no downloads or network.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,offline:true});
  const page=await ctx.newPage();
  const requests=[],errors=[];
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  page.on('pageerror',e=>errors.push(e.message));
  const source=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
  await page.goto(source);
  assert.equal(await page.locator('#research').count(),0);
  assert.match(await page.locator('h1').innerText(),/永遠無法/);
  const choiceA=()=>page.locator('.choice[data-answer="0"]');
  // These two dispatched pointer-style clicks model duplicate delivery on successive cards.
  const rect=await choiceA().boundingBox();
  const event={detail:1,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2};
  await choiceA().dispatchEvent('click',event);
  assert.equal(await page.locator('#count b').innerText(),'02');
  await choiceA().dispatchEvent('click',event);
  assert.equal(await page.locator('#count b').innerText(),'02');
  // Deliberate keyboard activation remains unthrottled.
  for(let i=1;i<25;i++)await choiceA().press('Enter');
  const scores=()=>page.locator('.result .score').allTextContents();
  const initial=await scores();
  assert.deepEqual(initial,['15 / 15','15 / 15','15 / 15','12 / 12','15 / 15']);
  assert.equal(await page.locator('#research').getAttribute('open'),null);
  assert.equal(await page.locator('[data-source]').count(),0);
  await page.locator('#research summary').click();
  await page.locator('#research-topic').selectOption('1');
  assert.equal(await page.locator('[data-source]').count(),2);
  assert.match(await page.locator('#research-output').innerText(),/R01.*Sternberg/s);
  assert.match(await page.locator('#research-output').innerText(),/R02.*Joel/s);
  const firstResearch = await page.locator('#research-output').innerText();
  assert.match(firstResearch,/原回答：A/);
  assert.ok(firstResearch.indexOf('原回答：') < firstResearch.indexOf('其他合理解釋／限制：'));
  assert.ok(firstResearch.indexOf('其他合理解釋／限制：') < firstResearch.indexOf('已知：'));
  assert.deepEqual(await scores(),initial);
  await page.locator('#research-topic').selectOption('18');
  assert.equal(await page.locator('[data-source]').count(),1);
  assert.match(await page.locator('#research-output').innerText(),/30321050/);
  for(const n of ['7','10','11','19']){
   await page.locator('#research-topic').selectOption(n);
   assert.equal(await page.locator('[data-source]').count(),0);
   assert.match(await page.locator('#research-output').innerText(),/證據不足/);
  }
  await page.locator('#research-topic').selectOption('24');
  assert.match(await page.locator('#research-output').innerText(),/不信任不是已背約/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  await page.locator('#research').scrollIntoViewIfNeeded();
  await page.screenshot({path:path.resolve(__dirname,'../browser-research.png')});
  // edit Q1 and compare the same citations with an opposite answer
  await page.getByText('檢視或修改答案',{exact:true}).click();
  await page.locator('.review[data-edit="0"]').click();
  await page.locator('.choice[data-answer="3"]').press('Enter');
  assert.equal((await scores())[0],'12 / 15');
  await page.locator('#research summary').click();
  await page.locator('#research-topic').selectOption('1');
  assert.match(await page.locator('#research-output').innerText(),/原回答：D/);
  assert.deepEqual(await page.locator('[data-source]').evaluateAll(a=>a.map(x=>x.getAttribute('data-source'))),['R01','R02']);
  assert.match(await page.locator('#research-output').innerText(),/不代表只為性/);
  // Q19 change cannot change scores
  const before=await scores();
  await page.getByText('檢視或修改答案',{exact:true}).click();
  await page.locator('.review[data-edit="18"]').click();
  await page.locator('.choice[data-answer="3"]').press('Enter');
  assert.deepEqual(await scores(),before);
  await page.reload();
  assert.match(await page.locator('h1').innerText(),/永遠無法/);
  assert.equal(await page.locator('#research').count(),0);
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS mobile 390×844: duplicate pointer-style event guarded, keyboard answers, offline navigation, all A scores, research hidden/collapsed, ≤2 sources, Q18 erratum, Q7/10/11/19 insufficient, Q24 interpretation, no overflow, Q1 A→D citations invariant, Q19 unchanged scores, reload resets, HTTP requests=0, page errors=0.');
  await ctx.close();
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
