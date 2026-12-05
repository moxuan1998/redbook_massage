const { request } = require("../../utils/api")
const { CATEGORY, METHOD, yuan } = require("../../utils/format")

Page({
  data: {
    amount: "",
    note: "",
    category: "supplies",
    method: "cash",
    error: "",
    rows: [],
    categories: Object.keys(CATEGORY).map((key) => ({ key, label: CATEGORY[key] })),
    methods: Object.keys(METHOD).map((key) => ({ key, label: METHOD[key] })),
  },
  onShow() {
    this.load()
  },
  load() {
    request("/api/expenses").then((data) => {
      this.setData({
        rows: data.expenses
          .filter((row) => !row.voidedAt)
          .map((row) => ({ id: row.id, label: CATEGORY[row.category] || row.category, amount: yuan(row.amountCents), note: row.note })),
      })
    })
  },
  onAmount(event) { this.setData({ amount: event.detail.value }) },
  onNote(event) { this.setData({ note: event.detail.value }) },
  pickCategory(event) { this.setData({ category: event.currentTarget.dataset.key }) },
  pickMethod(event) { this.setData({ method: event.currentTarget.dataset.key }) },
  save() {
    request("/api/expenses", "POST", {
      category: this.data.category,
      method: this.data.method,
      amount: this.data.amount,
      note: this.data.note,
    })
      .then(() => {
        this.setData({ amount: "", note: "" })
        this.load()
      })
      .catch((err) => this.setData({ error: err.message }))
  },
})
