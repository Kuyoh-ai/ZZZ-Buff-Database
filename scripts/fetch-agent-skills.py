# HoYoWiki(ZZZ)の公開 API から全エージェントのスキル倍率(ダメージ倍率・ブレイク倍率 Lv.1〜16)を取得し、
# src/data/skills/<characterId>.json を生成する。
# 実行: python scripts/fetch-agent-skills.py [--cache <dir>] [--only <characterId>] [--out <dir>]
#   --cache: <dir>/<id>.json(entry_page の data.page)があれば再利用し、無ければ取得して保存する
#   --only : 指定キャラのみ処理 / --out: 出力先ディレクトリ(既定 src/data/skills)
#   HoYoWiki の転記ミスは等差数列(Lv1〜16)への当てはめで補正し、補正内容を corrected に記録する。
#   行の id は出力先の既存ファイルから (タブ名, 見出し, 元のラベル, 同じ組の何番目か) で引き継ぐ。新しい行は未使用の番号を受け取り、
#   既存の id が別の行を指すことはない(保存済みのパーティの行 id が変わらないように)。消えた行の id は最後に一覧表示する。
import sys, os, io, json, re, time, html, argparse
import urllib.request

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API_STATIC = "https://sg-act-public-api-static.hoyolab.com/hoyowiki/zzz/wapi"
HEADERS = {
    "x-rpc-wiki_app": "zzz",
    "x-rpc-language": "ja-jp",
    "referer": "https://wiki.hoyolab.com/",
    "origin": "https://wiki.hoyolab.com",
    "user-agent": "Mozilla/5.0",
}
LV = 16

ap = argparse.ArgumentParser()
ap.add_argument("--cache")
ap.add_argument("--only")
ap.add_argument("--out", default=os.path.join(ROOT, "src/data/skills"))
args = ap.parse_args()


def strip(s):
    return html.unescape(re.sub(r"<[^>]+>", "", str(s))).strip()


def fetch_page(eid):
    req = urllib.request.Request(f"{API_STATIC}/entry_page?entry_page_id={eid}", headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as r:
        d = json.loads(r.read().decode("utf8"))
    if d.get("retcode") != 0:
        raise RuntimeError(f"{eid}: {d.get('retcode')} {d.get('message')}")
    return d["data"]["page"]


def get_page(cid, eid):
    fn = os.path.join(args.cache, f"{cid}.json") if args.cache else None
    if fn and os.path.exists(fn):
        return json.load(open(fn, encoding="utf8"))
    pg = fetch_page(eid)
    if fn:
        os.makedirs(args.cache, exist_ok=True)
        with open(fn, "w", encoding="utf8") as f:
            f.write(json.dumps(pg, ensure_ascii=False))
    time.sleep(0.25)
    return pg


def talent_groups(pg):
    for m in pg.get("modules", []):
        for c in m.get("components", []):
            if c.get("component_id") == "agent_talent":
                out = []
                for g in json.loads(c.get("data") or "{}").get("list", []):
                    rows = [(strip(a.get("key")), [strip(v) for v in (a.get("values") or [])]) for a in (g.get("attributes") or [])]
                    out.append((strip(g.get("title")), rows))
                return out
    return []


def parse_val(s):
    """'38.9% + 9%*3' 等の表記を数値(%)に。解釈不能なら None"""
    t = s.replace(" ", "").replace("　", "").replace(",", "")
    t = re.sub(r"\.{2,}", ".", t)
    t = re.sub(r"%{2,}", "%", t)
    t = re.sub(r"(?<=\d)\.(?=[%*×xX+]|$)", "", t)  # '150.9%.' '328.%*3' のような小数点の余り
    t = t.rstrip(".")
    if not t:
        return None
    total = 0.0
    for term in t.split("+"):
        m = re.fullmatch(r"(\d+(?:\.\d+)?)%?(?:[*×xX](\d+)%?)?", term)
        if not m:
            return None
        total += float(m.group(1)) * (int(m.group(2)) if m.group(2) else 1)
    return round(total, 1)


def fit_line(vals):
    """等差数列への当てはめ。(inlier 数, a, step, inlier 添字) を返す"""
    idx = [i for i, v in enumerate(vals) if v is not None]
    best = (0, 0.0, 0.0, [])
    for p in range(len(idx)):
        for q in range(p + 1, len(idx)):
            i, j = idx[p], idx[q]
            step = (vals[j] - vals[i]) / (j - i)
            a = vals[i] - step * i
            inl = [k for k in idx if abs(vals[k] - (a + step * k)) <= 0.11]
            if len(inl) > best[0]:
                best = (len(inl), a, step, inl)
    n, a, step, inl = best
    if n >= 2:  # 外れ値を除いた最小二乗で再推定(アンカー値の丸め誤差を減らす)
        mx = sum(inl) / n
        my = sum(vals[k] for k in inl) / n
        sxx = sum((k - mx) ** 2 for k in inl)
        if sxx > 0:
            step = sum((k - mx) * (vals[k] - my) for k in inl) / sxx
            a = my - step * mx
    return n, a, step, inl


def correct(vals, raws):
    """(補正後 vals, corrected リスト, irregular か) を返す"""
    if sum(v is not None for v in vals) < 12:
        return vals, [], False
    n, a, step, _ = fit_line(vals)
    if n < 12:
        return vals, [], True
    out, rec = list(vals), []
    for k, v in enumerate(vals):
        if v is None:
            continue
        line = a + step * k
        if abs(v - line) > 0.15:
            out[k] = round(line, 1)
            rec.append({"lv": k + 1, "from": raws[k], "to": out[k]})
    return out, rec, False


KIND_BY_PREFIX = {
    "通常攻撃": "basic", "ダッシュ攻撃": "dash", "回避反撃": "dodge_counter", "特殊スキル": "special",
    "強化特殊スキル": "ex_special", "連携スキル": "chain", "終結スキル": "ultimate", "クイック支援": "quick_assist",
    "パリィ支援": "parry_assist", "回避支援": "evasive_assist", "支援突撃": "assist_followup",
}
KIND_BY_GROUP = {"通常攻撃": "basic", "特殊スキル": "special", "連携スキル": "chain", "コアスキル": "core"}
ELEMENTS = [("物理", "physical"), ("炎", "fire"), ("氷", "ice"), ("電気", "electric"), ("エーテル", "ether"), ("風", "wind")]


def kind_of(group, heading):
    """(kind, 見出し接頭辞で決まったか)"""
    pre = heading.split("：")[0].strip() if "：" in heading else ""
    if pre in KIND_BY_PREFIX:  # 強化特殊スキル は完全一致なので 特殊スキル と混同しない
        return KIND_BY_PREFIX[pre], True
    return KIND_BY_GROUP.get(group, "other"), False


def element_hint(*texts):
    """括弧の中身が属性名そのもの(「物理」「エーテル属性」など)のときだけ属性とみなす。
    部分一致だと「燼風発動時」(真斗。燼風は状態名で、ダメージは炎属性)の「風」を拾ってしまう"""
    for t in texts:
        for inner in re.findall(r"[(（]([^)）]*)[)）]", t):
            for jp, en in ELEMENTS:
                if inner.strip() in (jp, f"{jp}属性"):
                    return en
    return None


# HoYoWiki の日本語ページに英語のまま残っている行見出し(セヴェリアン 強化特殊、サンブリンガー 終結など)の読み替え
EN_KEYS = [
    ("Combo Skill ", "コンボ"), ("Wind Blade Max ", "風刃(最大)"),
    ("DMG Multiplier", "ダメージ倍率"), ("Daze Multiplier", "ブレイク倍率"),
]


def ja_key(key):
    for en, ja in EN_KEYS:
        key = key.replace(en, ja)
    return key


def is_heading(key, vals):
    if not key:
        return False
    return all(v == "" for v in vals) or all(re.fullmatch(r"Lv\.\d+", v) for v in vals)


def norm16(vals, rep, ctx):
    if len(vals) != LV:
        rep["badlen"].append(f"{ctx}: {len(vals)} values")
        vals = (vals + [""] * LV)[:LV]
    return vals


def load_prev_ids(cid):
    """出力先の既存ファイルから (group, heading, rawLabel, 出現順) -> id の対応を作る"""
    fn = os.path.join(args.out, f"{cid}.json")
    if not os.path.exists(fn):
        return {}
    prev, seen = {}, {}
    for e in json.load(open(fn, encoding="utf8"))["skills"]:
        base = (e["group"], e["heading"], e["rawLabel"])
        seen[base] = seen.get(base, 0) + 1
        prev[base + (seen[base],)] = e["id"]
    return prev


def build(cid, info, pg, rep):
    skills, n = [], 0
    prev = load_prev_ids(cid)
    used = set(prev.values())
    next_no = max([int(re.search(r"_s(\d+)$", i).group(1)) for i in used] or [0])
    seen = {}

    def assign_id(group, heading, raw):
        nonlocal next_no
        base = (group, heading, raw)
        seen[base] = seen.get(base, 0) + 1
        old = prev.get(base + (seen[base],))
        if old:
            return old
        next_no += 1
        new = f"{cid}_s{next_no:02d}"
        rep["new_ids"].append(f"{new} = {group} / {heading} / {raw}")
        return new

    for gtitle, rows in talent_groups(pg):
        heading = ""
        entries = []  # (heading, dazekey, entry)
        for key, vals in rows:
            if not key and all(v == "" for v in vals):
                continue
            key = ja_key(key)
            if is_heading(key, vals):
                heading = key
                continue
            if "ダメージ倍率" in key:
                n += 1
                ctx = f"{cid} {heading} {key}"
                vals = norm16(vals, rep, ctx)
                nums = []
                for v in vals:
                    p = parse_val(v)
                    nums.append(p)
                    if p is None and v not in ("", "-", "確認中"):
                        rep["unparsable"].append(f"{ctx}: {v!r}")
                fixed, rec, irr = correct(nums, vals)
                if irr:
                    rep["irregular"].append(f"{ctx}: {nums}")
                rep["corrected"].extend((cid, heading, key, r["lv"], r["from"], r["to"]) for r in rec)
                label = re.sub(r"ダメージ倍率$", "", key).strip() or (heading.split("：", 1)[-1] if heading else gtitle)
                kind, _ = kind_of(gtitle, heading)
                e = {
                    "id": assign_id(gtitle, heading, key) if prev else f"{cid}_s{n:02d}", "group": gtitle, "heading": heading, "kind": kind,
                    "label": label, "rawLabel": key, "dmg": fixed,
                }
                eh = element_hint(key, heading)
                if eh:
                    e["elementHint"] = eh
                if rec:
                    e["corrected"] = rec
                if all(v is None for v in fixed):  # 全レベル値なし(スキーマ上 dmg は 1 つ以上必須)なので出力しない。id は欠番になる
                    rep["dropped"].append(f"{ctx} (id {e['id']})")
                    continue
                if any(v is None for v in fixed):
                    rep["nulls"].append(f"{ctx}: {sum(v is None for v in fixed)} null")
                    e["note"] = "確認中"
                entries.append((heading, key.replace("ダメージ倍率", "ブレイク倍率"), e))
                skills.append(e)
            elif "ブレイク倍率" in key:
                vals = norm16(vals, rep, f"{cid} {heading} {key}")
                for h, dk, e in entries:
                    if h == heading and dk == key and "daze" not in e:
                        e["daze"], _, _ = correct([parse_val(v) for v in vals], vals)
                        break
    order = ["id", "group", "heading", "kind", "label", "rawLabel", "dmg", "daze", "elementHint", "corrected", "note"]
    skills = [{k: e[k] for k in order if k in e} for e in skills]
    kept = {e["id"] for e in skills}
    rep["removed_ids"].extend(f"{i} = {' / '.join(k[:3])}" for k, i in prev.items() if i not in kept)
    return {
        "characterId": cid, "nameJa": info["nameJa"], "entryId": info["entryId"],
        "sourceUrl": f"https://wiki.hoyolab.com/pc/zzz/entry/{info['entryId']}?lang=ja-jp",
        "skills": skills,
    }


stats = json.load(open(os.path.join(ROOT, "src/data/agent_stats.json"), encoding="utf8"))
os.makedirs(args.out, exist_ok=True)
rep = {"corrected": [], "irregular": [], "unparsable": [], "nulls": [], "badlen": [], "dropped": [], "new_ids": [], "removed_ids": []}
kinds, total, files = {}, 0, 0
review = []
for cid, info in stats.items():
    if args.only and cid != args.only:
        continue
    pg = get_page(cid, info["entryId"])
    data = build(cid, info, pg, rep)
    if not data["skills"]:
        print(f"WARN {cid}: no damage rows")
    for e in data["skills"]:
        kinds[e["kind"]] = kinds.get(e["kind"], 0) + 1
        if e["kind"] in ("other", "core"):
            review.append(f"{cid} [{e['group']}] {e['heading']!r} -> {e['kind']}")
    total += len(data["skills"])
    with open(os.path.join(args.out, f"{cid}.json"), "w", encoding="utf8", newline="\n") as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    files += 1

print(f"wrote {files} files to {args.out}: {total} damage rows")
print("per-kind:", json.dumps(kinds, ensure_ascii=False, sort_keys=True))
for title, lst in (
    ("corrected", [f"{c} | {h} | {k} | Lv{lv} {fr} -> {to}" for c, h, k, lv, fr, to in rep["corrected"]]),
    ("irregular rows", rep["irregular"]), ("unparsable values", rep["unparsable"]),
    ("rows with nulls", rep["nulls"]), ("dropped all-null rows", rep["dropped"]), ("bad length", rep["badlen"]),
    ("headings in other/core", sorted(set(review))),
    ("new row ids (既存ファイルに無かった行)", rep["new_ids"]), ("removed row ids (既存ファイルにあって今回無い行)", rep["removed_ids"]),
):
    print(f"--- {title}: {len(lst)}")
    for x in lst:
        print("  ", x)
