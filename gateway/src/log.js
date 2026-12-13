/**
 * 极简日志：JSON 行，方便 `docker logs` 直接丢给采集。
 * 级别：debug < info < warn < error < silent
 */

import { config } from './config.js';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const threshold = LEVELS[config.logLevel] ?? LEVELS.info;

function emit(level, message, extra) {
	if ((LEVELS[level] ?? 0) < threshold) return;
	const line = { t: new Date().toISOString(), level, msg: message, ...extra };
	const text = JSON.stringify(line);
	if (level === 'error' || level === 'warn') console.error(text);
	else console.log(text);
}

export const log = {
	debug: (msg, extra) => emit('debug', msg, extra),
	info: (msg, extra) => emit('info', msg, extra),
	warn: (msg, extra) => emit('warn', msg, extra),
	error: (msg, extra) => emit('error', msg, extra)
};
