const api = require('../../utils/api');
const cache = require('../../utils/cache');
const { formatAmount } = require('../../utils/util');

Page({
  data: {
    loading: true,
    stats: { bookCount: 0, totalDays: 0, billCount: 0 },
    shouldPayText: '0.00',
    categories: [],
    maxValue: 0,
    yearlyCategories: [],
    yearlySeries: []
  },

  onLoad() {
    cache.load(
      this,
      [{ key: cache.keys.userStats(), fetch: () => api.getUserStatistics() }],
      (data) => this.applyStats(data)
    );
  },

  applyStats(data) {
    const s = data || {};
    const categories = (s.categories || []).map(c => ({
      ...c,
      valueText: formatAmount(c.value)
    }));
    const maxValue = categories.length > 0
      ? Math.max(...categories.map(c => c.value))
      : 0;
    const yearly = s.yearlyStats || [];
    const yearlyCategories = yearly.map(y => y.year);
    const yearlySeries = yearly.length > 0
      ? [{ name: '年度支出', color: '#38C172', data: yearly.map(y => Number(y.totalAmount || 0)) }]
      : [];

    this.setData({
      stats: {
        bookCount: s.bookCount || 0,
        totalDays: s.totalDays || 0,
        billCount: s.billCount || 0
      },
      shouldPayText: formatAmount(s.totalShouldPay || 0),
      categories,
      maxValue,
      yearlyCategories,
      yearlySeries,
      loading: false
    });
  }
});
