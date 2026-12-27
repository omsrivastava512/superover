const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    const unexpectedRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (!request.url().startsWith('http://127.0.0.1:4173/')) {
        unexpectedRequests.push(request.url());
      }
    });
    const response = await page.goto('http://127.0.0.1:4173/demo');
    assert.equal(response.status(), 200);
    const score = page.getByTestId('score-value');
    await score.waitFor();
    assert.equal((await score.innerText()).trim(), '10/1');
    const demoTools = page.locator('details.demo--floating');
    assert.equal(await demoTools.count(), 1);
    await demoTools.locator('summary').getByText('Demo tools', { exact: true }).click();
    await demoTools.locator('summary').getByText('Timeline controls', { exact: true }).click();
    await demoTools.getByRole('button', { name: 'Commit Next Ball', exact: true }).click();
    assert.equal((await score.innerText()).trim(), '11/1');
    await page.getByRole('tab', { name: 'Predict' }).click();
    await page.getByRole('heading', { name: /Runs in Over/ }).waitFor();
    await page.getByRole('tab', { name: 'Leaderboard' }).click();
    await page.getByTestId('leaderboard-table').waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpectedRequests, []);
    // The live backend is not part of this frontend-only CI job.
    await page.route('**/api/matches/**', route => route.fulfill({
      status: 503, contentType: 'application/json', body: '{}',
    }));
    await page.route('http://localhost:5198/**', route => route.fulfill({
      status: 503, contentType: 'application/json', body: '{}',
      headers: { 'Access-Control-Allow-Origin': '*' },
    }));
    const live = await page.goto('http://127.0.0.1:4173/');
    assert.equal(live.status(), 200);
    await page.getByRole('region', { name: 'Scoreboard' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('Browser smoke checks passed');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
