/**
 * 后台鉴权：单个口令 + HMAC 签名的会话 Cookie。
 *
 * 不引入 JWT 依赖：payload 就是 `{ exp }`，base64url 后拼接 HMAC-SHA256。
 * 口令比较用「先哈希再定长比较」，避免长度差异泄漏。
 */

import crypto from 'node:crypto';
import { config } from './config.js';

export const SESSION_COOKIE = 'gf_admin';

export function adminEnabled() {
	return Boolean(config.adminToken && config.sessionSecret);
}

function safeEqual(a, b) {
	const left = crypto.createHash('sha256').update(String(a)).digest();
	const right = crypto.createHash('sha256').update(String(b)).digest();
	return crypto.timingSafeEqual(left, right);
}

export function checkToken(input) {
	if (!adminEnabled()) return false;
	return safeEqual(input, config.adminToken);
}

function hmac(data) {
	return crypto.createHmac('sha256', config.sessionSecret).update(data).digest('base64url');
}

export function createSession() {
	const payload = Buffer.from(
		JSON.stringify({ exp: Date.now() + config.sessionHours * 3_600_000 })
	).toString('base64url');
	return `${payload}.${hmac(payload)}`;
}

export function verifySession(value) {
	if (!value || !adminEnabled()) return false;
	const dot = value.lastIndexOf('.');
	if (dot <= 0) return false;
	const payload = value.slice(0, dot);
	const signature = value.slice(dot + 1);
	if (!safeEqual(signature, hmac(payload))) return false;
	try {
		const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
		return typeof data.exp === 'number' && data.exp > Date.now();
	} catch {
		return false;
	}
}

export function parseCookies(header) {
	const out = {};
	if (!header) return out;
	for (const part of header.split(';')) {
		const index = part.indexOf('=');
		if (index < 0) continue;
		const key = part.slice(0, index).trim();
		if (!key) continue;
		out[key] = decodeURIComponent(part.slice(index + 1).trim());
	}
	return out;
}

export function sessionCookie(value) {
	const base = `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${
		config.sessionHours * 3600
	}`;
	// 生产走 HTTPS；本地 http 调试不能带 Secure，否则浏览器不保存
	return process.env.COOKIE_SECURE === '0' ? base : `${base}; Secure`;
}

export function clearSessionCookie() {
	return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
