const { BASE_URL } = require('./env');
const cache = require('./cache');

// ===== 缓存失效（写操作后集中处理，页面无需关心）=====

// 账单增删改会影响：账单列表、统计、各模式结算方案、个人统计
function invalidateBillRelated(bookId) {
  cache.remove(cache.keys.bills(bookId));
  cache.remove(cache.keys.statistics(bookId));
  cache.remove(cache.keys.books());
  cache.remove(cache.keys.userStats());
  cache.removeByPrefix(cache.keys.book(bookId) + ':settlements');
}

// 结算记录增删会影响：各模式结算方案、记录列表
function invalidateSettlementRelated(bookId) {
  cache.removeByPrefix(cache.keys.book(bookId) + ':settlements');
  cache.remove(cache.keys.settlementRecords(bookId));
}

// 账本信息/成员变动会影响：账本列表、该账本详情、个人统计
function invalidateBookRelated(bookId) {
  cache.remove(cache.keys.books());
  cache.remove(cache.keys.book(bookId));
  cache.remove(cache.keys.userStats());
}

function getToken() {
  try {
    return wx.getStorageSync('token') || '';
  } catch (e) {
    return '';
  }
}

function setToken(token) {
  try {
    wx.setStorageSync('token', token);
  } catch (e) {}
}

function clearToken() {
  try {
    wx.removeStorageSync('token');
  } catch (e) {}
}

// ===== 字段命名转换（边界统一）=====
// 后端统一 snake_case，前端统一 camelCase。
// 出参（响应）一律转 camelCase，入参（请求体/查询）一律转回 snake_case。
// member_aliases / memberAliases 和 split_details / splitDetails 的内部 key 不能被大小写转换
const PRESERVE_VALUE_KEYS = {
  member_aliases: true,
  memberAliases: true,
  split_details: true,
  splitDetails: true
};

function snakeToCamel(str) {
  return str.replace(/_([a-zA-Z0-9])/g, (_, c) => c.toUpperCase());
}

function camelToSnake(str) {
  return str.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
}

function deepConvert(value, keyFn) {
  if (Array.isArray(value)) {
    return value.map(v => deepConvert(v, keyFn));
  }
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).forEach(k => {
      const nk = keyFn(k);
      out[nk] = PRESERVE_VALUE_KEYS[k] ? value[k] : deepConvert(value[k], keyFn);
    });
    return out;
  }
  return value;
}

function toCamel(value) {
  return deepConvert(value, snakeToCamel);
}

function toSnake(value) {
  return deepConvert(value, camelToSnake);
}

// 开发期必填字段断言：在请求发出前拦截缺失字段，避免等到后端 422 才暴露
function assertRequired(apiName, obj, requiredKeys) {
  if (!obj || typeof obj !== 'object') {
    const message = `[API] ${apiName} 缺少请求参数`;
    console.error(message);
    return Promise.reject({ code: -1, message });
  }
  const missing = requiredKeys.filter(k => obj[k] === undefined || obj[k] === null || obj[k] === '');
  if (missing.length > 0) {
    const message = `[API] ${apiName} 缺少必填字段: ${missing.join(', ')}`;
    console.error(message, obj);
    return Promise.reject({ code: -1, message });
  }
  return null;
}

function request(method, path, data, _retried) {
  const token = getToken();
  return new Promise((resolve, reject) => {
    wx.request({
      url: BASE_URL + path,
      method: method,
      data: data ? toSnake(data) : data,
      header: {
        'Content-Type': 'application/json',
        'Authorization': token ? `Bearer ${token}` : ''
      },
      success(res) {
        if (res.statusCode === 200) {
          const body = res.data;
          if (body && body.code === 0) {
            resolve(toCamel(body.data));
          } else {
            reject({ code: body ? body.code : -1, message: (body && body.message) || '请求失败' });
          }
        } else if (res.statusCode === 401) {
          clearToken();
          if (!_retried && path !== '/user/login') {
            const app = typeof getApp === 'function' ? getApp() : null;
            if (app && typeof app.login === 'function') {
              app.login()
                .then(() => request(method, path, data, true))
                .then(resolve)
                .catch(() => reject({ code: 401, message: '未登录或登录已过期' }));
              return;
            }
          }
          reject({ code: 401, message: '未登录或登录已过期' });
        } else {
          // 后端 4xx 也返回 {code, message}（如 403「仅账本创建者可执行此操作」）
          // 带上 data：409 昵称重名时 data.suggestedNickname 是建议昵称
          const body = res.data;
          reject({
            code: res.statusCode,
            message: (body && body.message) || '请求失败',
            data: body && body.data ? toCamel(body.data) : null
          });
        }
      },
      fail(err) {
        reject({ code: -1, message: err.errMsg || '网络错误' });
      }
    });
  });
}

function get(path, data) {
  return request('GET', path, data);
}

function post(path, data, noAuthRetry = false) {
  return request('POST', path, data, noAuthRetry);
}

function put(path, data) {
  return request('PUT', path, data);
}

function del(path) {
  return request('DELETE', path);
}

// ===== 文件上传 =====
// wx.chooseMedia 返回的 wxfile://（或 http://tmp/）是
// 手机本地临时路径，重启即失效，必须先上传到服务器换取持久 URL 再存库。

// 判断是否为本地临时文件路径
function isTempFilePath(p) {
  return typeof p === 'string' && /^(wxfile:\/\/|https?:\/\/tmp\/)/.test(p);
}

// 文件服务根地址：BASE_URL 去掉末尾的 /api/v1
function fileBaseUrl() {
  return BASE_URL.replace(/\/api\/v1\/?$/, '');
}

// 上传本地临时文件，resolve 持久化的完整 URL（https://.../uploads/xxx.jpg）
function uploadFile(filePath) {
  const token = getToken();
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: BASE_URL + '/upload',
      filePath: filePath,
      name: 'file',
      header: {
        'Authorization': token ? `Bearer ${token}` : ''
      },
      success(res) {
        let body = null;
        try {
          body = JSON.parse(res.data);
        } catch (e) {}
        if (res.statusCode === 200 && body && body.code === 0 && body.data && body.data.url) {
          const url = body.data.url;
          resolve(/^https?:\/\//.test(url) ? url : fileBaseUrl() + url);
        } else if (res.statusCode === 401) {
          clearToken();
          reject({ code: 401, message: '未登录或登录已过期' });
        } else {
          reject({ code: body ? body.code : res.statusCode, message: (body && body.message) || '上传失败' });
        }
      },
      fail(err) {
        reject({ code: -1, message: err.errMsg || '上传失败' });
      }
    });
  });
}

// 响应已是 camelCase。成员对象补一个语义别名 name（= nickname），
// 供模板统一以 member.name 使用。
function normalizeMember(m) {
  if (!m) return m;
  return {
    ...m,
    id: m.id,
    userId: m.userId || null,
    name: m.nickname || m.name || '',
    avatar: m.avatar || '',
    avatarColor: m.avatarColor || ''
  };
}

function normalizeMembers(members) {
  if (!members || !Array.isArray(members)) return [];
  return members.map(normalizeMember);
}

function normalizeBook(book) {
  if (!book) return book;
  return {
    ...book,
    coverColor: book.coverColor || '#4A90D9',
    members: normalizeMembers(book.members)
  };
}

function normalizeBooks(books) {
  if (!books || !Array.isArray(books)) return [];
  return books.map(normalizeBook);
}

function validTripMapQrRequest(bookId, code) {
  return Number.isSafeInteger(bookId) && bookId > 0 &&
    typeof code === 'string' && code.length === 22 && /^[A-Za-z0-9_-]{22}$/.test(code);
}

const api = {
  BASE_URL,

  hasToken() {
    return !!getToken();
  },

  getToken,

  uploadFile,
  isTempFilePath,

  login(code, nickname, avatar) {
    const payload = { code };
    if (nickname) payload.nickname = nickname;
    if (avatar) payload.avatar = avatar;
    return post('/user/login', payload).then(data => {
      if (data && data.token) {
        setToken(data.token);
        // 登录态变化（含换账号/401 后重登），清空会话缓存防止串数据
        cache.clear();
      }
      return data;
    });
  },

  getUserProfile() {
    return get('/user/profile');
  },

  getUserStatistics() {
    return get('/user/statistics');
  },

  updateUserProfile(data) {
    return put('/user/profile', data).then(profile => {
      // 响应即最新资料，直接更新缓存
      cache.set(cache.keys.profile(), profile);
      return profile;
    });
  },


  getBooks() {
    return get('/books').then(data => {
      if (data && data.books) return normalizeBooks(data.books);
      if (Array.isArray(data)) return normalizeBooks(data);
      return data;
    });
  },

  createBook(book) {
    const err = assertRequired('createBook', book, ['title', 'startDate', 'endDate']);
    if (err) return err;
    return post('/books', {
      title: book.title,
      cover: book.cover,
      coverColor: book.coverColor,
      date: book.date,
      startDate: book.startDate,
      endDate: book.endDate
    }).then(data => {
      const normalized = normalizeBook(data);
      cache.remove(cache.keys.books());
      return normalized;
    });
  },

  getBook(bookId, inviteCode) {
    return get(`/books/${bookId}`, inviteCode ? { inviteCode } : undefined).then(data => normalizeBook(data));
  },

  resetInviteCode(bookId) {
    return post(`/books/${bookId}/invite-code/reset`).then(data => {
      invalidateBookRelated(bookId);
      return data;
    });
  },

  updateBook(bookId, updates) {
    return put(`/books/${bookId}`, {
      title: updates.title,
      cover: updates.cover,
      coverColor: updates.coverColor,
      startDate: updates.startDate,
      endDate: updates.endDate,
      baseCurrency: updates.baseCurrency,
      budget: updates.budget,
      customCategories: updates.customCategories
    }).then(data => {
      const normalized = normalizeBook(data);
      cache.remove(cache.keys.books());
      // 响应即最新账本详情，直接更新缓存
      cache.set(cache.keys.book(bookId), normalized);
      return normalized;
    });
  },

  setBookLock(bookId, locked) {
    return post(`/books/${bookId}/lock`, { locked }).then(data => {
      const normalized = normalizeBook(data);
      cache.remove(cache.keys.books());
      cache.set(cache.keys.book(bookId), normalized);
      cache.remove(cache.keys.auditLogs(bookId));
      return normalized;
    });
  },

  deleteBook(bookId) {
    return del(`/books/${bookId}`).then(data => {
      cache.remove(cache.keys.books());
      cache.removeByPrefix(cache.keys.book(bookId));
      return data;
    });
  },

  getBills(bookId, params) {
    return get(`/books/${bookId}/bills`, params);
  },

  createBill(bookId, bill) {
    const err = assertRequired('createBill', bill, ['category', 'amount']);
    if (err) return err;
    if (bill.splitType !== 'pool' && !bill.payer && !bill.payerMemberId) {
      const message = '[API] createBill 缺少必填字段: payer 或 payerMemberId';
      console.error(message, bill);
      return Promise.reject({ code: -1, message });
    }
    return post(`/books/${bookId}/bills`, bill).then(data => {
      invalidateBillRelated(bookId);
      cache.remove(cache.keys.pool(bookId));
      cache.remove(cache.keys.auditLogs(bookId));
      return data;
    });
  },

  updateBill(bookId, billId, bill) {
    return put(`/books/${bookId}/bills/${billId}`, bill).then(data => {
      invalidateBillRelated(bookId);
      return data;
    });
  },

  deleteBill(bookId, billId) {
    return del(`/books/${bookId}/bills/${billId}`).then(data => {
      invalidateBillRelated(bookId);
      return data;
    });
  },

  parseBillText(bookId, data) {
    const err = assertRequired('parseBillText', data, ['text']);
    if (err) return err;
    return post(`/books/${bookId}/bills/parse-text`, data);
  },

  parseBillReceipt(bookId, data) {
    const err = assertRequired('parseBillReceipt', data, ['imageUrl']);
    if (err) return err;
    return post(`/books/${bookId}/bills/parse-receipt`, data);
  },

  // 授权状态和一次性授权码只从服务器获取，不进入会话缓存。
  getTripMapStatus(bookId) {
    return get(`/integrations/tripmap/books/${bookId}/status`);
  },

  createTripMapPairCode(bookId) {
    return post(`/integrations/tripmap/books/${bookId}/pair-code`);
  },

  // 不使用会打印请求体的 assertRequired：扫码授权码属于临时凭据。
  previewTripMapQr(bookId, code) {
    if (!validTripMapQrRequest(bookId, code)) return Promise.reject({ code: 422, message: '无效的 TripMap 授权请求' });
    return post('/integrations/tripmap/qr/preview', { bookId, code }, true);
  },

  approveTripMapQr(bookId, code) {
    if (!validTripMapQrRequest(bookId, code)) return Promise.reject({ code: 422, message: '无效的 TripMap 授权请求' });
    // JWT 过期时让用户刷新状态并重新扫码确认，不自动重放授权。
    return post('/integrations/tripmap/qr/approve', { bookId, code }, true);
  },

  revokeTripMapLink(bookId) {
    return del(`/integrations/tripmap/books/${bookId}/link`);
  },

  getSchedules(bookId) {
    return get(`/books/${bookId}/schedules`);
  },

  createSchedule(bookId, schedule) {
    const err = assertRequired('createSchedule', schedule, ['location']);
    if (err) return err;
    return post(`/books/${bookId}/schedules`, schedule).then(data => {
      cache.remove(cache.keys.schedules(bookId));
      return data;
    });
  },

  updateSchedule(bookId, scheduleId, schedule) {
    return put(`/books/${bookId}/schedules/${scheduleId}`, schedule).then(data => {
      cache.remove(cache.keys.schedules(bookId));
      return data;
    });
  },

  deleteSchedule(bookId, scheduleId) {
    return del(`/books/${bookId}/schedules/${scheduleId}`).then(data => {
      cache.remove(cache.keys.schedules(bookId));
      return data;
    });
  },


  addMember(bookId, member) {
    const err = assertRequired('addMember', member, ['nickname']);
    if (err) return err;
    return post(`/books/${bookId}/members`, member).then(data => {
      invalidateBookRelated(bookId);
      return normalizeMember(data);
    });
  },

  // inviteCode 必填；nickname/claimMemberId 可选
  joinBook(bookId, inviteCode, nickname, claimMemberId) {
    const payload = { inviteCode };
    if (nickname) payload.nickname = nickname;
    if (claimMemberId) payload.claimMemberId = claimMemberId;
    const err = assertRequired('joinBook', payload, ['inviteCode']);
    if (err) return err;
    return post(`/books/${bookId}/join`, payload).then(data => {
      invalidateBookRelated(bookId);
      return data;
    });
  },

  leaveBook(bookId) {
    return post(`/books/${bookId}/leave`).then(data => {
      cache.remove(cache.keys.books());
      cache.remove(cache.keys.userStats());
      cache.removeByPrefix(cache.keys.book(bookId));
      return data;
    });
  },

  removeMember(bookId, memberId) {
    return del(`/books/${bookId}/members/${memberId}`).then(data => {
      invalidateBookRelated(bookId);
      return data;
    });
  },

  updateBookAliases(bookId, memberAliases) {
    if (!memberAliases || typeof memberAliases !== 'object' || Array.isArray(memberAliases)) {
      const message = '[API] updateBookAliases 参数 memberAliases 必须为对象';
      console.error(message, memberAliases);
      return Promise.reject({ code: -1, message });
    }
    return put(`/books/${bookId}/aliases`, { memberAliases: memberAliases }).then(data => {
      const normalized = normalizeBook(data);
      cache.remove(cache.keys.books());
      // 响应即最新账本详情，直接更新缓存
      cache.set(cache.keys.book(bookId), normalized);
      return normalized;
    });
  },

  getStatistics(bookId) {
    return get(`/books/${bookId}/statistics`);
  },

  getSettlements(bookId, mode) {
    return get(`/books/${bookId}/settlements`, { mode: mode || 'smart' });
  },

  getSettlementRecords(bookId) {
    return get(`/books/${bookId}/settlements/records`);
  },

  // 标记「from 已向 to 转账」。记录会改变各模式的分账方案，需一并失效
  createSettlementRecord(bookId, record) {
    const err = assertRequired('createSettlementRecord', record, ['fromMemberId', 'toMemberId', 'amount']);
    if (err) return err;
    return post(`/books/${bookId}/settlements/records`, record).then(data => {
      invalidateSettlementRelated(bookId);
      return data;
    });
  },

  deleteSettlementRecord(bookId, recordId) {
    return del(`/books/${bookId}/settlements/records/${recordId}`).then(data => {
      invalidateSettlementRelated(bookId);
      return data;
    });
  },

  getTeamSettlements(bookId) {
    return get(`/books/${bookId}/settlements/team`);
  },

  getPool(bookId) {
    return get(`/books/${bookId}/pool`);
  },

  createPoolContribution(bookId, data) {
    const err = assertRequired('createPoolContribution', data, ['memberId', 'amount']);
    if (err) return err;
    return post(`/books/${bookId}/pool`, data).then(res => {
      cache.remove(cache.keys.pool(bookId));
      cache.remove(cache.keys.statistics(bookId));
      cache.removeByPrefix(cache.keys.book(bookId) + ':settlements');
      cache.remove(cache.keys.auditLogs(bookId));
      return res;
    });
  },

  deletePoolContribution(bookId, contribId) {
    return del(`/books/${bookId}/pool/${contribId}`).then(res => {
      cache.remove(cache.keys.pool(bookId));
      cache.remove(cache.keys.statistics(bookId));
      cache.removeByPrefix(cache.keys.book(bookId) + ':settlements');
      cache.remove(cache.keys.auditLogs(bookId));
      return res;
    });
  },

  getPackingList(bookId) {
    return get(`/books/${bookId}/packing`);
  },

  createPackingItem(bookId, data) {
    const err = assertRequired('createPackingItem', data, ['title']);
    if (err) return err;
    return post(`/books/${bookId}/packing`, data).then(res => {
      cache.remove(cache.keys.packing(bookId));
      return res;
    });
  },

  updatePackingItem(bookId, itemId, data) {
    return put(`/books/${bookId}/packing/${itemId}`, data).then(res => {
      cache.remove(cache.keys.packing(bookId));
      return res;
    });
  },

  deletePackingItem(bookId, itemId) {
    return del(`/books/${bookId}/packing/${itemId}`).then(res => {
      cache.remove(cache.keys.packing(bookId));
      return res;
    });
  },

  getAuditLogs(bookId) {
    return get(`/books/${bookId}/audit-logs`);
  },

  submitFeedback(data) {
    const err = assertRequired('submitFeedback', data, ['type', 'content']);
    if (err) return err;
    return post('/feedback', data);
  },

  getSystemAbout() {
    return get('/system/about');
  },

  getSystemEmojis() {
    return get('/system/emojis');
  },

  getExchangeRates() {
    return get('/system/exchange-rates');
  },

  getSystemCategories() {
    return get('/system/categories');
  }
};

module.exports = api;
