const api = require('../../utils/api');
const cache = require('../../utils/cache');

Page({
  data: {
    currencies: [{ code: 'CNY', name: '人民币' }],
    currencyLabels: ['人民币 CNY'],
    currencyIndex: 0,
    defaultCurrencyLabel: '人民币 CNY'
  },

  onLoad() {
    let saved = 'CNY';
    try {
      saved = wx.getStorageSync('defaultCurrency') || 'CNY';
    } catch (e) {}

    const ratesKey = cache.keys.exchangeRates();
    const cached = cache.get(ratesKey);
    if (cached) this.applyCurrencies(cached, saved);
    cache.fetchAndCache(ratesKey, () => api.getExchangeRates())
      .then(data => this.applyCurrencies(data, saved))
      .catch(() => {});
  },

  applyCurrencies(data, saved) {
    const list = (data && data.currencies) || [];
    if (!list.length) return;
    const idx = Math.max(0, list.findIndex(c => c.code === saved));
    const labels = list.map(c => `${c.name} ${c.code}`);
    this.setData({
      currencies: list,
      currencyLabels: labels,
      currencyIndex: idx,
      defaultCurrencyLabel: labels[idx]
    });
  },

  onCurrencyChange(e) {
    const idx = Number(e.detail.value) || 0;
    const cur = this.data.currencies[idx];
    if (!cur) return;
    try {
      wx.setStorageSync('defaultCurrency', cur.code);
    } catch (e) {}
    this.setData({
      currencyIndex: idx,
      defaultCurrencyLabel: this.data.currencyLabels[idx]
    });
    wx.showToast({ title: `默认币种已设为 ${cur.code}`, icon: 'success' });
  },

  onClearCache() {
    cache.clear();
    wx.showToast({ title: '缓存已清除', icon: 'success' });
  },

  onFeedback() {
    wx.navigateTo({ url: '/pages/feedback/index' });
  },

  onAbout() {
    api.getSystemAbout().then(data => {
      wx.showModal({
        title: '关于好用旅记',
        content: (data && data.about) || '',
        showCancel: false
      });
    }).catch(() => {
      wx.showToast({ title: '获取失败', icon: 'none' });
    });
  }
});
