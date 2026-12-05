/**
 * ESA 边缘函数的行为测试：用 mock fetch 拦住回源，不需要真的起 ESA / Docker。
 * 运行：node test/edge.test.mjs
 */

import assert from 'node:assert/strict';

const handler = (await import('../edge/collect.js')).default.fetch;

const ORIGIN = 'https://home.greasyfork.org.cn';
const ENV = {
	ORIGIN: 'http://127.0.0.1:8787',
	INGEST_TOKEN: 'edge-token',
	ALLOWED_ORIGINS: ORIGIN,
	SAMPLE_RATE: '1',
	MAX_BODY_BYTES: '16384'
};

let forwarded = null;
globalThis.fetch = async (url, init) => {
	forwarded = { url: String(url), init };
	return new Response(null, { status: 204 });
};

function post(body, headers = {}) {
	return new Request('https://home.greasyfork.org.cn/api/collect', {
		method: 'POST',
		headers: {
			origin: ORIGIN,
			'content-type': 'application/json',
			'x-gf-country': 'US',
			'x-forwarded-for': '203.0.113.7',
			...headers
		},
		body
	});
}

const payload = JSON.stringify({
	s: 1,
	i: 'visitor-1',
	e: [['p', '/zh-hans', 'zh-hans', 'google.com']]
});

// 1) 预检
const preflight = await handler(
	new Request('https://home.greasyfork.org.cn/api/collect', {
		method: 'OPTIONS',
		headers: { origin: ORIGIN }
	}),
	ENV
);
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get('access-control-allow-origin'), ORIGIN);

// 2) 非法 Origin
const blocked = await handler(post('{}', { origin: 'https://evil.example' }), ENV);
assert.equal(blocked.status, 403);

// 3) 正常转发：注入国家码、密钥、透传 UA / IP
forwarded = null;
const ok = await handler(post(payload), ENV);
assert.equal(ok.status, 204);
assert.equal(forwarded.url, 'http://127.0.0.1:8787/api/collect');
assert.equal(forwarded.init.method, 'POST');
assert.equal(forwarded.init.headers['x-gf-token'], 'edge-token');
assert.equal(forwarded.init.headers['x-gf-country'], 'US');
assert.equal(forwarded.init.headers['x-forwarded-for'], '203.0.113.7');

// 4) 采样为 0：直接 204，不打源站
forwarded = null;
const sampled = await handler(post(payload), { ...ENV, SAMPLE_RATE: '0' });
assert.equal(sampled.status, 204);
assert.equal(forwarded, null);

// 5) 超过体积上限
const tooLarge = await handler(post('x'.repeat(20000)), ENV);
assert.equal(tooLarge.status, 413);

// 6) 大请求在边缘 gzip 一次
forwarded = null;
const bigPayload = JSON.stringify({
	s: 1,
	i: 'v',
	e: [['p', '/', 'zh-hans', '-']],
	pad: 'y'.repeat(1500)
});
const compressed = await handler(post(bigPayload), ENV);
assert.equal(compressed.status, 204);
assert.equal(forwarded.init.headers['content-encoding'], 'gzip');

// 7) 没配 ORIGIN 明确报错
const unconfigured = await handler(post(payload), { ...ENV, ORIGIN: '' });
assert.equal(unconfigured.status, 500);

console.log('edge ok: preflight / origin / forward / sample / size / gzip / config');
