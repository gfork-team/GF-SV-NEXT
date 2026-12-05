/**
 * ESA 边缘入口（参考实现）。
 *
 * 位置：ESA「边缘函数」里绑定路由 `/api/collect`（同源采集，页面不用跨域）。
 * 职责（越靠边越省源站）：
 *   1. 挡掉非本站 Origin / 非 POST / 超大请求体；
 *   2. 按 SAMPLE_RATE 采样，采样掉的事件直接返回 204，不打到源站；
 *   3. 注入国家码（边缘地理信息）与共享密钥，把压缩体原样转发给 Docker；
 *   4. 未压缩且体积够大时，在边缘 gzip 一次，省掉回源链路的字节。
 *
 * 运行时差异：文件默认导出 `{ fetch(request, env, ctx) }`（Workers / ESA 边缘函数常见形态）。
 * 若控制台要求事件监听形态，用文件末尾注释里的三行适配；环境变量名沿用下方 env.*。
 */

const DEFAULT_MAX_BODY = 16384;
const COMPRESS_THRESHOLD = 1024;

function cors(origin) {
	return origin
		? {
				'access-control-allow-origin': origin,
				'access-control-allow-methods': 'POST, OPTIONS',
				'access-control-allow-headers': 'content-type, content-encoding, x-gf-token',
				'access-control-max-age': '86400',
				vary: 'Origin'
			}
		: {};
}

function json(status, payload, origin) {
	return new Response(JSON.stringify(payload), {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8', ...cors(origin) }
	});
}

function allowed(origin, env) {
	const list = String(env?.ALLOWED_ORIGINS || '')
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean);
	if (!origin) return true; // 同源 / 无 Origin 的 beacon 不拦，交给源站口令兜底
	return list.length === 0 || list.includes(origin);
}

/** 边缘 gzip：只在未压缩且体积超过阈值时做，避免小包反而变大 */
async function gzipBody(buffer) {
	const stream = new Blob([buffer]).stream().pipeThrough(new CompressionStream('gzip'));
	return new Response(stream).arrayBuffer();
}

async function handle(request, env) {
	const origin = request.headers.get('origin') || '';

	if (request.method === 'OPTIONS')
		return new Response(null, { status: 204, headers: cors(origin) });
	if (request.method !== 'POST') return json(405, { error: 'method' }, origin);
	if (!allowed(origin, env)) return json(403, { error: 'origin' }, origin);

	const maxBody = Number(env?.MAX_BODY_BYTES || DEFAULT_MAX_BODY);
	const declared = Number(request.headers.get('content-length') || '0');
	if (declared > maxBody) return json(413, { error: 'too-large' }, origin);

	const sample = Number(env?.SAMPLE_RATE || '1');
	if (sample < 1 && Math.random() > sample)
		return new Response(null, { status: 204, headers: cors(origin) });

	let body = await request.arrayBuffer();
	if (body.byteLength > maxBody) return json(413, { error: 'too-large' }, origin);

	let encoding = request.headers.get('content-encoding') || '';
	if (!encoding && body.byteLength > COMPRESS_THRESHOLD) {
		try {
			body = await gzipBody(body);
			encoding = 'gzip';
		} catch {
			/* CompressionStream 不可用时保持明文，源站两种都收 */
		}
	}

	const target = `${String(env?.ORIGIN || '').replace(/\/+$/, '')}/api/collect`;
	if (!env?.ORIGIN) return json(500, { error: 'origin-not-configured' }, origin);

	const headers = {
		'content-type': request.headers.get('content-type') || 'application/json',
		'x-gf-country':
			request.headers.get('x-gf-country') ||
			// Workers 风格的地理字段；ESA 若没有该字段就由控制台注入同名请求头
			(request.cf && request.cf.country) ||
			'',
		'user-agent': request.headers.get('user-agent') || ''
	};
	if (encoding) headers['content-encoding'] = encoding;
	if (env?.INGEST_TOKEN) headers['x-gf-token'] = env.INGEST_TOKEN;
	// 源站的限流按 IP 计数：优先透传边缘拿到的客户端 IP（ESA 的字段名可能是 x-real-ip）
	const clientIp =
		request.headers.get('x-forwarded-for') ||
		request.headers.get('x-real-ip') ||
		request.headers.get('x-client-ip') ||
		'';
	if (clientIp) headers['x-forwarded-for'] = clientIp;

	let upstream;
	try {
		upstream = await fetch(target, { method: 'POST', headers, body });
	} catch {
		return json(502, { error: 'upstream' }, origin);
	}

	if (upstream.status === 204 || upstream.ok)
		return new Response(null, { status: 204, headers: cors(origin) });
	return json(502, { error: 'upstream-status', status: upstream.status }, origin);
}

export default {
	fetch(request, env) {
		return handle(request, env);
	}
};

/*
 * 事件监听形态的适配（若 ESA 控制台要求）：
 *
 * addEventListener('fetch', (event) => {
 *   event.respondWith(handle(event.request, event.env || globalThis));
 * });
 */
