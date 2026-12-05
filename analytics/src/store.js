/**
 * 存储层：SQLite（Node 内置 node:sqlite，无第三方依赖）。
 *
 * 设计取向是「写入最少、体积最小」：
 * - 只存聚合值（按天 + 维度），不存原始事件流；每天每维度的行数是有限的。
 * - PV 走 `INSERT ... ON CONFLICT DO UPDATE SET n = n + excluded.n`，
 *   一批事件一个事务，几十条事件只碰几次磁盘。
 * - UV 用 `(day, vid_hash)` 主键 + INSERT OR IGNORE，只存 cookie 的哈希，不存原值。
 * - 机器人事件不进 UV，避免把爬虫算成「真人」。
 *
 * 所有查询都按 `day >= ?` 走主键前缀，SQLite 不需要额外索引。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

const SCHEMA_VERSION = '1';

/** 事件类型 → 存储表名；客户端只发单字母 code */
export const EVENT_TYPES = new Set(['p', 's', 'e']);

let db = null;

/** 按配置时区切分「天」，返回 YYYY-MM-DD */
export function dayOf(ts = Date.now()) {
	const shifted = ts + config.timezoneOffsetMinutes * 60_000;
	return new Date(shifted).toISOString().slice(0, 10);
}

/** 某天往前 n 天（含当天）的起始日期 */
export function daysAgo(days) {
	return dayOf(Date.now() - (days - 1) * 86_400_000);
}

export function vidHash(vid) {
	return crypto.createHash('sha256').update(String(vid)).digest('hex').slice(0, 16);
}

function ensureDir(file) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
}

export function open() {
	if (db) return db;
	ensureDir(config.dbPath);
	db = new DatabaseSync(config.dbPath);
	// WAL + NORMAL：断电最多丢最后一批，换来的是写入不 fsync 每个事务
	db.exec('PRAGMA journal_mode = WAL');
	db.exec('PRAGMA synchronous = NORMAL');
	db.exec('PRAGMA busy_timeout = 3000');
	db.exec('PRAGMA temp_store = MEMORY');
	db.exec(`
		CREATE TABLE IF NOT EXISTS meta (
			k TEXT PRIMARY KEY,
			v TEXT NOT NULL
		) WITHOUT ROWID;

		CREATE TABLE IF NOT EXISTS pv (
			day     TEXT NOT NULL,
			path    TEXT NOT NULL,
			lang    TEXT NOT NULL,
			ref     TEXT NOT NULL,
			country TEXT NOT NULL,
			device  TEXT NOT NULL,
			n       INTEGER NOT NULL,
			PRIMARY KEY (day, path, lang, ref, country, device)
		) WITHOUT ROWID;

		CREATE TABLE IF NOT EXISTS uv (
			day TEXT NOT NULL,
			vid TEXT NOT NULL,
			PRIMARY KEY (day, vid)
		) WITHOUT ROWID;

		CREATE TABLE IF NOT EXISTS ev (
			day  TEXT NOT NULL,
			type TEXT NOT NULL,
			name TEXT NOT NULL,
			n    INTEGER NOT NULL,
			PRIMARY KEY (day, type, name)
		) WITHOUT ROWID;
	`);
	db.prepare('INSERT INTO meta(k, v) VALUES(?, ?) ON CONFLICT(k) DO NOTHING').run(
		'schema',
		SCHEMA_VERSION
	);
	return db;
}

export function close() {
	if (!db) return;
	db.close();
	db = null;
}

/**
 * 一批事件写库。
 * events: [{ type, path?, lang?, ref?, term?, message? }]
 * ctx: { country, device, vid }
 */
export function ingest(events, ctx) {
	if (!db || events.length === 0) return 0;
	const day = dayOf();
	const pvStmt = db.prepare(
		`INSERT INTO pv(day, path, lang, ref, country, device, n) VALUES(?, ?, ?, ?, ?, ?, 1)
		 ON CONFLICT(day, path, lang, ref, country, device) DO UPDATE SET n = n + 1`
	);
	const uvStmt = db.prepare('INSERT OR IGNORE INTO uv(day, vid) VALUES(?, ?)');
	const evStmt = db.prepare(
		`INSERT INTO ev(day, type, name, n) VALUES(?, ?, ?, 1)
		 ON CONFLICT(day, type, name) DO UPDATE SET n = n + 1`
	);

	let written = 0;
	db.exec('BEGIN IMMEDIATE');
	try {
		for (const event of events) {
			if (event.type === 'p') {
				pvStmt.run(
					day,
					event.path || '/',
					event.lang || '-',
					event.ref || '-',
					ctx.country || '-',
					ctx.device || '-'
				);
				if (ctx.device !== 'b' && ctx.vid) uvStmt.run(day, vidHash(ctx.vid));
				written++;
			} else if (event.type === 's' || event.type === 'e') {
				evStmt.run(day, event.type, event.term || event.message || '-');
				written++;
			}
		}
		db.exec('COMMIT');
	} catch (error) {
		db.exec('ROLLBACK');
		throw error;
	}
	return written;
}

function rows(sql, params) {
	return db.prepare(sql).all(...params);
}

function total(sql, params) {
	const row = db.prepare(sql).get(...params);
	return Number(row?.n ?? 0);
}

/** 后台总览：一次查询拼出仪表盘需要的全部数据 */
export function overview(days = 30) {
	if (!db) throw new Error('db not open');
	const span = Math.min(365, Math.max(1, Number(days) || 30));
	const from = daysAgo(span);
	const today = dayOf();

	const pv = total('SELECT COALESCE(SUM(n), 0) AS n FROM pv WHERE day >= ?', [from]);
	const uv = total('SELECT COUNT(DISTINCT vid) AS n FROM uv WHERE day >= ?', [from]);
	const todayPv = total('SELECT COALESCE(SUM(n), 0) AS n FROM pv WHERE day = ?', [today]);
	const todayUv = total('SELECT COUNT(DISTINCT vid) AS n FROM uv WHERE day = ?', [today]);

	const pvSeries = rows(
		'SELECT day, SUM(n) AS n FROM pv WHERE day >= ? GROUP BY day ORDER BY day',
		[from]
	);
	const uvSeries = rows(
		'SELECT day, COUNT(DISTINCT vid) AS n FROM uv WHERE day >= ? GROUP BY day ORDER BY day',
		[from]
	);

	const series = mergeSeries(from, span, pvSeries, uvSeries);

	return {
		span,
		from,
		to: today,
		pv,
		uv,
		todayPv,
		todayUv,
		series,
		pages: rows(
			'SELECT path AS k, SUM(n) AS n FROM pv WHERE day >= ? GROUP BY path ORDER BY n DESC LIMIT 20',
			[from]
		),
		refs: rows(
			'SELECT ref AS k, SUM(n) AS n FROM pv WHERE day >= ? AND ref <> ? GROUP BY ref ORDER BY n DESC LIMIT 15',
			[from, '-']
		),
		countries: rows(
			'SELECT country AS k, SUM(n) AS n FROM pv WHERE day >= ? GROUP BY country ORDER BY n DESC LIMIT 15',
			[from]
		),
		langs: rows(
			'SELECT lang AS k, SUM(n) AS n FROM pv WHERE day >= ? GROUP BY lang ORDER BY n DESC LIMIT 10',
			[from]
		),
		devices: rows(
			'SELECT device AS k, SUM(n) AS n FROM pv WHERE day >= ? GROUP BY device ORDER BY n DESC LIMIT 5',
			[from]
		),
		events: rows(
			'SELECT type, name, SUM(n) AS n FROM ev WHERE day >= ? GROUP BY type, name ORDER BY n DESC LIMIT 30',
			[from]
		)
	};
}

/** 补零：让前端折线在空日期上也有点 */
function mergeSeries(from, span, pvSeries, uvSeries) {
	const pvMap = new Map(pvSeries.map((r) => [r.day, Number(r.n)]));
	const uvMap = new Map(uvSeries.map((r) => [r.day, Number(r.n)]));
	const out = [];
	const start = new Date(`${from}T00:00:00Z`).getTime() - config.timezoneOffsetMinutes * 60_000;
	for (let i = 0; i < span; i++) {
		const day = dayOf(start + i * 86_400_000);
		out.push({ day, pv: pvMap.get(day) ?? 0, uv: uvMap.get(day) ?? 0 });
	}
	return out;
}

/** 清理超过保留期的聚合行；启动时与每天各跑一次 */
export function prune() {
	if (!db) return 0;
	const cutoff = daysAgo(config.retentionDays);
	let removed = 0;
	for (const table of ['pv', 'uv', 'ev']) {
		const result = db.prepare(`DELETE FROM ${table} WHERE day < ?`).run(cutoff);
		removed += Number(result.changes ?? 0);
	}
	return removed;
}

export function stats() {
	if (!db) return { open: false };
	const size = fs.existsSync(config.dbPath) ? fs.statSync(config.dbPath).size : 0;
	return { open: true, path: config.dbPath, size };
}
