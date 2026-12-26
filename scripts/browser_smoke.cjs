// Run through browser_smoke.py. This driver never connects to a user's app.
const { chromium } = require('playwright');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const [origin, mode, folder, shots] = process.argv.slice(2);
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);

async function main() {
  const browser = await chromium.launch(process.env.FT_BROWSER_EXECUTABLE
    ? {executablePath: process.env.FT_BROWSER_EXECUTABLE, headless: true}
    : {channel: process.env.FT_BROWSER || 'chrome', headless: true});
  const page = await browser.newPage({viewport: {width: 1366, height: 900}, reducedMotion: 'reduce'});
  page.setDefaultTimeout(8000);
  const unexpected = [];
  page.on('pageerror', e => unexpected.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin || ['blob:', 'data:'].includes(url.protocol)) return route.continue();
    unexpected.push(url.origin);
    return route.abort();
  });
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' });
  const openReviews = () => button(/Today.s review/).click();
  const snapshot = async name => {
    // Measure only after the responsive layout has repainted following a viewport change.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (shots) await page.screenshot({path: join(shots, mode + '-' + name + '.png')});
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (mode !== 'baseline') assert.ok(overflow <= 1, name + ' horizontal overflow ' + overflow);
  };
  const review = async answer => {
    await button('Play Review recording').click();
    await page.waitForFunction(() => document.querySelector('audio[aria-label="Review recording"]')?.currentTime > 0);
    await page.getByLabel('Review answer').fill(answer);
    await button('Check answer').click();
  };
  try {
    const start = performance.now();
    await page.goto(origin);
    if (mode === 'empty') {
      await button('Import a video').waitFor();
      await page.setViewportSize({width:360, height:900});
      await snapshot('library');
      await button('B2 interview practice').click();
      await page.evaluate(() => {
        navigator.mediaDevices.getUserMedia = async () => {throw new DOMException('Denied', 'NotAllowedError');};
      });
      await button('Record my response').click();
      await page.getByText(/You can still practise in writing/).waitFor();
      const prompt = page.getByPlaceholder('Answer in your own words');
      await prompt.fill('We could have tested our assumptions sooner.');
      await button('Check my response').click();
      await button('Try again').click();
      assert.equal(await prompt.inputValue(), 'We could have tested our assumptions sooner.');
      await snapshot('interview');
      await button('Check my response').click();
      await button('Try a new situation').click();
      assert.equal(await prompt.inputValue(), '');
      await prompt.fill('I could have booked an earlier train.');
      await button('Back to first situation').click();
      assert.equal(await prompt.inputValue(), 'We could have tested our assumptions sooner.');
      await button('Close practice').click();
      await page.setViewportSize({width:1366,height:900});
      await button('C1 report a shift').click();
      await prompt.fill('The firm is said to have relocated.');
      await button('Save drafts').click();
      await button(/Review grammar/).click();
      await page.getByRole('heading',{name:'Time in passive reports'}).waitFor();
      await button('to have closed the deal').click();
      await page.getByText(/The rumour is current/).waitFor();
      await snapshot('grammar-c1');
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>document.activeElement?.textContent.includes('Review grammar'));
      assert.equal(await prompt.inputValue(),'The firm is said to have relocated.');
      await page.reload();
      await button('C1 report a shift').click();
      assert.equal(await prompt.inputValue(),'The firm is said to have relocated.');
      await button('Delete saved drafts').click();
      await button('Close practice').click();
      await button('Travel').click();
      await button('C2 keep plans open').click();
      await button('Show intent').click();
      await button('Show structure').click();
      await snapshot('travel-c2');
      await button(/Review grammar/).click();
      await page.getByRole('heading',{name:'Even if, even though and whether or not'}).waitFor();
      await button('Even if').click();
      await page.getByText(/The result is still open/).waitFor();
      await snapshot('grammar-c2');
      await button('Close Grammar').click();
      await button('Close practice').click();
      await snapshot('goals');
      // Use a local silent stream for the voice-only path, never a physical microphone.
      await page.evaluate(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          const audio = new AudioContext();
          const output = audio.createMediaStreamDestination();
          await audio.resume();
          return output.stream;
        };
      });
      await button('C1 a narrow escape').click();
      await button('Record my response').click();
      await button('Stop recording').click();
      await page.getByLabel('My practice response').waitFor();
      assert.equal(await prompt.inputValue(),'');
      await button('Check my response').click();
      await page.getByText(/Read your answer aloud/).waitFor();
      await button('Close practice').click();
      await button('Grammar').click();
      const search = page.getByRole('textbox',{name:'Search grammar'});
      await search.fill('iron out');
      await search.press('Enter');
      await page.getByRole('heading',{name:'Deal with a problem'}).waitFor();
      await button('Write an example').click();
      const ownSentence = 'We need to iron out the details by Friday.';
      await page.getByLabel('Your own example').fill(ownSentence);
      await button('Save example').click();
      await button('Close Grammar').click();
      await page.reload();
      await button('Grammar').click();
      await page.getByText(ownSentence).waitFor();
      await snapshot('word-choice');
      await button('Practise these expressions').click();
      await button('Show choices').click();
      await page.getByRole('group',{name:'Possible answers'}).getByRole('button').first().click();
      await button('Next question').click();
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>document.activeElement?.textContent.includes('Practise these expressions'));
      await search.fill('negative inversion');
      await search.press('Enter');
      await button('Practise this lesson').click();
      const gap = page.getByRole('textbox',{name:'Complete the gap'});
      await gap.fill('have we seen');
      await gap.press('Enter');
      await page.getByText('Recalled',{exact:true}).waitFor();
      await snapshot('grammar-recall');
      await button('See results').click();
      await button('Done').click();
      await button('Close Grammar').click();
      console.log('Empty library, microphone denial, voice-only response, drafts, C1/C2 grammar and vocabulary recall');

    } else if (mode === 'restore') {
      await button('Settings').click();
      await page.locator('#restore-browser-progress').setInputFiles(join(folder, 'browser.json'));
      await Promise.all([page.waitForEvent('load'), button('Replace & reload').click()]);
      await button('Back to Library').or(button(/Today.s review/)).first().waitFor();
      if (await button('Back to Library').isVisible()) await button('Back to Library').click();
      await button('Notebook').click();
      await button('Expressions').click();
      await page.getByLabel('My example').waitFor();
      assert.equal(await page.getByLabel('My example').inputValue(),'We could have taken the train.');
      await page.keyboard.press('Escape');
      await openReviews();
      await page.getByText('0 / 1', {exact:true}).waitFor();
      await page.getByText('1 / 2', {exact:true}).waitFor();
      await snapshot('results');
      await page.keyboard.press('Escape');
      await page.getByRole('link', {name: 'Progress', exact:true}).click();
      const summary = page.getByRole('link', {name:'Download summary'});
      const text = decodeURIComponent(await summary.getAttribute('href'));
      assert.ok(text.includes('First try in a new context: 0 / 1') && text.includes('Repeated: 1 / 2'));
      assert.ok(!text.includes('Retrospective') && !text.includes('Interview'));
      await snapshot('progress');
      console.log('Restored review statistics, database, media, browser state and aggregate summary');
    } else {
      if (mode!=='baseline') {
        await button('Notebook').waitFor();
        await button(/Today.s review 0 due/).waitFor();
        await snapshot('today');
        await page.getByRole('link',{name:'Library',exact:true}).click();
        await page.getByLabel('Search videos').fill('Retro');
      }
      const row = page.locator('article').filter({hasText:'Retrospective'});
      await row.getByRole('button', {name:/Start Practice/i}).click();
      await page.locator('#step-dictate').click();
      const answer = page.getByLabel('Type what you hear', {exact:true});
      await answer.waitFor();
      const first = performance.now() - start;
      const navigate = async n => {
        const target = page.locator('button[aria-label^="Sentence ' + n + ',"]');
        await target.click();
        await page.locator('button[aria-label^="Sentence ' + n + ',"][aria-current=true]').waitFor();
      };
      const jump = performance.now();
      await navigate(500);
      await navigate(1);
      console.log(JSON.stringify({mode, browser:browser.version(), firstWriteMs:Math.round(first),
        jump500AndBackMs:Math.round(performance.now()-jump)}));
      if (mode === 'baseline') return;
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
      await page.locator('button[aria-label^="Sentence 1,"]').press('End');
      assert.match(await page.locator(':focus').getAttribute('aria-label'), /^Sentence 500,/);
      await page.keyboard.press('Home');
      assert.match(await page.locator(':focus').getAttribute('aria-label'), /^Sentence 1,/);
      for (const width of [1366, 768, 360, 1366]) {
        await page.setViewportSize({width,height:900});
        await page.waitForFunction(() => {
          const video = document.querySelector('video');
          return video && video.readyState >= 3 && !video.seeking && video.currentTime < 2;
        });
        await snapshot('write-' + width);
      }
      const corrected = 'We could have caught the bug earlier.';
      await answer.fill(corrected);
      await button('Check sentence').click();
      await button('Not a mistake').waitFor();
      await button('Correct transcript').click();
      await page.getByRole('dialog').getByRole('textbox').fill(corrected);
      await button('Save correction').click();
      await page.getByRole('dialog').waitFor({state:'hidden'});
      await button('Save phrase').click();
      await page.getByText('Saved for review').waitFor();
      // A second mismatch on the corrected revision is due after ten minutes.
      await answer.fill('We missed it.');
      await button('Check sentence').click();
      await button('Not a mistake').waitFor();
      await answer.fill('We could have');
      await answer.press('End');
      for(let i=0;i<'could have'.length;i++) await answer.press('Shift+ArrowLeft');
      await Promise.all([
        page.waitForResponse(r=>r.url().endsWith('/api/reviews/save') && r.ok()),
        button('Save selected phrase').click(),
      ]);
      await button('Back to Library').click();
      await page.getByLabel('Search videos').waitFor();
      assert.equal(await page.getByLabel('Search videos').inputValue(),'Retro');
      await page.waitForFunction(()=>document.activeElement?.classList.contains('row-action'));
      await page.getByRole('link',{name:'Today',exact:true}).click();
      await button(/Today.s review 0 due/).waitFor();
      await button('Notebook').click();
      await page.getByText(/Missing ·/).first().waitFor();
      await page.getByText(/Missing ·/).first().click();
      await snapshot('notebook');
      await button('Expressions').click();
      await page.getByLabel('My example').fill('We could have taken the train.');
      await button('Save example').click();
      await page.getByText('Example saved.').waitFor();
      await button('Find other clips').click();
      await button(/Practise · Interview/).waitFor();
      assert.equal(await page.getByText(/explained the trade-off/).count(),0);
      await snapshot('expressions');
      await page.keyboard.press('Escape');
      writeFileSync(join(folder, 'day'), '1');
      await page.reload();
      await button(/Today.s review 1 due/).click();
      await button('Review sentence').click();
      await button('Sure').click();
      await review(corrected);
      await page.getByText(/0 missed out of 1 marked/).waitFor();
      await page.getByText(/Exact match ·/).waitFor();
      await button('Back to reviews').click();
      await button('Choose another context').click();
      await page.getByLabel('Context video').selectOption({label:'Interview'});
      await page.getByLabel('Context sentence').selectOption({index:1});
      await button('Pair sentences').click();
      await button('Try new context').click();
      assert.equal(await page.getByText(/explained the trade-off/).count(),0);
      await review('We missed it.');
      await page.getByText(/Different from the transcript/).waitFor();
      await snapshot('transfer');
      await button('Back to reviews').click();
      await page.keyboard.press('Escape');
      await button('Settings').click();
      const download = page.waitForEvent('download');
      await button('Download backup').click();
      await (await download).saveAs(join(folder,'backup.zip'));
    }
    assert.deepEqual(unexpected, []);
  } catch (error) {
    console.error((await page.locator('body').innerText()).slice(-900));
    if (shots) await page.screenshot({path:join(shots,mode+'-error.png')});
    throw error;
  } finally {
    await browser.close();
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
