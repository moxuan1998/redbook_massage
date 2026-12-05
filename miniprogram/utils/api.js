const { apiBase } = require("../config")

function request(path, method = "GET", data) {
  const token = wx.getStorageSync("token")
  return new Promise((resolve, reject) => {
    wx.request({
      url: apiBase + path,
      method,
      data,
      header: {
        "content-type": "application/json",
        Authorization: token ? `Bearer ${token}` : "",
      },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
          return
        }
        if (res.statusCode === 401 && token && path !== "/api/auth/login") {
          wx.removeStorageSync("token")
          wx.reLaunch({ url: "/pages/login/login" })
        }
        reject(new Error((res.data && res.data.error) || "请求失败"))
      },
      fail() {
        reject(new Error("连不上记账服务，请确认电脑上的服务已打开"))
      },
    })
  })
}

module.exports = { request }
