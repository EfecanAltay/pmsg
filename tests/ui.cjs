const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1160, height: 770 },
    });
    page.setDefaultTimeout(3800);
    const errors = [];
    page.on('pageerror', (e) => {
      console.error(e);
      errors.push(e);
    });
    await page.route('http://localhost/**', (route) => {
      const file =
        new URL(route.request().url()).pathname.slice(1) || 'index.html';
      return route.fulfill({ path: path.resolve(__dirname, '../ui/app/dist', file) });
    });
    await page.goto('http://localhost/');
    await page.locator('p-login').waitFor();
    await page.locator('[name=identity]').fill('Efe Altay');
    await page.locator('[name=password]').fill('piko123');
    await page.locator('p-login button[type=submit]').click();
    await page.locator('p-message').first().waitFor();
    if (process.env.SCREEN) await page.screenshot({ path: process.env.SCREEN });
    const loc = (sel) => page.locator(sel);
    const click = (sel) => loc(sel).click();
    const title = (t) => page.getByTitle(t, { exact: true }).first().click();
    const menu = (t) =>
      page.locator('.pop button').filter({ hasText: t }).click();
    await loc('p-search input').fill('mert');
    assert.equal(await loc('p-contact').count(), 1);
    await loc('p-search input').fill('');
    await loc('textarea').fill('Duru taslağı');
    await page.getByText('Mert Kaya', { exact: true }).first().click();
    assert.equal(await loc('textarea').inputValue(), '');
    await loc('textarea').fill('Merhaba <img onerror="bad">');
    await loc('textarea').press('Enter');
    await loc('article .text')
      .getByText(/Merhaba/)
      .waitFor();
    assert.equal(await loc('article img').count(), 0);
    await title('Titreşim gönder');
    await loc('.event').waitFor();
    await title('İfadeler');
    await menu('😊');
    assert.equal(await loc('textarea').inputValue(), '😊');
    await click('p-contact:first-of-type button >> nth=0');
    assert.equal(await loc('textarea').inputValue(), 'Duru taslağı');
    await title('Mesajlarda ara');
    await loc('.find input').fill('özlemişim');
    assert.equal(await loc('p-message').count(), 1);
    await title('Aramayı kapat');
    await click('button.status');
    await menu('Meşgul');
    assert.match(await loc('button.status').innerText(), /Meşgul/);
    await click('.my-name');
    await loc('[name=name]').fill('Efe');
    await click('dialog .primary');
    await page.getByText('Efe', { exact: true }).first().waitFor();
    await title('Kişi ekle');
    await loc('[name=name]').fill('Ada');
    await loc('[name=favorite]').check();
    await click('dialog .primary');
    await page.getByText('Ada', { exact: true }).click();
    assert.equal(await loc('p-message').count(), 0);
    await title('Ayarlar');
    await loc('select').selectOption('lilac');
    await click('dialog .primary');
    assert.equal(await loc('html').getAttribute('data-theme'), 'lilac');
    for (const [label, width, height] of [
      ['main', 345, 695],
      ['chat-1', 690, 640],
      ['chat-2', 388, 400],
    ]) {
      const native = await browser.newPage({ viewport: { width, height } });
      native.on('pageerror', (e) => errors.push(e));
      await native.route('http://localhost/**', (route) =>
        route.fulfill({
          path: path.resolve(
            __dirname,
            '../ui/app/dist',
            new URL(route.request().url()).pathname.slice(1) || 'index.html',
          ),
        }),
      );
      await native.addInitScript(
        ({ label, session }) => {
          window.__TAURI__ = {
            window: { getCurrentWindow: () => ({ label }) },
            core: {
              invoke: async (cmd, data) => {
                if (cmd === 'snapshot') return session;
                if (cmd === 'open_chat') window.peer = data.peer;
              },
            },
            event: { listen: async () => {} },
          };
        },
        { label, session: require('../ui/app/demo.json') },
      );
      await native.goto('http://localhost/');
      if (label === 'main') {
        await native.locator('p-login').waitFor();
        await native.locator('[name=identity]').fill('Efe Altay');
        await native.locator('[name=password]').fill('piko123');
        await native.locator('p-login button[type=submit]').click();
      }
      await native.locator(label === 'main' ? 'p-list' : 'textarea').waitFor();
      assert.equal(await native.locator('p-window').count(), 1);
      if (label === 'main') {
        await native.locator('p-contact button').first().click();
        assert.equal(await native.evaluate(() => window.peer), 1);
      }
      const size = await native
        .locator('.surface')
        .evaluate((n) => [
          n.scrollWidth - n.clientWidth,
          n.scrollHeight - n.clientHeight,
        ]);
      assert.deepEqual(size, [0, 0]);
      await native.close();
    }
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
