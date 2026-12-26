const { app, BrowserWindow, BrowserView, ipcMain, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const APP_VERSION = '1.8.0';
const UPDATE_BASE = 'https://exatron404.github.io/multi-gmail-update/';

// Portable: data sesi disimpan di folder "data" di samping aplikasi.
const portableDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'));
try { app.setPath('userData', path.join(portableDir, 'data')); } catch (e) {}

let win;
const views = new Map(); // slotId -> BrowserView
let activeSlot = null;
const SIDEBAR = 205;

function layout() {
  if (!win) return;
  const [w, h] = win.getContentSize();
  for (const [id, view] of views) {
    view.setBounds({ x: SIDEBAR, y: 0, width: Math.max(200, w - SIDEBAR), height: h });
    view.setAutoResize({ width: true, height: true });
  }
}
function showSlot(id) {
  activeSlot = id;
  for (const [vid, view] of views) {
    if (vid === id) { win.setBrowserView(view); }
  }
  layout();
}
function createSlot(id, url) {
  if (views.has(id)) { showSlot(id); return; }
  const view = new BrowserView({
    webPreferences: {
      partition: 'persist:gmail-' + id,
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  views.set(id, view);
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (/google\.com|gmail\.com|youtube\.com/.test(url)) { view.webContents.loadURL(url); return { action: 'deny' }; }
    shell.openExternal(url); return { action: 'deny' };
  });
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  view.webContents.setUserAgent(UA);
  const ses = session.fromPartition('persist:gmail-' + id);
  ses.setUserAgent(UA);
  if (!ses.__uaFixed) {
    ses.__uaFixed = true;
    ses.webRequest.onBeforeSendHeaders((details, cb) => {
      details.requestHeaders['User-Agent'] = UA;
      details.requestHeaders['sec-ch-ua'] = '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"';
      details.requestHeaders['sec-ch-ua-mobile'] = '?0';
      details.requestHeaders['sec-ch-ua-platform'] = '"Windows"';
      cb({ requestHeaders: details.requestHeaders });
    });
  }
  view.webContents.loadURL(url || 'https://accounts.google.com/ServiceLogin?service=mail&continue=https://mail.google.com/mail/');
  const detect = async () => {
    try {
      const email = await view.webContents.executeJavaScript(`(() => {
        const els = document.querySelectorAll('[aria-label*="@"], [title*="@"], a[href*="SignOutOptions"], img[alt*="@"]');
        for (const el of els) {
          const t = (el.getAttribute('aria-label')||'') + ' ' + (el.getAttribute('title')||'') + ' ' + (el.getAttribute('alt')||'');
          const m = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
          if (m) return m[0].toLowerCase();
        }
        const m2 = document.title.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
        return m2 ? m2[0].toLowerCase() : '';
      })()`);
      if (email && win) win.webContents.send('slot-email', id, email);
    } catch (e) {}
  };
  view.webContents.on('did-finish-load', () => setTimeout(detect, 2500));
  setInterval(detect, 8000);
  showSlot(id);
}


function fetchText(url){return new Promise((res,rej)=>{https.get(url,{headers:{'User-Agent':'MultiGmail'}},r=>{if(r.statusCode>=300&&r.statusCode<400&&r.headers.location)return res(fetchText(r.headers.location));let d='';r.on('data',c=>d+=c);r.on('end',()=>r.statusCode===200?res(d):rej(new Error('HTTP '+r.statusCode)));}).on('error',rej);});}
async function checkUpdate(){
  const send=(s)=>{ if(win) win.webContents.send('update-status', s); };
  try{
    send('Memeriksa update...');
    let info=null, lastErr=null;
    for(let i=0;i<3&&!info;i++){ try{ info=JSON.parse(await fetchText(UPDATE_BASE+'version.json?t='+Date.now())); }catch(e){ lastErr=e; await new Promise(r=>setTimeout(r,1500)); } }
    if(!info) throw lastErr||new Error('tidak bisa menghubungi server update');
    if(info.version===APP_VERSION){ send('Sudah versi terbaru ('+APP_VERSION+')'); return; }
    send('Update '+info.version+' ditemukan, mengunduh...');
    const files=['main.js','preload.js','index.html','package.json'];
    const contents={};
    for(const f of files){ let ok=false;
      for(let i=0;i<3&&!ok;i++){ try{ contents[f]=await fetchText(UPDATE_BASE+f+'?t='+Date.now()); ok=true; }catch(e){ if(i===2) throw e; await new Promise(r=>setTimeout(r,1500)); } } }
    const dir=path.join(path.dirname(app.getPath('exe')),'resources','app');
    for(const f of files) fs.writeFileSync(path.join(dir,f), contents[f]);
    send('Update terpasang, aplikasi restart...');
    setTimeout(()=>{ app.relaunch(); app.exit(0); }, 1200);
  }catch(e){ send('Update gagal: '+e.message); }
}

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1280, height: 820, autoHideMenuBar: true,
    title: 'Multi Gmail Mr Exatron',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile('index.html');
  win.on('resize', layout);
  ipcMain.on('slot-open', (e, id) => createSlot(String(id)));
  ipcMain.on('slot-show', (e, id) => { if (views.has(String(id))) showSlot(String(id)); else createSlot(String(id)); });
  const stateFile = path.join(portableDir, 'data', 'multi-gmail-state.json');
  ipcMain.on('list-partitions', (e) => {
    try {
      const dir = path.join(portableDir, 'data', 'Partitions');
      e.returnValue = fs.readdirSync(dir).filter(n => n.startsWith('gmail-')).map(n => n.slice(6));
    } catch (err) { e.returnValue = []; }
  });
  ipcMain.on('state-load', (e) => {
    try { e.returnValue = fs.readFileSync(stateFile, 'utf8'); } catch (err) { e.returnValue = ''; }
  });
  ipcMain.on('state-save', (e, json) => {
    try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, json); } catch (err) {}
  });
  ipcMain.on('open-chrome', (e, id) => {
    const { spawn } = require('child_process');
    const candidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    ];
    const exe = candidates.find(c => { try { return fs.existsSync(c); } catch(err) { return false; } });
    const send=(s)=>{ if(win) win.webContents.send('update-status', s); };
    if (!exe) { send('Chrome/Edge tidak ditemukan di PC ini.'); return; }
    const profile = path.join(portableDir, 'data', 'chrome-profiles', String(id));
    fs.mkdirSync(profile, { recursive: true });
    spawn(exe, ['--user-data-dir=' + profile, '--app=https://mail.google.com/', '--no-first-run'], { detached: true, stdio: 'ignore' }).unref();
    send('Slot dibuka di Chrome asli. Login di jendela itu, sesinya tersimpan per slot.');
  });
  ipcMain.on('backup-data', () => {
    const send=(s)=>{ if(win) win.webContents.send('update-status', s); };
    try {
      const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
      const dest = path.join(portableDir, 'backup-data-' + stamp);
      fs.cpSync(path.join(portableDir,'data'), dest, { recursive: true });
      send('Backup tersimpan: backup-data-' + stamp);
    } catch(e) { send('Backup gagal: ' + e.message); }
  });
  ipcMain.on('check-update', () => checkUpdate());
  ipcMain.on('slot-reload', () => { const v = views.get(activeSlot); if (v) v.webContents.reload(); });
  ipcMain.on('slot-remove', (e, id) => {
    id = String(id);
    const v = views.get(id);
    if (v) { if (activeSlot === id) win.setBrowserView(null); v.webContents.destroy(); views.delete(id); }
  });
});
app.on('window-all-closed', () => app.quit());
