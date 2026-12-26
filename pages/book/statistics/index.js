const api = require('../../../utils/api');
const cache = require('../../../utils/cache');
const { formatAmount } = require('../../../utils/util');
const { generateSettlementPoster } = require('../../../utils/shareImage');
const { parseBookId, switchBookTab, inviteShare } = require('../../../utils/bookPage');

Page({
  data: {
    bookId: 0,
    book: {},
    totalAmount: '0.00',
    chartData: [],
    categoryStatsData: [],
    maxValue: 0,
    settlements: [],
    settlementRecords: [],
    settlementMode: 'smart',
    currentUserStats: null,
    activeCategoryIndex: -1,
    isVip: false,
    loading: true,
    showTeamPlanPopup: false,
    teamPlan: { transfers: [], totalTransfers: 0, totalAmountText: '0.00' },
    showMoreStatsPopup: false,
    memberStatsRows: [],
    memberChartCategories: [],
    memberChartSeries: [],
    dailyChartCategories: [],
    dailyChartSeries: [],
    dailyAverageText: '0.00',
    budgetText: '',
    budgetUsedPercent: 0,
    poolBalanceText: '0.00',
    showPoolPopup: false,
    poolData: { contributions: [], totalDepositedText: '0.00', totalSpentText: '0.00', balanceText: '0.00' },
    poolMemberLabels: [],
    poolMemberIndex: 0,
    poolAmount: ''
  },

  onChartItemTap(e) {
    const index = e.detail && typeof e.detail.index === 'number' ? e.detail.index : -1;
    this.setData({
      activeCategoryIndex: index === this.data.activeCategoryIndex ? -1 : index
    });
  },

  onCategoryRowTap(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.setData({
      activeCategoryIndex: index === this.data.activeCategoryIndex ? -1 : index
    });
  },

  onBookChange(e) {
    this.setData({ book: e.detail.book });
  },

  onLoad(options) {
    const bookId = parseBookId(options.id);
    if (!bookId) return;
    this.data.bookId = bookId;

    const profileKey = cache.keys.profile();
    const cachedProfile = cache.get(profileKey);
    if (cachedProfile !== undefined) {
      this.setData({ isVip: !!(cachedProfile && cachedProfile.vip) });
    }
    cache.fetchAndCache(profileKey, () => api.getUserProfile()).then(profile => {
      this.setData({ isVip: !!(profile && profile.vip) });
    }).catch(() => {});

    cache.load(this, [
      { key: cache.keys.book(bookId), fetch: () => api.getBook(bookId) },
      { key: cache.keys.statistics(bookId), fetch: () => api.getStatistics(bookId) },
      { key: cache.keys.settlements(bookId, 'smart'), fetch: () => api.getSettlements(bookId, 'smart') },
      { key: cache.keys.settlementRecords(bookId), fetch: () => api.getSettlementRecords(bookId) }
    ], (book, statsData, settlementData, recordsData) => this.applyData(book, statsData, settlementData, recordsData));
  },

  applyData(book, statsData, settlementData, recordsData) {
    const categoryStats = (statsData && statsData.categories) ? statsData.categories : [];
    const total = statsData ? (statsData.totalAmount || 0) : 0;

    const statsDataFormatted = categoryStats.map(item => ({
      ...item,
      valueText: formatAmount(item.value)
    }));

    const maxValue = statsDataFormatted.length > 0
      ? Math.max(...statsDataFormatted.map(item => item.value))
      : 0;

    const cus = (statsData && statsData.currentUserStats) || null;
    const currentUserStats = cus ? {
      ...cus,
      paidText: formatAmount(cus.paid),
      shouldPayText: formatAmount(cus.shouldPay),
      net: cus.net,
      netText: formatAmount(Math.abs(cus.net)),
      netLabel: cus.net >= 0 ? '应收' : '应付',
    } : null;

    const memberStats = (statsData && statsData.memberStats) ? statsData.memberStats : [];
    const memberStatsRows = memberStats.map(m => {
      const net = Number(m.paid || 0) - Number(m.shouldPay || 0);
      return {
        memberId: m.memberId,
        nickname: m.nickname,
        paidText: formatAmount(m.paid || 0),
        shouldPayText: formatAmount(m.shouldPay || 0),
        net,
        netSign: net >= 0 ? '+' : '-',
        netAbsText: formatAmount(Math.abs(net))
      };
    });

    const memberChartCategories = memberStats.map(m => (m.nickname || '').slice(0, 4));
    const memberChartSeries = memberStats.length > 0 ? [
      { name: '已付', color: '#38C172', data: memberStats.map(m => Number(m.paid || 0)) },
      { name: '应付', color: '#FF6B6B', data: memberStats.map(m => Number(m.shouldPay || 0)) }
    ] : [];

    const dailyStats = (statsData && statsData.dailyStats) ? statsData.dailyStats : [];
    const dailyChartCategories = dailyStats.map(d => (d.date || '').slice(5));
    const dailyChartSeries = dailyStats.length > 0
      ? [{ name: '日支出', color: '#38C172', data: dailyStats.map(d => Number(d.amount || 0)) }]
      : [];
    const members = (book && book.members) || [];
    const poolMemberLabels = members.map(m => m.name);

    this.setData({
      book: book || {},
      totalAmount: formatAmount(total),
      chartData: statsDataFormatted,
      categoryStatsData: statsDataFormatted,
      maxValue,
      settlements: this.formatSettlements(settlementData),
      settlementRecords: this.formatRecords(recordsData),
      currentUserStats,
      memberStatsRows,
      memberChartCategories,
      memberChartSeries,
      dailyChartCategories,
      dailyChartSeries,
      dailyAverageText: formatAmount((statsData && statsData.dailyAverage) || 0),
      budgetText: statsData && statsData.budget ? formatAmount(statsData.budget) : '',
      budgetUsedPercent: (statsData && statsData.budgetUsedPercent) || 0,
      poolBalanceText: formatAmount((statsData && statsData.poolBalance) || 0),
      poolMemberLabels,
      loading: false
    });
  },

  formatSettlements(settlementData) {
    const settlementList = (settlementData && settlementData.settlements)
      ? settlementData.settlements
      : [];
    return settlementList.map(s => {
      const fu = s.fromUser || {};
      const tu = s.toUser || {};
      return {
        key: `${fu.memberId}-${tu.memberId}`,
        fromMemberId: fu.memberId,
        toMemberId: tu.memberId,
        name: fu.nickname ? fu.nickname.charAt(0) : '',
        fullName: fu.nickname || '',
        toName: tu.nickname || '',
        avatar: fu.avatar || '',
        avatarColor: fu.avatarColor || '',
        desc: s.description || '',
        amount: s.amount || 0,
        amountText: formatAmount(s.amount || 0)
      };
    });
  },

  formatRecords(recordsData) {
    const list = (recordsData && recordsData.records) ? recordsData.records : [];
    return list.map(r => ({
      id: r.id,
      fromName: r.fromNickname,
      toName: r.toNickname,
      amountText: formatAmount(r.amount)
    }));
  },

  reloadSettlements() {
    const { bookId, settlementMode } = this.data;
    return Promise.all([
      cache.fetchAndCache(cache.keys.settlements(bookId, settlementMode), () => api.getSettlements(bookId, settlementMode)),
      cache.fetchAndCache(cache.keys.settlementRecords(bookId), () => api.getSettlementRecords(bookId))
    ]).then(([settlementData, recordsData]) => {
      this.setData({
        settlements: this.formatSettlements(settlementData),
        settlementRecords: this.formatRecords(recordsData)
      });
    });
  },

  onMarkPaid(e) {
    const item = this.data.settlements[e.currentTarget.dataset.index];
    if (!item || !item.fromMemberId || !item.toMemberId) return;
    wx.showModal({
      title: '标记已还款',
      content: `确认「${item.fullName}」已向「${item.toName || '对方'}」转账 ¥${item.amountText}？`,
      success: (res) => {
        if (!res.confirm) return;
        api.createSettlementRecord(this.data.bookId, {
          fromMemberId: item.fromMemberId,
          toMemberId: item.toMemberId,
          amount: item.amount
        }).then(() => this.reloadSettlements())
          .then(() => wx.showToast({ title: '已标记', icon: 'success' }))
          .catch(err => wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' }));
      }
    });
  },

  onUndoRecord(e) {
    const { id } = e.currentTarget.dataset;
    wx.showModal({
      title: '撤销还款记录',
      content: '撤销后这笔转账会重新出现在待还款列表中。',
      success: (res) => {
        if (!res.confirm) return;
        api.deleteSettlementRecord(this.data.bookId, id)
          .then(() => this.reloadSettlements())
          .catch(err => wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' }));
      }
    });
  },

  onSettlementMode(e) {
    const { mode } = e.currentTarget.dataset;
    this.setData({ settlementMode: mode });
    const settlementsKey = cache.keys.settlements(this.data.bookId, mode);
    const cached = cache.get(settlementsKey);
    if (cached !== undefined) {
      this.setData({ settlements: this.formatSettlements(cached) });
    }
    cache.fetchAndCache(settlementsKey, () => api.getSettlements(this.data.bookId, mode)).then(settlementData => {
      this.setData({ settlements: this.formatSettlements(settlementData) });
    }).catch(err => {
      wx.showToast({
        title: cached !== undefined ? '数据更新失败，当前为缓存数据' : (err.message || '加载失败'),
        icon: 'none'
      });
    });
  },

  fetchTeamPlan() {
    return api.getTeamSettlements(this.data.bookId).then(data => {
      const transfers = ((data && data.transfers) || []).map(t => ({
        from: t.from,
        to: t.to,
        amount: t.amount,
        amountText: formatAmount(t.amount)
      }));
      const teamPlan = {
        transfers,
        totalTransfers: (data && data.totalTransfers) || transfers.length,
        totalAmountText: formatAmount((data && data.totalAmount) || 0)
      };
      this.setData({ teamPlan });
      return teamPlan;
    });
  },

  onViewTeamPlan() {
    wx.showLoading({ title: '计算中...' });
    this.fetchTeamPlan().then(() => {
      wx.hideLoading();
      this.setData({ showTeamPlanPopup: true });
    }).catch(err => {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
    });
  },

  onTeamPlanPopupVisible(e) {
    this.setData({ showTeamPlanPopup: e.detail.visible });
  },

  onShareSettlement() {
    wx.showActionSheet({
      itemList: ['复制微信群对账文案', '生成分账海报并保存'],
      success: (res) => {
        if (res.tapIndex === 0) {
          this.onCopySettlementText();
        } else if (res.tapIndex === 1) {
          this.onSaveSettlementPoster();
        }
      }
    });
  },

  onCopySettlementText() {
    this.fetchTeamPlan().then(plan => {
      const title = (this.data.book && this.data.book.title) || '旅行账本';
      const lines = [
        `【${title} 分账方案】`,
        `账本总支出：¥${this.data.totalAmount}`,
      ];
      if (plan.transfers.length === 0) {
        lines.push('所有款项已结清 🎉');
      } else {
        plan.transfers.forEach(t => lines.push(`• ${t.from} → ${t.to}：¥${t.amountText}`));
      }
      wx.setClipboardData({
        data: lines.join('\n'),
        success: () => wx.showToast({ title: '对账文案已复制', icon: 'success' })
      });
    }).catch(err => {
      wx.showToast({ title: (err && err.message) || '获取方案失败', icon: 'none' });
    });
  },

  onSaveSettlementPoster() {
    wx.showLoading({ title: '生成海报中...' });
    this.fetchTeamPlan()
      .then(plan => generateSettlementPoster(this, this.data.book, plan.transfers, this.data.totalAmount))
      .then(filePath => {
        wx.hideLoading();
        wx.saveImageToPhotosAlbum({
          filePath,
          success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
          fail: (err) => {
            if (err && err.errMsg && err.errMsg.indexOf('auth deny') !== -1) {
              wx.showModal({
                title: '需要相册权限',
                content: '请在设置中开启保存图片到相册权限',
                confirmText: '去设置',
                success: (m) => { if (m.confirm) wx.openSetting(); }
              });
            } else {
              wx.showToast({ title: '保存失败', icon: 'none' });
            }
          }
        });
      })
      .catch(err => {
        wx.hideLoading();
        wx.showToast({ title: (err && err.message) || '生成失败', icon: 'none' });
      });
  },

  onMoreStats() {
    this.setData({ showMoreStatsPopup: true });
  },

  onMoreStatsPopupVisible(e) {
    this.setData({ showMoreStatsPopup: e.detail.visible });
  },

  onCloseMoreStats() {
    this.setData({ showMoreStatsPopup: false });
  },

  loadPoolData() {
    return api.getPool(this.data.bookId).then(data => {
      const contributions = ((data && data.contributions) || []).map(c => ({
        ...c,
        amountText: formatAmount(Math.abs(c.amount))
      }));
      this.setData({
        poolBalanceText: formatAmount((data && data.balance) || 0),
        poolData: {
          contributions,
          totalDepositedText: formatAmount((data && data.totalDeposited) || 0),
          totalSpentText: formatAmount((data && data.totalSpent) || 0),
          balanceText: formatAmount((data && data.balance) || 0)
        }
      });
    });
  },

  onOpenPoolPopup() {
    this.loadPoolData().then(() => {
      this.setData({ showPoolPopup: true, poolAmount: '' });
    }).catch(err => {
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
    });
  },

  onPoolPopupVisible(e) {
    this.setData({ showPoolPopup: e.detail.visible });
  },

  onPoolMemberChange(e) {
    this.setData({ poolMemberIndex: Number(e.detail.value) || 0 });
  },

  onPoolAmountInput(e) {
    this.setData({ poolAmount: e.detail.value });
  },

  onAddPoolContribution() {
    const members = (this.data.book && this.data.book.members) || [];
    const member = members[this.data.poolMemberIndex];
    const amount = parseFloat(this.data.poolAmount);
    if (!member) {
      wx.showToast({ title: '请选择成员', icon: 'none' });
      return;
    }
    if (!Number.isFinite(amount) || amount === 0) {
      wx.showToast({ title: '请输入非零金额', icon: 'none' });
      return;
    }
    api.createPoolContribution(this.data.bookId, { memberId: member.id, amount })
      .then(() => this.loadPoolData())
      .then(() => this.reloadSettlements())
      .then(() => {
        this.setData({ poolAmount: '' });
        wx.showToast({ title: '已入账', icon: 'success' });
      })
      .catch(err => wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' }));
  },

  onDeletePoolContribution(e) {
    const id = Number(e.currentTarget.dataset.id);
    api.deletePoolContribution(this.data.bookId, id)
      .then(() => this.loadPoolData())
      .then(() => this.reloadSettlements())
      .catch(err => wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' }));
  },

  onExportExcel() {
    const { bookId } = this.data;
    const token = api.getToken();
    wx.showLoading({ title: '导出中...' });
    wx.downloadFile({
      url: `${api.BASE_URL}/books/${bookId}/export`,
      header: { 'Authorization': token ? `Bearer ${token}` : '' },
      success: (res) => {
        wx.hideLoading();
        if (res.statusCode === 200) {
          wx.openDocument({
            filePath: res.tempFilePath,
            fileType: 'xlsx',
            showMenu: true,
            fail: () => {
              wx.showToast({ title: '打开文件失败', icon: 'none' });
            }
          });
        } else if (res.statusCode === 403) {
          wx.showToast({ title: '导出 Excel 是高级会员专属功能', icon: 'none' });
        } else {
          wx.showToast({ title: '导出失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '导出失败，请检查网络', icon: 'none' });
      }
    });
  },

  onTabChange(e) {
    switchBookTab(this.data.bookId, e.detail.key);
  },

  onShareAppMessage() {
    return inviteShare(this.data.book, this.data.bookId);
  }
});
