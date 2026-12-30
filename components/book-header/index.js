const api = require('../../utils/api');
const { getCapsuleInfo } = require('../../utils/capsule');
const { parseDateMs, msToDateStr, dateToStr } = require('../../utils/util');

const DEFAULT_COLORS = ['#4A90D9', '#FF6B6B', '#38C172', '#FFD93D', '#6C5CE7', '#FF8C42', '#45B7D1', '#96CEB4'];
const TWO_YEARS_MS = 2 * 365 * 86400000;

Component({
  options: {
    styleIsolation: 'apply-shared'
  },

  properties: {
    book: {
      type: Object,
      value: {}
    }
  },

  data: {
    memberCount: 0,
    showSettingPopup: false,
    showRenamePopup: false,
    showAddMemberPopup: false,
    showRangePopup: false,
    showBudgetPopup: false,
    showAuditPopup: false,
    editBudget: '',
    baseCurrencyOptions: ['CNY', 'USD', 'EUR', 'JPY', 'HKD', 'KRW', 'THB', 'SGD', 'GBP', 'AUD'],
    baseCurrencyIndex: 0,
    editCustomCats: [],
    newCustomCat: '',
    auditLogs: [],
    calMinDate: Date.now() - TWO_YEARS_MS,
    calMaxDate: Date.now() + TWO_YEARS_MS,
    calValue: null,
    editStart: '',
    editEnd: '',
    editName: '',
    newMemberName: '',
    memberAliases: {},
    isCreator: false,
    navBarHeight: 88,
    statusBarHeight: 44,
    menuTop: 40,
    menuRight: 16,
    menuHeight: 64,
    capsuleLeft: 200,
  },

  lifetimes: {
    attached() {
      const info = getCapsuleInfo();
      this.setData({
        navBarHeight: info.navBarHeight,
        statusBarHeight: info.statusBarHeight,
        menuTop: info.menuTop,
        menuRight: info.menuRight,
        menuHeight: info.menuHeight,
        capsuleLeft: info.capsuleLeft,
      });
    }
  },

  observers: {
    'book'(book) {
      if (book && book.members) {
        // 解散账本、修改别名仅创建者可操作（后端同样校验，这里只负责隐藏入口）
        const me = getApp().globalData.userInfo;
        this.setData({
          memberCount: book.members.length,
          memberAliases: book.memberAliases || {},
          isCreator: !!(me && book.creatorId && me.id === book.creatorId),
        });
      }
    }
  },

  methods: {
    syncBook(bookData) {
      const bookId = this.data.book.id;
      return api.updateBook(bookId, bookData).then(updatedBook => {
        this.setData({ book: updatedBook || { ...this.data.book, ...bookData } });
        this.triggerEvent('bookchange', { book: updatedBook || this.data.book });
        return true;
      }).catch(err => {
        wx.showToast({ title: err.message || '操作失败', icon: 'none' });
        return false;
      });
    },

    onVip() {
      wx.navigateTo({ url: '/pages/profile/index' });
    },

    onOpenSetting() {
      this.setData({ showSettingPopup: true });
    },

    onSettingPopupVisible(e) {
      this.setData({ showSettingPopup: e.detail.visible });
    },

    // 历史账本未设置旅行范围时，后端拒绝其他修改，先引导补填
    needRange() {
      if (this.data.book.startDate) return false;
      wx.showToast({ title: '请先设置旅行范围', icon: 'none' });
      this.onChangeRange();
      return true;
    },

    onChangeRange() {
      const { startDate, endDate } = this.data.book;
      const s = parseDateMs(startDate) || parseDateMs(dateToStr(new Date()));
      const e = parseDateMs(endDate) || s;
      this.setData({
        showSettingPopup: false,
        showRangePopup: true,
        calValue: [s, e],
        editStart: startDate || '',
        editEnd: endDate || ''
      });
    },

    onRangeCalendarConfirm(e) {
      const val = e.detail && e.detail.value;
      if (!Array.isArray(val) || val.length < 1) {
        this.setData({ showRangePopup: false });
        return;
      }
      const editStart = msToDateStr(val[0]);
      const editEnd = msToDateStr(val[1] || val[0]);
      api.updateBook(this.data.book.id, { startDate: editStart, endDate: editEnd }).then(updatedBook => {
        this.setData({ showRangePopup: false, editStart, editEnd, book: updatedBook });
        this.triggerEvent('bookchange', { book: updatedBook });
        wx.showToast({ title: '已更新', icon: 'success' });
      }).catch(err => {
        wx.showToast({ title: err.message || '更新失败', icon: 'none' });
      });
    },

    onRangePopupVisible(e) {
      this.setData({ showRangePopup: e.detail.visible });
    },

    onEditStartChange(e) {
      const editStart = e.detail.value;
      this.setData({ editStart, editEnd: this.data.editEnd < editStart ? '' : this.data.editEnd });
    },

    onEditEndChange(e) {
      this.setData({ editEnd: e.detail.value });
    },

    onCancelRange() {
      this.setData({ showRangePopup: false });
    },

    onConfirmRange() {
      const { editStart, editEnd } = this.data;
      if (!editStart || !editEnd) {
        wx.showToast({ title: '请选择开始和结束日期', icon: 'none' });
        return;
      }
      api.updateBook(this.data.book.id, { startDate: editStart, endDate: editEnd }).then(updatedBook => {
        this.setData({ showRangePopup: false, book: updatedBook });
        this.triggerEvent('bookchange', { book: updatedBook });
        wx.showToast({ title: '已更新', icon: 'success' });
      }).catch(err => {
        wx.showToast({ title: err.message || '更新失败', icon: 'none' });
      });
    },

    onChangeCover() {
      if (this.needRange()) return;
      const that = this;
      this.setData({ showSettingPopup: false });
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        success(res) {
          const tempFilePath = res.tempFiles[0].tempFilePath;
          // tempFilePath 是本地临时路径，先上传换取持久 URL 再保存
          wx.showLoading({ title: '上传中...', mask: true });
          let coverUrl = tempFilePath;
          api.uploadFile(tempFilePath).then(url => {
            coverUrl = url;
            return api.updateBook(that.data.book.id, { cover: url });
          }).then(updatedBook => {
            wx.hideLoading();
            that.setData({ book: updatedBook || { ...that.data.book, cover: coverUrl } });
            that.triggerEvent('bookchange', { book: updatedBook || that.data.book });
            wx.showToast({ title: '封面已更新', icon: 'success' });
          }).catch(err => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '更新失败', icon: 'none' });
          });
        }
      });
    },

    onChangeName() {
      if (this.needRange()) return;
      this.setData({
        showSettingPopup: false,
        showRenamePopup: true,
        editName: this.data.book.title
      });
    },

    onRenamePopupVisible(e) {
      this.setData({ showRenamePopup: e.detail.visible });
    },

    onEditNameInput(e) {
      this.setData({ editName: e.detail.value });
    },

    onCancelRename() {
      this.setData({ showRenamePopup: false });
    },

    onConfirmRename() {
      const name = this.data.editName.trim();
      if (!name) {
        wx.showToast({ title: '请输入名称', icon: 'none' });
        return;
      }
      this.syncBook({ title: name }).then(ok => {
        if (ok) {
          this.setData({ showRenamePopup: false });
          wx.showToast({ title: '名称已更新', icon: 'success' });
        }
      });
    },

    onAddMember() {
      this.setData({
        showSettingPopup: false,
        showAddMemberPopup: true,
        newMemberName: ''
      });
    },

    onAddMemberPopupVisible(e) {
      this.setData({ showAddMemberPopup: e.detail.visible });
    },

    onNewMemberInput(e) {
      this.setData({ newMemberName: e.detail.value });
    },

    onConfirmAddMember() {
      const name = this.data.newMemberName.trim();
      if (!name) {
        wx.showToast({ title: '请输入成员名', icon: 'none' });
        return;
      }
      const exists = this.data.book.members.some(m => m.name === name);
      if (exists) {
        wx.showToast({ title: '成员已存在', icon: 'none' });
        return;
      }

      api.addMember(this.data.book.id, { nickname: name }).then(newMember => {
        const book = {
          ...this.data.book,
          members: [...this.data.book.members, newMember]
        };
        this.setData({ book, newMemberName: '' });
        this.triggerEvent('bookchange', { book });
        wx.showToast({ title: '成员已添加', icon: 'success' });
      }).catch(err => {
        wx.showToast({ title: err.message || '添加失败', icon: 'none' });
      });
    },

    onRemoveMember(e) {
      const memberId = e.currentTarget.dataset.id;
      wx.showModal({
        title: '移除成员',
        content: '确定要移除此成员吗？',
        success: (res) => {
          if (res.confirm) {
            api.removeMember(this.data.book.id, memberId).then(() => {
              const book = {
                ...this.data.book,
                members: this.data.book.members.filter(m => m.id !== memberId)
              };
              this.setData({ book });
              this.triggerEvent('bookchange', { book });
              wx.showToast({ title: '成员已移除', icon: 'success' });
            }).catch(err => {
              wx.showToast({ title: err.message || '移除失败', icon: 'none' });
            });
          }
        }
      });
    },

    onAliasInput(e) {
      const name = e.currentTarget.dataset.name;
      const value = e.detail.value;
      const aliases = { ...this.data.memberAliases };
      if (value) {
        aliases[name] = value;
      } else {
        delete aliases[name];
      }
      this.setData({ memberAliases: aliases });
    },

    onResetAlias(e) {
      const name = e.currentTarget.dataset.name;
      const aliases = { ...this.data.memberAliases };
      delete aliases[name];
      this.setData({ memberAliases: aliases });
    },

    onSaveAliases() {
      const bookId = this.data.book.id;
      const aliases = this.data.memberAliases;
      const payload = {};
      Object.keys(aliases).forEach(k => {
        if (aliases[k]) payload[k] = aliases[k];
      });

      api.updateBookAliases(bookId, payload).then(updatedBook => {
        this.setData({ book: updatedBook || { ...this.data.book, memberAliases: aliases } });
        this.triggerEvent('bookchange', { book: updatedBook || this.data.book });
        wx.showToast({ title: '别名已保存', icon: 'success' });
      }).catch(err => {
        wx.showToast({ title: err.message || '保存失败', icon: 'none' });
      });
    },

    onOpenTripMapLink() {
      if (!this.data.isCreator || !this.data.book.id) return;
      this.setData({ showSettingPopup: false });
      wx.navigateTo({ url: `/pages/tripmapLink/index?bookId=${this.data.book.id}` });
    },

    onOpenPacking() {
      this.setData({ showSettingPopup: false });
      wx.navigateTo({ url: `/pages/packing/index?bookId=${this.data.book.id}` });
    },

    onOpenAuditLogs() {
      this.setData({ showSettingPopup: false });
      api.getAuditLogs(this.data.book.id).then(data => {
        const logs = ((data && data.logs) || []).map(l => ({
          ...l,
          createdAtText: String(l.createdAt || '').replace('T', ' ').slice(0, 16)
        }));
        this.setData({ auditLogs: logs, showAuditPopup: true });
      }).catch(err => {
        wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
      });
    },

    onAuditPopupVisible(e) {
      this.setData({ showAuditPopup: e.detail.visible });
    },

    onOpenBudgetPopup() {
      const book = this.data.book || {};
      const bc = book.baseCurrency || 'CNY';
      const idx = Math.max(0, this.data.baseCurrencyOptions.indexOf(bc));
      this.setData({
        showSettingPopup: false,
        showBudgetPopup: true,
        editBudget: book.budget ? String(book.budget) : '',
        baseCurrencyIndex: idx,
        editCustomCats: [...(book.customCategories || [])],
        newCustomCat: ''
      });
    },

    onBudgetPopupVisible(e) {
      this.setData({ showBudgetPopup: e.detail.visible });
    },

    onEditBudgetInput(e) {
      this.setData({ editBudget: e.detail.value });
    },

    onBaseCurrencyChange(e) {
      this.setData({ baseCurrencyIndex: Number(e.detail.value) || 0 });
    },

    onCustomCatInput(e) {
      this.setData({ newCustomCat: e.detail.value });
    },

    onAddCustomCat() {
      const name = (this.data.newCustomCat || '').trim();
      if (!name) return;
      if (this.data.editCustomCats.some(c => c.name === name)) {
        wx.showToast({ title: '分类已存在', icon: 'none' });
        return;
      }
      this.setData({
        editCustomCats: [...this.data.editCustomCats, { name, icon: '📦' }],
        newCustomCat: ''
      });
    },

    onRemoveCustomCat(e) {
      const name = e.currentTarget.dataset.name;
      this.setData({
        editCustomCats: this.data.editCustomCats.filter(c => c.name !== name)
      });
    },

    onCancelBudget() {
      this.setData({ showBudgetPopup: false });
    },

    onConfirmBudget() {
      const rawBudget = (this.data.editBudget || '').trim();
      const budget = rawBudget === '' ? 0 : parseFloat(rawBudget);
      if (!Number.isFinite(budget) || budget < 0) {
        wx.showToast({ title: '请输入有效的预算金额', icon: 'none' });
        return;
      }
      const baseCurrency = this.data.baseCurrencyOptions[this.data.baseCurrencyIndex] || 'CNY';
      this.syncBook({
        budget,
        baseCurrency,
        customCategories: this.data.editCustomCats
      }).then(ok => {
        if (ok) {
          this.setData({ showBudgetPopup: false });
          wx.showToast({ title: '已保存', icon: 'success' });
        }
      });
    },

    onToggleLock() {
      const targetLocked = !this.data.book.isLocked;
      this.setData({ showSettingPopup: false });
      wx.showModal({
        title: targetLocked ? '结账锁定账本' : '解除结账锁定',
        content: targetLocked
          ? '锁定后所有成员仅可查看，不可增删改账单/行程/公费记录。确定锁定吗？'
          : '解锁后成员可继续编辑账本数据。确定解锁吗？',
        success: (res) => {
          if (!res.confirm) return;
          api.setBookLock(this.data.book.id, targetLocked).then(updatedBook => {
            this.setData({ book: updatedBook });
            this.triggerEvent('bookchange', { book: updatedBook });
            wx.showToast({ title: targetLocked ? '已锁定' : '已解锁', icon: 'success' });
          }).catch(err => {
            wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
          });
        }
      });
    },

    onResetInviteCode() {
      this.setData({ showSettingPopup: false });
      wx.showModal({
        title: '重置邀请链接',
        content: '重置后旧的邀请链接将立即失效，确定继续吗？',
        success: (res) => {
          if (!res.confirm) return;
          api.resetInviteCode(this.data.book.id).then(data => {
            const book = {
              ...this.data.book,
              inviteCode: (data && data.inviteCode) || ''
            };
            this.setData({ book });
            this.triggerEvent('bookchange', { book });
            wx.showToast({ title: '邀请链接已重置', icon: 'success' });
          }).catch(err => {
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
        }
      });
    },

    onLeaveBook() {
      this.setData({ showSettingPopup: false });
      wx.showModal({
        title: '退出账本',
        content: '退出后将无法查看该账本，历史账务记录会保留。确定退出吗？',
        confirmText: '退出',
        confirmColor: '#FF6B6B',
        success: (res) => {
          if (!res.confirm) return;
          api.leaveBook(this.data.book.id).then(() => {
            wx.showToast({ title: '已退出账本', icon: 'success' });
            setTimeout(() => {
              wx.reLaunch({ url: '/pages/index/index' });
            }, 800);
          }).catch(err => {
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
        }
      });
    },

    onDisbandBook() {
      this.setData({ showSettingPopup: false });
      wx.showModal({
        title: '解散账本',
        content: '确定要解散该账本吗？此操作不可撤销。',
        confirmText: '解散',
        confirmColor: '#FF6B6B',
        success: (res) => {
          if (res.confirm) {
            api.deleteBook(this.data.book.id).then(() => {
              wx.showToast({ title: '账本已解散', icon: 'success' });
              setTimeout(() => {
                wx.navigateBack();
              }, 1200);
            }).catch(err => {
              wx.showToast({ title: err.message || '操作失败', icon: 'none' });
            });
          }
        }
      });
    },

    onMemberTap() {
      wx.navigateTo({ url: `/pages/memberList/index?bookId=${this.data.book.id}` });
    },

    onShareTap() {
      this.triggerEvent('share');
    }
  }
});
