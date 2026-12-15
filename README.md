# 舒沐里 SPA｜X 冷启动工作区

当前只做大理古城门店的 X 获客。当前助手按[运营手册](twitter/operations.md)直接使用[同行研究](x-research.md)和[公开样本](x-sample.csv)，无需切换模型。研究不等于获准发布。

先读[老号复盘](twitter/account-history/README.md)与[运营规则](AGENTS.md)。第一轮用 [12 个选题](twitter/experiments/round1.csv)探索本地需求；第二轮再做路线和时间的配对实验。工具只读本地 CSV，无需账号、依赖包或 API 密钥，不会发帖。

## 从根目录运行（Python 3.10+）

```sh
python3 twitter/ops.py history
mkdir -p twitter/local
cp -n twitter/experiments/round1.csv twitter/local/posts.csv
python3 twitter/ops.py check twitter/local/posts.csv
python3 twitter/ops.py report twitter/local/posts.csv
```

1. 用 UTF-8 CSV 编辑本地副本，不改模板。编号与帖子 ID 均按文本保存，避免长整数丢失精度。每行一帖；素材 ID 用稳定编号，对应本地原片或图片组，不用临时下载链接。核实授权后填「是」。保留已发记录供后续查重，每轮新增唯一编号。
2. `check` 返回 1 表示有待补项，初始 12 条均未备稿属正常情况。按编号处理提示；成功返回 0，表格错误返回 2。检查本表素材 ID、待发稿之间及与最近 20 条已发正文的字面重复（去链接、标签、标点后，三字片段 Dice ≥ 0.65）。未录入的历史内容、换 ID 的同一视频和语义重复仍需人工核对。
3. 人工发布后填帖子 ID 和北京时间 `YYYY-MM-DD HH:MM`。48 小时记录曝光、总回复、其中自回复和有效咨询人数；7 天补预约及付费到店人数。顾客按首次可确认的来源去重，无法归因的不分摊。只填汇总。**空白表示未采集，0 表示确认为零**，不要提前填零。
4. `report` 只统计已发布行，按栏目汇总并显示各指标已填篇数。比较前核对采集窗口、缺失量和篇数。`history` 单独复算老号，时间区间含起日不含止日。测试：`python3 -m unittest discover -s twitter -v`。

样本是 2026-12-12（北京时间）的静态快照，不是实时接口。新一轮另存快照，不覆盖基线。仅保存公开帖链接和指标；私信、授权信息、客人资料及视频原件不进仓库。
