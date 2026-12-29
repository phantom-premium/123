// Окно программы: открывает сайт, чужие ссылки отдаёт обычному браузеру.
const { app, BrowserWindow, shell } = require("electron");
const fs = require("fs");
const path = require("path");

const SITE = fs.readFileSync(path.join(__dirname, "site.txt"), "utf8").trim();
const HOST = new URL(SITE).host;
const external = (url) => { if (/^https?:/.test(url)) shell.openExternal(url); };

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 420, minHeight: 640,
    backgroundColor: "#100D0A", autoHideMenuBar: true,
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => {
    if (url.startsWith("data:") || new URL(url).host === HOST) return;
    e.preventDefault();
    external(url);
  });
  win.webContents.on("did-fail-load", (e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    const page = `<meta charset="utf-8"><body style="background:#100D0A;color:#EDE7DE;font:18px sans-serif;text-align:center;padding-top:30vh">
      Не получается открыть сайт. Проверьте интернет.<p><a style="color:#E4C878" href="${SITE}">Повторить</a></p>`;
    win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(page));
  });
  win.loadURL(SITE);
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
