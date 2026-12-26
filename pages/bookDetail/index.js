const api = require('../../utils/api');
const cache = require('../../utils/cache');
const { parseBookId } = require('../../utils/bookPage');

Page({
  data: { book: {}, loading: true, isInvited: false, isMember: true, inviteCode: '' },

  onLoad(options) {
    const id = parseBookId(options.id);
    if (!id) return;
    const inviteCode = decodeURIComponent(options.inviteCode || '');
    this.setData({ isInvited: !!options.invite, inviteCode });
    // 被邀请的好友可能首次打开、登录尚未完成：先确保登录态就绪再加载账本
    if (api.hasToken()) {
      this.loadBook(id);
    } else {
      getApp().login().then(() => {
        this.loadBook(id);
      }).catch(() => {
        this.setData({ loading: false });
        wx.showToast({ title: '登录失败，请重新打开', icon: 'none' });
      });
    }
  },

  loadBook(id) {
    const bookId = id || this.data.book.id;
    const inviteCode = this.data.inviteCode;
    const key = cache.keys.book(bookId);
    const cached = !inviteCode ? cache.get(key) : undefined;
    if (cached !== undefined) {
      this.applyBook(cached);
    } else {
      this.setData({ loading: true });
    }
    api.getBook(bookId, inviteCode).then(book => {
      const currentUserId = getApp().globalData.userInfo?.id;
      const members = book?.members || [];
      const isMember = members.some(m => m.userId === currentUserId);
      if (isMember) {
        cache.set(key, book);
      }
      this.applyBook(book);
    }).catch(err => {
      this.setData({ loading: false });
      const msg = (err && err.code === 403)
        ? '邀请链接无效或已过期'
        : ((err && err.message) || '加载失败');
      wx.showToast({ title: msg, icon: 'none' });
    });
  },

  applyBook(book) {
    const currentUserId = getApp().globalData.userInfo?.id;
    const members = book?.members || [];
    const isMember = members.some(m => m.userId === currentUserId);
    this.setData({ book: book || {}, isMember, loading: false });
  },

  onJoinBook() {
    this.joinBook();
  },

  onClaimMember(e) {
    const memberId = Number(e.currentTarget.dataset.id);
    const name = e.currentTarget.dataset.name || '';
    if (!memberId) return;
    wx.showModal({
      title: '认领成员身份',
      content: `确认你是「${name}」？认领后将自动关联 TA 之前的全部账单与分账。`,
      success: (res) => {
        if (!res.confirm) return;
        this.joinBook(null, memberId);
      }
    });
  },

  // nickname 为空时用个人资料昵称；claimMemberId 不为空时认领已有占位成员
  joinBook(nickname, claimMemberId) {
    const bookId = this.data.book.id;
    const inviteCode = this.data.inviteCode;
    if (!bookId) return;
    if (!inviteCode) {
      wx.showToast({ title: '邀请链接无效或已过期', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '加入中...' });
    api.joinBook(bookId, inviteCode, nickname, claimMemberId).then(() => {
      wx.hideLoading();
      cache.removeByPrefix(cache.keys.book(bookId));
      wx.showToast({ title: claimMemberId ? '认领成功' : '加入成功', icon: 'success' });
      setTimeout(() => wx.redirectTo({ url: `/pages/bookDetail/index?id=${bookId}` }), 500);
    }).catch(err => {
      wx.hideLoading();
      if (err && err.code === 409) {
        this.promptRename(err);
        return;
      }
      wx.showToast({ title: (err && err.message) || '加入失败', icon: 'none' });
    });
  },

  // 输入框留空时使用建议昵称；只改本账本内的昵称，不影响个人资料
  promptRename(err) {
    const suggested = (err.data && err.data.suggestedNickname) || '';
    wx.showModal({
      title: '昵称已被占用',
      content: '',
      editable: true,
      placeholderText: suggested ? `${suggested}（留空使用此名）` : '请输入新昵称',
      confirmText: '用此昵称加入',
      success: (res) => {
        if (!res.confirm) return;
        const name = (res.content || '').trim() || suggested;
        if (!name) {
          wx.showToast({ title: '请输入昵称', icon: 'none' });
          return;
        }
        if (name.length > 32) {
          wx.showToast({ title: '昵称最多32个字', icon: 'none' });
          return;
        }
        this.joinBook(name);
      }
    });
  },

  onGoBill() {
    const id = this.data.book.id;
    wx.redirectTo({ url: `/pages/book/bill/index?id=${id}` });
  },
  onGoSchedule() {
    const id = this.data.book.id;
    wx.redirectTo({ url: `/pages/book/schedule/index?id=${id}` });
  },
  onGoStatistics() {
    const id = this.data.book.id;
    wx.redirectTo({ url: `/pages/book/statistics/index?id=${id}` });
  }
});
