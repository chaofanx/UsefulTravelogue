const api = require('../../utils/api');
const cache = require('../../utils/cache');
const { getAvatarText } = require('../../utils/util');
const { parseBookId, inviteShare } = require('../../utils/bookPage');

Page({
  data: {
    members: [],
    bookId: 0,
    bookTitle: '',
    inviteCode: '',
    loading: true
  },

  onLoad(options) {
    const bookId = parseBookId(options.bookId);
    if (!bookId) return;
    this.setData({ bookId });
    const key = cache.keys.book(bookId);
    const cached = cache.get(key);
    if (cached !== undefined) {
      // 先渲染缓存，后台请求回来后再更新
      this.applyBook(cached);
    }
    cache.fetchAndCache(key, () => api.getBook(bookId)).then(book => {
      this.applyBook(book);
    }).catch(err => {
      this.setData({ loading: false });
      wx.showToast({
        title: cached !== undefined ? '数据更新失败，当前为缓存数据' : (err.message || '加载失败'),
        icon: 'none'
      });
    });
  },

  applyBook(book) {
    const aliases = (book && book.memberAliases) ? book.memberAliases : {};
    const members = ((book && book.members) ? book.members : []).map(m => ({
      ...m,
      displayName: aliases[m.name] || m.name,
      firstChar: getAvatarText(aliases[m.name] || m.name)
    }));
    this.setData({
      bookTitle: (book && book.title) || '',
      inviteCode: (book && book.inviteCode) || '',
      members,
      loading: false
    });
  }
  ,
  onShareAppMessage() {
    return inviteShare(
      { title: this.data.bookTitle, inviteCode: this.data.inviteCode },
      this.data.bookId
    );
  }
});
