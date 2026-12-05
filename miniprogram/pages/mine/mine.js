const { request } = require("../../utils/api")
const { CLOCK, ROLE, yuan } = require("../../utils/format")

Page({
  data: { name: "", roleLabel: "", isTech: false, clocks: 0, commission: "¥0", lines: [] },
  onShow() {
    const role = wx.getStorageSync("role")
    this.setData({
      name: wx.getStorageSync("name") || "",
      roleLabel: ROLE[role] || "",
      isTech: role === "tech",
    })
    if (role !== "tech") return
    request("/api/me/statement").then((data) => {
      this.setData({
        clocks: data.clocks,
        commission: yuan(data.commissionCents),
        lines: data.lines.map((line, index) => ({
          index,
          roomName: line.roomName,
          name: line.name,
          clock: CLOCK[line.clockType],
          amount: yuan(line.commissionCents),
        })),
      })
    })
  },
  logout() {
    wx.removeStorageSync("token")
    wx.removeStorageSync("role")
    wx.reLaunch({ url: "/pages/login/login" })
  },
})
