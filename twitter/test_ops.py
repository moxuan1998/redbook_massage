import unittest

import ops


class Operations(unittest.TestCase):
    def setUp(self):
        self.plan = ops.read(ops.PLAN)

    def test_snapshot(self):
        rows = ops.read(ops.HISTORY)
        self.assertEqual(len(rows), 122)
        periods = list(ops.history(rows))
        self.assertIn("中位数 171 外部回复估计 1", periods[2])
        self.assertIn("中位数 20.5 外部回复估计 0 对外回复 51 条/曝光 219", periods[3])

    def test_unconfirmed_plan(self):
        ops.validate(self.plan)
        self.assertEqual(len(self.plan), 12)
        self.assertEqual(len(list(ops.review(self.plan))), 24)
        self.assertIn("尚无", next(ops.report(self.plan)))

    def test_rewrite_and_asset(self):
        a, b = self.plan[:2]
        a.update(授权核实="是", 素材ID="clip1", 正文="从古城入口走到前台，需要拐几个弯？ #大理")
        b.update(授权核实="是", 素材ID="clip1", 正文="从古城入口走到前台需要拐几次弯？ #旅行")
        self.assertEqual(list(ops.review([a])), [])
        self.assertEqual(list(ops.review([b])), [])
        self.assertIn("重复素材", list(ops.review([a, b]))[0])
        self.assertIn("文案近似", list(ops.review([a, b]))[1])

    def test_metrics(self):
        rows = self.plan[:3]
        for i, row in enumerate(rows):
            row.update(栏目="旅行", 帖子ID=str(i+1), 发布时间=f"2026-12-1{i} 12:00", 正文=row["选题"])
            row["48h曝光"] = str(2-i)
        rows[0].update({"48h回复": "5", "48h自回复": "4", "48h有效咨询": "0"})
        ops.validate(rows)
        out = list(ops.report(rows[::-1]))
        self.assertIn("外部回复估计 1（已填1/3）", out[0])
        self.assertIn("有效咨询 0（已填1/3）", out[0])
        self.assertIn("付费到店 —", out[0])
        self.assertIn("暂停复盘", out[1])
        rows[1]["48h曝光"] = ""
        self.assertEqual(len(list(ops.report(rows))), 1)
        for key, value in (("帖子ID", "2"), ("48h自回复", "6"), ("7天预约", "-1")):
            with self.subTest(key=key), self.assertRaises(ValueError):
                ops.validate([{**rows[0], key: value}, *rows[1:]])
