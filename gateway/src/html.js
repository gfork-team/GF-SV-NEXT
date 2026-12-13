/**
 * HTML / 文本处理工具：全部从旧的边缘函数 1:1 搬过来，行为保持一致。
 * （info-worker.js 的片段提取 + siteproxy/worker.js 的敏感词替换）
 */

const ESCAPE_RE = /[.*+?^${}()|[\]\\]/g;

/** 敏感词 → 等长的全角「＃」，与原实现一致（长度一样，避免破坏布局/字节数） */
export function replaceWords(content, list) {
	if (!content || !Array.isArray(list) || list.length === 0) return content;
	const escaped = list.filter((w) => w && w.length > 0).map((w) => w.replace(ESCAPE_RE, '\\$&'));
	if (escaped.length === 0) return content;
	const re = new RegExp(`(${escaped.join('|')})`, 'gi');
	return content.replace(re, (match) => '＃'.repeat(match.length));
}

/** 递归替换 JSON 里的字符串（作者页 users.json 走这条） */
export function replaceWordsInObject(obj, list) {
	if (typeof obj === 'string') return replaceWords(obj, list);
	if (Array.isArray(obj)) return obj.map((item) => replaceWordsInObject(item, list));
	if (obj !== null && typeof obj === 'object') {
		const out = {};
		for (const key of Object.keys(obj)) out[key] = replaceWordsInObject(obj[key], list);
		return out;
	}
	return obj;
}

export function base64Encode(str) {
	if (!str) return '';
	return Buffer.from(str, 'utf8').toString('base64');
}

// ─── info 页片段提取 ──────────────────────────────────────────────────────

export function extractTitle(html) {
	const m = html.match(/<title>(.*?)<\/title>/i);
	return m ? m[1].trim() : '';
}

export function extractHeader(html) {
	const m = html.match(/<header>([\s\S]*?)<\/header>/i);
	return m ? m[1].trim() : '';
}

export function extractScriptMeta(html) {
	const m = html.match(/<div class="script-meta-block">([\s\S]*?)<\/div>/i);
	return m ? m[1].trim() : '';
}

export function extractAdditionalInfo(html) {
	const m = html.match(/<div id="additional-info" class="user-content"[^>]*>([\s\S]*?)<\/div>/i);
	return m ? m[1].trim() : '';
}

export function extractInstallLink(html) {
	const m = html.match(/<a class="install-link" data-install-format="js"[^>]*href="([^"]+)"/i);
	return m ? m[1] : '';
}

/** 通用标签配对：支持 div / article / section 等任意标签 */
export function findMatchingTag(html, startPos, tagName) {
	const openRe = new RegExp(`<${tagName}[\\s>]`, 'gi');
	const closeTag = `</${tagName}>`;
	let depth = 1;
	let pos = startPos;

	while (depth > 0 && pos < html.length) {
		openRe.lastIndex = pos;
		const nextOpen = openRe.exec(html);
		const nextOpenIndex = nextOpen ? nextOpen.index : Infinity;
		const nextCloseIndex = html.indexOf(closeTag, pos);
		if (nextCloseIndex === -1) return null;

		if (nextOpenIndex < nextCloseIndex) {
			depth++;
			pos = nextOpenIndex + nextOpen[0].length;
		} else {
			depth--;
			if (depth === 0) return { endIndex: nextCloseIndex + closeTag.length };
			pos = nextCloseIndex + closeTag.length;
		}
	}
	return null;
}

export function extractScriptDiscussionList(html) {
	const start = /<div class="script-discussion-list">/i.exec(html);
	if (!start) return '';
	const contentStart = start.index + start[0].length;
	const result = findMatchingTag(html, contentStart, 'div');
	if (!result) return '';
	return html.substring(contentStart, result.endIndex - '</div>'.length).trim();
}

export function extractComments(html) {
	const comments = [];
	let pos = 0;
	const pattern = /<(article|div)\s+[^>]*class="[^"]*(?:post|comment)[^"]*"[^>]*>/gi;

	while (true) {
		const slice = html.substring(pos);
		pattern.lastIndex = 0;
		const match = pattern.exec(slice);
		if (!match) break;

		const tagName = match[1].toLowerCase();
		const absoluteIndex = pos + match.index;
		const contentStart = absoluteIndex + match[0].length;
		const result = findMatchingTag(html, contentStart, tagName);

		if (result !== null) {
			comments.push(html.substring(absoluteIndex, result.endIndex));
			pos = result.endIndex;
		} else {
			pos = contentStart;
		}
	}
	return comments;
}

export function extractPagination(html) {
	const result = { currentPage: 1, totalPages: 1 };
	const m = html.match(/<div class="pagination"[^>]*>([\s\S]*?)<\/div>/i);
	if (!m) return result;

	const block = m[1];
	const current = block.match(/<em class="current">(\d+)<\/em>/i);
	if (current) result.currentPage = parseInt(current[1], 10);

	const pageNumbers = [];
	const pageRe = /<a[^>]*>(\d+)<\/a>/gi;
	let hit;
	while ((hit = pageRe.exec(block)) !== null) pageNumbers.push(parseInt(hit[1], 10));
	if (pageNumbers.length > 0) result.totalPages = Math.max(...pageNumbers, result.currentPage);

	return result;
}

// ─── Location 改写 ────────────────────────────────────────────────────────

const GF_ORIGIN_RE = /^https?:\/\/greasyfork\.org(?=\/|#|\?|$)/i;

/**
 * 把上游的 Location 改写成「留在本站」的形式。
 * - `https://greasyfork.org/...` → `/...`（保持同主机）；
 * - 其它域名按「首个命中即止」的映射表换掉（与原 worker 行为一致）：
 *   update.greasyfork.org → update.greasyfork.org.cn 等。
 */
const DOMAIN_MAPPINGS = [
	['update.greasyfork.org', 'update.greasyfork.org.cn'],
	['api.greasyfork.org', 'api.greasyfork.org.cn'],
	['greasyfork.org', 'greasyfork.org.cn']
];

export function processRedirectLocation(location, { mapDomains = true } = {}) {
	if (!location || location.trim() === '') return null;
	const trimmed = location.trim();
	if (GF_ORIGIN_RE.test(trimmed)) return trimmed.replace(GF_ORIGIN_RE, '') || '/';
	if (!mapDomains) return trimmed;

	let next = trimmed;
	for (const [from, to] of DOMAIN_MAPPINGS) {
		if (next.includes(from)) {
			next = next.replace(from, to);
			break;
		}
	}
	return next;
}
