import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

const SCRIPT = readFileSync(new URL('../userscript-finder.user.js', import.meta.url), 'utf8');
const FIXTURE_HTML = readFileSync(new URL('./fixtures/bysite.html', import.meta.url), 'utf8');

/**
 * Jina 在忽略 x-return-format 时返回的真实 Markdown 形状。
 * 这是 v6.1 报「网络错误」的主因之一：请求其实是 200，但解析器只认 HTML，
 * 于是整条线路被当成失败。
 */
const MD = `Title: 适用于 bilibili.com 的用户脚本

URL Source: https://greasyfork.org/zh-CN/scripts/by-site/bilibili.com

Markdown Content:
1.   ## [全网VIP视频免费破解去广告](https://greasyfork.org/zh-CN/scripts/484133-vip)
JS -  全网VIP视频解析：爱奇艺、腾讯、优酷、bilibili 等。
2.   ## [Bilibili Evolved](https://greasyfork.org/zh-CN/scripts/373679-bilibili-evolved)
JS -  功能强大的哔哩哔哩增强脚本。
3.   ## [Bilibili Evolved](https://greasyfork.org/zh-CN/scripts/373679-bilibili-evolved)
JS -  重复条目，应被去重。
[安装此脚本](https://greasyfork.org/zh-CN/scripts/373679-bilibili-evolved/code)
`;

const JSON_WRAPPED = JSON.stringify({ contents: FIXTURE_HTML });
const AUTH_PAGE = 'Authentication required. Please provide an API key in the Authorization header.';
const CF_PAGE = '<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>Checking your browser before accessing.</body></html>';

/** Cloudflare 按 IP/ASN 拉黑时返回的 403，和「缺 cf_clearance」的处理方式完全不同 */
const CF_1020 = '<!DOCTYPE html><html><head><title>Access denied | greasyfork.org used Cloudflare</title></head>'
    + '<body><h1>Sorry, you have been blocked</h1><p>Cloudflare Ray ID: 8a1b2c3d</p><p>Error 1020</p></body></html>';

/** 没有 Cloudflare 特征、也没有响应体的裸 403 */
const BARE_403 = '';

function boot({ routes }) {
    const store = {};
    const log = [];
    const GM = {
        GM_getValue: (k, d) => (k in store ? store[k] : d),
        GM_setValue: (k, v) => { store[k] = v; },
        GM_addStyle: () => {},
        GM_registerMenuCommand: () => {},
        GM_xmlhttpRequest: (opts) => {
            log.push(opts.url);
            const route = routes(opts.url) || { status: 0 };
            queueMicrotask(() => {
                if (!route.status) { opts.onerror && opts.onerror(new Error('network')); return; }
                opts.onload && opts.onload({ status: route.status, responseText: route.body || '', responseHeaders: '' });
            });
            return { abort() {} };
        },
    };

    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>',
        { url: 'https://www.bilibili.com/video/BV1xx', runScripts: 'dangerously', pretendToBeVisual: true });
    const { window } = dom;
    Object.assign(window, GM);
    window.console = { log() {}, warn() {}, error() {} };
    window.open = () => null;

    const el = window.document.createElement('script');
    el.textContent = SCRIPT;
    window.document.body.appendChild(el);
    return { window, store, log, dom };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const domReady = (window) => new Promise((r) => {
    if (window.document.readyState === 'loading') window.document.addEventListener('DOMContentLoaded', r, { once: true });
    else r();
}).then(() => sleep(60));

async function scenario(name, routes, waitMs = 2500) {
    const { window, log } = boot({ routes });
    await domReady(window);
    window.document.getElementById('uf-toggle').click();
    await sleep(waitMs);
    const d = window.document;
    const out = {
        scenario: name,
        status: (d.getElementById('uf-status') || {}).textContent?.trim() || null,
        items: d.querySelectorAll('#uf-content .uf-item').length,
        titles: Array.from(d.querySelectorAll('#uf-content .uf-item-title a')).map((a) => a.textContent),
        is_error: !!d.querySelector('#uf-retry'),
        state_text: (d.getElementById('uf-content') || {}).textContent?.trim().replace(/\s+/g, ' ').slice(0, 150) || null,
        detail: (d.querySelector('.uf-details pre') || {}).textContent || null,
        urls: log.slice(),
    };
    window.close();
    return out;
}

const results = [];

/* 1. Jina 返回 Markdown（忽略 x-return-format）—— 以前会被判成失败 */
results.push(await scenario('1. Jina 返回 Markdown -> 仍能解析出条目', (url) => {
    if (url.startsWith('https://greasyfork.org/')) return { status: 0 };
    if (url.startsWith('https://r.jina.ai/')) return { status: 200, body: MD };
    return { status: 0 };
}));

/* 2. 中转把页面包在 JSON 里（allorigins /get 的形状） */
results.push(await scenario('2. JSON 包裹的 HTML -> 解开后解析', (url) => {
    if (url.startsWith('https://greasyfork.org/')) return { status: 0 };
    if (url.startsWith('https://api.allorigins.win/')) return { status: 200, body: JSON_WRAPPED };
    return { status: 0 };
}));

/* 3. Jina 401 需要鉴权 —— 以前只显示「HTTP 401」，看不出该怎么办 */
results.push(await scenario('3. Jina 401 -> 诊断里明确说要 API Key', (url) => {
    if (url.startsWith('https://greasyfork.org/')) return { status: 0 };
    if (url.startsWith('https://r.jina.ai/')) return { status: 401, body: AUTH_PAGE };
    return { status: 0 };
}));

/* 4. 全部返回 Cloudflare 挑战页 -> 必须报「人机验证」，不能报「没有脚本」 */
results.push(await scenario('4. Cloudflare 挑战页 -> 报拦截，不报「没有脚本」', () => ({ status: 200, body: CF_PAGE })));

/* 5. Cloudflare 1020（出口 IP 被拉黑）—— 用户实际遇到的形状，必须建议换节点而不是换线路 */
results.push(await scenario('5. Cloudflare 1020 -> 建议换节点，不是换线路', (url) => {
    if (url.startsWith('https://greasyfork.org/')) return { status: 403, body: CF_1020 };
    return { status: 0 };
}));

/* 6. 裸 403、没有响应体 —— 不能崩，要退化成普通的「被拒绝」 */
results.push(await scenario('6. 裸 403 无响应体 -> 退化为普通「被拒绝」', (url) => {
    if (url.startsWith('https://greasyfork.org/')) return { status: 403, body: BARE_403 };
    return { status: 0 };
}));

/* 7. Cloudflare 验证流程：点「过一次验证并自动重试」后，直连一放行就自动出结果，不用手动点重试 */
{
    let challenged = true;
    const { window, log } = boot({
        routes: (url) => {
            if (!url.startsWith('https://greasyfork.org/')) return { status: 0 };
            return challenged ? { status: 200, body: CF_PAGE } : { status: 200, body: FIXTURE_HTML };
        },
    });
    await domReady(window);
    window.document.getElementById('uf-toggle').click();
    await sleep(1600);

    const d = window.document;
    const before = {
        has_verify_button: !!d.querySelector('#uf-verify'),
        is_error_state: !!d.querySelector('#uf-retry'),
        items: d.querySelectorAll('#uf-content .uf-item').length,
    };

    challenged = false;                                   // 模拟用户在新标签页里过了验证
    const verifyBtn = d.querySelector('#uf-verify');
    if (verifyBtn) verifyBtn.click();
    await sleep(600);

    const waiting = {
        shows_waiting_hint: !!d.querySelector('#uf-verify-progress'),
        hint_text: (d.querySelector('#uf-verify-progress') || {}).textContent?.trim() || null,
        items: d.querySelectorAll('#uf-content .uf-item').length,
    };

    await sleep(5000);                                    // 首次轮询在 4 秒后

    results.push({
        scenario: '7. 点「过一次验证并自动重试」-> 直连放行后自动出结果',
        before,
        waiting,
        after: {
            items: d.querySelectorAll('#uf-content .uf-item').length,
            status: (d.getElementById('uf-status') || {}).textContent?.trim() || null,
            still_waiting: !!d.querySelector('#uf-verify-progress'),
            polls: log.filter((u) => u.startsWith('https://greasyfork.org/')).length,
        },
    });
    window.close();
}

console.log(JSON.stringify(results, null, 2));
