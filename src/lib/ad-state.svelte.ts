/**
 * 广告运行期协调层：Cookie 同意 + SDK 就绪 + 队列重放。
 *
 * 这一版修的是「push 了但永远不投」的三个真问题（实测复现过）：
 *
 * 1. 旧版 `requestAd()` 第一行就打 `data-gf-requested=1`，之后才判断同意状态。
 *    同意状态在那个瞬间还是 `null`（`initAdState` 与水合顺序、地区判定都有关系），
 *    于是：标记打了、队列没 push、`window.adsbygoogle` 始终 undefined —— 4 个槽
 *    全部 0 高度，收益为 0，控制台连报错都没有。
 *    现在改成显式状态机：`idle → queued → pushed`，只有真的进过队列才记 pushed，
 *    同意状态变化 / SDK 就绪时会**重放**还没 push 的槽。
 *
 * 2. 旧版把「adsbygoogle.js 加载失败」直接判成「用户装了拦截器」，并且不可逆。
 *    实际更常见的是：async 脚本慢、被 CSP 挡一次、网络抖动。
 *    现在 SDK 状态是 `loading → ready | failed`，failed 只影响「是否继续显示空白位」，
 *    并且 SDK 迟到超过 SDK_TIMEOUT 才算真失败；迟到但仍加载成功会照常投放。
 *
 * 3. 旧版同一文档里出现两份 `adsbygoogle.js`（预渲染一份 + svelte:head 又插一份）。
 *    现在 SDK 由本模块**单例注入**，全站只可能有一份；重复调用是幂等的。
 *
 * 另外：`googlefc:true`（非个性化广告通道）也在本模块里 push 一次，
 * 不再依赖 `{@html}` 注入的内联 script —— 那条路在客户端导航时根本不会执行。
 */

const CONSENT_KEY = 'gf-cookie-consent';
/** SDK 迟到多久算失败（之后仍可能 ready，届时会重放队列） */
const SDK_TIMEOUT = 8000;

export type AdType = 'fluid' | 'auto' | 'horizontal' | 'autorelaxed' | 'sidebar';

/** 同意状态：null=未表态（不投放），true=个性化，false=非个性化 */
let consentGranted = $state<boolean | null>(null);
let consentLoaded = $state(false);

/** SDK 状态：'idle' 还没到窗口期，'loading' 已注入，'ready' 可投放，'failed' 判定失败 */
type SdkState = 'idle' | 'loading' | 'ready' | 'failed';
let sdk = $state<SdkState>('idle');
/** 是否检测到拦截器（ready 之后仍拿不到广告才算，由广告位回写） */
let blocked = $state<boolean | null>(null);

/** 已注入 SDK 的标记（模块级，跨 SPA 导航保留） */
let sdkInjected = false;
/** 等待 SDK 就绪的槽位 */
const pendingSlots = new Set<HTMLElement>();
/** 已经 push 过的槽位（幂等键用 WeakSet，元素被销毁后自动回收） */
const pushedSlots = new WeakSet<Element>();

export function getConsentGranted(): boolean | null {
	return consentGranted;
}

export function isAdBlocked(): boolean | null {
	return blocked;
}

export function getSdkState(): SdkState {
	return sdk;
}

function readStoredConsent(): boolean | null {
	try {
		const raw = localStorage.getItem(CONSENT_KEY);
		if (raw === '1') return true;
		if (raw === '0') return false;
	} catch {
		/* 隐私模式下 localStorage 可能抛错，按未表态处理 */
	}
	return null;
}

/**
 * 客户端启动时调用一次。
 * @param consentImplied 该地区是否视同已同意（例如中国大陆，无强制同意要求）
 */
export function initAdState(consentImplied: boolean): void {
	if (typeof window === 'undefined' || consentLoaded) return;
	consentLoaded = true;
	consentGranted = consentImplied ? true : readStoredConsent();
	// 同意状态就绪后，把之前因为「未表态」而挂起的槽位补上
	flushPending();
}

/** CookieConsent 收到用户选择时调用 */
export function setConsent(granted: boolean): void {
	consentGranted = granted;
	try {
		localStorage.setItem(CONSENT_KEY, granted ? '1' : '0');
	} catch {
		/* 写入失败只影响下次会话，内存状态仍然生效 */
	}
	flushPending();
}

/**
 * 由广告位在「SDK ready 但长时间没有填充」时调用：
 * 这才是「有拦截器」的可靠信号（脚本加载失败不算）。
 */
export function markLikelyBlocked(): void {
	blocked = true;
}

/** 广告是否已确定可以投放 */
export function canRenderAds(): boolean {
	return consentGranted !== null && blocked !== true && sdk !== 'failed';
}

// ─── SDK 单例注入 ─────────────────────────────────────────────────────────

/**
 * 注入 adsbygoogle.js（幂等）。
 *
 * 为什么用 createElement 而不是在 `<svelte:head>` 里写 `<script>`：
 * Svelte 的 `{@html}` 走 innerHTML，客户端导航时内联脚本不会执行；
 * 而声明式 `<script>` 在 SPA 导航时又可能被重复插入。
 * createElement + appendChild 是唯一在两条路径上都确定执行的写法。
 */
export function ensureAdSdk(scriptUrl: string, client: string): void {
	if (typeof window === 'undefined' || sdkInjected) return;
	const w = window as unknown as {
		adsbygoogle?: unknown[];
		googlefc?: { callbackQueue?: { push?: unknown; init?: unknown } };
	};
	// 已有一份（例如别的脚本、或用户插件注入）就不再插
	const existing = document.querySelector('script[data-gf-adsense]');
	if (existing) {
		sdkInjected = true;
		sdk = sdk === 'failed' ? 'failed' : 'ready';
		return;
	}

	sdkInjected = true;
	sdk = 'loading';

	// 队列必须在脚本之前就位：脚本加载后会接管这个数组
	w.adsbygoogle = w.adsbygoogle || [];
	// 非个性化广告通道开关（拒绝同意时靠它拿到 NPA 广告）
	w.adsbygoogle.push({ googlefc: true });

	const script = document.createElement('script');
	script.async = true;
	script.crossOrigin = 'anonymous';
	script.src = `${scriptUrl}?client=${client}`;
	script.setAttribute('data-gf-adsense', '1');

	script.addEventListener('load', () => {
		sdk = 'ready';
		/*
		 * SDK 真的加载成功 = 没有硬拦截 → 把「疑似有拦截器」的判定清掉。
		 * 不清的话会出现「队列里 7 条已经 push、但 canRenderAds() 仍是 false」的矛盾状态：
		 * 广告位全部塌缩、`data-ad-state` 卡在 idle，而网络上广告其实已经发出了。
		 */
		blocked = null;
		flushPending();
	});
	script.addEventListener('error', () => {
		// 只标记，不判死：迟到但成功的加载仍然会走 load 分支
		sdk = 'failed';
		blocked = blocked ?? null;
	});

	document.head.appendChild(script);

	// 兜底：脚本 async，load 事件不一定早于广告位的首帧；
	// 到点还没 ready 就当作加载慢，别把槽位永远挂着
	setTimeout(() => {
		if (sdk === 'loading') sdk = 'failed';
	}, SDK_TIMEOUT);
}

// ─── push 队列 ────────────────────────────────────────────────────────────

function pushToQueue(ins: Element): void {
	const w = window as unknown as { adsbygoogle?: unknown[] };
	const queue = (w.adsbygoogle = w.adsbygoogle || []);
	queue.push({});
	pushedSlots.add(ins);
}

/** googlefc（非个性化）通道：拿不到回调就不投，绝不擅自走个性化队列 */
function pushViaGoogleFc(ins: Element): void {
	const fc = (window as unknown as { googlefc?: { callbackQueue?: unknown } }).googlefc
		?.callbackQueue as
		| { push?: (arg: unknown) => void; init?: (cb: () => void) => void }
		| undefined;
	if (!fc || typeof fc.push !== 'function') return;
	const request = { location: [ins], npa: 1 };
	if (typeof fc.init !== 'function') {
		fc.push(request);
		pushedSlots.add(ins);
		return;
	}
	fc.init(() => {
		fc.push?.(request);
		pushedSlots.add(ins);
	});
}

/**
 * 投放入口：广告位在「可见 + 有宽度 + SDK 就绪 + 同意已表态」后调用。
 *
 * 幂等：同一个 ins 只会进队列一次（WeakSet）。
 * 挂起：条件没满足时把自己挂起，条件满足后由 `flushPending()` 重放。
 */
export function requestAd(ins: HTMLElement): void {
	if (pushedSlots.has(ins)) return;

	// 同意未表态 → 挂起等待（不是「放弃」）
	if (consentGranted === null) {
		pendingSlots.add(ins);
		return;
	}
	// SDK 还没 ready → 挂起（这是旧版最大的坑：这里曾经直接 return，之后再无机会）
	if (sdk !== 'ready') {
		pendingSlots.add(ins);
		if (sdk === 'idle') return;
		return;
	}
	// 没宽度（被折叠 / display:none）→ 挂起，等 ResizeObserver 看到宽度再来
	if (ins.getBoundingClientRect().width === 0) {
		pendingSlots.add(ins);
		return;
	}

	pendingSlots.delete(ins);
	if (consentGranted === true) {
		pushToQueue(ins);
		return;
	}
	pushViaGoogleFc(ins);
}

/** 条件变化后重放挂起的槽位 */
export function flushPending(): void {
	if (typeof window === 'undefined') return;
	for (const ins of [...pendingSlots]) {
		if (!ins.isConnected) {
			pendingSlots.delete(ins);
			continue;
		}
		requestAd(ins);
	}
}

/** 调试 / 测试用：清掉内存态（不动 localStorage） */
export function resetAdState(): void {
	pendingSlots.clear();
	blocked = null;
}
