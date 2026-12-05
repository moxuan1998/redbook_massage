const { request } = require("../../utils/api")
const { CLOCK, yuan, elapsed } = require("../../utils/format")

Page({
  data: { rooms: [], received: "—", busy: 0, error: "" },
  onShow() {
    if (wx.getStorageSync("role") === "tech") {
      wx.reLaunch({ url: "/pages/mine/mine" })
      return
    }
    if (!wx.getStorageSync("token")) {
      wx.reLaunch({ url: "/pages/login/login" })
      return
    }
    this.load()
  },
  load() {
    Promise.all([request("/api/rooms"), request("/api/today")])
      .then(([roomData, today]) => {
        const rooms = roomData.rooms.map((room) => {
          const line = room.order && room.order.lines[0]
          return {
            id: room.id,
            name: room.name,
            orderId: room.order ? room.order.id : 0,
            order: Boolean(room.order),
            summary: line ? `${line.technicianName} · ${line.name}` : "空闲",
            sub: line ? `${CLOCK[line.clockType]} · ${elapsed(room.order.openedAt)}` : "",
          }
        })
        this.setData({
          rooms,
          busy: rooms.filter((room) => room.order).length,
          received: yuan(today.receivedCents),
        })
      })
      .catch((err) => this.setData({ error: err.message }))
  },
  openRoom(event) {
    const id = event.currentTarget.dataset.id
    const orderId = Number(event.currentTarget.dataset.order)
    if (orderId) wx.navigateTo({ url: `/pages/order/order?id=${orderId}` })
    else wx.navigateTo({ url: `/pages/open/open?roomId=${id}` })
  },
})
