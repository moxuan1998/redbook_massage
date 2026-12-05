const { request } = require("../../utils/api")
const { ROLE } = require("../../utils/format")

Page({
  data: { staff: [], username: "chen", pin: "", error: "", keys: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "c", "0", "b"] },
  onShow() {
    request("/api/auth/staff").then((data) => {
      this.setData({
        staff: data.staff.map((person) => ({ ...person, roleLabel: ROLE[person.role] || person.role })),
      })
    })
  },
  pick(event) {
    this.setData({ username: event.currentTarget.dataset.username, pin: "", error: "" })
  },
  press(event) {
    const key = event.currentTarget.dataset.key
    if (key === "c") return this.setData({ pin: "" })
    if (key === "b") return this.setData({ pin: this.data.pin.slice(0, -1) })
    const pin = (this.data.pin + key).slice(0, 4)
    this.setData({ pin })
    if (pin.length === 4) this.submit(pin)
  },
  submit(pin) {
    request("/api/auth/login", "POST", { username: this.data.username, pin })
      .then((data) => {
        wx.setStorageSync("token", data.token)
        wx.setStorageSync("role", data.user.role)
        wx.setStorageSync("name", data.user.name)
        wx.reLaunch({ url: data.user.role === "tech" ? "/pages/mine/mine" : "/pages/rooms/rooms" })
      })
      .catch((err) => this.setData({ pin: "", error: err.message }))
  },
})
