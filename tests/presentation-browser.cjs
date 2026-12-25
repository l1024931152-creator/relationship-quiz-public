// Optional local browser verification; no network or external data. Use an existing Chromium executable.
// Run from project: CHROMIUM=/path/to/chromium node tests/presentation-browser.cjs
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true});
 try {
  const source=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
  for(const scheme of ['light','dark'])for(const [width,zoom] of [[390,100],[320,100],[390,200],[320,200]]){
   const ctx=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,offline:true,colorScheme:scheme,reducedMotion:'reduce'});
   const page=await ctx.newPage(),errors=[],requests=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
   await page.goto(source);
   await page.evaluate(zoom=>{document.documentElement.style.fontSize=zoom+'%'},zoom);
   const check=async(label)=>{
    const layout=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:window.innerWidth,clip:[...document.querySelectorAll('h1,h2,h3,p,summary,button:not(:disabled)')].filter(e=>e.getClientRects().length&&e.scrollWidth>e.clientWidth+2&&e.clientWidth>0).map(e=>e.textContent.slice(0,60))}));
    assert.ok(layout.viewport<=width+1 && layout.scroll<=width+1,`${label}: ${JSON.stringify(layout)}`);
    assert.deepEqual(layout.clip,[],label);
   };
   await check('question');
   assert.ok(await page.locator('.safety > p').isVisible());
   assert.equal(await page.locator('#safety-help').isVisible(),false);
   const safety=page.locator('.safety summary');
   await safety.focus();await page.keyboard.press('Space');assert.ok(await page.locator('#safety-help').isVisible());
   assert.equal(await safety.evaluate(e=>document.activeElement===e),true);
   await check('safety expanded');
   await page.keyboard.press('Enter');assert.equal(await page.locator('#safety-help').isVisible(),false);
   assert.ok((await page.locator('.choice').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().height))).every(x=>x>=56));
   for(let i=0;i<25;i++){
    await page.locator('.choice[data-answer="'+(i===0||i===23?3:0)+'"]').press('Enter');
    assert.equal(await page.locator('h1').evaluate(e=>document.activeElement===e),true);
    if(i<24)await check('question '+(i+2));
   }
   assert.ok(await page.locator('.safety > p').isVisible());
   assert.equal(await page.locator('#raw-scores .score').first().isVisible(),false);
   assert.equal(await page.locator('.overview-row').count(),5);
   assert.equal(await page.locator('.overview-row .trend-label').count(),5);
   assert.ok((await page.locator('.trend-indicator').evaluateAll(es=>es.map(e=>e.getAttribute('aria-hidden')))).every(x=>x==='true'));
   await check('report overview');
   // Keyboard traverses native disclosure without a focus trap.
   const key=page.locator('[data-key="1"] summary');
   await key.focus();await page.keyboard.press('Enter');assert.ok(await page.locator('[data-key="1"] .reflect').isVisible());
   assert.equal(await key.evaluate(e=>document.activeElement===e),true);
   await page.keyboard.press('Tab');assert.equal(await page.locator('[data-key="1"] .pills button').first().evaluate(e=>document.activeElement===e),true);
   await check('key expanded');
   const raw=page.locator('#raw-scores summary');
   await raw.focus();await page.keyboard.press('Space');assert.ok(await page.locator('#raw-scores .score').first().isVisible());
   assert.deepEqual(await page.locator('#raw-scores .score').allTextContents(),['12 / 15','15 / 15','15 / 15','12 / 12','12 / 15']);
   await check('raw scores expanded');
   await raw.focus();await page.keyboard.press('Enter');assert.equal(await page.locator('#raw-scores .score').first().isVisible(),false);
   if(process.env.SCREENSHOTS){await page.locator('h1').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(process.env.SCREENSHOTS,`${scheme}-${width}-${zoom}.png`),fullPage:true})}
   await page.locator('#restart').focus();page.once('dialog',d=>d.accept());await page.keyboard.press('Enter');
   assert.match(await page.locator('h1').innerText(),/永遠無法/);
   assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
   console.log('PASS',scheme,width,zoom+'%');
   await ctx.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
