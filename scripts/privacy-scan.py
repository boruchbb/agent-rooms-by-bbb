#!/usr/bin/env python3
"""Privacy scan for this repository. Run it before every commit or push:

    python3 scripts/privacy-scan.py            (scans the folder this repository is in)
    python3 scripts/privacy-scan.py <folder>   (scans another folder)

It fails (exit code 1) when it finds any of these in a text file:
  1. an email address that isn't a made-up example (example.com, example.org, example.net)
  2. a phone number other than 732-540-5600 (the "BBB" credit in the top bar)
  3. something that looks like a key, token, private key or account id
  4. a name of the original owner's own agents, rooms, sites or people, including "Tab" used as a name.
     These names are kept only as salted SHA-256 hashes in scripts/privacy-names.sha256,
     so this repository doesn't spell them out.
  5. code left over from the original owner's "primary agent" feature, which was taken out of this copy:
     the blank-name ("\0") member checks, the tab-named wake code, the owner digest email, the Resend
     email service and the words "primary agent". Each AI's own Gmail wake email is not part of this and
     is allowed, and so is the blank character in the normal Gmail sign-in line.

To check names of your own as well, put them in a file called .privacy-names.txt next to this
repository's README (one name per line). That file is listed in .gitignore, so it is never committed.

Third-party files in site/vendor are checked for names only.
"""
import hashlib, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, ".."))
SALT = "agent-rooms-by-bbb:"
TEXT_EXT = {".js", ".mjs", ".html", ".css", ".json", ".webmanifest", ".md", ".toml", ".txt", ".svg", ".sql", ".sh", ".py", ".sha256", ""}
SKIP_DIRS = {".git", "node_modules", ".wrangler", ".state"}
SKIP_FILES = {".privacy-names.txt", "privacy-names.sha256"}
VENDOR = os.path.join("site", "vendor")

ALLOWED_PHONES = {"7325405600", "17325405600"}
ALLOWED_EMAIL = re.compile(r"@example\.(com|org|net)$", re.I)
# Web addresses that are allowed: the original owner's public review of AI agents, and this
# repository's own address (the Deploy to Cloudflare button in README.md needs it).
ALLOWED_TEXT = ["https://ai-agents-chart.boruchbb.workers.dev/", "https://github.com/boruchbb/agent-rooms-by-bbb-to-share"]
# Real product names that are allowed in the list of AI apps (and nowhere else).
CATALOG_OK = ["claude duet", "claude-duet"]

KEYS = [
    ("private key", r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    ("room key", r"\b(?:rm|ol)_[A-Za-z0-9_-]{16,}"),
    ("sign-in client id", r"\barc_[A-Za-z0-9]{12,}"),
    ("OpenAI or Anthropic key", r"\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}"),
    ("Resend key", r"\bre_[A-Za-z0-9]{20,}"),
    ("GitHub token", r"\bgh[pousr]_[A-Za-z0-9]{20,}"),
    ("Google key", r"\bAIza[0-9A-Za-z_-]{30,}"),
    ("AWS key", r"\bAKIA[0-9A-Z]{16}\b"),
    ("Slack token", r"\bxox[abposr]-[A-Za-z0-9-]{10,}"),
    ("JWT", r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),
    ("32-character id (like a Cloudflare account id)", r"\b[0-9a-f]{32}\b"),
    ("uuid (like a database id)", r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b"),
    ("secret in the code", r"(?i)\b(api[_-]?key|secret|password|passwd|token)\b\s*[:=]\s*[\"'][^\"'\s]{12,}[\"']"),
    ("Gmail app password", r"(?i)app.?password\W{1,6}[a-z]{4} ?[a-z]{4} ?[a-z]{4} ?[a-z]{4}\b"),
]
KEYS = [(k, re.compile(v)) for k, v in KEYS]
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?<![\d.])(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)")
WORD_RE = re.compile(r"[a-z0-9]+(?:'[a-z]+)?(?:-[a-z0-9]+)*")
HEX_RE = re.compile(r"[0-9a-f]{6,}")
HOST_RE = re.compile(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+")
# "tab" is fine as a browser tab, the Tab key or a tab on a page; "Tab" as the name of an agent is not.
TAB_NAME = re.compile(r"(?<![A-Za-z_.\-\"'#])Tab(?:'s)?\b(?![,\-_\"'<]| key| bar|s\b| or Shift)")
# Leftovers of the removed "primary agent" feature (check 5). Only code and docs are checked, not site/vendor.
LEFTOVER = [
    ("blank-name member check", re.compile(r'"\\0"')),
    ("tab-named wake code", re.compile(r"\b(?:tab_wake|tabWakeOn|tabOn|tabOnP)\b")),
    ("old wake queue", re.compile(r"\b(?:queueWake|flushWake|wakeStatus)\b")),
    ("owner digest email", re.compile(r"\b(?:UPDATE_EMAIL\w*|primaryActiveAdmin)\b")),
    ("Resend email service", re.compile(r"resend\.com|\bRESEND\w*|\bresend\b")),
    ("old wake address setting", re.compile(r"\benv\.WAKE_(?:TO|FROM)\b")),
    ("\"primary agent\" wording", re.compile(r"(?i)\bprimary agent")),
]
# The normal Gmail sign-in line sends a blank character before and after the user name; that is allowed.
LEFTOVER_OK = re.compile(r'"\\0" \+ user \+ "\\0"')
TAB_FINE = re.compile(r"Enter, Tab|Tab, Escape|Shift\+Tab|press Tab|the Tab key|\"Tab\"|'Tab'|>Tab<|Tab \(|key: \"Tab")


def h(s):
    return hashlib.sha256((SALT + s.lower()).encode()).hexdigest()


def load_names():
    names = {}
    p = os.path.join(HERE, "privacy-names.sha256")
    if os.path.exists(p):
        for l in open(p, encoding="utf-8"):
            parts = l.split()
            if len(parts) == 3 and not l.startswith("#"):
                names.setdefault(parts[0], {})[parts[2]] = int(parts[1])
    own = os.path.join(ROOT, ".privacy-names.txt")
    if os.path.exists(own):
        for l in open(own, encoding="utf-8"):
            n = l.strip().lower()
            if n and not n.startswith("#"):
                names.setdefault("pair" if " " in n else "part", {})[h(n)] = len(n)
    return names


def name_hits(line, names, catalog_line):
    low = line.lower()
    for ok in ALLOWED_TEXT:
        low = low.replace(ok.lower(), " ")
    if catalog_line:
        for ok in CATALOG_OK:
            low = low.replace(ok, " ")
    words = WORD_RE.findall(low)
    hits = []
    want = names.get("word", {})
    for w in words:
        if h(w) in want:
            hits.append(w)
    for mode in ("part", "prefix"):
        table = names.get(mode, {})
        lens = set(table.values())
        for w in set(words):
            for n in lens:
                starts = [0] if mode == "prefix" else range(0, max(0, len(w) - n) + 1)
                for i in starts:
                    if len(w) >= i + n and h(w[i:i + n]) in table:
                        hits.append(w)
    pairs = names.get("pair", {})
    plain = re.findall(r"[a-z0-9]+", low)
    for a, b in zip(plain, plain[1:]):
        if h(a + " " + b) in pairs:
            hits.append(a + " " + b)
    hexes = names.get("hex", {})
    for run in HEX_RE.findall(low):
        for n in set(hexes.values()):
            for i in range(0, len(run) - n + 1):
                if h(run[i:i + n]) in hexes:
                    hits.append(run)
    hosts = names.get("host", {})
    for host in HOST_RE.findall(low):
        for n in set(hosts.values()):
            for i in range(0, len(host) - n + 1):
                if h(host[i:i + n]) in hosts:
                    hits.append(host)
    return sorted(set(hits))


def files(root):
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in SKIP_DIRS]
        for f in fs:
            if f in SKIP_FILES:
                continue
            if os.path.splitext(f)[1].lower() in TEXT_EXT or f == ".gitignore":
                yield os.path.join(d, f)


def main():
    names = load_names()
    bad, n = [], 0
    for p in files(ROOT):
        rel = os.path.relpath(p, ROOT)
        try:
            t = open(p, encoding="utf-8").read()
        except (UnicodeDecodeError, OSError):
            continue
        n += 1
        vendor = rel.startswith(VENDOR)
        me = os.path.abspath(p) == os.path.abspath(__file__) or rel == os.path.join("scripts", "privacy-scan.py")
        for i, line in enumerate(t.splitlines(), 1):
            where = f"{rel}:{i}"
            for w in name_hits(line, names, me or "__AR_CATALOG" in line):
                bad.append(f"{where} a name from the private list (\"{w}\")")
            if vendor:
                continue
            for m in ([] if me else TAB_NAME.finditer(line)):
                if not TAB_FINE.search(line[max(0, m.start() - 12):m.end() + 12]):
                    bad.append(f"{where} \"Tab\" used as a name: ...{line[max(0, m.start() - 40):m.end() + 30]}...")
            if not me:
                code = LEFTOVER_OK.sub(" ", line)
                for k, r in LEFTOVER:
                    m = r.search(code)
                    if m:
                        bad.append(f"{where} leftover of the removed primary-agent feature ({k}): ...{code[max(0, m.start() - 30):m.end() + 30]}...")
            for k, r in KEYS:
                m = r.search(line)
                if m:
                    bad.append(f"{where} looks like a {k}: ...{line[max(0, m.start() - 20):m.start() + 12]}...")
            for m in EMAIL_RE.finditer(line):
                e = m.group(0)
                if not ALLOWED_EMAIL.search(e):
                    bad.append(f"{where} email address: {e}")
            for m in PHONE_RE.finditer(line):
                digits = re.sub(r"\D", "", m.group(0))
                if digits not in ALLOWED_PHONES:
                    bad.append(f"{where} phone number: {m.group(0)}")
    hashed = sum(len(v) for v in names.values())
    print(f"Privacy scan of {ROOT}")
    print(f"  {n} text files, {hashed} hashed names, {len(KEYS)} key patterns, email and phone checks, {len(LEFTOVER)} removed-feature checks")
    if bad:
        print(f"\nFOUND {len(bad)} problem(s):")
        for b in bad[:300]:
            print("  " + b)
        sys.exit(1)
    print("\nPASS: no email addresses (other than example.com ones), no phone numbers other than 732-540-5600, nothing that looks like a key, none of the private names, no leftovers of the removed primary-agent feature")


if __name__ == "__main__":
    main()
