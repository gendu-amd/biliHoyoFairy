// Opt-in, anonymous, read-only smoke. No account profile, no GM/network writes.
import { launch, source, version, home } from './browser.mjs';
const browser = await launch();
const ctx = await browser.newContext({ serviceWorkers: 'block' });
await ctx.route('**/*', (route) => {
  const r = route.request();
  const u = new URL(r.url());
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(r.method()) ||
    /\/x\/relation\//.test(u.pathname) ||
    !['bilibili.com', 'hdslb.com', 'biliimg.com', 'biliapi.net'].some(
      (h) => u.hostname === h || u.hostname.endsWith('.' + h)
    )
  )
    return route.abort();
  return route.continue();
});
await ctx.addInitScript({
  content: `(()=>{
 if (window !== top || !['www.bilibili.com','search.bilibili.com','t.bilibili.com'].includes(location.hostname))return;
 const state={bfb_config_v2:JSON.stringify({onboarded:true,block:{keywords:['bfb-test-fixture']}})};
 const unsafeWindow=window,GM_info={script:{version:${JSON.stringify(version)}}};
 const GM_setValue=(k,v)=>state[k]=v, GM_getValue=(k,v)=>state[k]??v, GM_deleteValue=k=>delete state[k];
 const GM_addValueChangeListener=()=>{},GM_registerMenuCommand=()=>{};
 const GM_xmlhttpRequest=r=>r.onerror?.();
 const GM_addStyle=css=>{
   const style=document.createElement('style');style.textContent=css;
   const add=()=>document.documentElement.append(style);
   if(document.documentElement)add();else document.addEventListener('DOMContentLoaded',add,{once:true});
 };
 ${source}
})();`,
});
try {
  console.log('Read-only smoke', version, browser.version());
  const expected = {
    home: '首页',
    index: '首页',
    popular: '热门',
    ranking: '排行榜',
    search: '搜索页',
    video: '播放页',
    dynamic: '动态',
  };
  for (const [name, url] of Object.entries({
    home,
    index: home + 'index.html',
    popular: home + 'v/popular/all',
    ranking: home + 'v/popular/rank/all',
    search: 'https://search.bilibili.com/all?keyword=TypeScript',
    video: home + 'video/BV1xx411c7mD/',
    dynamic: 'https://t.bilibili.com/',
  })) {
    const page = await ctx.newPage();
    let errors = 0,
      feed = 0;
    page.on('pageerror', (e) => {
      if (e.stack?.includes('bfb')) errors++;
    });
    page.on('response', (res) => {
      if (
        res.ok() &&
        /feed\/rcmd|web-interface\/(popular|ranking|archive\/related|wbi\/search)|web-dynamic\/v1\/feed/.test(
          res.url()
        )
      )
        feed++;
    });
    try {
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await page.waitForTimeout(2500);
      await page.evaluate(() => window.scrollBy(0, 700));
      // Widgets and feeds can still be loading after DOMContentLoaded.
      await page.waitForFunction(
        (video) => {
          const visible = Array.from(document.querySelectorAll('[data-bfb-done]')).some(
            (el) => el.getClientRects().length
          );
          return visible && (!video || document.querySelector('bili-comments')?.shadowRoot);
        },
        name === 'video',
        { timeout: 18000 }
      );
      await page.waitForTimeout(1700);
      const state = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('[data-bfb-done]'));
        const c = document.querySelector('bili-comments');
        const badge = document.getElementById('bfb-badge');
        badge?.click();
        const panel = document.getElementById('bfb-panel');
        return {
          host: location.host,
          pageType: panel?.querySelector('.bfb-scope summary')?.textContent.split('当前为').pop(),
          cards: cards.length,
          badge: !!badge,
          panel: !!panel?.classList.contains('open'),
          commentRoot: !!c?.shadowRoot,
          loginRedirect: location.hostname === 'passport.bilibili.com',
        };
      });
      // Operate only on our local panel. Return booleans, never log actual video or account identifiers.
      const check = await page.evaluate(async () => {
        const panel = document.querySelector('#bfb-panel');
        if (!panel) return { missing: true };
        const widthOK = panel.scrollWidth <= panel.clientWidth + 2;
        const card = Array.from(document.querySelectorAll('[data-bfb-done]')).find(
          (el) =>
            el.getClientRects().length &&
            /\/video\/BV[0-9a-z]{10}/i.test(el.querySelector('a[href*="/video/BV"]')?.href)
        );
        // Non-video dynamics have no BV. A temporary catch-all keyword exercises those cards instead.
        const target =
          card ||
          Array.from(document.querySelectorAll('[data-bfb-done]')).find((el) => el.getClientRects().length);
        if (!target) return { widthOK, noVisibleCard: true };
        const bv = card?.querySelector('a[href*="/video/BV"]').href.match(/BV[0-9a-z]{10}/i)[0];
        async function apply(i) {
          panel.querySelectorAll('.tab')[i].click();
          const input = panel.querySelector(
            bv ? '.bfb-group.active .rule-input[placeholder*="BV1"]' : '.bfb-group.active .field .addrow .rule-input'
          );
          if (!input) return false;
          input.value = bv || '/./';
          input.closest('.addrow').querySelector('button').click();
          await new Promise((resolve) => setTimeout(resolve, 600));
          return true;
        }
        const hidden =
          (await apply(1)) &&
          target.isConnected &&
          target.hasAttribute('data-bfb-blocked') &&
          !target.getClientRects().length;
        const restored =
          (await apply(4)) &&
          target.isConnected &&
          !target.hasAttribute('data-bfb-blocked') &&
          !!target.getClientRects().length;
        return { widthOK, rule: bv ? 'BV' : 'keyword', hidden, restored };
      });
      if (name === 'video' && state.commentRoot) {
        const comment = page.locator('#bfb-cmt');
        await page.locator('#bfb-panel .tab').nth(3).click({ timeout: 3000 });
        await comment.check({ timeout: 3000 });
        await page.locator('#bfb-cmt-minwords').fill('10000', { timeout: 3000 });
        await page.locator('#bfb-cmt-minwords').dispatchEvent('change');
        await page.locator('.bfb-cmt-ph').first().waitFor({ state: 'attached', timeout: 12000 });
        check.folded = await page.locator('.bfb-cmt-ph').count();
        await comment.uncheck({ timeout: 3000 });
        check.afterDisable = await page.locator('.bfb-cmt-ph').count();
      }
      const pageOK =
        state.pageType === expected[name] &&
        res?.ok() &&
        !state.loginRedirect &&
        state.cards &&
        state.badge &&
        state.panel &&
        check.widthOK;
      const commentsOK = name !== 'video' || (check.folded > 0 && check.afterDisable === 0);
      const passed = !!(pageOK && check.hidden && check.restored && commentsOK && !errors);
      console.log(JSON.stringify({ name, status: res?.status(), ...state, ...check, feed, errors, passed }));
      if (!passed) process.exitCode = 1;
    } catch (e) {
      process.exitCode = 1;
      console.log(name, e.message.split('\n')[0].slice(0, 120));
    }
    await page.close();
  }
} finally {
  await browser.close();
}
