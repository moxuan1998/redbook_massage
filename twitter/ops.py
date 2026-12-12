"""舒沐里 X 运营：离线复盘，不访问平台。"""
import argparse
import csv
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent
HISTORY = ROOT / "account-history/old.csv"
PLAN = ROOT / "experiments/round1.csv"
METRICS = ("48h曝光", "48h回复", "48h自回复", "48h有效咨询", "7天预约", "7天付费到店")


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        rows = []
        for row in reader:
            if None in row or None in row.values():
                raise ValueError(f"第 {reader.line_num} 行列数不匹配")
            rows.append({k: v.strip() for k, v in row.items()})
        return rows


def history(rows):
    if len({r["post_id"] for r in rows}) != len(rows):
        raise ValueError("重复帖子 ID")
    own = Counter(r["self_reply_to"] for r in rows if r["kind"] == "self_reply")
    periods = [("09-01", "10-11"), ("10-11", "10-18"), ("10-18", "10-25"),
               ("10-25", "11-01"), ("11-01", "12-01")]
    for start, end in periods:
        group = [r for r in rows if f"2026-{start}" <= r["beijing"] < f"2026-{end}"]
        originals = [r for r in group if r["kind"] == "original"]
        views = [int(r["impressions"]) for r in originals]
        outbound = [int(r["impressions"]) for r in group if r["kind"] == "outbound"]
        external = sum(max(0, int(r["replies"]) - own[r["post_id"]]) for r in originals)
        yield (f"[{start},{end}) 原创 {len(views)} 曝光合计 {sum(views)} "
               f"中位数 {median(views) if views else '—'} 外部回复估计 {external} "
               f"对外回复 {len(outbound)} 条/曝光 {sum(outbound)}")


def normalize(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    return re.sub(r"https?://\S+|#\w+|[\W_]", "", text)


def similar(a, b):
    if a == b:
        return True
    # 连续三字片段的 Dice 系数，仅筛查字面改写。
    x, y = ({s[i:i+3] for i in range(len(s)-2)} for s in (a, b))
    return bool(x and y and 2 * len(x & y) / (len(x) + len(y)) >= 0.65)


def validate(rows):
    for field in ("编号", "帖子ID"):
        values = [r[field] for r in rows if r[field]]
        if len(values) != len(set(values)):
            raise ValueError(f"重复{field}")
    for r in rows:
        label = r["编号"]
        if not label or not r["栏目"] or not r["选题"] or r["形式"] not in ("图片", "视频"):
            raise ValueError(f"{label} 检查编号、栏目、选题和形式")
        if r["帖子ID"]:
            if not re.fullmatch(r"[0-9]+", r["帖子ID"]) or not r["正文"]:
                raise ValueError(f"{label} 已发帖需数字 ID 和正文")
            datetime.strptime(r["发布时间"], "%Y-%m-%d %H:%M")
        elif r["发布时间"] or any(r[k] for k in METRICS):
            raise ValueError(f"{label} 缺少帖子ID")
        for k in METRICS:
            if r[k] and not re.fullmatch(r"[0-9]+", r[k]):
                raise ValueError(f"{label} {k} 应为非负整数或空白")
        if r["48h自回复"] and (not r["48h回复"] or int(r["48h自回复"]) > int(r["48h回复"])):
            raise ValueError(f"{label} 自回复不能超过总回复或缺总数")


def review(rows):
    published = sorted((r for r in rows if r["帖子ID"]), key=lambda r: r["发布时间"])
    recent = published[-20:]
    assets = {r["素材ID"]: r["编号"] for r in published if r["素材ID"]}
    for r in rows:
        label, asset = r["编号"], r["素材ID"]
        if not asset or r["授权核实"] != "是":
            yield f"{label} 缺素材或未核实授权"
        if r["帖子ID"]:
            continue
        if asset in assets:
            yield f"{label} 重复素材：{assets[asset]}"
        if asset:
            assets[asset] = label
        text = normalize(r["正文"])
        if not text:
            yield f"{label} 待写正文"
            continue
        for prev in recent:
            if similar(text, normalize(prev["正文"])):
                yield f"{label} 文案近似：{prev['编号']}"
        recent.append(r)


def report(rows):
    groups = defaultdict(list)
    for r in sorted(rows, key=lambda r: r["发布时间"]):
        if r["帖子ID"]:
            groups[r["栏目"]].append(r)
    if not groups:
        yield "尚无已发布记录，不推断转化。"
    for name, group in groups.items():
        def total(key):
            values = [int(r[key]) for r in group if r[key]]
            return f"{sum(values) if values else '—'}（已填{len(values)}/{len(group)}）"

        views = [int(r["48h曝光"]) for r in group if r["48h曝光"]]
        replies = [int(r["48h回复"]) - int(r["48h自回复"]) for r in group
                   if r["48h回复"] and r["48h自回复"]]
        yield (f"{name} 48h曝光中位数 {median(views) if views else '—'}（已填{len(views)}/{len(group)}） "
               f"外部回复估计 {sum(replies) if replies else '—'}（已填{len(replies)}/{len(group)}） "
               f"有效咨询 {total('48h有效咨询')} 预约 {total('7天预约')} 付费到店 {total('7天付费到店')}")
        last = [r["48h曝光"] for r in group[-3:]]
        if len(last) == 3 and all(last) and int(last[0]) > int(last[1]) > int(last[2]):
            yield f"暂停复盘：{name} 最近三篇曝光递减，先核对咨询与到店，不能据此判定限流。"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["history", "check", "report"])
    parser.add_argument("file", nargs="?", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "history":
            if args.file:
                parser.error("history 只使用固定老号快照")
            print(*history(read(HISTORY)), sep="\n")
            return 0
        rows = read(args.file or PLAN)
        if not rows or set(rows[0]) != set(read(PLAN)[0]):
            parser.error("缺少计划或表头与 round1.csv 不一致")
        validate(rows)
        if args.command == "check":
            issues = list(review(rows))
            print("\n".join(issues) or "初筛通过，仍需逐条人工确认。")
            return int(bool(issues))
        print(*report(rows), sep="\n")
        return 0
    except (OSError, ValueError, csv.Error) as error:
        parser.error(str(error))


if __name__ == "__main__":
    raise SystemExit(main())
