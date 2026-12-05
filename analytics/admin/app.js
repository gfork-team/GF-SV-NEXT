/* GFork 统计后台：无框架、无图表库，一次拉取 /api/overview 后纯 DOM 渲染。 */
(() => {
	'use strict';

	const $ = (id) => document.getElementById(id);
	const state = { days: 30, timer: null, data: null };

	const DEVICE_LABEL = { d: '桌面', m: '手机', b: '机器人', '-': '未知' };
	const EVENT_LABEL = { s: '搜索', e: '错误' };

	const fmt = (n) => (Number(n) || 0).toLocaleString('zh-CN');

	const regionNames = (() => {
		try {
			return new Intl.DisplayNames(['zh-CN'], { type: 'region' });
		} catch {
			return null;
		}
	})();

	function regionLabel(code) {
		if (!code || code === '-') return '未知';
		try {
			return regionNames ? `${regionNames.of(code)} ${code}` : code;
		} catch {
			return code;
		}
	}

	function deviceLabel(code) {
		return DEVICE_LABEL[code] || code;
	}

	function renderBars(id, rows, label, emptyText) {
		const root = $(id);
		root.textContent = '';
		if (!rows || rows.length === 0) {
			const li = document.createElement('li');
			li.className = 'empty';
			li.textContent = emptyText || '暂无数据';
			root.append(li);
			return;
		}
		const max = Math.max(...rows.map((r) => r.n), 1);
		for (const row of rows) {
			const li = document.createElement('li');
			const k = document.createElement('span');
			k.className = 'k';
			k.textContent = label(row);
			k.title = String(row.k ?? row.name ?? '');
			const n = document.createElement('span');
			n.className = 'n';
			n.textContent = fmt(row.n);
			const bar = document.createElement('span');
			bar.className = 'bar';
			const fill = document.createElement('i');
			fill.style.width = `${Math.max(2, Math.round((row.n / max) * 100))}%`;
			bar.append(fill);
			li.append(k, n, bar);
			root.append(li);
		}
	}

	function renderChart(series) {
		const root = $('chart');
		root.textContent = '';
		if (!series || series.length === 0) return;

		const W = 720;
		const H = 200;
		const pad = { l: 34, r: 10, t: 12, b: 20 };
		const max = Math.max(1, ...series.map((d) => Math.max(d.pv, d.uv)));
		const n = series.length;

		const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, n - 1);
		const y = (v) => H - pad.b - (v / max) * (H - pad.t - pad.b);

		const line = (key) =>
			series
				.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`)
				.join(' ');

		const ns = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(ns, 'svg');
		svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
		svg.setAttribute('preserveAspectRatio', 'none');
		svg.setAttribute('role', 'img');
		svg.setAttribute('aria-label', 'PV / UV 趋势');

		// 网格线 + 顶部刻度
		for (let i = 0; i <= 3; i++) {
			const gy = pad.t + ((H - pad.t - pad.b) * i) / 3;
			const grid = document.createElementNS(ns, 'line');
			grid.setAttribute('x1', pad.l);
			grid.setAttribute('x2', W - pad.r);
			grid.setAttribute('y1', gy.toFixed(1));
			grid.setAttribute('y2', gy.toFixed(1));
			grid.setAttribute('stroke', '#23323a');
			grid.setAttribute('stroke-width', '1');
			svg.append(grid);

			const label = document.createElementNS(ns, 'text');
			label.setAttribute('x', pad.l - 6);
			label.setAttribute('y', (gy + 4).toFixed(1));
			label.setAttribute('text-anchor', 'end');
			label.setAttribute('fill', '#8fa3ab');
			label.setAttribute('font-size', '10');
			label.textContent = fmt(Math.round((max * (3 - i)) / 3));
			svg.append(label);
		}

		for (const [key, color] of [
			['pv', '#7fd8d8'],
			['uv', '#e8b45a']
		]) {
			const path = document.createElementNS(ns, 'path');
			path.setAttribute('d', line(key));
			path.setAttribute('fill', 'none');
			path.setAttribute('stroke', color);
			path.setAttribute('stroke-width', '2');
			path.setAttribute('stroke-linejoin', 'round');
			path.setAttribute('stroke-linecap', 'round');
			svg.append(path);
		}

		// 首尾日期
		for (const [i, anchor] of [
			[0, 'start'],
			[n - 1, 'end']
		]) {
			const label = document.createElementNS(ns, 'text');
			label.setAttribute('x', x(i).toFixed(1));
			label.setAttribute('y', H - 4);
			label.setAttribute('text-anchor', anchor);
			label.setAttribute('fill', '#8fa3ab');
			label.setAttribute('font-size', '10');
			label.textContent = series[i]?.day?.slice(5) || '';
			svg.append(label);
		}

		root.append(svg);
	}

	function render(data) {
		state.data = data;
		$('pv').textContent = fmt(data.pv);
		$('uv').textContent = fmt(data.uv);
		$('pv-today').textContent = `今日 ${fmt(data.todayPv)}`;
		$('uv-today').textContent = `今日 ${fmt(data.todayUv)}`;
		$('pages-count').textContent = fmt(data.pages.length);
		$('refs-count').textContent = fmt(data.refs.length);
		$('range').textContent = `${data.from} → ${data.to}`;

		renderChart(data.series);
		renderBars('pages', data.pages, (r) => r.k);
		renderBars('refs', data.refs, (r) => r.k);
		renderBars('countries', data.countries, (r) => regionLabel(r.k));
		renderBars('devices', data.devices, (r) => deviceLabel(r.k));
		renderBars('langs', data.langs, (r) => r.k);
		renderBars('events', data.events, (r) => `${EVENT_LABEL[r.type] || r.type}: ${r.name}`);
	}

	async function load() {
		$('status').textContent = '加载中…';
		try {
			const res = await fetch(`/api/overview?days=${state.days}`, {
				headers: { accept: 'application/json' },
				cache: 'no-store'
			});
			if (res.status === 401) {
				location.reload();
				return;
			}
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			render(await res.json());
			$('status').textContent = `更新于 ${new Date().toLocaleTimeString('zh-CN')}`;
		} catch (error) {
			$('status').textContent = `加载失败：${error.message}`;
		}
	}

	function bindRange() {
		for (const button of document.querySelectorAll('.seg button')) {
			button.addEventListener('click', () => {
				const days = Number(button.dataset.days);
				if (!days || days === state.days) return;
				state.days = days;
				for (const other of document.querySelectorAll('.seg button')) {
					other.classList.toggle('on', other === button);
				}
				load();
			});
		}
	}

	bindRange();
	load();
	state.timer = setInterval(load, 60_000);
	window.addEventListener('pagehide', () => clearInterval(state.timer));
})();
