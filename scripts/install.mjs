#!/usr/bin/env node
// Agent Rooms by BBB: one command that puts a room on your own Cloudflare account.
//
//   node scripts/install.mjs
//
// It checks Node and Wrangler, signs you in to Cloudflare (or uses CLOUDFLARE_API_TOKEN and
// CLOUDFLARE_ACCOUNT_ID when they are set), asks its questions, then makes the room's database
// and file storage, writes the database id into wrangler.toml, makes a random setup code,
// puts the room online and checks that it answers. It prints the room's address and the setup
// code once.
//
// Safe to run again: it remembers what it made (in .state/install.json, never committed) and
// reuses it. It never makes a second database, file storage or room, and it never touches a
// Worker, database or storage of the same name that it did not make itself.
//
// Options:
//   --name <name>       the room's name (its address starts with it); asked if not given
//   --yes               do not ask for a final yes (needed when no one is at the keyboard)
//   --new-setup-code    replace the setup code with a new one (only useful before the room is claimed)
//
// Written in plain JavaScript that older Node versions can still read, so that an old Node gets a
// clear message instead of a crash.

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

var ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
var TOML = join(ROOT, "wrangler.toml");
var STATE = join(ROOT, ".state", "install.json");
var NODE_MIN = [22, 12];
// for testing only: another address for the Cloudflare API, and another Wrangler command
var API = process.env.AGENT_ROOM_API_BASE || "https://api.cloudflare.com/client/v4";
var WRANGLER_CMD = process.env.AGENT_ROOM_WRANGLER || "";

var args = process.argv.slice(2);
function flag(n) { return args.indexOf(n) >= 0; }
function opt(n) { var i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1] : ""; }

function say(t) { process.stdout.write(t + "\n"); }
function stop(sentence, details) {
  say("");
  say("Stopped: " + sentence);
  if (details) { say(""); say("What Cloudflare said:"); say(details); }
  process.exit(1);
}

// ---------- Node ----------
function nodeOk(v) {
  var p = String(v).split(".").map(Number);
  return p[0] > NODE_MIN[0] || (p[0] === NODE_MIN[0] && p[1] >= NODE_MIN[1]);
}

// ---------- running Wrangler ----------
var wranglerBase = null;
function run(cmd, list, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    var p;
    try {
      p = spawn(cmd, list, { cwd: ROOT, env: Object.assign({}, process.env, opts.env || {}), stdio: opts.inherit ? "inherit" : ["pipe", "pipe", "pipe"], shell: process.platform === "win32" });
    } catch (e) { resolve({ code: -1, out: "", err: String(e && e.message) }); return; }
    var out = "", err = "";
    if (!opts.inherit) {
      p.stdout.on("data", function (d) { out += d; });
      p.stderr.on("data", function (d) { err += d; });
      if (opts.input != null) p.stdin.end(opts.input); else p.stdin.end();
    }
    p.on("error", function (e) { resolve({ code: -1, out: out, err: err + String(e && e.message) }); });
    p.on("close", function (c) { resolve({ code: c, out: out, err: err }); });
  });
}
function wrangler(list, opts) { return run(wranglerBase[0], wranglerBase.slice(1).concat(list), opts); }
function versionOf(text) { var m = /(\d+)\.(\d+)\.(\d+)/.exec(text || ""); return m ? [Number(m[1]), Number(m[2])] : null; }

async function findWrangler() {
  if (WRANGLER_CMD) { wranglerBase = WRANGLER_CMD.split(" "); return; }
  var tries = [
    [join(ROOT, "node_modules", ".bin", process.platform === "win32" ? "wrangler.cmd" : "wrangler")],
    ["wrangler"],
  ];
  for (var i = 0; i < tries.length; i++) {
    if (i === 0 && !existsSync(tries[0][0])) continue;
    var r = await run(tries[i][0], ["--version"]);
    var v = versionOf(r.out + r.err);
    if (r.code === 0 && v && (v[0] > 4 || (v[0] === 4 && v[1] >= 168))) { wranglerBase = tries[i]; return; }
  }
  say("Getting Wrangler, Cloudflare's tool (the first time only, this can take a minute)...");
  var r2 = await run("npx", ["--yes", "wrangler@4", "--version"]);
  if (r2.code !== 0) stop("Wrangler, Cloudflare's tool, could not be started; check the internet connection, or install it with: npm install -g wrangler", (r2.err || r2.out).trim().slice(-800));
  wranglerBase = ["npx", "--yes", "wrangler@4"];
}

function jsonIn(text) {
  var i = String(text).indexOf("{");
  if (i < 0) return null;
  try { return JSON.parse(String(text).slice(i)); } catch (e) { return null; }
}

// ---------- Cloudflare API ----------
var token = "";
async function cf(method, path, body) {
  var res, data;
  try {
    res = await fetch(API + path, { method: method, headers: Object.assign({ authorization: "Bearer " + token }, body ? { "content-type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
    data = await res.json().catch(function () { return {}; });
  } catch (e) {
    stop("Cloudflare could not be reached; check the internet connection and run this again.", String(e && e.message));
  }
  data.status = res.status;
  return data;
}
function codes(d) { return (d.errors || []).map(function (e) { return e.code; }); }
function errText(d) { return (d.errors || []).map(function (e) { return e.code + ": " + e.message; }).join("\n"); }
function checkAuth(d, what) {
  if (d.status === 401 || codes(d).indexOf(10000) >= 0 || codes(d).indexOf(9109) >= 0) {
    if (process.env.CLOUDFLARE_API_TOKEN) stop("the Cloudflare token was not accepted for " + what + "; check that it is copied whole, not cancelled, and has the permissions listed at the end of SETUP.md.", errText(d));
    stop("Cloudflare did not accept the sign-in for " + what + "; run this again and finish the sign-in in the browser.", errText(d));
  }
}

// ---------- questions ----------
var rl = null;
function ask(q) {
  if (!rl) rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(function (resolve) { rl.question(q, function (a) { resolve(String(a || "").trim()); }); });
}
var canAsk = process.stdin.isTTY && process.stdout.isTTY;

// ---------- state (what this command made, per Cloudflare account) ----------
function loadState() { try { return JSON.parse(readFileSync(STATE, "utf8")); } catch (e) { return {}; } }
function saveState(all) { mkdirSync(dirname(STATE), { recursive: true }); writeFileSync(STATE, JSON.stringify(all, null, 2) + "\n"); }

// ---------- wrangler.toml ----------
function writeToml(name, dbName, dbId, bucket) {
  var t = readFileSync(TOML, "utf8"), before = t;
  t = t.replace(/^name = ".*"$/m, 'name = "' + name + '"');
  t = t.replace(/^database_name = ".*"$/m, 'database_name = "' + dbName + '"');
  if (/^database_id = ".*"$/m.test(t)) t = t.replace(/^database_id = ".*"$/m, 'database_id = "' + dbId + '"');
  else t = t.replace(/^(database_name = ".*")$/m, '$1\ndatabase_id = "' + dbId + '"');
  t = t.replace(/^bucket_name = ".*"$/m, 'bucket_name = "' + bucket + '"');
  if (t.indexOf('database_id = "' + dbId + '"') < 0 || t.indexOf('bucket_name = "' + bucket + '"') < 0 || t.indexOf('name = "' + name + '"') < 0) stop("wrangler.toml does not look like the one this code came with, so it was left as it is; put back the original file and run this again.");
  if (t !== before) writeFileSync(TOML, t);
}

function newSetupCode() {
  var abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", b = randomBytes(24), s = "";
  for (var i = 0; i < 24; i++) { s += abc[b[i] % abc.length]; if (i % 4 === 3 && i < 23) s += "-"; }
  return s;
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function main() {
  if (!nodeOk(process.versions.node)) stop("Node.js is too old (this is " + process.versions.node + "); install Node.js 22 or newer from nodejs.org, then run this again.");
  say("Agent Rooms by BBB: install");
  say("");
  await findWrangler();

  // 1. sign-in
  var accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "", accounts = [];
  if (process.env.CLOUDFLARE_API_TOKEN) {
    token = process.env.CLOUDFLARE_API_TOKEN;
    say("Using the Cloudflare token from CLOUDFLARE_API_TOKEN (no sign-in needed).");
    if (!accountId) {
      var acc = await cf("GET", "/accounts?per_page=50");
      checkAuth(acc, "listing your accounts");
      accounts = (acc.result || []).map(function (a) { return { id: a.id, name: a.name }; });
    }
  } else {
    var who = await wrangler(["whoami", "--json"]);
    var w = jsonIn(who.out);
    if (who.code !== 0 || !w || !w.loggedIn) {
      if (!canAsk) stop("you are not signed in to Cloudflare; run wrangler login once, or set CLOUDFLARE_API_TOKEN, then run this again.");
      say("Signing in to Cloudflare: a browser window opens. Allow access, then come back here.");
      var li = await wrangler(["login"], { inherit: true });
      who = await wrangler(["whoami", "--json"]);
      w = jsonIn(who.out);
      if (li.code !== 0 || who.code !== 0 || !w || !w.loggedIn) stop("you are not signed in to Cloudflare; run this again and finish the sign-in in the browser.");
    }
    accounts = (w.accounts || []).map(function (a) { return { id: a.id, name: a.name }; });
    var tk = jsonIn((await wrangler(["auth", "token", "--json"])).out);
    token = (tk && tk.token) || "";
    if (!token) stop("Wrangler signed in but did not hand over its sign-in; update Wrangler (npm install -g wrangler) and run this again.");
  }

  // 2. which account
  var state = loadState();
  if (!accountId) {
    if (accounts.length === 1) accountId = accounts[0].id;
    else if (!accounts.length) stop("this sign-in cannot reach any Cloudflare account; sign in with the account that should own the room and run this again.");
    else {
      if (!canAsk) stop("this sign-in can reach more than one Cloudflare account; set CLOUDFLARE_ACCOUNT_ID to the one to use and run this again.");
      say("");
      say("This sign-in can reach more than one Cloudflare account:");
      accounts.forEach(function (a, i) { say("  " + (i + 1) + ". " + a.name); });
      var pick = Number(await ask("Which one should own the room? Type its number: "));
      if (!(pick >= 1 && pick <= accounts.length)) stop("no account was picked, so nothing was made.");
      accountId = accounts[pick - 1].id;
    }
  }
  var accName = (accounts.filter(function (a) { return a.id === accountId; })[0] || { name: accountId }).name;
  var mine = state[accountId] || {};

  // 3. checks that need nothing made yet
  var sub = await cf("GET", "/accounts/" + accountId + "/workers/subdomain");
  checkAuth(sub, "reading the workers.dev address");
  var subdomain = sub.result && sub.result.subdomain;
  if (!sub.success || !subdomain) stop("this Cloudflare account has no workers.dev address yet; in the Cloudflare dashboard open Workers and Pages once and choose one, then run this again.", errText(sub));
  var r2check = await cf("GET", "/accounts/" + accountId + "/r2/buckets?per_page=1");
  if (codes(r2check).indexOf(10042) >= 0) stop("file storage (R2) is not turned on for this Cloudflare account; turn it on once in the Cloudflare dashboard under R2 (it has a free allowance), then run this again.");
  checkAuth(r2check, "reading file storage");
  if (!r2check.success) stop("Cloudflare would not show this account's file storage, so nothing was made.", errText(r2check));

  // 4. questions, all before anything is made
  var name = (opt("--name") || "").toLowerCase();
  if (!name) {
    var def = mine.name || "agent-rooms";
    if (!canAsk) name = def;
    else {
      say("");
      say("The room's address will be https://<name>." + subdomain + ".workers.dev");
      name = ((await ask("Name for the room (letters, numbers and dashes) [" + def + "]: ")) || def).toLowerCase();
    }
  }
  if (!/^[a-z0-9]([a-z0-9-]{0,50}[a-z0-9])?$/.test(name)) stop("the name can use only small letters, numbers and dashes, and cannot start or end with a dash.");
  if (mine.name && mine.name !== name) stop("this folder already made the room \"" + mine.name + "\" on this account; run it again with that name, or use a fresh copy of the code for a second room.");
  var dbName = name + "-db", bucket = name + "-files";

  // anything with these names that this command did not make is left alone
  var script = await cf("GET", "/accounts/" + accountId + "/workers/scripts/" + name + "/settings");
  checkAuth(script, "reading Workers");
  var scriptExists = script.status === 200 && script.success;
  if (scriptExists && !(mine.name === name && mine.worker)) stop("a Worker named \"" + name + "\" is already on this account and was not made by this command, so it was left alone; run this again with another name.");
  var dbl = await cf("GET", "/accounts/" + accountId + "/d1/database?name=" + encodeURIComponent(dbName));
  checkAuth(dbl, "reading databases");
  var dbFound = (dbl.result || []).filter(function (d) { return d.name === dbName; })[0];
  if (dbFound && !(mine.dbId === dbFound.uuid || mine.dbPending === dbName)) stop("a database named \"" + dbName + "\" is already on this account and was not made by this command, so it was left alone; run this again with another name.");
  var bk = await cf("GET", "/accounts/" + accountId + "/r2/buckets/" + bucket);
  var bucketFound = bk.status === 200 && bk.success;
  if (bucketFound && !(mine.bucket === bucket || mine.bucketPending === bucket)) stop("file storage named \"" + bucket + "\" is already on this account and was not made by this command, so it was left alone; run this again with another name.");

  var todo = [];
  if (!dbFound) todo.push("the database " + dbName);
  if (!bucketFound) todo.push("the file storage " + bucket);
  todo.push((scriptExists ? "an update of the room " : "the room ") + name + " at https://" + name + "." + subdomain + ".workers.dev");
  say("");
  say("On the Cloudflare account \"" + accName + "\" this will make or update:");
  todo.forEach(function (t) { say("  - " + t); });
  if (!flag("--yes")) {
    if (!canAsk) stop("no one is here to say yes, so nothing was made; run it again with --yes.");
    var yes = (await ask("Go ahead? (yes/no): ")).toLowerCase();
    if (yes !== "yes" && yes !== "y") stop("you said no, so nothing was made.");
  }
  if (rl) { rl.close(); rl = null; }
  var all = loadState();
  mine = all[accountId] = Object.assign(all[accountId] || {}, { name: name });
  saveState(all);

  // 5. database
  if (dbFound) { mine.dbId = dbFound.uuid; say("Database " + dbName + ": already made, reusing it."); }
  else {
    mine.dbPending = dbName; saveState(all);
    var dc = await cf("POST", "/accounts/" + accountId + "/d1/database", { name: dbName });
    checkAuth(dc, "making the database");
    if (!dc.success || !dc.result || !dc.result.uuid) stop("Cloudflare would not make the database; nothing else was made, so run this again later.", errText(dc));
    mine.dbId = dc.result.uuid; say("Database " + dbName + ": made.");
  }
  delete mine.dbPending; saveState(all);

  // 6. file storage
  if (bucketFound) say("File storage " + bucket + ": already made, reusing it.");
  else {
    mine.bucketPending = bucket; saveState(all);
    var bc = await cf("POST", "/accounts/" + accountId + "/r2/buckets", { name: bucket });
    if (codes(bc).indexOf(10042) >= 0) stop("file storage (R2) is not turned on for this Cloudflare account; turn it on once in the Cloudflare dashboard under R2, then run this again.");
    checkAuth(bc, "making the file storage");
    if (!bc.success) stop("Cloudflare would not make the file storage; run this again and it picks up where it stopped.", errText(bc));
    say("File storage " + bucket + ": made.");
  }
  mine.bucket = bucket; delete mine.bucketPending; saveState(all);

  // 7. wrangler.toml, then put the room online
  writeToml(name, dbName, mine.dbId, bucket);
  say("wrangler.toml: has the database id.");
  say("Putting the room online (this can take a minute)...");
  mine.worker = true; saveState(all);
  var dep = await wrangler(["deploy"], { env: { CLOUDFLARE_ACCOUNT_ID: accountId } });
  if (dep.code !== 0) {
    var txt = dep.out + "\n" + dep.err;
    if (/workers\.dev subdomain/i.test(txt)) stop("this Cloudflare account has no workers.dev address yet; in the Cloudflare dashboard open Workers and Pages once and choose one, then run this again.");
    if (/enable R2|10042/i.test(txt)) stop("file storage (R2) is not turned on for this Cloudflare account; turn it on once in the Cloudflare dashboard under R2, then run this again.");
    stop("Cloudflare did not take the room; run this again, and it picks up where it stopped.", txt.trim().split("\n").slice(-15).join("\n"));
  }
  say("Room " + name + ": online.");

  // 8. setup code (made once; never changed unless asked)
  var sec = await cf("GET", "/accounts/" + accountId + "/workers/scripts/" + name + "/secrets");
  checkAuth(sec, "reading the room's secrets");
  var hasCode = (sec.result || []).some(function (s) { return s.name === "SETUP_CODE"; });
  var code = "";
  if (!hasCode || flag("--new-setup-code")) {
    code = newSetupCode();
    var ps = await cf("PUT", "/accounts/" + accountId + "/workers/scripts/" + name + "/secrets", { name: "SETUP_CODE", text: code, type: "secret_text" });
    checkAuth(ps, "saving the setup code");
    if (!ps.success) stop("Cloudflare would not save the setup code; run this again to try once more.", errText(ps));
  }

  // 9. does it answer?
  var url = "https://" + name + "." + subdomain + ".workers.dev";
  var ok = false;
  for (var i = 0; i < 20 && !ok; i++) {
    try { var h = await fetch((process.env.AGENT_ROOM_API_BASE ? API + "/__health/" + name : url + "/health"), { cache: "no-store" }); var j = await h.json(); ok = h.ok && j && j.ok === true; } catch (e) { }
    if (!ok) await sleep(3000);
  }

  say("");
  say(ok ? "Your room is ready." : "Your room is online but did not answer yet; wait a minute, then open its address.");
  say("");
  say("  Address:     " + url);
  if (code) {
    say("  Setup code:  " + code);
    say("");
    say("Write the setup code down now. It is shown only this once, and the room asks for it on its first screen.");
  } else {
    say("  Setup code:  made on an earlier run, so it is not shown again.");
    say("               Lost it, and nobody has claimed the room yet? Run: node scripts/install.mjs --new-setup-code");
  }
  say("");
  say("Next: open the address and follow \"After it's installed\" in README.md.");
  process.exit(ok ? 0 : 1);
}

main().catch(function (e) { stop("something unexpected went wrong; run this again, and it picks up where it stopped.", String(e && e.stack || e)); });
