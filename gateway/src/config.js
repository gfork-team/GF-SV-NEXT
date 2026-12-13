/**
 * 网关配置：全部来自环境变量，容器里不改代码。
 *
 * 一份镜像三种用法（`MODE`）：
 *   api    只提供 /gftls /gfinfo /gfapi /gfdown（前端智能路由的目标）
 *   compat 只做站点镜像（GFork TW / 兼容页，挂在根路径）
 *   all    两者都开：命中 API 前缀走 API，其余走站点镜像
 */

import { readFileSync } from 'node:fs';

function strEnv(name, fallback) {
	const raw = process.env[name];
	return raw === undefined || raw === '' ? fallback : String(raw).trim();
}

function intEnv(name, fallback, min, max) {
	const raw = process.env[name];
	if (raw === undefined || raw === '') return fallback;
	const value = Number.parseInt(raw, 10);
	if (!Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}

function boolEnv(name, fallback) {
	const raw = process.env[name];
	if (raw === undefined || raw === '') return fallback;
	return /^(1|true|yes|on)$/i.test(raw.trim());
}

function listEnv(name, fallback) {
	const raw = process.env[name];
	if (raw === undefined || raw === '') return fallback;
	return raw
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean);
}

/**
 * `host/path,host2/path2` → [{ host, path }]
 * `fallback` 本身就是同一格式的字符串数组（不要再套对象）。
 */
function upstreamEnv(name, fallback) {
	return listEnv(name, fallback).map((item) => {
		const slash = item.indexOf('/');
		if (slash < 0) return { host: item, path: '/' };
		return { host: item.slice(0, slash), path: item.slice(slash) };
	});
}

export const config = {
	/** api | compat | all */
	mode: strEnv('MODE', 'all').toLowerCase(),

	port: intEnv('PORT', 8890, 1, 65535),
	host: strEnv('HOST', '0.0.0.0'),

	/** 站点 / 搜索 / 详情 共用的上游源站（镜像站主入口） */
	siteHost: strEnv('SITE_HOST', 'greasyfork.org'),

	/**
	 * /gfinfo 的上游（按顺序回退）。
	 * 第一个是自建镜像源站（快，但会整站挂）；第二个是官方站（慢/可能被墙，但活着）。
	 * 源站健康状态由 upstream.js 的冷却表维护，挂掉的那个会被自动跳过。
	 */
	infoHosts: listEnv('INFO_HOSTS', [
		'sgejd-hdbidb-datanodeserver.dahi.edu.eu.org',
		'greasyfork.org'
	]),

	/** /gftls 的上游（按顺序回退；403/429 立即切下一个） */
	searchUpstreams: upstreamEnv('SEARCH_UPSTREAMS', [
		'api.greasyfork.org/zh-CN/scripts.json',
		'gf-api-rawww.dahi.edu.eu.org/zh-CN/scripts.json'
	]),

	/** 作者维度的 users.json 只有一个来源（官方 API） */
	usersApiHost: strEnv('USERS_API_HOST', 'api.greasyfork.org'),

	/** 缓存秒数 */
	ttl: {
		search: intEnv('TTL_SEARCH', 600, 0, 86400),
		info: intEnv('TTL_INFO', 3600, 0, 86400 * 7),
		/** /gfapi：原 gfapi.js 的 36000s */
		api: intEnv('TTL_API', 36000, 0, 86400 * 7),
		/** /gfdown：原 gfdown.js 的 360000s（10 万秒，脚本本体几乎不变） */
		down: intEnv('TTL_DOWN', 360000, 0, 86400 * 30),
		compat: intEnv('TTL_COMPAT', 3600, 0, 86400 * 7)
	},

	/** 内存缓存上限：字节 + 条数（R5C 只有 4G 内存，宁小勿大） */
	cacheMaxBytes: intEnv('CACHE_MAX_BYTES', 32 * 1024 * 1024, 1024 * 1024, 512 * 1024 * 1024),
	cacheMaxItems: intEnv('CACHE_MAX_ITEMS', 1500, 10, 100000),

	/** 请求体上限（/gftls 的 POST 表单） */
	maxBodyBytes: intEnv('MAX_BODY_BYTES', 64 * 1024, 1024, 1024 * 1024),

	upstreamTimeoutMs: intEnv('UPSTREAM_TIMEOUT_MS', 12000, 1000, 60000),
	maxRetries: intEnv('MAX_RETRIES', 6, 0, 20),
	/** 某源站失败后冷却多久不再尝试（毫秒） */
	hostCooldownMs: intEnv('HOST_COOLDOWN_MS', 60000, 5000, 1800000),

	/** CORS：`*` 或逗号分隔的白名单 */
	allowOrigins: listEnv('ALLOW_ORIGINS', ['*']),

	/** SS 签名校验（前端用 sha256(秒级时间戳前 8 位) 取前 9 位） */
	ssCheck: boolEnv('ENABLE_SS_CHECK', true),
	ssLength: intEnv('SS_LENGTH', 9, 4, 32),

	/** 阿里云内容安全检测（默认关：多一次外网请求，还依赖第三方站点） */
	aliyunCheck: boolEnv('ENABLE_ALIYUN_CHECK', false),
	aliyunEndpoint: strEnv(
		'ALIYUN_ENDPOINT',
		'https://thriving-travesseiro-670a58.netlify.app/api/ali-search'
	),

	/** 非中文地区访客：搜索接口回 JSON，让前端跳官方站 */
	blockNonChinese: boolEnv('BLOCK_NON_CHINESE', true),
	chineseRegions: listEnv('CHINESE_REGIONS', ['CN', 'HK', 'MO', 'TW', 'JP', 'KR', 'MM']),

	/** 站点镜像：是否对非中文 UA 直接回 OK（原 worker 的行为） */
	compatRequireChinese: boolEnv('COMPAT_REQUIRE_CHINESE', true),
	/** 站点镜像：需要保留 Cookie / CSRF 的路径片段 */
	compatKeepPaths: listEnv('COMPAT_KEEP_PATHS', [
		'/users',
		'/import',
		'/new',
		'/feedback',
		'/discussions',
		'/reports',
		'/admin',
		'/derivatives',
		'/delete',
		'/script_versions',
		'/update',
		'/versions'
	]),
	/** 站点镜像：上游 Host（可多源竞速，第一个是主源） */
	compatUpstreams: listEnv('COMPAT_UPSTREAMS', [
		'sgejd-hdbidb-datanodeserver.dahi.edu.eu.org',
		'greasyfork.org'
	]),
	/** 站点镜像：注入的静态资源前缀（Re-GFork-Web 前端皮肤） */
	compatSkinBase: strEnv(
		'COMPAT_SKIN_BASE',
		'https://cdn.jsdmirror.com/gh/greasyfork-proxy/Re-GFork-Web@main'
	),
	/** 站点镜像：回站首页（注入的「立即安装 / 站名」链接） */
	compatHome: strEnv('COMPAT_HOME', 'https://home.greasyfork.org.cn'),

	/** AdSense（站点镜像注入的广告位，与原站同一套账号） */
	adsense: {
		client: strEnv('ADSENSE_CLIENT', 'ca-pub-3758644447684310'),
		slots: {
			fluid: strEnv('ADSENSE_SLOT_FLUID', '1394739154'),
			auto: strEnv('ADSENSE_SLOT_AUTO', '4095096984'),
			sidebar: strEnv('ADSENSE_SLOT_SIDEBAR', '4497590737'),
			autorelaxed: strEnv('ADSENSE_SLOT_AUTORELAXED', '3934604756')
		},
		fluidLayoutKey: strEnv('ADSENSE_FLUID_LAYOUT_KEY', '-gy+2i+5x-ek+82'),
		gtmId: strEnv('GTM_ID', 'GTM-KZFGTVN7')
	},

	/** 日志：debug | info | warn | error | silent */
	logLevel: strEnv('LOG_LEVEL', 'info').toLowerCase(),
	/** 访问日志采样（1 = 全记） */
	logSample: Math.min(1, Math.max(0, Number(strEnv('LOG_SAMPLE', '0.2')) || 0)),

	/** 只有这些 Host 才做站点镜像（留空 = 都做） */
	compatHosts: listEnv('COMPAT_HOSTS', [])
};

export const words = JSON.parse(readFileSync(new URL('./words.json', import.meta.url), 'utf8'));

/** 原 worker 里两份词表不一致的地方：站点镜像用自己的那份 */
export const compatWords = words.siteOverride ?? words.content;
