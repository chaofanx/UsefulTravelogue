const api = require('../../../utils/api');
const cache = require('../../../utils/cache');
const { formatDateShort, formatAmount, dateToStr, clampDate } = require('../../../utils/util');
const { parseBookId, switchBookTab, inviteShare, compareScheduleOrder } = require('../../../utils/bookPage');

Page({
  data: {
    bookId: 0,
    book: {},
    groupedSchedules: [],
    viewMode: 'timeline',
    mapMarkers: [],
    mapPolyline: [],
    mapIncludePoints: [],
    mapCenter: { latitude: 39.9042, longitude: 116.4074 },
    mapStops: [],
    selectedStop: null,
    travelogueDays: [],
    loading: true,
    skeletonRows: [
      [{ width: '32%', height: '28rpx' }],
      [{ width: '100%', height: '92rpx', borderRadius: '16rpx' }],
      [{ width: '100%', height: '92rpx', borderRadius: '16rpx' }]
    ],
    showFormPopup: false,
    editingId: null,
    editingTripMapImported: false,
    formLocation: '',
    formAddress: '',
    formLat: null,
    formLng: null,
    formPeriod: '全天',
    formNotes: '',
    formDate: '',
    minDateStr: '',
    maxDateStr: '',
    todayStr: '',
    tomorrowStr: '',
    periods: ['全天', '上午', '下午', '晚上']
  },

  onLoad(options) {
    const bookId = parseBookId(options.id);
    if (!bookId) return;
    this.data.bookId = bookId;
  },

  onShow() {
    // 回到小程序时拉取最新行程（TripMap 可能刚完成同步）。
    if (this.data.bookId) return this.loadData();
  },

  loadData() {
    const bookId = this.data.bookId;
    return cache.load(this, [
      { key: cache.keys.book(bookId), fetch: () => api.getBook(bookId) },
      { key: cache.keys.schedules(bookId), fetch: () => api.getSchedules(bookId) },
      { key: cache.keys.bills(bookId), fetch: () => api.getBills(bookId, { page: 1, size: 200 }) }
    ], (book, schedulesData, billsData) => this.applyData(book, schedulesData, billsData));
  },

  applyData(book, schedulesData, billsData) {
    const scheduleGroups = (schedulesData && schedulesData.groups)
      ? schedulesData.groups
      : [];
    const groupedSchedules = scheduleGroups.map(group => ({
      ...group,
      monthDay: formatDateShort(group.date),
      schedules: (group.schedules || []).slice().sort(compareScheduleOrder)
    }));

    // 合并游记按天时间线（行程 + 消费）
    const dayMap = new Map();
    groupedSchedules.forEach(g => {
      dayMap.set(g.date, {
        date: g.date,
        monthDay: formatDateShort(g.date),
        dayOfWeek: g.dayOfWeek || '',
        schedules: g.schedules || [],
        bills: [],
        total: 0
      });
    });
    const billGroups = (billsData && billsData.groups) || [];
    billGroups.forEach(bg => {
      if (!dayMap.has(bg.date)) {
        dayMap.set(bg.date, {
          date: bg.date,
          monthDay: formatDateShort(bg.date),
          dayOfWeek: bg.dayOfWeek || '',
          schedules: [],
          bills: [],
          total: 0
        });
      }
      const entry = dayMap.get(bg.date);
      (bg.bills || []).forEach(b => {
        entry.bills.push({ ...b, amountText: formatAmount(b.amount) });
        entry.total += Number(b.amount || 0);
      });
    });
    const travelogueDays = Array.from(dayMap.values())
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .map(d => ({ ...d, totalText: formatAmount(d.total) }));

    // 提取有经纬度的行程点，按时间升序绘制路线地图
    const rawStops = [];
    groupedSchedules.forEach(group => {
      (group.schedules || []).forEach(s => {
        if (s.latitude && s.longitude) {
          rawStops.push({ ...s, date: s.date || group.date, monthDay: formatDateShort(s.date || group.date) });
        }
      });
    });
    rawStops.sort((a, b) => (a.date === b.date ? compareScheduleOrder(a, b) : (a.date < b.date ? -1 : 1)));

    const mapStops = rawStops.map((s, idx) => ({ ...s, index: idx + 1 }));
    const mapMarkers = mapStops.map(s => ({
      id: s.id,
      latitude: Number(s.latitude),
      longitude: Number(s.longitude),
      title: s.location,
      width: 28,
      height: 36,
      callout: {
        content: `${s.index}. ${s.location}`,
        color: '#222222',
        fontSize: 12,
        borderRadius: 8,
        padding: 6,
        bgColor: '#FFFFFF',
        display: 'ALWAYS'
      }
    }));
    const points = mapStops.map(s => ({
      latitude: Number(s.latitude),
      longitude: Number(s.longitude)
    }));
    const mapPolyline = points.length >= 2
      ? [{ points, color: '#38C172', width: 4, dottedLine: false }]
      : [];
    const mapCenter = points.length > 0 ? points[0] : this.data.mapCenter;

    this.setData({
      book: book || {},
      groupedSchedules,
      mapStops,
      mapMarkers,
      mapPolyline,
      mapIncludePoints: points,
      mapCenter,
      selectedStop: mapStops.length > 0 ? mapStops[0] : null,
      travelogueDays,
      loading: false
    });
  },

  onScheduleBill(e) {
    const item = e.detail && e.detail.item;
    if (!item) return;
    wx.navigateTo({
      url: `/pages/book/bill/index?id=${this.data.bookId}&scheduleId=${item.id}&scheduleDate=${item.date || ''}&scheduleLocation=${encodeURIComponent(item.location || '')}`
    });
  },

  onBillForSelectedStop() {
    if (!this.data.selectedStop) return;
    this.onScheduleBill({ detail: { item: this.data.selectedStop } });
  },

  onPreviewReceipt(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.previewImage({ urls: [url] });
  },

  onViewModeTap(e) {
    const mode = e.currentTarget.dataset.mode;
    if (mode && mode !== this.data.viewMode) {
      this.setData({ viewMode: mode });
    }
  },

  onMarkerTap(e) {
    const markerId = e.detail && e.detail.markerId;
    const stop = this.data.mapStops.find(s => s.id === markerId);
    if (stop) {
      this.setData({ selectedStop: stop });
    }
  },

  onEditSelectedStop() {
    if (!this.data.selectedStop) return;
    this.onScheduleEdit({ detail: { item: this.data.selectedStop } });
  },

  onNavigateSelectedStop() {
    const stop = this.data.selectedStop;
    if (!stop || !stop.latitude || !stop.longitude) return;
    wx.openLocation({
      latitude: Number(stop.latitude),
      longitude: Number(stop.longitude),
      name: stop.location || '目的地',
      address: stop.address || ''
    });
  },

  onBookChange(e) {
    this.setData({ book: e.detail.book });
  },

  resetForm() {
    const now = new Date();
    const todayStr = dateToStr(now);
    const tomorrowStr = dateToStr(new Date(now.getTime() + 86400000));
    const { startDate: minDateStr = '', endDate: maxDateStr = '' } = this.data.book || {};
    this.setData({
      editingId: null,
      editingTripMapImported: false,
      formLocation: '',
      formAddress: '',
      formLat: null,
      formLng: null,
      formPeriod: '全天',
      formNotes: '',
      formDate: clampDate(todayStr, minDateStr, maxDateStr),
      todayStr,
      tomorrowStr,
      minDateStr,
      maxDateStr
    });
  },

  onScheduleEdit(e) {
    const item = e.detail.item;
    const now = new Date();
    const todayStr = dateToStr(now);
    const tomorrowStr = dateToStr(new Date(now.getTime() + 86400000));
    const { startDate: minDateStr = '', endDate: maxDateStr = '' } = this.data.book || {};
    this.setData({
      showFormPopup: true,
      editingId: item.id,
      editingTripMapImported: !!item.tripmapImported,
      formLocation: item.location || '',
      formAddress: item.address || '',
      formLat: item.latitude || null,
      formLng: item.longitude || null,
      formPeriod: item.period || '全天',
      formNotes: item.notes || '',
      formDate: item.date || todayStr,
      todayStr,
      tomorrowStr,
      minDateStr,
      maxDateStr
    });
  },

  onTicketTap() {
    wx.navigateTo({ url: `/pages/ticket/index?bookId=${this.data.bookId}` });
  },

  onAddSchedule() {
    this.resetForm();
    this.setData({ showFormPopup: true });
  },

  onFormPopupVisible(e) {
    if (!e.detail.visible) {
      this.setData({ showFormPopup: false });
    }
  },

  onChooseLocation() {
    const that = this;
    wx.chooseLocation({
      success(res) {
        if (res.name) {
          that.setData({
            formLocation: res.name,
            formAddress: res.address || '',
            formLat: res.latitude,
            formLng: res.longitude
          });
        }
      },
      fail(err) {
        if (err.errMsg.indexOf('cancel') === -1) {
          wx.showToast({ title: '选择地点失败', icon: 'none' });
        }
      }
    });
  },

  onPeriodTap(e) {
    this.setData({ formPeriod: e.currentTarget.dataset.period });
  },

  onDateQuick(e) {
    this.setData({ formDate: e.currentTarget.dataset.date });
  },

  onDatePick(e) {
    this.setData({ formDate: e.detail.value });
  },

  onNotesInput(e) {
    this.setData({ formNotes: e.detail.value });
  },

  onCancelForm() {
    this.setData({ showFormPopup: false });
  },

  onDeleteSchedule() {
    const { editingId, bookId } = this.data;
    if (!editingId) return;

    wx.showModal({
      title: '删除行程',
      content: '确定要删除这条行程吗？',
      confirmColor: '#FF6B6B',
      success: (res) => {
        if (res.confirm) {
          api.deleteSchedule(bookId, editingId).then(() => {
            wx.showToast({ title: '已删除', icon: 'success' });
            this.setData({ showFormPopup: false });
            this.loadData();
          }).catch(err => {
            wx.showToast({ title: err.message || '删除失败', icon: 'none' });
          });
        }
      }
    });
  },

  onConfirmSchedule() {
    const { formLocation, formNotes, editingId, bookId } = this.data;
    if (!formLocation.trim()) {
      wx.showToast({ title: '请选择目的地', icon: 'none' });
      return;
    }

    const scheduleData = {
      location: this.data.formLocation,
      address: this.data.formAddress,
      latitude: this.data.formLat,
      longitude: this.data.formLng,
      period: this.data.formPeriod,
      notes: this.data.formNotes,
      date: this.data.formDate
    };

    const promise = editingId
      ? api.updateSchedule(bookId, editingId, scheduleData)
      : api.createSchedule(bookId, scheduleData);

    promise.then(() => {
      wx.showToast({ title: editingId ? '行程已更新' : '行程已添加', icon: 'success' });
      this.setData({ showFormPopup: false });
      this.loadData();
    }).catch(err => {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    });
  },

  onTabChange(e) {
    switchBookTab(this.data.bookId, e.detail.key);
  },

  onShareAppMessage() {
    return inviteShare(this.data.book, this.data.bookId);
  }
});
