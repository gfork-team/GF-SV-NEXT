/**
 * 兼容页 / 站点镜像（原 siteproxy/worker.js → GFork TW）
 *
 * 这是「让游客在 org.cn 打不开时还能看 Greasy Fork 页面」的那一层：
 * 反向代理官方页面，删掉官方前端资源、注入自己的皮肤、广告与提示，
 * 并把所有 greasyfork.org 链接改写成本站 / .org.cn。
 *
 * 跨域 / Cookie 的两条铁律（原实现踩过坑）：
 * 1. 只有 `COMPAT_KEEP_PATHS` 命中的路径才保留 Cookie + CSRF；
 *    其它页面必须丢掉 Set-Cookie，否则 Cloudflare / ESA 边缘会把
 *    「已登录」的状态缓存下来发给别人（原站最严重的事故形态）。
 * 2. 请求 `Origin` / `Referer` 统一改写成官方站，上游的 CSRF 校验才过得去；
 *    响应侧再来一层 `Access-Control-Allow-Origin: *`，前端 fetch 才不炸。
 */

import { Readable } from 'node:stream';
import { config, compatWords } from '../config.js';
import { log } from '../log.js';
import { replaceWords, processRedirectLocation } from '../html.js';
import { fetchWithFallback } from '../upstream.js';

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

const HEADERS_TO_STRIP = [
	'alt-svc',
	'nel',
	'report-to',
	'strict-transport-security',
	'cf-ray',
	'cf-cache-status',
	'x-runtime',
	'x-request-id',
	'x-backend-server',
	'vary',
	'content-encoding',
	'content-length',
	'link',
	'x-frame-options',
	'x-xss-protection',
	'referrer-policy',
	'x-permitted-cross-domain-policies',
	'x-content-type-options'
];

const REQUEST_HEADERS_TO_STRIP = [
	'origin',
	'accept-language',
	'accept-encoding',
	'referer',
	'remote-addr',
	'x-forwarded-for',
	'x-real-ip',
	'x-forwarded-proto',
	'cf-connecting-ip',
	'cf-ipcountry',
	'cf-ray',
	'cf-visitor',
	'cf-worker',
	'node',
	'x-nf-account-id',
	'x-nf-account-tier',
	'x-nf-client-connection-ip',
	'x-nf-netlify-proxy',
	'x-nf-request-id',
	'x-nf-site-id',
	'netlify-invocation-source',
	'host',
	'connection',
	'content-length',
	'accept-encoding'
];

const FOLLOW_REDIRECT_RE = /^\/(zh-CN|zh-TW|zh-hans|zh-hant|ja|en)\/(scripts|users)\//;

function shouldKeepCookies(pathname) {
	return config.compatKeepPaths.some((part) => pathname.includes(part));
}

function shouldFollow(pathname, method) {
	return (
		method === 'GET' &&
		FOLLOW_REDIRECT_RE.test(pathname) &&
		!pathname.endsWith('.json') &&
		!pathname.endsWith('.js') &&
		!pathname.includes('/sign')
	);
}

/** 上游 Host 在 header 里改成官方站，避免 Rails 的 CSRF / host 校验拒绝 */
function buildUpstreamHeaders(req, { keep }) {
	const headers = {};
	for (const [key, value] of Object.entries(req.headers)) {
		const lower = key.toLowerCase();
		if (REQUEST_HEADERS_TO_STRIP.includes(lower)) continue;
		if (!keep && lower === 'cookie') continue;
		headers[lower] = Array.isArray(value) ? value.join(', ') : value;
	}
	headers['accept-language'] = 'zh-CN';
	headers['node'] = 'DEFAULT';
	headers['user-agent'] = String(req.headers['user-agent'] || 'Mozilla/5.0');
	headers['accept-encoding'] = 'identity';
	if (keep) {
		headers['origin'] = 'https://greasyfork.org';
		headers['referer'] = 'https://greasyfork.org/';
	}
	return headers;
}

// ─── HTML 改写 ────────────────────────────────────────────────────────────

const REMOVE_PATTERNS = [
	/<img\s+[^>]*src="\/vite\/assets\/blacklogo96-[^"]+\.png"[^>]*>/gi,
	/<link\s+rel="search"[^>]*>/gi,
	/<link\s+rel="alternate"[^>]*>/gi,
	/<link\s+rel="canonical"\s+href="[^"]+"[^>]*>/gi,
	/<meta\s*name\s*=\s*["'][^"']*clckd["'][^>]*>/gi,
	/<meta\s*name\s*=\s*["'][^"']*lhverifycode["'][^>]*>/gi,
	/<meta\s*name\s*=\s*["'][^"']*robots["'][^>]*>/gi,
	/<link\s+[^>]*rel="stylesheet"[^>]*href="\/vite\/assets\/application-[^"]+\.css"[^>]*\/?>/gi,
	/<link\s+rel="icon"\s+href="\/vite\/assets\/blacklogo16-[^"]+\.png"\s*\/?>/gi,
	/<script\s+[^>]*src="\/vite\/assets\/application-[^"]+\.js"[^>]*><\/script>/gi,
	/<!-- Global site tag \(gtag\.js\) - Google Analytics -->[\s\S]*?<script\s*async\s*src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=[^"]+"><\/script>[\s\S]*?<script>[\s\S]*?<\/script>/gi,
	/<script\s*async\s*src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=[^"]+"[\s\S]*?<\/script>/gi,
	/<noscript><link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css\?[^"]*Open\+Sans[^"]*display=swap"><\/noscript>/gi,
	/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css\?[^"]*Open\+Sans[^"]*display=swap"[^>]*>/gi,
	/<form\b[^>]*\bclass\s*=\s*["'][^"']*external-login-form[^"']*["'][^>]*>[\s\S]*?<\/form>/gi,
	/<main\b[^>]*\bid\s*=\s*["'][^"']*installation-instructions-modal-content[^"']*["'][^>]*>[\s\S]*?<\/main>/gi,
	/<script\s*async\s*src="https:\/\/media\.ethicalads\.io\/media\/client\/ethicalads\.min\.js"[^>]*><\/script>/gi,
	/<form\b[^>]*\bclass\s*=\s*["'][^"']*language-selector[^"']*["'][^>]*>[\s\S]*?<\/form>/gi,
	/<div\s+class="modal__container"\s+role="dialog"\s+aria-modal="true">[\s\S]*?<\/div>/gi,
	/<li\b[^>]*>\s*<a\s+href="\/[^\/]+\/(discussions|users|moderator_actions)"[^>]*>[\s\S]*?<\/a>\s*<\/li>/gi,
	/<div[^>]*id="script-show-ea-image[^"]*"[^>]*><\/div>/gi,
	/<div[^>]*src="[^"]*endowmentoverhangutmost\.com[^"]*"[^>]*><\/div>/gi,
	/<div\b[^>]*\bclass\s*=\s*["'][^"']*ad-content[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
	/<div\b[^>]*\bid\s*=\s*["'][^"']*script-show-info-ad[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
	/<div\s+class="modal__overlay"[^>]*>[\s\S]*?<\/div>/gi,
	/<div\s+class="code-container"[^>]*>[\s\S]*?<\/div>/gi,
	/<link\s+[^>]*href="\/vite\/assets\/[^"]*\.(css|png|ico|svg)"[^>]*\/?>/gi,
	/<img\s+[^>]*src="\/vite\/assets\/[^"]*\.(png|svg|jpg|webp)"[^>]*\/?>/gi,
	/<script\s+[^>]*src="\/vite\/assets\/[^"]*\.js"[^>]*><\/script>/gi,
	/<link\s+rel="alternate"\s+type="application\/(json|javascript)"\s+href="https:\/\/api\.greasyfork\.org\/[^"]*"[^>]*>/gi,
	/<meta\s+(?:property|name)="(?:twitter:card|og:[^"]*)"[^>]*\/?>/gi,
	/<(?:div|dialog)\s+id="installation-instructions-modal-[^"]*"[^>]*>[\s\S]*?<\/(?:div|dialog)>/gi,
	/<div\s+[^>]*class="[^"]*\bad-[^"]*"[^>]*>[\s\S]*?<\/div>/gi,
	/<script>\s*\/\*\s*submit is handled by js if enabled\s*\*\/\s*document\.querySelectorAll\("\.language-selector-submit"\)\.forEach\(\(lss\)\s*=>\s*{\s*lss\.style\.display\s*=\s*"none"\s*}\)\s*<\/script>/gi,
	/<li[^>]*data-script-id="(481396|39828)"[^>]*>[\s\S]*?<\/li>/gi,
	/<li>\s*<a\s+href="[^"]*\/code">\s*<span>[^<]*<\/span>\s*<\/a>\s*<\/li>/gi,
	/<script[^>]*>[\s\S]*?https:\/\/cdn\.perfops\.net[\s\S]*?<\/script>/gi,
	/<dialog\s+id="preinstall-modal"[^>]*>[\s\S]*?<\/dialog>/gi,
	/<script[^>]*src="https:\/\/static\.cloudflareinsights\.com\/beacon[^"]*"[^>]*><\/script>/gi,
	/<a\s+[^>]*href="[^"]*\/reports\/[^"]*"[^>]*>[\s\S]*?<\/a>/gi
];

function removeUnwantedElements(content) {
	let out = content;
	for (const pattern of REMOVE_PATTERNS) {
		try {
			out = out.replace(pattern, '');
		} catch (e) {
			log.debug('compat: remove pattern failed', { error: e?.message });
		}
	}
	return out;
}

function adSlot(slot, extraAttrs, insStyle, wrapStyle) {
	const ins =
		`<ins class="adsbygoogle" style="${insStyle || 'display:block'}"` +
		` data-ad-client="${config.adsense.client}" data-ad-slot="${slot}"` +
		`${extraAttrs ? ' ' + extraAttrs : ''}></ins>`;
	return (
		`<div class="gf-ad-wrap"${wrapStyle ? ` style="${wrapStyle}"` : ''}>` +
		ins +
		'<script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>'
	);
}

/**
 * 关键：广告位的 push 必须「一个 ins 一次 push」，且脚本先到位。
 * 这里把注入脚本改成等 adsbygoogle.js onload 后再统一 push 队列，
 * 避免 `adsbygoogle.push() error: All ins elements already have ads`
 * 与 `No slot size for availableWidth=0` 这两类报错（任务 3）。
 */
function adsenseBootstrap() {
	const { client, slots, fluidLayoutKey, gtmId } = config.adsense;
	return (
		`<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}" crossorigin="anonymous"></script>` +
		'<script>(function(){' +
		'var pushed=new WeakSet();' +
		'function fill(){' +
		'var ins=document.querySelectorAll("ins.adsbygoogle");' +
		'for(var i=0;i<ins.length;i++){' +
		'var el=ins[i];' +
		'if(pushed.has(el)||el.getAttribute("data-adsbygoogle-status")){continue;}' +
		'if(!el.offsetWidth){continue;}' +
		'pushed.add(el);' +
		'try{(window.adsbygoogle=window.adsbygoogle||[]).push({});}catch(e){console.warn("[gfork-ad]",e);}' +
		'}' +
		'}' +
		'function schedule(){requestAnimationFrame(function(){requestAnimationFrame(fill);});}' +
		'if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",schedule);}else{schedule();}' +
		'window.addEventListener("load",schedule);' +
		'var mo=typeof MutationObserver!=="undefined"?new MutationObserver(function(){schedule();}):null;' +
		'if(mo&&document.body){mo.observe(document.body,{childList:true,subtree:true});}' +
		'})();</script>' +
		`<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');</script>` +
		'<style>ins.adsbygoogle[data-ad-status="unfilled"]{display:none!important}</style>' +
		`<link rel="stylesheet" href="${config.compatSkinBase}/css/main.css" media="screen">` +
		`<link rel="stylesheet" href="${config.compatSkinBase}/css/mater.css">`
	);
}

function footerBlock() {
	const home = config.compatHome;
	return (
		'<footer style="font-size:11px;text-align:center"><section class="text-content"><br>' +
		'<form class="language-selector" action="/" method="GET">' +
		'<select class="language-selector-locale" id="locale-select" name="locale" aria-label="選擇網站語言">' +
		'<option value="" disabled selected>選擇語言</option>' +
		'<option data-language-url="/zh-hans" value="zh-CN">简体字</option>' +
		'<option data-language-url="/zh-hant" value="zh-TW">正體字</option>' +
		'<option data-language-url="/ja" value="ja">日本語</option>' +
		'<option data-language-url="/en" value="en">ＥＮＧ</option>' +
		'</select></form>' +
		`<p><a href="https://github.com/greasyfork-proxy/GreasyFork-Mirror/issues">在 GitHub 上与我們反饋問題</a> · <a href="${home}/zh-hans">GFork 首頁</a> · <a href="https://greasyfork.org.cn">永久地址</a></p>` +
		`<img src="${config.compatSkinBase}/img/15p.svg" alt="分級" loading="lazy" style="width:65px;height:65px;user-select:none;pointer-events:none">` +
		'<p>© 2020-2026 GFork.</p></section></footer>'
	);
}

function buildReplacements(pathname) {
	const home = config.compatHome;
	const originPath = pathname.replace(/^\/[^/]+/, '') || '/';
	const adFluid = adSlot(
		config.adsense.slots.fluid,
		'data-ad-format="fluid"',
		'display:block',
		'margin:12px 0'
	).replace('data-ad-format="fluid"', `data-ad-format="fluid" data-ad-layout-key="${config.adsense.fluidLayoutKey}"`);
	const adFooter = adSlot(
		config.adsense.slots.auto,
		'data-ad-format="auto" data-full-width-responsive="true"',
		'display:block',
		'margin:12px 0'
	);
	const adAutorelaxed = adSlot(
		config.adsense.slots.autorelaxed,
		'data-ad-format="autorelaxed"',
		'display:block',
		'margin:12px 0'
	);
	const adVertical = adSlot(
		config.adsense.slots.sidebar,
		'',
		'display:inline-block;width:190px;height:570px',
		'text-align:center'
	);

	return [
		{ pattern: /greasyfork\.org\//g, replacement: 'greasyfork.org.cn/' },
		{
			pattern: /<a\s+[^>]*href="\/zh-hans\/users\/sign_up"[^>]*>[\s\S]*?<\/a>/gi,
			replacement:
				'<p>為保護隱私和維持初始內容過濾，此處的 Greasy Fork 帳戶登入功能僅在部分頁面有效（使用者頁面、反饋點評頁面、討論頁面、舉報頁面），其它頁面無登入狀態支援。如需要完整帳戶服務（如註冊），請自行訪問 Greasy Fork 原站。</p>'
		},
		{
			pattern: /<\/head>/i,
			replacement:
				'<meta name="referrer" content="no-referrer">' +
				'<meta name="robots" content="noindex, nofollow, noarchive, nosnippet">' +
				adsenseBootstrap() +
				'</head>'
		},
		{ pattern: /<\/body>/i, replacement: adFooter + footerBlock() + '</body>' },
		{ pattern: /<li\b[^>]*\bclass\s*=\s*["'][^"']*ad-entry[^"']*["'][^>]*>[\s\S]*?<\/li>/gi, replacement: '' },
		{
			pattern: /<a\s+class="install-link"[^>]*href="([^"]+)"[^>]*>/gi,
			replacement: '<details><summary>點此查看下載連結位址</summary><code>$1</code></details><a class="install-link" href="$1" target="_blank">'
		},
		{
			pattern: /<div\s+[^>]*id\s*=\s*["']script-feedback-suggestion["'][^>]*>/gi,
			replacement: '<br><div id="script-feedback-suggestion">'
		},
		{
			pattern: /<li[^>]*data-script-id="[^"]*"[^>]*data-code-url="([^"]+)"[^>]*>([\s\S]*?)<\/dl>/gi,
			replacement: `<li>$2<a href="${home}/l#$1" target="_blank">立即安裝此腳本</a></dl>`
		},
		{
			pattern: /<title>([\s\S]*?)<\/title>/i,
			replacement: '<title>程式頁 | $1 | GFork - 加速訪問與腳本下載</title>'
		},
		{
			pattern: /<meta\s+name="description"\s+value="([^"]*)"\s*\/?>/i,
			replacement: '<meta name="description" content="GFork 專為使用者解決存取慢、腳本下載難的問題(Mirrored) - $1">'
		},
		{
			pattern: /<div\b[^>]*\bid\s*=\s*["'][^"']*site-name-text[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
			replacement: `<div id="site-name-text"><a href="${home}/zh-hans"><h1>GFork</h1></a></div>`
		},
		{
			pattern: /(<section id="script-info">)/i,
			replacement: `<p class="notice">你正在訪問的內容是外部程式的映像位址，僅用於使用者加速訪問，本站無法保證其可靠性。當前的連結位址（單點即可複製）為 <a class="link-copy">https://greasyfork.org.cn${pathname}</a><script>document.querySelector('.link-copy').addEventListener('click',function(){navigator.clipboard.writeText(this.textContent).then(()=>{const o=this.style.color;this.style.color="#090";setTimeout(()=>{this.style.color=o},1e3)})})</script>，源站連結 <a href="https://greasyfork.org${originPath}">點此以跳轉</a>。</p>` +
				adFluid +
				'$1'
		},
		{
			pattern: /<body>/i,
			replacement: `<body><noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${config.adsense.gtmId}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`
		},
		{ pattern: /<a\s+class="script-link"\s+href="([^"]*)">/gi, replacement: '<a class="script-link" href="$1" target="_blank">' },
		{
			pattern: /<span\s+class="sign-in-link">\s*<a\s+rel="nofollow"\s+href="[^"]*">/gi,
			replacement: '<span class="sign-in-link"><a rel="nofollow" href="/zh-hans/users/sign_in?return_to=/zh-hans/users/edit" target="_blank">'
		},
		{ pattern: /<relative-time[^>]*>([\s\S]*?)<\/relative-time>/gi, replacement: '$1' },
		{
			pattern: /(<div id="additional-info"[\s\S]*?<\/section>)(\s*<\/div>)/i,
			replacement: '$1' + adAutorelaxed + '$2'
		},
		{
			pattern: /(<div id="script-language-filter"[\s\S]*?<\/div>\s*<\/div>\s*\n\s*)(<\/div>)/i,
			replacement: '$1' + adVertical + '$2'
		}
	];
}

function modifyResponseBody(content, pathname, keepCookies) {
	let out = content;

	if (!keepCookies) {
		out = out
			.replace(/<meta[^>]*name="csrf-param"[^>]*>/gi, '')
			.replace(/<meta[^>]*name="csrf-token"[^>]*>/gi, '');
	}

	out = removeUnwantedElements(out);
	out = replaceWords(out, compatWords);

	for (const { pattern, replacement } of buildReplacements(pathname)) {
		try {
			out = out.replace(pattern, replacement);
		} catch (e) {
			log.debug('compat: replacement failed', { error: e?.message });
		}
	}
	return out;
}

// ─── 入口 ────────────────────────────────────────────────────────────────

export async function handleCompat(req, res, url) {
	const acceptLanguage = String(req.headers['accept-language'] || '').toLowerCase();

	if (config.compatRequireChinese && !acceptLanguage.includes('zh')) {
		res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
		res.end('OK');
		return;
	}

	const pathname = url.pathname === '/' ? '/en' : url.pathname;
	const mappedPath = pathname.replace(/^\/zh-hans/, '/zh-CN').replace(/^\/zh-hant/, '/zh-TW');
	const keep = shouldKeepCookies(mappedPath);
	const follow = shouldFollow(mappedPath, req.method);

	const body =
		req.method === 'GET' || req.method === 'HEAD' ? undefined : await readRequestBody(req);

	// 多源顺序回退 + 健康冷却：镜像源站挂掉时自动切官方站，不再每次白等超时
	const targets = config.compatUpstreams.map((host) => `https://${host}${mappedPath}${url.search}`);
	let response = null;
	let lastError = null;
	try {
		response = await fetchWithFallback(
			targets,
			{ method: req.method, headers: buildUpstreamHeaders(req, { keep }), body },
			{ follow, timeoutMs: config.upstreamTimeoutMs, rewrite: true }
		);
	} catch (e) {
		lastError = e;
		log.warn('compat: all upstreams failed', { path: mappedPath, error: e?.message });
	}

	if (!response) {
		res.writeHead(502, {
			'content-type': 'text/plain; charset=utf-8',
			'access-control-allow-origin': '*',
			'cache-control': 'no-store'
		});
		res.end(`Gateway error: ${lastError?.message || 'all upstreams failed'}`);
		return;
	}

	// 3xx：把 Location 改写掉，别把用户送回官方站
	if (REDIRECT_STATUS.has(response.status)) {
		const location = processRedirectLocation(response.headers.get('location'));
		if (location) {
			const headers = {};
			for (const [key, value] of response.headers) headers[key.toLowerCase()] = value;
			headers['location'] = location;
			headers['access-control-allow-origin'] = '*';
			res.writeHead(response.status, headers);
			res.end();
			return;
		}
	}

	if (response.status === 404) {
		res.writeHead(404, {
			'content-type': 'text/plain; charset=utf-8',
			'access-control-allow-origin': '*'
		});
		res.end('Not Found');
		return;
	}

	const contentType = response.headers.get('content-type') || '';

	// 非 HTML：流式直出（css / js / png / user.js 下载）
	if (!contentType.includes('text/html')) {
		const headers = {};
		for (const [key, value] of response.headers) {
			const lower = key.toLowerCase();
			if (lower === 'content-encoding' || lower === 'content-length') continue;
			headers[lower] = value;
		}
		headers['access-control-allow-origin'] = '*';
		res.writeHead(response.status, headers);
		if (!response.body || req.method === 'HEAD') {
			res.end();
			return;
		}
		Readable.fromWeb(response.body).pipe(res);
		return;
	}

	const html = await response.text();
	if (!html || html.trim().length === 0) {
		res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
		res.end('Empty response from origin');
		return;
	}

	const modified = modifyResponseBody(html, mappedPath, keep);

	const headers = {};
	for (const [key, value] of response.headers) {
		const lower = key.toLowerCase();
		if (HEADERS_TO_STRIP.includes(lower)) continue;
		headers[lower] = value;
	}
	headers['content-type'] = 'text/html; charset=utf-8';
	headers['access-control-allow-origin'] = '*';

	if (keep) {
		headers['cache-control'] = 'max-age=0, private, must-revalidate';
	} else {
		delete headers['set-cookie'];
		headers['cache-control'] = `public, max-age=${config.ttl.compat}, stale-while-revalidate=86400`;
	}

	res.writeHead(response.status, headers);
	res.end(modified);
}

/** 表单请求体：原样转发（compat 只处理 urlencoded / 小表单） */
async function readRequestBody(req) {
	const limit = 256 * 1024;
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > limit) break;
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}
