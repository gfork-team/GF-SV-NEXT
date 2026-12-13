/**
 * 用真实抓包验证 `/gftls` 的信封形状（fixtures/gftls-envelope.json）。
 *
 * 这份 fixture 来自旧 `gforkapi/scripts.json`：一条 `term="*"` 的 100 条搜索结果，
 * 是**新版信封**（`{model, term, options, query, execute}`）的真实样本。
 *
 * 为什么要留它：
 * - 前端 `readScriptList()` 要同时认「裸数组」和「信封」两种形状，
 *   没有真实抓包就只能靠手写假数据，改坏了也发现不了；
 * - 网关的敏感词过滤要按 `query[]` 逐条剔行，字段名变了会静默失效。
 *
 *   node test/envelope.mjs
 */

import { readFileSync } from 'node:fs';

const FIXTURE = new URL('./fixtures/gftls-envelope.json', import.meta.url);
const raw = JSON.parse(readFileSync(FIXTURE, 'utf8'));

const checks = [];
function check(name, ok, extra = '') {
	checks.push({ name, ok });
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
}

check('顶层是对象（信封）', raw && typeof raw === 'object' && !Array.isArray(raw));
check('model 是 Script', raw.model === 'Script', `model=${raw.model}`);
check('term 存在', typeof raw.term === 'string', `term=${JSON.stringify(raw.term)}`);
check('query 是数组', Array.isArray(raw.query), `len=${raw.query?.length}`);
check('query 有 100 条', raw.query?.length === 100);
check('execute 与 query 同步', Array.isArray(raw.execute) && raw.execute.length === raw.query.length);

const first = raw.query?.[0] ?? {};
const requiredKeys = ['id', 'name', 'code_url', 'total_installs', 'fan_score'];
check(
	'首行含前端必需字段',
	requiredKeys.every((k) => k in first),
	`missing=${requiredKeys.filter((k) => !(k in first)).join(',') || 'none'}`
);
check('id 是正整数', Number.isInteger(first.id) && first.id > 0, `id=${first.id}`);
check('fan_score 是字符串（前端会 Number()）', typeof first.fan_score === 'string');
check('users[] 里带作者名', Array.isArray(first.users) && typeof first.users?.[0]?.name === 'string');

const options = raw.options ?? {};
check('options.includes 含 users（作者信息来源）', Array.isArray(options.includes) && options.includes.includes('users'));
check('options.where 有 available_as_js', options.where?.available_as_js === true);

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed === 0 ? 0 : 1);
