import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { cdnEnabled, cdnStatic, buildBasePath } from './src/lib/cdn-toggle.ts';

const allLangs = ['zh-hans', 'zh-hant', 'en', 'ja'];
const pages = [
	'',
	'/download',
	'/lookup',
	'/search',
	'/help',
	'/about',
	'/tos',
	'/feedback',
	'/applist',
	'/mirrors',
	'/installing',
	'/info'
];

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({
			pages: 'build',
			assets: 'build',
			/*
			 * 用 200.html 作 SPA fallback，避免覆盖我们自己的 static/404.html。
			 * 404.html 现在是手写的繁体中文页面：静态托管直接吐它，
			 * 不依赖 JS，也不依赖 SvelteKit 的客户端挂载。
			 */
			fallback: '200.html',
			precompress: false,
			strict: false
		}),
		prerender: {
			entries: [
				'/',
				...allLangs.flatMap((l) => pages.map((p) => `/${l}${p}`)),
				'/s',
				'/l',
				'/sitemap.xml',
				'/robots.txt'
			],
			crawl: true,
			handleHttpError: ({ path, message }) => {
				console.warn(`Prerender warning for ${path}: ${message}`);
				return;
			},
			// 有「声明可预渲染但没被渲染」的路由时直接在构建日志里报错，避免再次静默丢页
			handleUnseenRoutes: 'warn',
			// 站内大量 `/#?q=...` 形式的 hash 查询链接（搜索框 / 热门词）不是锚点，
			// 爬虫会误当成缺失的 id，这里显式忽略
			handleMissingId: 'ignore'
		},
		paths: {
			base: process.env.VITE_BUILD_BASE_PATH || '',
			assets: cdnEnabled ? `${cdnStatic}${buildBasePath}` : process.env.VITE_BUILD_BASE_PATH || ''
		},
		alias: {
			$components: 'src/lib/components',
			$utils: 'src/lib/utils',
			$i18n: 'src/lib/i18n',
			$config: 'src/lib/config'
		}
	}
};

export default config;
