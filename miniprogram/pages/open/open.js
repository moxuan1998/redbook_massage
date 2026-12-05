const { request } = require("../../utils/api")
const { yuan } = require("../../utils/format")

function previewOf(service, clockType) {
  if (!service) return ""
  const rate = clockType === "point" ? service.commissionPoint : clockType === "extra" ? service.commissionExtra : service.commissionQueue
  const cents = service.commissionType === "percent" ? Math.round((service.priceCents * rate) / 100) : rate
  return yuan(cents)
}

Page({
  data: { roomId: 0, services: [], techs: [], serviceId: 0, technicianId: 0, clockType: "queue", preview: "", error: "" },
  onLoad(query) {
    this.setData({ roomId: Number(query.roomId) })
    Promise.all([request("/api/services"), request("/api/auth/staff")]).then(([serviceData, staffData]) => {
      this.setData({
        services: serviceData.services.map((item) => ({ ...item, price: yuan(item.priceCents) })),
        techs: staffData.staff.filter((person) => person.role === "tech"),
      })
    })
  },
  pickService(event) {
    const serviceId = Number(event.currentTarget.dataset.id)
    const service = this.data.services.find((item) => item.id === serviceId)
    this.setData({ serviceId, preview: previewOf(service, this.data.clockType) })
  },
  pickTech(event) {
    this.setData({ technicianId: Number(event.currentTarget.dataset.id) })
  },
  pickClock(event) {
    const clockType = event.currentTarget.dataset.clock
    const service = this.data.services.find((item) => item.id === this.data.serviceId)
    this.setData({ clockType, preview: previewOf(service, clockType) })
  },
  submit() {
    request(`/api/rooms/${this.data.roomId}/open`, "POST", {
      serviceId: this.data.serviceId,
      technicianId: this.data.technicianId,
      clockType: this.data.clockType,
    })
      .then((data) => wx.redirectTo({ url: `/pages/order/order?id=${data.order.id}` }))
      .catch((err) => this.setData({ error: err.message }))
  },
})
