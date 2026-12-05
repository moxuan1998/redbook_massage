const { request } = require("../../utils/api")
const { CLOCK, yuan } = require("../../utils/format")

const STATUS = { booked: "待到店", in_service: "服务中", done: "已结", cancelled: "已取消" }

function clockLabel(iso) {
  const text = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso))
  return text
}

Page({
  data: {
    rows: [],
    error: "",
    creating: false,
    startingId: 0,
    idleRooms: [],
    services: [],
    techs: [],
    serviceId: 0,
    technicianId: 0,
    clockType: "point",
    guestName: "",
    day: "",
    time: "15:00",
  },
  onShow() {
    if (wx.getStorageSync("role") === "tech") {
      wx.reLaunch({ url: "/pages/mine/mine" })
      return
    }
    if (!wx.getStorageSync("token")) {
      wx.reLaunch({ url: "/pages/login/login" })
      return
    }
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
    this.setData({ day })
    this.load()
  },
  load() {
    request("/api/appointments")
      .then((data) => {
        this.setData({
          rows: data.appointments.map((row) => ({
            id: row.id,
            title: `${clockLabel(row.startAt)} · ${row.technicianName}`,
            sub: `${row.serviceName} · ${CLOCK[row.clockType]} · ${row.durationMin} 分钟 · ${yuan(row.priceCents)}${row.guestName ? " · " + row.guestName : ""}`,
            status: row.status,
            statusLabel: STATUS[row.status] || row.status,
            orderId: row.orderId || 0,
          })),
        })
      })
      .catch((err) => this.setData({ error: err.message }))
  },
  openCreate() {
    Promise.all([request("/api/services"), request("/api/auth/staff")]).then(([services, staff]) => {
      this.setData({
        creating: true,
        services: services.services,
        techs: staff.staff.filter((person) => person.role === "tech"),
      })
    })
  },
  closeCreate() {
    this.setData({ creating: false })
  },
  onGuest(event) {
    this.setData({ guestName: event.detail.value })
  },
  onDay(event) {
    this.setData({ day: event.detail.value })
  },
  onTime(event) {
    this.setData({ time: event.detail.value })
  },
  pickService(event) {
    this.setData({ serviceId: Number(event.currentTarget.dataset.id) })
  },
  pickTech(event) {
    this.setData({ technicianId: Number(event.currentTarget.dataset.id) })
  },
  pickClock(event) {
    this.setData({ clockType: event.currentTarget.dataset.clock })
  },
  save() {
    const { serviceId, technicianId, clockType, day, time, guestName } = this.data
    request("/api/appointments", "POST", { serviceId, technicianId, clockType, day, time, guestName })
      .then(() => {
        this.setData({ creating: false, error: "" })
        this.load()
      })
      .catch((err) => this.setData({ error: err.message }))
  },
  cancel(event) {
    const id = event.currentTarget.dataset.id
    request(`/api/appointments/${id}/cancel`, "POST", {})
      .then(() => this.load())
      .catch((err) => this.setData({ error: err.message }))
  },
  begin(event) {
    const id = Number(event.currentTarget.dataset.id)
    request("/api/rooms").then((data) => {
      this.setData({
        startingId: id,
        idleRooms: data.rooms.filter((room) => !room.order).map((room) => ({ id: room.id, name: room.name })),
      })
    })
  },
  start(event) {
    const roomId = event.currentTarget.dataset.room
    const body = roomId ? { roomId: Number(roomId) } : { roomId: null }
    request(`/api/appointments/${this.data.startingId}/start`, "POST", body)
      .then((data) => {
        wx.navigateTo({ url: `/pages/order/order?id=${data.order.id}` })
      })
      .catch((err) => this.setData({ error: err.message }))
  },
  goOrder(event) {
    wx.navigateTo({ url: `/pages/order/order?id=${event.currentTarget.dataset.id}` })
  },
})
