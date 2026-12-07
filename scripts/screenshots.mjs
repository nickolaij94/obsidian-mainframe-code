// Capture README screenshots from a running Obsidian via the Chrome DevTools Protocol.
// Usage: node shots.mjs <outDir>
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });

// Only the dev vault's window: other vaults may be open in the same Obsidian.
const DEV_VAULT = 'plugin-dev-vault';

async function connect(url) {
	const ws = new WebSocket(url);
	await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
	let nextId = 1;
	const pending = new Map();
	ws.onmessage = (ev) => {
		const msg = JSON.parse(ev.data);
		if (msg.id && pending.has(msg.id)) {
			const { resolve, reject } = pending.get(msg.id);
			pending.delete(msg.id);
			msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
		}
	};
	const send = (method, params = {}) =>
		new Promise((resolve, reject) => {
			const id = nextId++;
			pending.set(id, { resolve, reject });
			ws.send(JSON.stringify({ id, method, params }));
		});
	const evaluate = async (expression) => {
		const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
		if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
		return r.result.value;
	};
	return { ws, send, evaluate };
}

const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
let conn;
for (const t of targets.filter((t) => t.type === 'page' && t.url.startsWith('app://obsidian.md'))) {
	const c = await connect(t.webSocketDebuggerUrl);
	const name = await c.evaluate(`typeof app === 'undefined' ? null : app.vault.getName()`).catch(() => null);
	if (name === DEV_VAULT) { conn = c; break; }
	c.ws.close();
}
if (!conn) throw new Error(`No Obsidian window with the ${DEV_VAULT} vault open`);
const { ws, send, evaluate } = conn;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setSize(width, height) {
	await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
	await sleep(800);
}

/** Open a note in the active leaf in a given mode. */
async function open(path, mode) {
	await evaluate(`(async () => {
		const ws = app.workspace;
		ws.leftSplit.collapse(); ws.rightSplit.collapse();
		const file = app.vault.getAbstractFileByPath(${JSON.stringify(path)});
		const leaf = ws.getLeaf(false);
		await leaf.setViewState({ type: 'markdown', state: { file: file.path, mode: ${JSON.stringify(mode === 'reading' ? 'preview' : 'source')}, source: ${mode === 'source'} }, active: true });
		ws.setActiveLeaf(leaf, { focus: true });
		if (${mode !== 'reading'}) { leaf.view.editor.setCursor({ line: 0, ch: 0 }); }
		return true;
	})()`);
	await sleep(1500);
}

/** Bounding box (CSS px) of the nth highlighted block in the active view, scrolled into view. */
async function blockRect(mode, index = 0) {
	return evaluate(`(async () => {
		const root = app.workspace.activeLeaf.view.containerEl;
		let rect;
		if (${JSON.stringify(mode)} === 'reading') {
			const pre = root.querySelectorAll('.markdown-reading-view pre.mfc-hl')[${index}];
			pre.scrollIntoView({ block: 'center' });
			await new Promise(r => setTimeout(r, 600));
			rect = pre.getBoundingClientRect();
		} else {
			const cm = root.querySelector('.cm-editor');
			// Group code lines (with fences) into blocks.
			const lines = [...cm.querySelectorAll('.cm-line.HyperMD-codeblock')];
			const blocks = [];
			let cur = null;
			for (const l of lines) {
				if (l.classList.contains('HyperMD-codeblock-begin')) { cur = [l]; blocks.push(cur); }
				else if (cur) cur.push(l);
				if (l.classList.contains('HyperMD-codeblock-end')) cur = null;
			}
			const hl = blocks.filter(b => b.some(l => l.classList.contains('mfc-hl')));
			const block = hl[${index}];
			block[0].scrollIntoView({ block: 'start' });
			await new Promise(r => setTimeout(r, 600));
			const rs = block.map(l => l.getBoundingClientRect());
			rect = { left: Math.min(...rs.map(r => r.left)), top: Math.min(...rs.map(r => r.top)),
			         right: Math.max(...rs.map(r => r.right)), bottom: Math.max(...rs.map(r => r.bottom)) };
		}
		return { x: rect.left, y: rect.top, w: rect.right - rect.left, h: rect.bottom - rect.top };
	})()`);
}

/**
 * Bounding box (CSS px) in Reading view from the code block containing `first` to the preview panel
 * after the block containing `last`. Reading view draws long notes lazily, so it scrolls until both show.
 */
async function panelRect(first, last = first) {
	return evaluate(`(async () => {
		const wait = (ms) => new Promise(r => setTimeout(r, ms));
		const root = app.workspace.activeLeaf.view.containerEl.querySelector('.markdown-reading-view');
		const scroller = root.querySelector('.markdown-preview-view');
		const find = (text) => [...root.querySelectorAll('pre')].find((p) => p.textContent.includes(text));
		scroller.scrollTop = 0;
		await wait(400);
		for (let i = 0; i < 60 && !(find(${JSON.stringify(first)}) && find(${JSON.stringify(last)})); i++) {
			scroller.scrollTop += 400;
			await wait(150);
		}
		const start = find(${JSON.stringify(first)}), end = find(${JSON.stringify(last)});
		start.scrollIntoView({ block: 'start' });
		await wait(800);
		const panel = [...root.querySelectorAll('.mfc-preview')].find(
			(p) => end.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING);
		const a = start.getBoundingClientRect(), b = panel.getBoundingClientRect();
		return { x: Math.min(a.left, b.left), y: a.top, w: Math.max(a.right, b.right) - Math.min(a.left, b.left), h: b.bottom - a.top };
	})()`);
}

async function shot(name, rect, pad = 12) {
	const clip = { x: Math.max(0, rect.x - pad), y: Math.max(0, rect.y - pad), width: rect.w + 2 * pad, height: rect.h + 2 * pad, scale: 1 };
	const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
	writeFileSync(join(outDir, name), Buffer.from(data, 'base64'));
	console.log('saved', name, Math.round(clip.width), 'x', Math.round(clip.height));
}

const which = process.argv.slice(3);
const want = (n) => which.length === 0 || which.includes(n);

await evaluate(`(() => { app.setting.close(); return true; })()`);
await sleep(800);
// Use default settings for the shots, in memory only (not saved); restored at the end.
const saved = await evaluate(`(() => {
	const p = app.plugins.plugins['mainframe-code-blocks'];
	const before = JSON.stringify(p.settings);
	p.settings = { ...p.settings, cobolGuides: true, jclGuides: true, guideOpacity: 55, useCustomGuideColor: false, shrinkToFit: true, minFontSize: 9 };
	p.applySettings();
	return before;
})()`);
await sleep(1200);

await setSize(1280, 1000);

if (want('cobol-reading')) {
	await open('Samples/COBOL indicators.md', 'reading');
	await shot('cobol-reading.png', await blockRect('reading'));
}
if (want('cobol-live')) {
	await open('Samples/COBOL indicators.md', 'live');
	await shot('cobol-live-preview.png', await blockRect('live'));
}
if (want('jcl-reading')) {
	await open('Samples/JCL jobs.md', 'reading');
	await shot('jcl-reading.png', await blockRect('reading', 2));
}
if (want('narrow')) {
	await setSize(620, 1000);
	await open('Samples/COBOL sample.md', 'live');
	await shot('narrow-shrink-to-fit.png', await blockRect('live'), 4);
	await setSize(1280, 1000);
}
// SORT preview: blocks in Samples/SORT preview.md, found by their text.
if (want('sort') || want('sort-outfil') || want('sort-errors')) {
	await setSize(1280, 2400);
	await open('Samples/SORT preview.md', 'reading');
	if (want('sort')) await shot('sort-preview.png', await panelRect('SMITH     JOHN', 'SORTJOB'));
	if (want('sort-outfil')) await shot('sort-outfil.png', await panelRect('FNAMES=ACTIVE'));
	if (want('sort-errors')) await shot('sort-errors.png', await panelRect('INCLUDE COND=(21,5,CH,GT,100)'));
	await setSize(1280, 1000);
}
if (want('settings')) {
	await evaluate(`(async () => { app.setting.open(); app.setting.openTabById('mainframe-code-blocks'); return true; })()`);
	await sleep(1200);
	const rect = await evaluate(`(() => { const r = document.querySelector('.modal.mod-settings').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
	await shot('settings.png', rect, 0);
	await evaluate(`(() => { app.setting.close(); return true; })()`);
}

await evaluate(`(() => {
	const p = app.plugins.plugins['mainframe-code-blocks'];
	p.settings = JSON.parse(${JSON.stringify(saved)});
	p.applySettings();
	return true;
})()`);
await send('Emulation.clearDeviceMetricsOverride');
ws.close();
