// Reproducible README screenshots. Fresh GM storage, invented authors, no external requests.
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { launch, fixture, version, card } from './browser.mjs';

const directory = process.env.BFB_OUTPUT || 'docs/images';
mkdirSync(directory, { recursive: true });
const browser = await launch();
const sample = [
  ['沿着海岸线，坐慢车去看海', '海风日记', '07:42', '#79c4d7', '#23728a', '#ffd17a'],
  ['限时抢购！直播间同款好物', '每日好物推荐', '02:36', '#ffac98', '#cb485e', '#fff4ad'],
  ['周末徒步，在山顶等日出', '山间放映室', '12:08', '#f9c793', '#696586', '#fff8d8'],
  ['星空摄影入门，如何对焦？', '阿禾的相机', '08:56', '#5966ac', '#272452', '#ffdfc9'],
];
function video(i) {
  const [title, name, length, sky, ground, sun] = sample[i];
  const art = i === 1
    ? '<path fill="#fff5e4" d="M60 34h59l6 55H54Z"/><path d="M74 46V32a15 15 0 0 1 30 0v14" fill="none" stroke="#91304b" stroke-width="5"/><path fill="#ce4055" d="m84 69 15-15-5 13h7L84 83l5-14Z"/>'
    : `<path fill="white" opacity=".5" d="M0 91 54 40l24 23 29-17 73 42v26H0Z"/>
       <path fill="${ground}" d="M0 88 39 60l46 19 45-35 50 28v42H0Z"/>
       <path fill="#171532" opacity=".24" d="M0 95Q45 60 90 89t90-3v24H0Z"/>`;
  const cover = `<svg viewBox="0 0 180 108"><rect width="180" height="108" fill="${sky}"/>
    <circle cx="${120-i*20}" cy="37" r="21" fill="${sun}"/>${art}</svg>`;
  return card.slice(card.indexOf('<div class="container'))
    .replaceAll('【原神】新版本前瞻全解析', title).replaceAll('样本UP甲', name)
    .replaceAll('100001', String(10001+i)).replaceAll('BV1aa411a1a1', 'BV1aa411a1a'+i)
    .replace('10:15', length).replace('<div class="bili-video-card__stats">', cover+'<div class="bili-video-card__stats">');
}
const feed = sample.map((_, i) => video(i)).join('');
const block = { keywords: ['title:限时抢购', 'title:惊天内幕', '全网疯传'], uids: ['10008','10009','10010','10011'] };
const config = {
  block, disabled: { 'block.uids': ['10009'] }, comment: { enabled: true, minLevel: 2, keywords: ['进群领取'] },
  uidNames: {10008:'折扣速报',10009:'周末快讯',10010:'热搜搬运站',10011:'每日拆箱'},
};
const base = { animations: 'disabled' };
async function capture(page, name, selector) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  const opts = { ...base, path: directory+'/'+name+'.png' };
  if (selector) await page.locator(selector).screenshot(opts);
  else await page.screenshot(opts);
}
async function panel(theme) {
  const ctx = await browser.newContext({ colorScheme:theme, deviceScaleFactor:2, viewport:{width:404,height:980} });
  const {page:p, finish} = await fixture(browser,{context:ctx,config,html:feed});
  await p.waitForSelector('[data-bfb-blocked]',{state:'attached'});
  await p.click('#bfb-badge');
  const tabs = p.locator('.tabs .tab');
  const sections = theme === 'light'
    ? [['settings',0,'.preferences'],['blacklist',1,'.field',1],['comments',3,'.sec'],['log',5,'.sec']]
    : [['advanced',2,'.sec',1]];
  for (const [name,index,selector,n=0] of sections) {
    await tabs.nth(index).click();
    if (name === 'log') await p.click('#bfb-log-toggle');
    if (name === 'blacklist') {
      const field = p.locator('.bfb-group.active .field').nth(1);
      await field.locator('.chip-manage').click();
      await field.locator('.chip').first().click();
    }
    await p.locator('#bfb-panel').evaluate(el => el.scrollTop = 0);
    const height = await p.locator('.bfb-group.active '+selector).nth(n)
      .evaluate(el => Math.ceil(el.getBoundingClientRect().bottom)+9);
    await p.setViewportSize({width:404, height});
    await capture(p,name,'#bfb-panel');
    await p.setViewportSize({width:404,height:980});
  }
  if (theme === 'light') {
    await p.fill('#bfb-list-input','10001\n10002\n10003');
    await p.click('#bfb-list-block');
    await p.waitForSelector('.bfb-modal');
    await capture(p,'confirm','.bfb-modal');
    await p.keyboard.press('Escape');
    await tabs.first().click();
    await p.locator('#bfb-panel').evaluate(el => el.scrollTop = 0);
    await p.setViewportSize({width:1280,height:640});
    const logo = await p.locator('.bfb-logo').innerHTML();
    const brand = await p.locator('.bfb-brand').evaluate(e => e.firstChild.textContent.trim());
    const social = await browser.newPage({viewport:{width:1280,height:640}});
    // Omit the version in the isolated share-card fixture only.
    await p.addStyleTag({content:'.bfb-brand .bfb-meta {display:none!important}'});
    const panelBox = await p.locator('#bfb-panel').boundingBox();
    const height = await p.locator('#bfb-recent').evaluate(el => Math.ceil(el.getBoundingClientRect().bottom) + 9);
    const preview = (await p.screenshot({...base,clip:{ ...panelBox,height }})).toString('base64');
    await social.setContent(`<style>
      body{margin:0;background:radial-gradient(ellipse at 85% 63%,#ffc9dd,transparent 55%),linear-gradient(130deg,#fcfafc,#ffeff2);
        font:30px system-ui;color:#202330;padding:119px 86px}
      section{display:flex;align-items:center;gap:18px;font-size:46px;font-weight:750;letter-spacing:-1.5px}
      svg{background:#c72d60;color:white;width:48px;height:48px;border-radius:21px;padding:12px}
      h1{font-size:70px;margin:60px 0 22px;letter-spacing:-2px}
      p{color:#626879}footer{margin-top:82px;font-size:24px;font-weight:550;color:#aa244e}
      img{position:absolute;top:50%;transform:translateY(-50%);right:90px;width:440px;border-radius:22px;box-shadow:0 16px 60px #5d163633}
    </style><section>${logo}${brand}</section><h1>B 站内容过滤</h1>
    <p>关键词过滤　·　UP 主屏蔽　·　规则订阅</p>
    <footer>github.com/gendu-amd/biliHoyoFairy</footer><img src="data:image/png;base64,${preview}">`);
    await capture(social,'social-preview');
    await social.close();
  }
  assert.equal(await p.evaluate(() => requests.filter(r=>r.method === 'POST').length),0);
  await finish();
}

async function subscription() {
  const url = 'https://example.invalid/travel.json';
  const rules = { keywords:['title:跟团特惠', 'title:限时抢购'], tags:['商业推广'] };
  // Freeze both the displayed sync time and the cache age in this offline example.
  const lastSync = Date.parse('2026-12-27T16:27:28+08:00');
  const ctx = await browser.newContext({
    deviceScaleFactor:2,viewport:{width:404,height:870},timezoneId:'Asia/Shanghai',locale:'zh-CN',
  });
  await ctx.clock.setFixedTime(lastSync);
  const {page:p,finish} = await fixture(browser, {context:ctx, seed:{
    bfb_config_v2:JSON.stringify({onboarded:true,subscriptions:[{url,name:'旅行与摄影 · 示例',enabled:true}]}),
    bfb_subs_v1:JSON.stringify({[url]:{rules,meta:{expires:'1d'},count:3,ok:true,lastSync}}),
  }});
  await p.click('#bfb-badge');
  await p.locator('.tabs .tab').last().click();
  await p.click('.bfb-sub-rules summary');
  await p.waitForSelector('.bfb-sub-rules .chip');
  await capture(p,'subscriptions','.sec:has(#bfb-sub-list)');
  await finish();
}

async function comparison() {
  const panels = [];
  for (const enabled of [false,true]) {
    const {page:p,finish} = await fixture(browser,{ html:feed, config:{enabled,block} });
    await p.addStyleTag({content:`
      body{margin:0;background:#fff}
      body .container{width:535px;min-height:0}
      .container .bili-video-card{display:flex;gap:16px;min-height:0;padding:10px 12px;align-items:center;border-radius:12px}
      .container:nth-child(2) .bili-video-card{background:#fff0f3}
      .container:nth-child(2) h3{color:#ad2049}
      .container:nth-child(4) .bili-video-card{background:${enabled?'#eaf8f3':'white'}}
      .bili-video-card__image{position:relative;width:148px}
      .bili-video-card__image svg{display:block;border-radius:11px}
      .bili-video-card__stats--left{display:none}
      .bili-video-card__stats__duration{position:absolute;bottom:6px;right:6px;background:#14172ca8;color:white;padding:1px 5px;border-radius:4px;font-size:13px}
      h3{font:600 22px system-ui;margin:0 0 10px;color:#202330}
      .bili-video-card__info--bottom{font-size:17px;color:#687389}
      a{text-decoration:none}
    `});
    const videos = p.locator('.bili-video-card:visible');
    if (enabled) await p.waitForSelector('[data-bfb-blocked]',{state:'attached'});
    assert.equal(await videos.count(),enabled?3:4);
    assert.equal((await videos.allTextContents()).some(t=>t.includes('限时抢购')),!enabled);
    panels.push((await p.screenshot({...base,clip:{x:0,y:0,width:535,height:327}})).toString('base64'));
    await finish();
  }
  const p=await browser.newPage({viewport:{width:1220,height:470}});
  await p.setContent(`<style>body{display:flex;gap:24px;background:#f3f4f9;margin:22px;font:600 25px system-ui;color:#26293a}
    section{background:white;border-radius:20px;padding:23px 20px 10px 21px;flex:1}
    header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
    small{font-size:19px;color:#ad2049;font-weight:550}section+section small{color:#08775f}
    img{display:block}</style>`+panels.map((b,i)=>`<section><header>${i?'过滤后':'过滤前'}<small>${i?'下一条视频补位':'标题含「限时抢购」'}</small></header><img src="data:image/png;base64,${b}"></section>`).join(''));
  await capture(p,'comparison');
  await p.close();
}

// Follow the quick start in a clean profile, including the single-video exception.
async function workflow() {
  const context = await browser.newContext({deviceScaleFactor:2,viewport:{width:1000,height:860}});
  const {page:p,finish} = await fixture(browser,{context,html:feed});
  await p.click('#bfb-badge');
  await p.click('#bfb-add');
  await p.fill('.bfb-quick input','限时抢购');
  assert.match(await p.innerText('.bfb-modal'), /4 张卡片中，1 张匹配/);
  const input = await p.locator('.bfb-modal').screenshot(base);
  await p.getByRole('button',{name:'添加',exact:true}).click();
  await p.waitForSelector('[data-bfb-blocked]',{state:'attached'});
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.bfb_config_v2).block.keywords),['title:限时抢购']);
  const recent = p.locator('#bfb-recent');
  await recent.locator('.primary').waitFor();
  await p.mouse.move(0,0);
  await p.locator('#bfb-panel').evaluate(el => el.scrollTop = 0);
  const start = await p.locator('.sec.overview').boundingBox();
  const end = await recent.boundingBox();
  const result = await p.screenshot({...base,clip:{...start,height:end.y+end.height-start.y}});
  await recent.getByText('只放行此视频',{exact:true}).click();
  await p.waitForSelector('[data-bfb-blocked]',{state:'detached'});
  assert.equal(await p.locator('.bili-video-card:visible').count(),4);
  await finish();

  const page = await browser.newPage({viewport:{width:1220,height:540}});
  await page.setContent(`<style>
    body{margin:0;display:flex;background:#f3f4f9;font:600 25px system-ui;color:#26293a}
    section{width:50%;text-align:center}header{margin:26px 0 16px}
    img{width:500px;max-height:435px;object-fit:contain;object-position:top;border-radius:18px}
  </style>`+[input,result].map((image,i)=>`<section><header>${i?'从最近拦截放行单个视频':'输入关键词，预览匹配结果'}</header>
    <img src="data:image/png;base64,${image.toString('base64')}"></section>`).join(''));
  await capture(page,'workflow');
  await page.close();
}
try {
  await workflow();
  await comparison();
  await panel('light');
  await panel('dark');
  await subscription();
  console.log('Captured offline fixtures', version, directory);
} finally {
  await browser.close();
}
