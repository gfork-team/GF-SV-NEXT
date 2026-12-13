/**
 * 进程内 LRU + TTL 缓存。
 *
 * 只存 `Buffer`（HTML / JSON 文本都先转成 Buffer），按字节计费：
 * R5C 是 4G 内存的软路由，缓存必须可预测，宁可少存。
 *
 * 同一 key 的并发请求只打一次上游（single-flight）——这是「负载最小」的关键：
 * 100 个用户同时搜 `GitHub` 只会有一个上游请求。
 */

import { config } from './config.js';

export class LruCache {
	constructor({ maxBytes, maxItems }) {
		this.maxBytes = maxBytes;
		this.maxItems = maxItems;
		this.map = new Map();
		this.bytes = 0;
		this.hits = 0;
		this.misses = 0;
	}

	get(key) {
		const item = this.map.get(key);
		if (!item) {
			this.misses++;
			return null;
		}
		if (item.expires <= Date.now()) {
			this.#drop(key, item);
			this.misses++;
			return null;
		}
		// 命中后移到队尾：Map 的插入顺序就是 LRU 顺序
		this.map.delete(key);
		this.map.set(key, item);
		this.hits++;
		return item;
	}

	set(key, body, ttlSec, meta) {
		if (ttlSec <= 0 || body.length > this.maxBytes) return;
		const old = this.map.get(key);
		if (old) this.#drop(key, old);

		this.map.set(key, {
			body,
			meta: meta ?? {},
			expires: Date.now() + ttlSec * 1000,
			size: body.length
		});
		this.bytes += body.length;

		while (
			(this.bytes > this.maxBytes || this.map.size > this.maxItems) &&
			this.map.size > 0
		) {
			const oldest = this.map.keys().next();
			if (oldest.done) break;
			this.#drop(oldest.value, this.map.get(oldest.value));
		}
	}

	#drop(key, item) {
		if (!item) return;
		this.map.delete(key);
		this.bytes -= item.size || 0;
	}

	stats() {
		const total = this.hits + this.misses;
		return {
			items: this.map.size,
			bytes: this.bytes,
			maxBytes: this.maxBytes,
			hits: this.hits,
			misses: this.misses,
			hitRate: total === 0 ? 0 : Math.round((this.hits / total) * 1000) / 1000
		};
	}
}

export const cache = new LruCache({
	maxBytes: config.cacheMaxBytes,
	maxItems: config.cacheMaxItems
});

/** 同 key 并发去重 */
const inflight = new Map();

/**
 * 取缓存；未命中就执行 `load()` 并写回。
 * `load()` 返回 `{ body, ttlSec, meta }` 或 `null`（null = 不缓存）。
 */
export async function cached(key, load) {
	const hit = cache.get(key);
	if (hit) return { ...hit, fromCache: true };

	const running = inflight.get(key);
	if (running) return running;

	const task = (async () => {
		try {
			const fresh = await load();
			if (!fresh) return null;
			cache.set(key, fresh.body, fresh.ttlSec, fresh.meta);
			return { body: fresh.body, meta: fresh.meta ?? {}, expires: 0, fromCache: false };
		} finally {
			inflight.delete(key);
		}
	})();

	inflight.set(key, task);
	return task;
}
