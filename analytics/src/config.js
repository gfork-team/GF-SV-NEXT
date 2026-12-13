/**
 * 运行配置：全部来自环境变量，容器里不用改代码。
 * 不读取任何密钥文件；ADMIN_TOKEN / SESSION_SECRET 必须由部署方注入。
 */

import path from 'node:path';

function intEnv(name, fallback, min, max) {
	const raw = process.env[name];
	if (raw === undefined || raw === '') return fallback;
	const value = Number.parseInt(raw, 10);
	if (!Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}

function listEnv(name, fallback) {
	const raw = process.env[name];
	if (raw === undefined || raw === '') return fallback;
	return raw
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean);
}

const allowedOrigins = listEnv('ALLOWED_ORIGINS', [
	'https://home.greasyfork.org.cn',
	'https://greasyfork.org.cn',
	'http://localhost:4173',
	'http://localhost:5173'
]);

export const config = {
	/** 监听端口 */
	port: intEnv('PORT', 8787, 1, 65535),
	/** SQLite 文件；父目录不存在会自动创建 */
	dbPath: process.env.DB_PATH || path.resolve('data/stats.db'),

	/** 后台登录口令；为空则后台整体关闭（返回 503），避免误部署裸奔 */
	adminToken: process.env.ADMIN_TOKEN || '',
	/** 会话签名密钥；未单独设置时复用 ADMIN_TOKEN（改了口令会话立即失效） */
	sessionSecret: process.env.SESSION_SECRET || process.env.ADMIN_TOKEN || '',

	/** 边缘函数 / 可信网关的共享密钥；设置后采集接口要求 x-gf-token */
	ingestToken: process.env.INGEST_TOKEN || '',

	/** 采集接口允许的 Origin（同源部署可留默认） */
	allowedOrigins,
	/** 只保留最近 N 天；每次启动与每日定时清理 */
	retentionDays: intEnv('RETENTION_DAYS', 400, 7, 3650),

	/** 请求体上限（压缩后字节数），超出直接 413 */
	maxBodyBytes: intEnv('MAX_BODY_BYTES', 16384, 1024, 262144),
	/** 单批最大事件数 */
	maxEvents: intEnv('MAX_EVENTS', 40, 1, 200),

	/** 服务端二次采样（0–1）；边缘层已采样时保持 1 */
	sampleRate: Math.min(1, Math.max(0, Number(process.env.SAMPLE_RATE || '1') || 0)),

	/** 是否信任 x-forwarded-for（容器前面有网关时开启） */
	trustProxy: process.env.TRUST_PROXY === '1',

	/** 「一天」的切分时区偏移（分钟，默认 +480 = UTC+8） */
	timezoneOffsetMinutes: intEnv('TZ_OFFSET_MINUTES', 480, -840, 840),

	/** 采集接口每 IP 每分钟请求上限（内存令牌桶，重启清零） */
	rateLimitPerMinute: intEnv('RATE_LIMIT_PER_MINUTE', 120, 10, 10000),

	/**
	 * 后台单独站点：
	 * - `ADMIN_PORT` > 0 时额外监听一个端口，**只**提供后台（HTML/CSS/JS + 登录 + 概览），
	 *   采集接口不在这条监听上开放。R5C 上就是这么用的：8787 采集、8789 后台。
	 * - `ADMIN_HOSTS` 非空时，主端口只在这些 Host 名下响应后台路径，
	 *   避免从站点域名直接摸到登录页（多域名前置代理时用）。
	 */
	adminPort: intEnv('ADMIN_PORT', 0, 0, 65535),
	adminHosts: listEnv('ADMIN_HOSTS', []),

	/** 后台会话有效期（小时） */
	sessionHours: intEnv('SESSION_HOURS', 12, 1, 168)
};
