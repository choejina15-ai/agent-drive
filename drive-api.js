// 브라우저에서 구글 드라이브·슬라이드를 직접 호출한다. 서버와 비밀 값이 없다.
// 클라이언트 ID 는 공개되어도 되는 값이며, 로그인 토큰은 메모리에만 둔다.
const CONFIG = {
  clientId: "956311355385-3p0812nu5e1egbtpotjhgad658cbrl94.apps.googleusercontent.com",
  rootId: "1ONK89mxzokC1waQwoWclLUF6KH6zGZK_",
  decks: ["1OXGYCI-zSgM5Y0pFGWC0ZlMsChQ-v4Y37YPEpif68Xs"],
  scope: "https://www.googleapis.com/auth/drive",
};
(() => {
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const SLIDES = "https://slides.googleapis.com/v1/presentations/";
const FIELDS = "id,name,mimeType,modifiedTime,size,webViewLink";
const TYPES = { folder: "folder", doc: "document", sheet: "spreadsheet", slide: "presentation" };
const folders = new Set([CONFIG.rootId]);
const items = new Set();
let token = "";

async function gfetch(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...options.headers, Authorization: "Bearer " + token } });
  if (res.status === 401) { showLogin("로그인이 만료됐어요. 다시 로그인해 주세요."); throw new Error("다시 로그인해 주세요."); }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error?.message || "구글 요청에 실패했어요.");
  return res;
}
const json = async (url, options) => (await gfetch(url, options)).json();
const send = (url, method, body) => json(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function must(set, id) {
  if (!set.has(id)) throw new Error("테스트 폴더에서 확인되지 않은 항목이에요.");
  return id;
}

async function listFolder(folder) {
  must(folders, folder);
  const files = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ q: `'${folder}' in parents and trashed=false`, pageSize: 200,
      orderBy: "folder,modifiedTime desc", fields: `nextPageToken,files(${FIELDS})` });
    if (pageToken) q.set("pageToken", pageToken);
    const data = await json(`${DRIVE}?${q}`);
    files.push(...data.files);
    pageToken = data.nextPageToken;
  } while (pageToken);
  for (const f of files) { items.add(f.id); if (f.mimeType.endsWith(".folder")) folders.add(f.id); }
  return { root: CONFIG.rootId, folder, files };
}

async function upload(folder, name, file) {
  must(folders, folder);
  if (file.size > 50 * 1024 * 1024) throw new Error("파일은 50MB까지 올릴 수 있어요.");
  const start = await gfetch(`${UPLOAD}?uploadType=resumable&fields=${FIELDS}`, { method: "POST",
    headers: { "Content-Type": "application/json", "X-Upload-Content-Type": file.type || "application/octet-stream" },
    body: JSON.stringify({ name, parents: [folder] }) });
  const made = await json(start.headers.get("Location"), { method: "PUT", body: file });
  items.add(made.id);
  return made;
}

async function api(url, options = {}) {
  const u = new URL(url, location.href);
  const path = u.pathname.slice(u.pathname.indexOf("/api/"));
  if (path === "/api/files") return listFolder(u.searchParams.get("folder") || CONFIG.rootId);
  if (path === "/api/upload") return upload(u.searchParams.get("folder"), u.searchParams.get("name"), options.body);
  if (path === "/api/decks") {
    return { decks: await Promise.all(CONFIG.decks.map(async id => {
      const d = await json(`${SLIDES}${id}?fields=title,slides.objectId`);
      return { id, title: d.title, pages: d.slides.map(s => s.objectId) };
    })) };
  }
  const data = JSON.parse(options.body);
  if (path === "/api/create") {
    const made = await send(`${DRIVE}?fields=${FIELDS}`, "POST", { name: data.name,
      mimeType: "application/vnd.google-apps." + TYPES[data.type], parents: [must(folders, data.folder)] });
    items.add(made.id);
    if (data.type === "folder") folders.add(made.id);
    return made;
  }
  const change = path === "/api/rename" ? { name: data.name } : { trashed: path === "/api/trash" };
  return send(`${DRIVE}/${must(items, data.id)}?fields=${FIELDS}`, "PATCH", change);
}

const thumbCache = new Map();
async function thumbUrl(deck, page) {
  const key = deck + page;
  if (!thumbCache.has(key)) thumbCache.set(key, (await json(`${SLIDES}${deck}/pages/${encodeURIComponent(page)}/thumbnail`)).contentUrl);
  return thumbCache.get(key);
}

function showLogin(message) {
  token = "";
  document.querySelector("#app").hidden = true;
  document.querySelector("#login").hidden = false;
  if (message) document.querySelector("#loginMsg").textContent = message;
}

function signIn(onReady) {
  const oauth = window.google?.accounts?.oauth2;
  if (!oauth) { document.querySelector("#loginMsg").textContent = "구글 로그인 도구를 불러오지 못했어요. 새로고침 후 다시 눌러 주세요."; return; }
  oauth.initTokenClient({
    client_id: CONFIG.clientId, scope: CONFIG.scope,
    callback: res => {
      if (!res.access_token) return showLogin("로그인이 취소됐어요.");
      token = res.access_token;
      document.querySelector("#login").hidden = true;
      document.querySelector("#app").hidden = false;
      onReady();
    },
    error_callback: () => showLogin("로그인 창이 닫혔거나 차단됐어요. 팝업을 허용하고 다시 눌러 주세요."),
  }).requestAccessToken();
}
window.DriveApp = { api, thumbUrl, signIn };
})();
