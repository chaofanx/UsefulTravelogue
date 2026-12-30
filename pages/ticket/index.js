const api = require('../../utils/api');
const cache = require('../../utils/cache');
const dayjs = require('dayjs');
const { formatDate, formatAmount, formatDateRangeCompact } = require('../../utils/util');
const { generateTicketPoster } = require('../../utils/shareImage');
const { parseBookId, inviteShare, compareScheduleOrder } = require('../../utils/bookPage');

Page({
  data: {
    bookId: 0,
    scheduleId: 0,
    mode: 'trip',
    allSchedules: [],
    currentIndex: 0,
    ticket: null,
    book: {},
    memberCount: 0,
    formattedDate: '',
    summary: { dateRange: '', days: 0, memberCount: 0, totalAmount: '0.00' },
    loading: true
  },

  onLoad(options) {
    const bookId = parseBookId(options.bookId);
    if (!bookId) return;
    const scheduleId = Number(options.scheduleId) || 0;
    this.data.bookId = bookId;
    this.data.scheduleId = scheduleId;
    if (scheduleId) {
      this.setData({ mode: 'stop' });
    }
    this.loadData();
  },

  loadData() {
    const bookId = this.data.bookId;
    cache.load(this, [
      { key: cache.keys.book(bookId), fetch: () => api.getBook(bookId) },
      { key: cache.keys.schedules(bookId), fetch: () => api.getSchedules(bookId) },
      { key: cache.keys.statistics(bookId), fetch: () => api.getStatistics(bookId) }
    ], (book, schedulesData, statsData) => this.applyData(book, schedulesData, statsData));
  },

  applyData(book, schedulesData, statsData) {
    const allSchedules = [];
    if (schedulesData && schedulesData.groups) {
      schedulesData.groups.forEach(g => {
        (g.schedules || []).forEach(s => {
          allSchedules.push({ ...s, date: s.date || g.date });
        });
      });
    }
    allSchedules.sort((a, b) => (a.date === b.date ? compareScheduleOrder(a, b) : (a.date < b.date ? -1 : 1)));

    let currentIndex = 0;
    if (this.data.scheduleId) {
      const idx = allSchedules.findIndex(s => s.id === this.data.scheduleId);
      currentIndex = idx >= 0 ? idx : 0;
    } else if (allSchedules.length > 0) {
      currentIndex = allSchedules.length - 1;
    }

    const memberCount = (book && book.members) ? book.members.length : 0;
    let days = 0;
    if (book && book.startDate && book.endDate) {
      const diff = dayjs(book.endDate).diff(dayjs(book.startDate), 'day') + 1;
      days = diff > 0 ? diff : 1;
    } else if (allSchedules.length > 0) {
      days = new Set(allSchedules.map(s => s.date)).size;
    }

    const summary = {
      dateRange: (book && (book.startDate || book.endDate))
        ? formatDateRangeCompact(book.startDate, book.endDate)
        : ((book && book.date) || ''),
      days,
      memberCount,
      totalAmount: formatAmount((statsData && statsData.totalAmount) || 0)
    };

    const ticket = allSchedules[currentIndex] || null;
    this.setData({
      book: book || {},
      allSchedules,
      currentIndex,
      ticket,
      formattedDate: ticket && ticket.date ? formatDate(ticket.date) : '',
      memberCount,
      summary,
      loading: false
    });
  },

  onModeTap(e) {
    this.setData({ mode: e.currentTarget.dataset.mode });
  },

  onPrevStop() {
    const idx = Math.max(0, this.data.currentIndex - 1);
    const ticket = this.data.allSchedules[idx];
    if (!ticket) return;
    this.setData({
      currentIndex: idx,
      ticket,
      formattedDate: ticket.date ? formatDate(ticket.date) : ''
    });
  },

  onNextStop() {
    const idx = Math.min(this.data.allSchedules.length - 1, this.data.currentIndex + 1);
    const ticket = this.data.allSchedules[idx];
    if (!ticket) return;
    this.setData({
      currentIndex: idx,
      ticket,
      formattedDate: ticket.date ? formatDate(ticket.date) : ''
    });
  },

  onSavePoster() {
    wx.showLoading({ title: '生成海报中...' });
    generateTicketPoster(this, this.data.book, this.data.allSchedules, this.data.summary)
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

  onShareAppMessage() {
    return inviteShare(this.data.book, this.data.bookId);
  }
});
