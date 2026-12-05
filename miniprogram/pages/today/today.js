const { request } = require("../../utils/api")
const { METHOD, yuan } = require("../../utils/format")

Page({
  data: { day: "", received: "", commission: "", expense: "", balance: "", cash: "", methods: [], techs: [], canClose: false },
  onShow() {
    request("/api/today").then((report) => {
      this.setData({
        day: report.from,
        received: yuan(report.receivedCents),
        commission: yuan(report.commissionCents),
        expense: yuan(report.expenseCents),
        balance: yuan(report.balanceCents),
        cash: yuan(report.cashOnHandCents),
        canClose: wx.getStorageSync("role") === "boss" && !report.closed,
        methods: report.byMethod
          .filter((row) => row.receivedCents > 0)
          .map((row) => ({ method: row.method, label: METHOD[row.method] || row.method, amount: yuan(row.receivedCents) })),
        techs: report.byTech.map((tech) => ({ ...tech, amount: yuan(tech.commissionCents) })),
      })
    })
  },
  closeDay() {
    request("/api/day-closes", "POST", {}).then(() => this.onShow())
  },
})
