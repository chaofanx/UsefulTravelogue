const api = require('../../utils/api');
const cache = require('../../utils/cache');
const { parseBookId } = require('../../utils/bookPage');

Page({
  data: {
    bookId: 0,
    scope: 'shared',
    allItems: [],
    filteredItems: [],
    sharedCount: 0,
    personalCount: 0,
    checkedCount: 0,
    members: [],
    memberLabels: ['暂不指派'],
    assigneeIndex: 0,
    assigneeLabel: '暂不指派',
    newTitle: '',
    loading: true
  },

  onLoad(options) {
    const bookId = parseBookId(options.bookId);
    if (!bookId) return;
    this.data.bookId = bookId;
    this.loadData();
  },

  loadData() {
    const bookId = this.data.bookId;
    cache.load(
      this,
      [
        { key: cache.keys.book(bookId), fetch: () => api.getBook(bookId) },
        { key: cache.keys.packing(bookId), fetch: () => api.getPackingList(bookId) }
      ],
      (book, packingData) => this.applyData(book, packingData)
    );
  },

  applyData(book, packingData) {
    const members = (book && book.members) || [];
    const memberLabels = ['暂不指派', ...members.map(m => m.name)];
    const allItems = (packingData && packingData.items) || [];
    this.setData({ members, memberLabels, allItems, loading: false });
    this.refreshFiltered();
  },

  refreshFiltered() {
    const { allItems, scope } = this.data;
    const shared = allItems.filter(i => i.scope === 'shared');
    const personal = allItems.filter(i => i.scope === 'personal');
    const filteredItems = scope === 'shared' ? shared : personal;
    this.setData({
      filteredItems,
      sharedCount: shared.length,
      personalCount: personal.length,
      checkedCount: filteredItems.filter(i => i.checked).length
    });
  },

  onScopeTap(e) {
    this.setData({ scope: e.currentTarget.dataset.scope });
    this.refreshFiltered();
  },

  onTitleInput(e) {
    this.setData({ newTitle: e.detail.value });
  },

  onAssigneeChange(e) {
    const idx = Number(e.detail.value) || 0;
    this.setData({
      assigneeIndex: idx,
      assigneeLabel: this.data.memberLabels[idx] || '暂不指派'
    });
  },

  onAddItem() {
    const title = (this.data.newTitle || '').trim();
    if (!title) {
      wx.showToast({ title: '请输入物品名称', icon: 'none' });
      return;
    }
    const payload = { title, scope: this.data.scope };
    if (this.data.scope === 'shared' && this.data.assigneeIndex > 0) {
      const m = this.data.members[this.data.assigneeIndex - 1];
      if (m) payload.assigneeMemberId = m.id;
    }
    api.createPackingItem(this.data.bookId, payload).then(() => {
      this.setData({ newTitle: '' });
      this.loadData();
    }).catch(err => {
      wx.showToast({ title: (err && err.message) || '添加失败', icon: 'none' });
    });
  },

  onToggleCheck(e) {
    const id = Number(e.currentTarget.dataset.id);
    const checked = !e.currentTarget.dataset.checked;
    api.updatePackingItem(this.data.bookId, id, { checked }).then(() => {
      this.loadData();
    }).catch(err => {
      wx.showToast({ title: (err && err.message) || '更新失败', icon: 'none' });
    });
  },

  onDeleteItem(e) {
    const id = Number(e.currentTarget.dataset.id);
    api.deletePackingItem(this.data.bookId, id).then(() => {
      this.loadData();
    }).catch(err => {
      wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
    });
  }
});
