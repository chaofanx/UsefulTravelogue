const api = require('../../utils/api');
const cache = require('../../utils/cache');
const { parseBookId } = require('../../utils/bookPage');

function formatLocalTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function errorMessage(err, fallback) {
  if (err && err.code === 403) return '仅账本创建者可管理 TripMap 联动';
  if (err && err.code === 404) return '账本不存在，或当前服务尚未启用 TripMap 联动';
  return (err && err.message) || fallback;
}

// 只接收 TripMap 自有协议和固定长度凭据，不解析或打开任意链接。
function parseTripMapQr(value) {
  if (typeof value !== 'string') return null;
  const match = /^tripmap-link:v1:([A-Za-z0-9_-]{22})$/.exec(value);
  return match && match[0] === value ? match[1] : null;
}

function readQr() {
  if (typeof wx.scanCode !== 'function') return Promise.resolve({ kind: 'unavailable' });
  return new Promise(resolve => {
    try {
      wx.scanCode({
        onlyFromCamera: true,
        scanType: ['qrCode'],
        success: res => resolve({ kind: 'scan', result: res && res.result }),
        fail: err => resolve({ kind: /cancel/i.test((err && err.errMsg) || '') ? 'cancelled' : 'unavailable' })
      });
    } catch (err) {
      resolve({ kind: 'unavailable' });
    }
  });
}

// 用户提供的标题可能含换行或控制字符，只作为纯文本引述。
function displayName(value) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ').trim()
    : '';
}

function confirmQr(tripName, bookName, startDate, endDate) {
  return new Promise(resolve => {
    wx.showModal({
      title: '授权 TripMap 同步',
      content: `TripMap 行程：「${tripName}」\n目标账本：「${bookName}」\n日期：${startDate} 至 ${endDate}\n允许此行程持续向本账本同步地点、地址、坐标、日期、时间和顺序，可能更新已导入的行程，不传输备注、预订、图片或财务数据。可随时解除授权。确认后请回网页完成关联。`,
      confirmText: '授权',
      cancelText: '取消',
      success: res => resolve(res.confirm === true),
      fail: () => resolve(false)
    });
  });
}

// 不把服务端任意错误文本（可能含扫描内容）显示、记录或缓存。
function qrErrorMessage(err) {
  if (err && err.code === 401) return '登录已过期，请重新确认联动状态';
  if (err && err.code === 403) return '没有管理权限或账本已锁定，请刷新状态确认';
  if (err && (err.code === 404 || err.code === 410)) return '二维码已失效，或服务尚未启用扫码关联，请回网页重新生成';
  if (err && err.code === 409) return '授权状态或旅行范围不匹配，请刷新状态并核对两端日期';
  if (err && err.code === 422) return '二维码或行程信息无效，请回网页重新生成';
  if (err && err.code === 429) return '操作过于频繁，请稍后重试';
  return '扫码联动请求失败，请刷新状态后重试';
}

Page({
  data: {
    bookId: 0,
    book: {},
    ready: false,
    linked: false,
    tripName: '',
    lastSyncedAtText: '',
    busy: '',
    error: '',
    pairCode: '',
    expiresAtText: '',
    qrWaiting: false,
    qrWaitUntilText: ''
  },

  onLoad(options) {
    const bookId = parseBookId(options.bookId);
    if (!bookId) return;
    this.setData({ bookId });
  },

  onShow() {
    if (!this.data.bookId) return;
    this._active = true;
    this._visit = (this._visit || 0) + 1;
    this.clearPairCode();
    if (Date.now() >= this._qrWaitUntil) this.clearQrWaiting();
    // 授权状态必须实时确认，不能用上一轮页面或缓存里的状态发放授权码。
    this.setData({ ready: false, error: '', book: {}, linked: false, tripName: '', lastSyncedAtText: '' });
    return this.refreshStatus();
  },

  onHide() {
    this._active = false;
    this._visit = (this._visit || 0) + 1;
    this.clearPairCode();
  },

  onUnload() {
    this.onHide();
    this.clearQrWaiting();
  },

  clearPairCode() {
    clearTimeout(this._expiryTimer);
    this._expiryTimer = null;
    this._expiresAt = 0;
    this.setData({ pairCode: '', expiresAtText: '' });
  },

  setPairCode(result) {
    const expiresAt = Date.parse(result && result.expiresAt);
    if (!result || typeof result.code !== 'string' || result.code.length !== 22 || !/^[A-Za-z0-9_-]{22}$/.test(result.code) || !(expiresAt > Date.now())) {
      throw new Error('未收到有效授权码，请重试');
    }
    this.clearPairCode();
    this._expiresAt = expiresAt;
    this.setData({ pairCode: result.code, expiresAtText: formatLocalTime(result.expiresAt) });
    this._expiryTimer = setTimeout(() => this.clearPairCode(), expiresAt - Date.now());
  },

  clearQrWaiting() {
    clearTimeout(this._qrWaitTimer);
    this._qrWaitTimer = null;
    this._qrWaitUntil = 0;
    this.setData({ qrWaiting: false, qrWaitUntilText: '' });
  },

  setQrWaiting(expiresAt) {
    this.clearQrWaiting();
    if (!(expiresAt > Date.now())) return;
    this._qrWaitUntil = expiresAt;
    this.setData({ qrWaiting: true, qrWaitUntilText: formatLocalTime(expiresAt) });
    this._qrWaitTimer = setTimeout(() => this.clearQrWaiting(), expiresAt - Date.now());
  },

  // 页面离开期间的响应不得显示授权码；返回页面后重新向服务器查询状态。
  runRequest(kind, request, apply, fail) {
    if (!this._active || this._pending) return Promise.resolve(false);
    const visit = this._visit;
    this._pending = true;
    this.setData({ busy: kind });
    const isCurrent = () => this._active && this._visit === visit;

    return Promise.resolve().then(() => isCurrent() ? request(isCurrent) : undefined).then(result => {
      if (isCurrent()) apply(result);
      return true;
    }).catch(err => {
      if (isCurrent()) fail(err);
      return false;
    }).finally(() => {
      this._pending = false;
      if (this._active) {
        this.setData({ busy: '' });
        if (this._visit !== visit) this.refreshStatus();
      }
    });
  },

  refreshStatus() {
    const bookId = this.data.bookId;
    if (!this._active || !bookId || this._pending) return Promise.resolve(false);
    this.setData({ ready: false, error: '' });
    return this.runRequest('status', () => Promise.all([
      api.getTripMapStatus(bookId),
      cache.fetchAndCache(cache.keys.book(bookId), () => api.getBook(bookId))
    ]), ([status, book]) => {
      if (!status || typeof status.linked !== 'boolean') throw new Error('无法确认联动状态，请重试');
      if (status.linked) {
        this.clearPairCode();
        this.clearQrWaiting();
      }
      this.setData({
        ready: true,
        book: book || {},
        linked: status.linked,
        tripName: status.linked ? (status.tripName || '') : '',
        lastSyncedAtText: status.linked ? formatLocalTime(status.lastSyncedAt) : ''
      });
    }, err => {
      this.clearPairCode();
      this.clearQrWaiting();
      this.setData({ ready: false, book: {}, linked: false, tripName: '', lastSyncedAtText: '', error: errorMessage(err, '加载联动状态失败') });
    });
  },

  canStartLink() {
    const { book, ready, linked, qrWaiting } = this.data;
    return this._active && !this._pending && !this._confirming && ready &&
      !linked && !qrWaiting && !book.isLocked && !!book.startDate && !!book.endDate;
  },

  onScanQr() {
    if (!this.canStartLink()) return;
    const { bookId, book } = this.data;
    this.clearPairCode();
    return this.runRequest('scan', async isCurrent => {
      const result = await readQr();
      if (!isCurrent() || result.kind === 'cancelled') return { kind: 'cancelled' };
      if (result.kind !== 'scan') return { kind: 'notice', message: '无法扫码，请使用一次性授权码' };
      const code = parseTripMapQr(result.result);
      if (!code) return { kind: 'notice', message: '不是有效的 TripMap 关联二维码' };

      this.setData({ busy: 'preview' });
      const preview = await api.previewTripMapQr(bookId, code);
      if (!isCurrent()) return { kind: 'cancelled' };

      const tripName = displayName(preview && preview.tripName);
      const expiresAt = Date.parse(preview && preview.expiresAt);
      if (!tripName || !(expiresAt > Date.now())) return { kind: 'notice', message: '二维码已过期或无效，请重新生成' };
      if (preview.startDate !== book.startDate || preview.endDate !== book.endDate) {
        return { kind: 'notice', message: '旅行开始、结束日期需与账本一致' };
      }

      this.setData({ busy: 'confirm' });
      const confirmed = await confirmQr(tripName, displayName(book.title) || '当前账本', preview.startDate, preview.endDate);
      if (!isCurrent() || !confirmed) return { kind: 'cancelled' };
      if (!(expiresAt > Date.now())) return { kind: 'notice', message: '二维码已过期，请重新生成' };

      // 扫描内容只存在于这次调用的局部变量；用户确认前绝不发送批准请求。
      this.setData({ busy: 'approve' });
      const approved = await api.approveTripMapQr(bookId, code);
      if (!approved || approved.approved !== true) throw new Error('invalid approval response');
      return { kind: 'approved', expiresAt };
    }, result => {
      if (result.kind === 'notice') {
        wx.showToast({ title: result.message, icon: 'none' });
      } else if (result.kind === 'approved') {
        this.setQrWaiting(result.expiresAt);
        wx.showToast({ title: this.data.qrWaiting ? '已授权，请返回网页完成关联' : '授权有效期已结束，请刷新状态', icon: 'none' });
      }
    }, err => {
      this.clearPairCode();
      this.setData({ ready: false, error: qrErrorMessage(err) });
    });
  },

  onGenerateCode() {
    if (!this.canStartLink()) return;
    const { bookId } = this.data;
    this.clearPairCode();
    return this.runRequest('generate', () => api.createTripMapPairCode(bookId), result => {
      this.setPairCode(result);
    }, err => this.actionError(err, '生成授权码失败'));
  },

  onCopyCode() {
    if (!this._active || this._pending || !this.data.ready || !this.data.pairCode) return;
    if (Date.now() >= this._expiresAt) {
      this.clearPairCode();
      wx.showToast({ title: '授权码已过期，请重新生成', icon: 'none' });
      return;
    }
    wx.setClipboardData({
      data: this.data.pairCode,
      fail: () => wx.showToast({ title: '复制失败，请重试', icon: 'none' })
    });
  },

  onRevoke() {
    if (!this._active || this._pending || this._confirming || !this.data.ready) return;
    const bookId = this.data.bookId;
    const visit = this._visit;
    const { linked, qrWaiting } = this.data;
    this._confirming = true;
    wx.showModal({
      title: linked ? '解除 TripMap 关联' : (qrWaiting ? '撤销待完成授权' : '撤销授权码'),
      content: '撤销后未使用的授权码和已有联动权限将失效，已同步行程和账单都会保留。确定继续吗？',
      confirmText: '撤销',
      confirmColor: '#FF6B6B',
      success: res => {
        if (!res.confirm || !this._active || this._visit !== visit || this._pending) return;
        this.clearPairCode();
        this.runRequest('revoke', () => api.revokeTripMapLink(bookId), () => {
          this.clearQrWaiting();
          this.setData({ linked: false, tripName: '', lastSyncedAtText: '' });
          wx.showToast({ title: '已撤销授权', icon: 'success' });
        }, err => this.actionError(err, '撤销失败'));
      },
      complete: () => { this._confirming = false; }
    });
  },

  actionError(err, fallback) {
    // 失败时要求刷新状态，避免并发绑定/撤销后仍显示错误的操作按钮。
    this.clearPairCode();
    this.setData({ ready: false, error: errorMessage(err, fallback) });
  }
});
