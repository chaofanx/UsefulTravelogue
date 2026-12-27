const api = require('../../../utils/api');
const cache = require('../../../utils/cache');
const { generateShareImage } = require('../../../utils/shareImage');
const { dateToStr, clampDate, formatAmount } = require('../../../utils/util');
const { parseBookId, switchBookTab, inviteShare } = require('../../../utils/bookPage');

function mergeBillGroups(existing, incoming) {
  const map = new Map();
  (existing || []).forEach(g => map.set(g.date, { ...g, bills: [...(g.bills || [])] }));
  (incoming || []).forEach(g => {
    if (map.has(g.date)) {
      const target = map.get(g.date);
      const seen = new Set(target.bills.map(b => b.id));
      (g.bills || []).forEach(b => {
        if (!seen.has(b.id)) target.bills.push(b);
      });
      target.totalOut = Number((Number(target.totalOut || 0) + Number(g.totalOut || 0)).toFixed(2));
    } else {
      map.set(g.date, { ...g, bills: [...(g.bills || [])] });
    }
  });
  return Array.from(map.values()).sort((a, b) => (a.date < b.date ? 1 : -1));
}

function countBills(groups) {
  return (groups || []).reduce((acc, g) => acc + ((g.bills && g.bills.length) || 0), 0);
}

Page({
  data: {
    bookId: 0,
    book: {},
    groupedBills: [],
    loading: true,
    loadingMore: false,
    page: 1,
    pageSize: 30,
    hasMore: false,
    totalBills: 0,
    loadedCount: 0,
    filteredTotalText: '0.00',
    filterCategory: '',
    filterPayerId: 0,
    filterPayerLabel: '付款人',
    payerFilterLabels: ['全部付款人'],
    payerFilterIndex: 0,
    filterKeyword: '',
    hasActiveFilter: false,
    skeletonRows: [
      [{ width: '35%', height: '28rpx' }],
      [{ width: '100%', height: '84rpx', borderRadius: '16rpx' }],
      [{ width: '100%', height: '84rpx', borderRadius: '16rpx' }],
      [{ width: '100%', height: '84rpx', borderRadius: '16rpx' }]
    ],
    memberAliases: {},
    isVip: false,
    otherEmojis: [],

    // 表单弹层
    showFormPopup: false,
    editingId: null,
    formAmount: '',
    formCurrency: 'CNY',
    currencySymbol: '¥',
    currencyIndex: 0,
    currencies: [{ code: 'CNY', name: '人民币', symbol: '¥', rate: 1 }],
    currencyLabels: ['人民币 CNY'],
    convertText: '',
    editRate: 0,
    editCurrency: '',
    formCategory: '',
    formPayerId: '',
    formParticipants: [],
    participantMap: {},
    formRemark: '',
    formDate: '',
    formIcon: '',
    formExclude: false,
    formSplitType: 'equal',
    formSplitDetails: {},
    splitDetailHint: '',
    formReceiptImage: '',
    formScheduleId: null,
    showAiTextPopup: false,
    aiTextInput: '',
    aiParsing: false,
    aiDraftBanner: '',
    aiExamples: [
      '刚才打车花了38元，我付的，全员AA',
      '拉面2800日元，小明垫付，2人平摊',
      '公费买矿泉水25元'
    ],
    splitTypeOptions: [
      { key: 'equal', label: '均分' },
      { key: 'exact', label: '按金额' },
      { key: 'shares', label: '按份数' },
      { key: 'percentage', label: '按比例' },
      { key: 'pool', label: '公费' }
    ],
    allCategories: [],
    budgetInfo: null,
    todayStr: '',
    minDateStr: '',
    maxDateStr: '',
    yesterdayStr: '',
    members: [],
    // 兜底默认值，与后端 CATEGORY_EMOJI_MAP 保持一致；运行时以 /system/categories 为准
    categories: [
      { name: '餐饮', icon: '🍽️' },
      { name: '交通', icon: '🚗' },
      { name: '住宿', icon: '🏨' },
      { name: '娱乐', icon: '🎮' },
      { name: '门票', icon: '🎫' },
      { name: '购物', icon: '🛍️' },
      { name: '其他', icon: '📦' }
    ]
  },

  onLoad(options) {
    const bookId = parseBookId(options.id);
    if (!bookId) return;
    this.data.bookId = bookId;
    this._pendingSchedulePrefill = options.scheduleId
      ? {
          scheduleId: Number(options.scheduleId),
          date: options.scheduleDate || '',
          location: decodeURIComponent(options.scheduleLocation || '')
        }
      : null;
    this.loadData();
    this.loadVipAndEmojis();
  },

  onShow() {
    this.loadData();
  },

  // 获取会员状态（决定备注/不计分账控件显隐）和「其他」分类可选 emoji
  loadVipAndEmojis() {
    const profileKey = cache.keys.profile();
    const cachedProfile = cache.get(profileKey);
    if (cachedProfile !== undefined) {
      this.setData({ isVip: !!(cachedProfile && cachedProfile.vip) });
    }
    cache.fetchAndCache(profileKey, () => api.getUserProfile()).then(profile => {
      this.setData({ isVip: !!(profile && profile.vip) });
    }).catch(() => {});

    const emojisKey = cache.keys.emojis();
    const cachedEmojis = cache.get(emojisKey);
    if (cachedEmojis !== undefined) {
      this.setData({ otherEmojis: (cachedEmojis && cachedEmojis.emojis) || [] });
    }
    cache.fetchAndCache(emojisKey, () => api.getSystemEmojis()).then(data => {
      this.setData({ otherEmojis: (data && data.emojis) || [] });
    }).catch(() => {});

    // 币种与汇率：仅用于表单折算预览，入账汇率以后端为准；失败时只能记人民币
    const ratesKey = cache.keys.exchangeRates();
    const cachedRates = cache.get(ratesKey);
    if (cachedRates !== undefined) this.applyCurrencies(cachedRates);
    cache.fetchAndCache(ratesKey, () => api.getExchangeRates()).then(data => {
      this.applyCurrencies(data);
    }).catch(() => {});

    // 分类以后端为准；data.categories 里的默认值仅用于首次请求返回前/请求失败时兜底
    const catKey = cache.keys.categories();
    const cachedCats = cache.get(catKey);
    if (cachedCats !== undefined && cachedCats.categories) {
      this.setData({ categories: cachedCats.categories });
    }
    cache.fetchAndCache(catKey, () => api.getSystemCategories()).then(data => {
      if (data && data.categories && data.categories.length) {
        this.setData({ categories: data.categories });
      }
    }).catch(() => {});
  },

  loadData() {
    const bookId = this.data.bookId;
    const hasFilter = !!(this.data.filterCategory || this.data.filterPayerId || (this.data.filterKeyword || '').trim());
    if (!hasFilter) {
      cache.load(this, [
        { key: cache.keys.book(bookId), fetch: () => api.getBook(bookId) },
        { key: cache.keys.bills(bookId), fetch: () => api.getBills(bookId, { page: 1, size: this.data.pageSize }) }
      ], (book, billsData) => this.applyData(book, billsData, false));
      return;
    }
    this.setData({ loading: true });
    this.fetchFilteredBills(1, false);
  },

  fetchFilteredBills(page, append) {
    const { bookId, pageSize, filterCategory, filterPayerId, filterKeyword } = this.data;
    const params = { page, size: pageSize };
    if (filterCategory) params.category = filterCategory;
    if (filterPayerId) params.payerMemberId = filterPayerId;
    if ((filterKeyword || '').trim()) params.keyword = filterKeyword.trim();
    if (append) this.setData({ loadingMore: true });

    return api.getBills(bookId, params).then(billsData => {
      this.applyData(this.data.book, billsData, append);
    }).catch(err => {
      this.setData({ loading: false, loadingMore: false });
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
    });
  },

  applyData(book, billsData, append) {
    const members = (book && book.members) ? book.members : [];
    const memberAliases = (book && book.memberAliases) ? book.memberAliases : {};
    const incomingGroups = (billsData && billsData.groups) ? billsData.groups : [];
    const groupedBills = append
      ? mergeBillGroups(this.data.groupedBills, incomingGroups)
      : incomingGroups;
    const totalBills = (billsData && typeof billsData.total === 'number')
      ? billsData.total
      : countBills(groupedBills);
    const hasMore = !!(billsData && billsData.hasMore);
    const page = (billsData && billsData.page) || 1;
    const filteredTotalText = formatAmount((billsData && billsData.totalAmount) || 0);
    const payerFilterLabels = ['全部付款人', ...members.map(m => memberAliases[m.name] || m.name)];
    const hasActiveFilter = !!(this.data.filterCategory || this.data.filterPayerId || (this.data.filterKeyword || '').trim());

    const customCats = ((book && book.customCategories) || []).map(c => ({
      name: c.name,
      icon: c.icon || '📦',
      isCustom: true
    }));
    const allCategories = [...this.data.categories, ...customCats];

    let budgetInfo = null;
    if (book && book.budget > 0) {
      const totalAmt = Number((billsData && billsData.totalAmount) || (book && book.totalAmount) || 0);
      const pct = Number(((totalAmt / Number(book.budget)) * 100).toFixed(1));
      budgetInfo = {
        budgetText: formatAmount(book.budget),
        percent: pct,
        widthPercent: Math.min(pct, 100),
        level: pct > 100 ? 'danger' : (pct >= 80 ? 'warning' : 'normal')
      };
    }

    this.setData({
      book: book || {},
      groupedBills,
      members,
      memberAliases,
      allCategories,
      budgetInfo,
      payerFilterLabels,
      totalBills,
      loadedCount: countBills(groupedBills),
      hasMore,
      page,
      filteredTotalText,
      hasActiveFilter,
      loading: false,
      loadingMore: false
    });
    this.refreshShareImage();

    if (this._pendingSchedulePrefill && !book.isLocked) {
      const pf = this._pendingSchedulePrefill;
      this._pendingSchedulePrefill = null;
      this.resetForm();
      this.setData({
        showFormPopup: true,
        formScheduleId: pf.scheduleId,
        formDate: pf.date || this.data.formDate,
        formRemark: pf.location ? `${pf.location}` : ''
      });
    }
  },

  onFilterCategoryTap(e) {
    const filterCategory = e.currentTarget.dataset.category || '';
    this.setData({ filterCategory, hasActiveFilter: !!(filterCategory || this.data.filterPayerId || this.data.filterKeyword.trim()) });
    this.fetchFilteredBills(1, false);
  },

  onPayerFilterChange(e) {
    const idx = Number(e.detail.value) || 0;
    const member = idx > 0 ? this.data.members[idx - 1] : null;
    const filterPayerId = member ? member.id : 0;
    const filterPayerLabel = member ? (this.data.memberAliases[member.name] || member.name) : '付款人';
    this.setData({
      payerFilterIndex: idx,
      filterPayerId,
      filterPayerLabel,
      hasActiveFilter: !!(this.data.filterCategory || filterPayerId || this.data.filterKeyword.trim())
    });
    this.fetchFilteredBills(1, false);
  },

  onKeywordInput(e) {
    const filterKeyword = e.detail.value || '';
    this.setData({
      filterKeyword,
      hasActiveFilter: !!(this.data.filterCategory || this.data.filterPayerId || filterKeyword.trim())
    });
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = setTimeout(() => this.fetchFilteredBills(1, false), 300);
  },

  onKeywordConfirm() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this.fetchFilteredBills(1, false);
  },

  onClearKeyword() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this.setData({
      filterKeyword: '',
      hasActiveFilter: !!(this.data.filterCategory || this.data.filterPayerId)
    });
    this.fetchFilteredBills(1, false);
  },

  onResetFilters() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this.setData({
      filterCategory: '',
      filterPayerId: 0,
      filterPayerLabel: '付款人',
      payerFilterIndex: 0,
      filterKeyword: '',
      hasActiveFilter: false
    });
    this.loadData();
  },

  onLoadMore() {
    if (this.data.loadingMore || !this.data.hasMore) return;
    this.fetchFilteredBills(this.data.page + 1, true);
  },

  onReachBottom() {
    this.onLoadMore();
  },

  onBookChange(e) {
    this.setData({ book: e.detail.book });
    this.refreshShareImage();
  },

  // 生成分享封面图（账本封面 + 左下角账本名），供 onShareAppMessage 使用
  refreshShareImage() {
    const book = this.data.book;
    if (!book || !book.id) return;
    // 标题/封面/底色都没变时不重复生成；失败不记 key，下次自动重试
    const key = [book.id, book.title, book.cover, book.coverColor].join('|');
    if (key === this._shareImgKey || key === this._shareImgPendingKey) return;
    this._shareImgPendingKey = key;

    this._shareImgReady = generateShareImage(this, book).then(path => {
      this._shareImgPendingKey = '';
      this.shareImageUrl = path;
      this._shareImgKey = key;
      return path;
    }).catch(() => {
      this._shareImgPendingKey = '';
      this.shareImageUrl = '';
      return '';
    });
  },

  // ========== 表单弹层 ==========

  applyCurrencies(data) {
    const list = (data && data.currencies) ? data.currencies : [];
    if (list.length === 0) return;
    const index = Math.max(0, list.findIndex(c => c.code === this.data.formCurrency));
    this.setData({
      currencies: list,
      currencyLabels: list.map(c => `${c.name} ${c.code}`),
      currencyIndex: index
    });
    this.refreshConvert();
  },

  // 刷新币种符号和「≈ ¥xx」折算预览；编辑同币种账单时沿用记账时的汇率快照
  refreshConvert() {
    const { formCurrency, formAmount, currencies, editCurrency, editRate } = this.data;
    const cur = currencies.find(c => c.code === formCurrency);
    if (!cur || cur.code === 'CNY') {
      this.setData({ currencySymbol: '¥', convertText: '' });
      return;
    }
    const rate = (editCurrency === formCurrency && editRate) ? editRate : cur.rate;
    const amount = parseFloat(formAmount);
    const rateText = `1 ${cur.code} ≈ ¥${Number(rate.toPrecision(4))}`;
    this.setData({
      currencySymbol: cur.symbol,
      convertText: amount > 0 ? `≈ ¥${(amount * rate).toFixed(2)}（${rateText}）` : rateText
    });
  },

  onCurrencyChange(e) {
    const index = Number(e.detail.value);
    const cur = this.data.currencies[index];
    if (!cur) return;
    this.setData({ currencyIndex: index, formCurrency: cur.code });
    this.refreshConvert();
  },

  buildParticipantMap(list) {
    const map = {};
    (list || []).forEach(n => { map[n] = true; });
    return map;
  },

  // 账单里的付款人/分摊人以成员 ID 标识；历史账单缺 ID 时按昵称回退匹配
  namesToIds(names) {
    const byName = {};
    this.data.members.forEach(m => { byName[m.name] = m.id; });
    return (names || []).map(n => byName[n]).filter(Boolean);
  },

  resetForm() {
    const participants = this.data.members.map(m => m.id);
    const now = new Date();
    const todayStr = dateToStr(now);
    const yesterdayStr = dateToStr(new Date(now.getTime() - 86400000));
    const { startDate: minDateStr = '', endDate: maxDateStr = '' } = this.data.book || {};
    let defaultCurrency = 'CNY';
    try {
      defaultCurrency = wx.getStorageSync('defaultCurrency') || 'CNY';
    } catch (e) {}
    const currencyIndex = Math.max(0, this.data.currencies.findIndex(c => c.code === defaultCurrency));
    const resolvedCurrency = this.data.currencies[currencyIndex] ? this.data.currencies[currencyIndex].code : 'CNY';
    this.setData({
      editingId: null,
      formAmount: '',
      formCurrency: resolvedCurrency,
      currencyIndex,
      editRate: 0,
      editCurrency: '',
      formCategory: '',
      formPayerId: this.data.members.length > 0 ? this.data.members[0].id : '',
      formParticipants: participants,
      participantMap: this.buildParticipantMap(participants),
      formRemark: '',
      formDate: clampDate(todayStr, minDateStr, maxDateStr),
      formIcon: '',
      formExclude: false,
      formSplitType: 'equal',
      formSplitDetails: {},
      splitDetailHint: '',
      formReceiptImage: '',
      formScheduleId: null,
      aiDraftBanner: '',
      todayStr,
      yesterdayStr,
      minDateStr,
      maxDateStr
    });
    this.refreshConvert();
  },

  onAddBill() {
    this.resetForm();
    this.setData({ showFormPopup: true });
  },

  onBillTap(e) {
    const bill = e.detail.bill;
    if (this.data.book && this.data.book.isLocked) {
      if (bill && bill.receiptImage) {
        wx.previewImage({ urls: [bill.receiptImage] });
      } else {
        wx.showToast({ title: '账本已结账锁定，仅可查看', icon: 'none' });
      }
      return;
    }
    let participants = bill.splitMemberIds;
    if (!participants || participants.length === 0) {
      participants = (bill.splitParticipants && bill.splitParticipants.length > 0)
        ? this.namesToIds(bill.splitParticipants)
        : this.data.members.map(m => m.id);
    }
    const payerId = bill.payerMemberId || this.namesToIds([bill.payer])[0] || '';
    const now = new Date();
    const todayStr = dateToStr(now);
    const yesterdayStr = dateToStr(new Date(now.getTime() - 86400000));
    const { startDate: minDateStr = '', endDate: maxDateStr = '' } = this.data.book || {};
    // 「其他」分类的自定义 emoji 直接存在 icon 字段（区别于 'other' 等内置图标名）
    const customIcon = (bill.category === '其他' && bill.icon && bill.icon !== 'other') ? bill.icon : '';
    this.setData({
      showFormPopup: true,
      editingId: bill.id,
      // 非人民币账单回显原币种金额，保存时后端沿用记账时的汇率快照
      formAmount: String((bill.currency && bill.currency !== 'CNY' && bill.originalAmount != null ? bill.originalAmount : bill.amount) || ''),
      formCurrency: bill.currency || 'CNY',
      currencyIndex: Math.max(0, this.data.currencies.findIndex(c => c.code === (bill.currency || 'CNY'))),
      editCurrency: bill.currency || 'CNY',
      editRate: bill.exchangeRate || 0,
      formCategory: bill.category || '',
      formPayerId: payerId,
      formParticipants: participants,
      participantMap: this.buildParticipantMap(participants),
      formRemark: bill.remark || '',
      formDate: bill.date || todayStr,
      formIcon: customIcon,
      formExclude: !!bill.excludeFromSplit,
      formSplitType: bill.splitType || 'equal',
      formSplitDetails: bill.splitDetails ? { ...bill.splitDetails } : {},
      splitDetailHint: '',
      formReceiptImage: bill.receiptImage || '',
      formScheduleId: bill.scheduleId || null,
      aiDraftBanner: '',
      todayStr,
      yesterdayStr,
      minDateStr,
      maxDateStr
    });
    this.refreshConvert();
  },

  onFormPopupVisible(e) {
    if (!e.detail.visible) {
      this.setData({ showFormPopup: false });
    }
  },

  onAmountInput(e) {
    this.setData({ formAmount: e.detail.value });
    this.refreshConvert();
  },

  onCategoryTap(e) {
    const name = e.currentTarget.dataset.name;
    this.setData({
      formCategory: name,
      // 切换出「其他」分类时清掉自定义 emoji
      formIcon: name === '其他' ? this.data.formIcon : ''
    });
  },

  onDateQuick(e) {
    this.setData({ formDate: e.currentTarget.dataset.date });
  },

  onDatePick(e) {
    this.setData({ formDate: e.detail.value });
  },

  onEmojiTap(e) {
    const emoji = e.currentTarget.dataset.emoji;
    this.setData({ formIcon: this.data.formIcon === emoji ? '' : emoji });
  },

  onExcludeChange(e) {
    this.setData({ formExclude: !!e.detail.value });
  },

  onSplitTypeTap(e) {
    const formSplitType = e.currentTarget.dataset.type || 'equal';
    this.setData({ formSplitType });
    this.refreshSplitHint();
  },

  onSplitDetailInput(e) {
    const id = String(e.currentTarget.dataset.id);
    const val = e.detail.value;
    const details = { ...this.data.formSplitDetails };
    if (val === '') {
      delete details[id];
    } else {
      details[id] = val;
    }
    this.setData({ formSplitDetails: details });
    this.refreshSplitHint();
  },

  refreshSplitHint() {
    const { formSplitType, formSplitDetails, formParticipants, formAmount } = this.data;
    if (formSplitType !== 'exact' && formSplitType !== 'percentage' && formSplitType !== 'shares') {
      this.setData({ splitDetailHint: '' });
      return;
    }
    const sum = formParticipants.reduce((acc, id) => {
      const v = parseFloat(formSplitDetails[String(id)]);
      return acc + (Number.isFinite(v) && v > 0 ? v : 0);
    }, 0);
    if (formSplitType === 'exact') {
      const total = parseFloat(formAmount) || 0;
      const diff = Number((total - sum).toFixed(2));
      this.setData({
        splitDetailHint: diff === 0 ? '金额已分配完毕' : `已分配 ${sum.toFixed(2)}，剩余 ${diff.toFixed(2)}`
      });
    } else if (formSplitType === 'percentage') {
      const diff = Number((100 - sum).toFixed(2));
      this.setData({
        splitDetailHint: diff === 0 ? '比例合计 100%' : `已分配 ${sum.toFixed(2)}%，剩余 ${diff.toFixed(2)}%`
      });
    } else {
      this.setData({ splitDetailHint: `合计 ${sum} 份` });
    }
  },

  onChooseReceipt() {
    const that = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success(res) {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        wx.showLoading({ title: '上传凭证...', mask: true });
        api.uploadFile(tempFilePath).then(url => {
          wx.hideLoading();
          that.setData({ formReceiptImage: url });
        }).catch(err => {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '上传失败', icon: 'none' });
        });
      }
    });
  },

  onPreviewReceipt() {
    if (this.data.formReceiptImage) {
      wx.previewImage({ urls: [this.data.formReceiptImage] });
    }
  },

  onRemoveReceipt() {
    this.setData({ formReceiptImage: '' });
  },

  // ========== AI 智能记账 ==========

  _ensureVipForAi() {
    if (this.data.isVip) return true;
    wx.showModal({
      title: '高级会员专属',
      content: 'AI 拍小票识别与一句话快记仅向高级会员开放，是否前往会员中心了解？',
      confirmText: '查看会员',
      success: (res) => {
        if (res.confirm) {
          wx.navigateTo({ url: '/pages/vip/index' });
        }
      }
    });
    return false;
  },

  applyAiDraft(draft, fallbackReceiptUrl) {
    this.resetForm();
    const { members, allCategories, currencies, minDateStr, maxDateStr, todayStr } = this.data;
    const validMemberIds = new Set(members.map(m => m.id));
    const categoryNames = new Set((allCategories || []).map(c => c.name));

    const currency = (draft && draft.currency) || this.data.formCurrency || 'CNY';
    const currencyIndex = Math.max(0, currencies.findIndex(c => c.code === currency));
    const resolvedCurrency = currencies[currencyIndex] ? currencies[currencyIndex].code : 'CNY';

    const category = (draft && draft.category && categoryNames.has(draft.category))
      ? draft.category
      : '其他';

    const rawDate = (draft && draft.date) || todayStr;
    const formDate = clampDate(rawDate, minDateStr, maxDateStr);

    const formSplitType = (draft && draft.splitType) || 'equal';
    const formPayerId = (draft && draft.payerMemberId && validMemberIds.has(draft.payerMemberId))
      ? draft.payerMemberId
      : this.data.formPayerId;

    let formParticipants = this.data.formParticipants;
    if (draft && Array.isArray(draft.splitMemberIds)) {
      const matched = draft.splitMemberIds.filter(id => validMemberIds.has(id));
      if (matched.length > 0) formParticipants = matched;
    }

    const formSplitDetails = {};
    if (draft && draft.splitDetails && typeof draft.splitDetails === 'object') {
      Object.keys(draft.splitDetails).forEach(k => {
        const idNum = Number(k);
        if (validMemberIds.has(idNum)) {
          formSplitDetails[String(idNum)] = String(draft.splitDetails[k]);
        }
      });
    }

    const summary = (draft && draft.rawSummary) ? `：${draft.rawSummary}` : '';
    const aiDraftBanner = `AI 已预填草稿${summary}，请核对后保存`;

    this.setData({
      showFormPopup: true,
      formAmount: (draft && draft.amount != null && Number(draft.amount) > 0) ? String(draft.amount) : '',
      formCurrency: resolvedCurrency,
      currencyIndex,
      formCategory: category,
      formDate,
      formSplitType,
      formPayerId,
      formParticipants,
      participantMap: this.buildParticipantMap(formParticipants),
      formSplitDetails,
      formRemark: (draft && draft.remark) || '',
      formReceiptImage: (draft && draft.receiptImage) || fallbackReceiptUrl || '',
      aiDraftBanner
    });
    this.refreshConvert();
    this.refreshSplitHint();
  },

  onAiReceiptTap() {
    if (this.data.book && this.data.book.isLocked) {
      wx.showToast({ title: '账本已结账锁定，仅可查看', icon: 'none' });
      return;
    }
    if (!this._ensureVipForAi()) return;

    const that = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera', 'album'],
      success(res) {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        wx.showLoading({ title: '上传并识别中...', mask: true });
        api.uploadFile(tempFilePath).then(url => {
          return api.parseBillReceipt(that.data.bookId, { imageUrl: url }).then(draft => {
            wx.hideLoading();
            that.applyAiDraft(draft, url);
          }).catch(err => {
            wx.hideLoading();
            wx.showToast({ title: (err && err.message) || '识别失败，请手动填写', icon: 'none' });
            that.resetForm();
            that.setData({ showFormPopup: true, formReceiptImage: url });
          });
        }).catch(err => {
          wx.hideLoading();
          wx.showToast({ title: (err && err.message) || '上传失败', icon: 'none' });
        });
      }
    });
  },

  onOpenAiText() {
    if (this.data.book && this.data.book.isLocked) {
      wx.showToast({ title: '账本已结账锁定，仅可查看', icon: 'none' });
      return;
    }
    if (!this._ensureVipForAi()) return;
    this.setData({ showAiTextPopup: true });
  },

  onCloseAiText() {
    this.setData({ showAiTextPopup: false });
  },

  onAiTextPopupVisible(e) {
    if (!e.detail.visible) {
      this.setData({ showAiTextPopup: false });
    }
  },

  onAiTextInput(e) {
    this.setData({ aiTextInput: e.detail.value || '' });
  },

  onAiExampleTap(e) {
    const text = e.currentTarget.dataset.text || '';
    this.setData({ aiTextInput: text });
  },

  onSubmitAiText() {
    const text = (this.data.aiTextInput || '').trim();
    if (!text) {
      wx.showToast({ title: '请输入消费描述', icon: 'none' });
      return;
    }
    if (this.data.aiParsing) return;

    this.setData({ aiParsing: true });
    wx.showLoading({ title: 'AI 解析中...', mask: true });
    api.parseBillText(this.data.bookId, { text }).then(draft => {
      wx.hideLoading();
      this.setData({ aiParsing: false, showAiTextPopup: false, aiTextInput: '' });
      this.applyAiDraft(draft, '');
    }).catch(err => {
      wx.hideLoading();
      this.setData({ aiParsing: false });
      wx.showToast({ title: (err && err.message) || '解析失败，请稍后重试', icon: 'none' });
    });
  },

  onPayerTap(e) {
    this.setData({ formPayerId: e.currentTarget.dataset.id });
  },

  onParticipantTap(e) {
    const id = e.currentTarget.dataset.id;
    let participants = [...this.data.formParticipants];
    const idx = participants.indexOf(id);
    if (idx >= 0) {
      participants.splice(idx, 1);
    } else {
      participants.push(id);
    }
    this.setData({
      formParticipants: participants,
      participantMap: this.buildParticipantMap(participants)
    });
  },

  onSelectAllParticipants() {
    const participants = this.data.members.map(m => m.id);
    this.setData({
      formParticipants: participants,
      participantMap: this.buildParticipantMap(participants)
    });
  },

  onSelectOnlyMe() {
    const meId = getApp().globalData.userInfo?.id;
    const myMember = this.data.members.find(m => m.userId === meId) || this.data.members[0];
    if (!myMember) return;
    const participants = [myMember.id];
    this.setData({
      formParticipants: participants,
      participantMap: this.buildParticipantMap(participants)
    });
  },

  onRemarkInput(e) {
    this.setData({ formRemark: e.detail.value });
  },

  onCancelForm() {
    this.setData({ showFormPopup: false });
  },

  onConfirmBill() {
    const {
      formAmount, formCurrency, formCategory, formPayerId, formParticipants, formRemark,
      formDate, formIcon, formExclude, isVip, editingId, bookId,
      formSplitType, formSplitDetails, formReceiptImage, formScheduleId
    } = this.data;
    if (!formAmount || parseFloat(formAmount) <= 0) {
      wx.showToast({ title: '请输入金额', icon: 'none' });
      return;
    }
    if (!formCategory) {
      wx.showToast({ title: '请选择分类', icon: 'none' });
      return;
    }
    if (formSplitType !== 'pool' && !formPayerId) {
      wx.showToast({ title: '请选择付款人', icon: 'none' });
      return;
    }
    if (formParticipants.length === 0) {
      wx.showToast({ title: '请至少选择一位参与分摊的人', icon: 'none' });
      return;
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const billData = {
      category: formCategory,
      amount: parseFloat(formAmount),
      currency: formCurrency,
      date: formDate || dateToStr(now),
      time: timeStr,
      splitType: formSplitType || 'equal',
      splitMemberIds: formParticipants,
      remark: formRemark || '',
      receiptImage: formReceiptImage || '',
    };
    if (formSplitType !== 'pool') {
      billData.payerMemberId = formPayerId;
    }
    if (formScheduleId) {
      billData.scheduleId = formScheduleId;
    }
    if (formSplitType === 'exact' || formSplitType === 'shares' || formSplitType === 'percentage') {
      const details = {};
      formParticipants.forEach(id => {
        const val = parseFloat(formSplitDetails[String(id)]);
        if (Number.isFinite(val) && val > 0) details[String(id)] = val;
      });
      billData.splitDetails = details;
    }
    if (formCategory === '其他' && formIcon) {
      billData.icon = formIcon;
    }
    // 不计入分账为高级会员功能，普通用户不携带该字段
    if (isVip) {
      billData.excludeFromSplit = formExclude;
    }

    const promise = editingId
      ? api.updateBill(bookId, editingId, billData)
      : api.createBill(bookId, billData);

    promise.then(() => {
      wx.showToast({ title: editingId ? '账单已更新' : '记账成功！', icon: 'success' });
      this.setData({ showFormPopup: false });
      this.loadData();
    }).catch(err => {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    });
  },

  onDeleteBill() {
    const { editingId, bookId } = this.data;
    if (!editingId) return;

    wx.showModal({
      title: '删除账单',
      content: '确定要删除这笔账单吗？',
      confirmColor: '#FF6B6B',
      success: (res) => {
        if (res.confirm) {
          api.deleteBill(bookId, editingId).then(() => {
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

  // ========== 其他 ==========

  onTabChange(e) {
    switchBookTab(this.data.bookId, e.detail.key);
  },

  onShareAppMessage() {
    // 指向邀请落地页，好友打开后可直接加入账本
    const share = inviteShare(this.data.book, this.data.bookId);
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
