const { request } = require("../../utils/api")
const { CLOCK, yuan } = require("../../utils/format")

const METHODS = [
  { key: "cash", label: "现金" },
  { key: "wechat", label: "微信" },
  { key: "alipay", label: "支付宝" },
  { key: "meituan", label: "美团" },
  { key: "douyin", label: "抖音" },
  { key: "other", label: "其他" },
]

Page({
  data: { id: 0, order: { lines: [] }, received: "", method: "wechat", note: "", error: "", methods: METHODS },
  onLoad(query) {
    this.setData({ id: Number(query.id) })
    this.load()
  },
  load() {
    request(`/api/orders/${this.data.id}`).then((data) => {
      const order = data.order
      this.setData({
        received: String(order.listCents / 100),
        order: {
          ...order,
          money: yuan(order.status === "paid" ? order.receivedCents : order.listCents),
          lines: order.lines.map((line) => ({
            ...line,
            clock: CLOCK[line.clockType],
            price: yuan(line.priceCents),
            commission: yuan(line.commissionCents),
          })),
        },
      })
    })
  },
  onReceived(event) {
    this.setData({ received: event.detail.value })
  },
  onNote(event) {
    this.setData({ note: event.detail.value })
  },
  pickMethod(event) {
    this.setData({ method: event.currentTarget.dataset.key })
  },
  addExtra() {
    const line = this.data.order.lines[this.data.order.lines.length - 1]
    if (!line) return
    request(`/api/orders/${this.data.id}/lines`, "POST", {
      serviceId: line.serviceId,
      technicianId: line.technicianId,
      clockType: "extra",
    })
      .then(() => this.load())
      .catch((err) => this.setData({ error: err.message }))
  },
  checkout() {
    const amount = this.data.received
    request(`/api/orders/${this.data.id}/checkout`, "POST", {
      received: amount,
      note: this.data.note,
      payments: Number(amount) > 0 ? [{ method: this.data.method, amount }] : [],
    })
      .then(() => wx.navigateBack())
      .catch((err) => this.setData({ error: err.message }))
  },
  voidOrder() {
    wx.showModal({
      title: "撤单",
      editable: true,
      placeholderText: "原因",
      success: (res) => {
        if (!res.confirm) return
        request(`/api/orders/${this.data.id}/void`, "POST", { reason: res.content || "" })
          .then(() => wx.navigateBack())
          .catch((err) => this.setData({ error: err.message }))
      },
    })
  },
})
