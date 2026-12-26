const api = require('../../utils/api');
const cache = require('../../utils/cache');

Page({
  data: {
    isVip: false,
    features: [
      { name: '创建旅行账本', free: '1 本', vip: '无限制' },
      { name: '多人协作与邀请码', free: '支持', vip: '支持' },
      { name: '基础记账与备注', free: '免费开放', vip: '全部支持' },
      { name: '多币种与汇率快照', free: '支持', vip: '支持' },
      { name: '智能分账 / 行程地图', free: '支持', vip: '支持' },
      { name: '不计入分账标记', free: '—', vip: '支持' },
      { name: '导出 Excel 表格', free: '—', vip: '支持' },
      { name: 'AI 拍小票 / 快记', free: '—', vip: '即将上线' }
    ]
  },

  onLoad() {
    const key = cache.keys.profile();
    const cached = cache.get(key);
    if (cached !== undefined) {
      this.setData({ isVip: !!(cached && cached.vip) });
    }
    cache.fetchAndCache(key, () => api.getUserProfile()).then(profile => {
      this.setData({ isVip: !!(profile && profile.vip) });
    }).catch(() => {});
  },

  onContactFeedback() {
    wx.navigateTo({ url: '/pages/feedback/index' });
  }
});
