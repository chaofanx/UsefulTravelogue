const api = require('../../utils/api');
const cache = require('../../utils/cache');
const { getCapsuleInfo } = require('../../utils/capsule');
const { generateAppShareImage } = require('../../utils/shareImage');
const { dateToStr, parseDateMs, msToDateStr } = require('../../utils/util');

const DEFAULT_COLORS = ['#4A90D9', '#FF6B6B', '#38C172', '#FFD93D', '#6C5CE7', '#FF8C42', '#45B7D1', '#96CEB4'];
const TWO_YEARS_MS = 2 * 365 * 86400000;

Page({
  data: {
    books: [],
    loading: true,
    statusBarHeight: 44,
    showCreatePopup: false,
    showCalendar: false,
    calMinDate: Date.now() - TWO_YEARS_MS,
    calMaxDate: Date.now() + TWO_YEARS_MS,
    calValue: null,
    skeletonRows: [
      [{ width: '48%', height: '300rpx', borderRadius: '32rpx' }, { width: '48%', height: '300rpx', borderRadius: '32rpx' }],
      [{ width: '48%', height: '300rpx', borderRadius: '32rpx' }, { width: '48%', height: '300rpx', borderRadius: '32rpx' }]
    ],
    newBookName: '',
    newBookStartDate: '',
    newBookEndDate: '',
    newBookCover: '',
    newBookColor: '#4A90D9',
    coverColors: DEFAULT_COLORS
  },

  onLoad() {
    this.setData({ statusBarHeight: getCapsuleInfo().statusBarHeight });
  },

  onReady() {
    // 页面渲染完成后 canvas 节点才可用，此时预生成分享封面图
    this.refreshShareImage();
  },

  // 预生成「推荐给朋友」的分享封面图（品牌图，内容固定只生成一次）
  refreshShareImage() {
    if (this._shareImgReady) return;
    this._shareImgReady = generateAppShareImage(this).then(path => {
      this.shareImageUrl = path;
      return path;
    }).catch(() => {
      // 生成失败不阻塞分享，下次进入页面自动重试
      this._shareImgReady = null;
      this.shareImageUrl = '';
      return '';
    });
  },

  onShow() {
    // 首页禁止分享，隐藏胶囊菜单中的分享项
    wx.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] });
    this.init();
  },

  // 进入首页先确认登录态：未登录时提示并发起登录，成功后再加载数据
  init() {
    if (api.hasToken()) {
      this.loadBooks();
      return;
    }
    wx.showToast({ title: '未登录，正在登录...', icon: 'none' });
    getApp().login().then(() => {
      wx.showToast({ title: '登录成功', icon: 'success' });
      this.loadBooks();
    }).catch(() => {
      this.setData({ loading: false });
      wx.showModal({
        title: '未登录',
        content: '登录失败，请检查网络后重试',
        confirmText: '重新登录',
        showCancel: false,
        success: (res) => {
          if (res.confirm) this.init();
        }
      });
    });
  },

  loadBooks() {
    const key = cache.keys.books();
    const cached = cache.get(key);
    if (cached !== undefined) {
      // 先渲染缓存，后台请求回来后再更新
      this.setData({ books: cached, loading: false });
    } else {
      this.setData({ loading: true });
    }
    cache.fetchAndCache(key, () => api.getBooks()).then(books => {
      this.setData({ books: Array.isArray(books) ? books : [], loading: false });
    }).catch(err => {
      this.setData({ loading: false });
      if (err && err.code === 401 && !this._retriedLogin) {
        // token 失效（api 层已清除），重新走一次登录流程
        this._retriedLogin = true;
        this.init();
        return;
      }
      wx.showToast({
        title: cached !== undefined ? '数据更新失败，当前为缓存数据' : (err.message || '加载失败'),
        icon: 'none'
      });
    });
  },

  onCreateBook() {
    const today = dateToStr(new Date());
    const todayMs = parseDateMs(today);
    this.setData({
      showCreatePopup: true,
      newBookName: '',
      newBookStartDate: today,
      newBookEndDate: today,
      calValue: [todayMs, todayMs],
      newBookCover: '',
      newBookColor: DEFAULT_COLORS[0]
    });
  },

  onOpenCalendar() {
    const { newBookStartDate, newBookEndDate } = this.data;
    const s = parseDateMs(newBookStartDate) || parseDateMs(dateToStr(new Date()));
    const e = parseDateMs(newBookEndDate) || s;
    this.setData({
      calValue: [s, e],
      showCalendar: true
    });
  },

  onCalendarConfirm(e) {
    const val = e.detail && e.detail.value;
    if (Array.isArray(val) && val.length >= 1) {
      const start = msToDateStr(val[0]);
      const end = msToDateStr(val[1] || val[0]);
      this.setData({
        newBookStartDate: start,
        newBookEndDate: end,
        calValue: [val[0], val[1] || val[0]],
        showCalendar: false
      });
    } else {
      this.setData({ showCalendar: false });
    }
  },

  onCalendarClose() {
    this.setData({ showCalendar: false });
  },

  onPopupVisibleChange(e) {
    this.setData({ showCreatePopup: e.detail.visible });
  },

  onNewBookNameInput(e) {
    this.setData({ newBookName: e.detail.value });
  },

  onStartDateChange(e) {
    const newBookStartDate = e.detail.value;
    const newBookEndDate = (!this.data.newBookEndDate || this.data.newBookEndDate < newBookStartDate)
      ? newBookStartDate
      : this.data.newBookEndDate;
    this.setData({ newBookStartDate, newBookEndDate });
  },

  onEndDateChange(e) {
    this.setData({ newBookEndDate: e.detail.value });
  },

  onColorPick(e) {
    this.setData({
      newBookColor: e.currentTarget.dataset.color,
      newBookCover: ''
    });
  },

  onChooseCover() {
    const that = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success(res) {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        that.setData({ newBookCover: tempFilePath });
      }
    });
  },

  onConfirmCreateBook() {
    const { newBookName, newBookStartDate, newBookEndDate, newBookCover, newBookColor } = this.data;
    if (!newBookName.trim()) {
      wx.showToast({ title: '请输入账本名称', icon: 'none' });
      return;
    }
    if (!newBookStartDate || !newBookEndDate) {
      wx.showToast({ title: '请选择旅行开始和结束日期', icon: 'none' });
      return;
    }
    if (newBookEndDate < newBookStartDate) {
      wx.showToast({ title: '结束日期不能早于开始日期', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '创建中...', mask: true });

    // 封面是本地临时路径时，先上传服务器换取持久 URL
    const coverPromise = api.isTempFilePath(newBookCover)
      ? api.uploadFile(newBookCover)
      : Promise.resolve(newBookCover);

    coverPromise.then(cover => {
      return api.createBook({
        title: newBookName.trim(),
        cover: cover,
        coverColor: newBookColor,
        startDate: newBookStartDate,
        endDate: newBookEndDate
      });
    }).then(book => {
      wx.hideLoading();
      this.setData({
        showCreatePopup: false,
        newBookName: '',
        newBookStartDate: '',
        newBookEndDate: '',
        newBookCover: '',
        newBookColor: DEFAULT_COLORS[0]
      });
      wx.showToast({ title: '创建成功！', icon: 'success' });
      this.loadBooks();
    }).catch(err => {
      wx.hideLoading();
      wx.showToast({ title: err.message || '创建失败', icon: 'none' });
    });
  },

  onProfile() {
    wx.navigateTo({ url: '/pages/profile/index' });
  },

  onBookTap(e) {
    const { book } = e.detail;
    wx.navigateTo({ url: `/pages/book/bill/index?id=${book.id}` });
  },

  onFeedback() {
    wx.navigateTo({ url: '/pages/feedback/index' });
  },

  // 「推荐给朋友」按钮（open-type="share"）触发
  onShareAppMessage() {
    const share = {
      title: '好用旅记——简单好用的多人记账、自动分账工具',
      path: '/pages/index/index'
    };
    if (this.shareImageUrl) {
      return { ...share, imageUrl: this.shareImageUrl };
    }
    // 分享图尚未生成完时，通过 promise 异步返回（基础库 2.10+ 支持）
    if (this._shareImgReady) {
      return {
        ...share,
        promise: this._shareImgReady.then(imageUrl => (imageUrl ? { ...share, imageUrl } : share))
      };
    }
    return share;
  }
});
