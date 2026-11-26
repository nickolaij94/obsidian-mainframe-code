// Screenshot the Obsidian Settings window (a separate page target in 1.15), on the plugin's tab.
import { writeFileSync } from 'node:fs';
const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const main = targets.find(t => t.type === 'page' && t.url.startsWith('app://'));
const conn = async (t) => {
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const p = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception.description); return m.result.result.value; };
  return { ws, send, ev };
};
const m = await conn(main);
const saved = await m.ev(`(() => { const p = app.plugins.plugins['mainframe-code-blocks']; const b = JSON.stringify(p.settings);
  p.settings = { ...p.settings, guideOpacity: 55, useCustomGuideColor: false }; p.applySettings(); return b; })()`);
await m.ev(`(async () => { app.setting.open(); await new Promise(r => setTimeout(r, 800)); app.setting.openTabById('mainframe-code-blocks'); await new Promise(r => setTimeout(r, 800)); return true; })()`);
const settingsTarget = (await (await fetch('http://127.0.0.1:9222/json')).json()).find(t => t.type === 'page' && t.title.startsWith('Settings'));
const s = await conn(settingsTarget);
await s.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 820, deviceScaleFactor: 2, mobile: false });
await new Promise(r => setTimeout(r, 1000));
console.log(await s.ev(`document.body.innerText.slice(0, 400)`));
const { result } = await s.send('Page.captureScreenshot', { format: 'png' });
writeFileSync(process.argv[2], Buffer.from(result.data, 'base64'));
await s.send('Emulation.clearDeviceMetricsOverride');
console.log('saved');
await m.ev(`(() => { const p = app.plugins.plugins['mainframe-code-blocks']; p.settings = JSON.parse(${JSON.stringify(saved)}); p.applySettings(); return true; })()`);
m.ws.close(); s.ws.close();
