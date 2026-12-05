Component({
  properties: { current: { type: String, value: "" } },
  data: { items: [] },
  lifetimes: {
    attached() {
      const role = wx.getStorageSync("role")
      const items =
        role === "tech"
          ? [{ path: "/pages/mine/mine", label: "我的提成" }]
          : [
              { path: "/pages/rooms/rooms", label: "房间" },
              { path: "/pages/appointments/appointments", label: "预约" },
              { path: "/pages/today/today", label: "今日" },
              { path: "/pages/expense/expense", label: "开支" },
              { path: "/pages/mine/mine", label: "我的" },
            ]
      this.setData({ items })
    },
  },
  methods: {
    go(event) {
      const path = event.currentTarget.dataset.path
      if (path === this.data.current) return
      wx.redirectTo({ url: path })
    },
  },
})
