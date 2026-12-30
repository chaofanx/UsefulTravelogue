import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const actualRequire = createRequire(import.meta.url);
const bookPage = actualRequire('../utils/bookPage.js');
const cache = actualRequire('../utils/cache.js');
const plain = value => JSON.parse(JSON.stringify(value));

function loadMiniFile(relativePath, mocks = {}, globals = {}) {
  const file = fileURLToPath(new URL(relativePath, root));
  const require = createRequire(file);
  let definition;
  const module = { exports: {} };
  vm.runInNewContext(readFileSync(file, 'utf8'), {
    require: name => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
    module,
    exports: module.exports,
    Page: d => { definition = d; },
    Component: d => { definition = d; },
    console,
    setTimeout,
    clearTimeout,
    ...globals
  }, { filename: file });
  if (!definition) return module.exports;
  return {
    ...definition,
    ...definition.methods,
    data: plain(definition.data),
    setData(patch) { Object.assign(this.data, patch); }
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const validBook = { id: 17, title: '厦门三日游', startDate: '2027-03-01', endDate: '2027-03-03', isLocked: false };
const exampleCode = 'fixture-code-only-1234';

function makeLinkPage({ book = validBook, status = { linked: false }, create, revoke, preview, approve, scanAvailable = true } = {}) {
  let now = Date.parse('2027-02-28T10:00:00Z');
  let pairCounter = 0;
  let statusCounter = 0;
  let revokeCounter = 0;
  let scanCounter = 0;
  let previewCounter = 0;
  let approveCounter = 0;
  let modal;
  let scanner;
  let timerId = 0;
  const timers = new Map();
  const clipboard = [];
  const toast = [];
  let currentStatus = status;
  class FakeDate extends Date {
    static now() { return now; }
  }
  const response = () => ({ code: exampleCode, expiresAt: new Date(now + 600000).toISOString() });
  const qrPreview = () => ({ tripName: '厦门规划', startDate: '2027-03-01', endDate: '2027-03-03', expiresAt: new Date(now + 300000).toISOString() });
  const page = loadMiniFile('pages/tripmapLink/index.js', {
    '../../utils/api': {
      getTripMapStatus: async id => {
        assert.equal(id, 17);
        statusCounter++;
        if (currentStatus instanceof Error || currentStatus?.code) throw currentStatus;
        return currentStatus;
      },
      getBook: async id => {
        assert.equal(id, 17);
        return book;
      },
      createTripMapPairCode: async id => {
        assert.equal(id, 17);
        pairCounter++;
        return create ? create() : response();
      },
      previewTripMapQr: async (id, code) => {
        assert.equal(id, 17);
        assert.equal(code, exampleCode);
        previewCounter++;
        return preview ? preview() : qrPreview();
      },
      approveTripMapQr: async (id, code) => {
        assert.equal(id, 17);
        assert.equal(code, exampleCode);
        approveCounter++;
        return approve ? approve() : { approved: true };
      },
      revokeTripMapLink: async id => {
        assert.equal(id, 17);
        revokeCounter++;
        if (revoke) return revoke();
        currentStatus = { linked: false };
      },
    },
    '../../utils/cache': {
      keys: { book: id => `book:${id}` },
      fetchAndCache: (key, fetcher) => {
        // 仅账本基本数据使用缓存；授权状态/授权码必须绕过全局缓存。
        assert.equal(key, 'book:17');
        return fetcher();
      }
    },
    '../../utils/bookPage': bookPage,
  }, {
    wx: {
      showToast: res => toast.push(res.title),
      setClipboardData: ({ data }) => clipboard.push(data),
      showModal: res => { modal = res; },
      ...(scanAvailable ? { scanCode: options => {
        scanCounter++;
        scanner = options;
      } } : {})
    },
    Date: FakeDate,
    setTimeout: (fn, ms) => {
      const id = ++timerId;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: id => timers.delete(id)
  });
  page.onLoad({ bookId: '17' });
  return {
    page, clipboard, toast,
    counters: () => ({ pairCounter, statusCounter, revokeCounter, scanCounter, previewCounter, approveCounter }),
    setStatus: next => { currentStatus = next; },
    response,
    qrPreview,
    modal: () => modal,
    scanner: () => scanner,
    scanSuccess: text => scanner.success({ result: text }),
    scanFail: errMsg => scanner.fail({ errMsg }),
    advance: ms => {
      now += ms;
      for (const [id, timer] of timers) {
        if (timer.at <= now) {
          timers.delete(id);
          timer.fn();
        }
      }
    },
    confirmModal: confirmed => {
      modal.success({ confirm: confirmed });
      if (modal.complete) modal.complete();
    }
  };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('API sends creator JWT, exact integration routes and converts snake_case responses', async () => {
  const calls = [];
  const responses = [
    { linked: true, trip_name: '厦门', last_synced_at: '2027-03-01T01:00:00Z' },
    { code: exampleCode, expires_at: '2027-03-01T01:10:00Z' },
    null,
    { groups: [{ date: '2027-03-01', schedules: [{ id: 2, start_time: '09:30', sort_order: 0, tripmap_imported: true }] }] }
  ];
  const api = loadMiniFile('utils/api.js', {
    './env': { BASE_URL: 'https://example.invalid/api/v1' },
    './cache': cache
  }, {
    wx: {
      getStorageSync: key => key === 'token' ? 'fixture-jwt' : '',
      request: options => {
        calls.push({ method: options.method, url: options.url, auth: options.header.Authorization });
        options.success({ statusCode: 200, data: { code: 0, data: responses.shift() } });
      }
    },
  });
  assert.deepEqual(plain(await api.getTripMapStatus(17)), {
    linked: true, tripName: '厦门', lastSyncedAt: '2027-03-01T01:00:00Z'
  });
  assert.deepEqual(plain(await api.createTripMapPairCode(17)), {
    code: exampleCode, expiresAt: '2027-03-01T01:10:00Z'
  });
  await api.revokeTripMapLink(17);
  assert.deepEqual(plain(await api.getSchedules(17)), {
    groups: [{ date: '2027-03-01', schedules: [{ id: 2, startTime: '09:30', sortOrder: 0, tripmapImported: true }] }]
  });
  assert.deepEqual(calls.map(c => [c.method, c.url, c.auth]), [
    ['GET', 'https://example.invalid/api/v1/integrations/tripmap/books/17/status', 'Bearer fixture-jwt'],
    ['POST', 'https://example.invalid/api/v1/integrations/tripmap/books/17/pair-code', 'Bearer fixture-jwt'],
    ['DELETE', 'https://example.invalid/api/v1/integrations/tripmap/books/17/link', 'Bearer fixture-jwt'],
    ['GET', 'https://example.invalid/api/v1/books/17/schedules', 'Bearer fixture-jwt']
  ]);
});

test('QR API uses fixed authenticated POST paths, snake_case body and sanitized response', async () => {
  const calls = [];
  const replies = [
    { statusCode: 200, data: { code: 0, data: { trip_name: '厦门', start_date: '2027-03-01', end_date: '2027-03-03', expires_at: '2027-02-28T10:05:00Z' } } },
    { statusCode: 200, data: { code: 0, data: { approved: true } } },
    { statusCode: 401, data: { message: '登录过期' } }
  ];
  let logins = 0;
  const api = loadMiniFile('utils/api.js', {
    './env': { BASE_URL: 'https://example.invalid/api/v1' },
    './cache': cache
  }, {
    getApp: () => ({ login: () => { logins++; return Promise.resolve(); } }),
    wx: {
      getStorageSync: key => key === 'token' ? 'fixture-jwt' : '',
      request: options => {
        calls.push({ method: options.method, url: options.url, auth: options.header.Authorization, data: plain(options.data) });
        options.success(replies.shift());
      }
    },
  });
  assert.deepEqual(plain(await api.previewTripMapQr(17, exampleCode)), {
    tripName: '厦门', startDate: '2027-03-01', endDate: '2027-03-03', expiresAt: '2027-02-28T10:05:00Z'
  });
  assert.deepEqual(plain(await api.approveTripMapQr(17, exampleCode)), { approved: true });
  await assert.rejects(api.approveTripMapQr(17, exampleCode), err => err.code === 401);
  assert.equal(logins, 0, 'authorization requests must not auto-replay after re-login');
  await assert.rejects(api.previewTripMapQr(17, exampleCode + '\n'), err => err.code === 422);
  await assert.rejects(api.approveTripMapQr(-1, exampleCode), err => err.code === 422);
  assert.deepEqual(calls, ['preview', 'approve', 'approve'].map(action => ({
    method: 'POST',
    url: `https://example.invalid/api/v1/integrations/tripmap/qr/${action}`,
    auth: 'Bearer fixture-jwt',
    data: { book_id: 17, code: exampleCode }
  })));
});

const qrText = `tripmap-link:v1:${exampleCode}`;
async function scanToModal(h, value = qrText) {
  const request = h.page.onScanQr();
  await flush();
  h.scanSuccess(value);
  await flush();
  return { request };
}

test('QR scan from camera previews matching trip and explicitly approves before waiting', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  const first = h.page.onScanQr();
  await h.page.onScanQr();
  await flush();
  assert.equal(h.counters().scanCounter, 1);
  assert.equal(h.scanner().onlyFromCamera, true);
  assert.deepEqual(plain(h.scanner().scanType), ['qrCode']);
  h.scanSuccess(qrText);
  await flush();
  assert.equal(h.counters().previewCounter, 1);
  assert.equal(h.counters().approveCounter, 0);
  assert.match(h.modal().content, /厦门规划/);
  assert.match(h.modal().content, /厦门三日游/);
  assert.match(h.modal().content, /2027-03-01 至 2027-03-03/);
  assert.match(h.modal().content, /持续向本账本同步/);
  assert.match(h.modal().content, /不传输备注、预订、图片或财务数据/);
  assert.equal(h.modal().confirmText, '授权');
  assert.equal(h.modal().content.includes(exampleCode), false);
  await h.page.onScanQr();
  await h.page.onGenerateCode();
  h.page.onRevoke();
  assert.equal(h.counters().scanCounter, 1);
  assert.equal(h.counters().pairCounter, 0);
  h.confirmModal(true);
  await first;
  assert.equal(h.counters().approveCounter, 1);
  assert.equal(h.page.data.linked, false, 'approval does not mean webpage claimed the link');
  assert.equal(h.page.data.qrWaiting, true);
  assert.match(h.page.data.qrWaitUntilText, /\d{4}-\d{2}-\d{2}/);
  assert.equal(JSON.stringify(h.page.data).includes(exampleCode), false);
  assert.deepEqual(h.clipboard, []);
  h.page.onHide();
  await h.page.onShow();
  assert.equal(h.page.data.qrWaiting, true, 'pending display survives background until completion');
  h.setStatus({ linked: true, tripName: '厦门规划' });
  await h.page.refreshStatus();
  assert.equal(h.page.data.linked, true);
  assert.equal(h.page.data.qrWaiting, false);
});

test('invalid QR, arbitrary URL, line breaks and wrong protocol make no API requests', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  for (const v of ['https://example.invalid/' + qrText, qrText + '\n', ' ' + qrText, qrText + 'x', 'tripmap-link:v2:' + exampleCode, 'tripmap-link:v1:invalid', { code: exampleCode }]) {
    const request = h.page.onScanQr();
    await flush();
    h.scanSuccess(v);
    await request;
  }
  assert.equal(h.counters().previewCounter, 0);
  assert.equal(h.counters().approveCounter, 0);
  assert.equal(h.modal(), undefined);
  assert.ok(h.toast.every(t => !t.includes(exampleCode)));
  assert.equal(h.page.data.ready, true);
});

test('cancelled scanner stays silent; failed or unavailable camera leaves code fallback', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  let request = h.page.onScanQr();
  await flush();
  h.scanFail('scanCode:fail cancel');
  await request;
  assert.deepEqual(h.toast, []);
  request = h.page.onScanQr();
  await flush();
  h.scanFail('scanCode:fail permission denied');
  await request;
  assert.match(h.toast.at(-1), /使用一次性授权码/);
  assert.equal(h.counters().previewCounter, 0);
  assert.equal(h.counters().approveCounter, 0);
  await h.page.onGenerateCode();
  assert.equal(h.page.data.pairCode, exampleCode);

  const unavailable = makeLinkPage({ scanAvailable: false });
  await unavailable.page.onShow();
  await unavailable.page.onScanQr();
  assert.match(unavailable.toast.at(-1), /使用一次性授权码/);
  await unavailable.page.onGenerateCode();
  assert.equal(unavailable.counters().pairCounter, 1);
});

test('denied user, locked or undated book cannot start native scanner', async () => {
  for (const h of [
    makeLinkPage({ status: { code: 403 } }),
    makeLinkPage({ book: { ...validBook, isLocked: true } }),
    makeLinkPage({ book: { ...validBook, endDate: '' } })
  ]) {
    await h.page.onShow();
    await h.page.onScanQr();
    assert.equal(h.counters().scanCounter, 0);
    assert.equal(h.counters().approveCounter, 0);
  }
});

test('mismatched or already expired preview never opens approval dialog', async () => {
  const base = { tripName: '厦门规划', startDate: '2027-03-01', endDate: '2027-03-03', expiresAt: '2027-02-28T10:05:00Z' };
  for (const preview of [
    { ...base, endDate: '2027-03-04' },
    { ...base, expiresAt: '2027-02-28T09:59:59Z' },
    { ...base, tripName: '' }
  ]) {
    const h = makeLinkPage({ preview: () => preview });
    await h.page.onShow();
    const { request } = await scanToModal(h);
    await request;
    assert.equal(h.modal(), undefined);
    assert.equal(h.counters().previewCounter, 1);
    assert.equal(h.counters().approveCounter, 0);
  }
});

test('declined confirmation or expiry while dialog is open never approves', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  let { request } = await scanToModal(h);
  h.confirmModal(false);
  await request;
  assert.equal(h.counters().approveCounter, 0);
  ({ request } = await scanToModal(h));
  h.advance(300000);
  h.confirmModal(true);
  await request;
  assert.equal(h.counters().approveCounter, 0);
  assert.match(h.toast.at(-1), /已过期/);
});

test('late scan callback after hide/reopen never previews', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  const request = h.page.onScanQr();
  await flush();
  h.page.onHide();
  h.page.onShow();
  h.scanSuccess(qrText);
  await request;
  await flush();
  assert.equal(h.counters().previewCounter, 0);
  assert.equal(h.counters().approveCounter, 0);
  assert.equal(h.counters().statusCounter, 2);
  assert.equal(h.page.data.ready, true);
});

test('late preview after hide/reopen and late modal callback never approve', async () => {
  const pending = deferred();
  const h = makeLinkPage({ preview: () => pending.promise });
  await h.page.onShow();
  const { request } = await scanToModal(h);
  h.page.onHide();
  h.page.onShow();
  pending.resolve(h.qrPreview());
  await request;
  await flush();
  assert.equal(h.modal(), undefined);
  assert.equal(h.counters().approveCounter, 0);
  assert.equal(h.counters().statusCounter, 2);
  const next = await scanToModal(h);
  assert.ok(h.modal());
  h.page.onHide();
  h.page.onShow();
  h.confirmModal(true);
  await next.request;
  await flush();
  assert.equal(h.counters().approveCounter, 0);
  assert.equal(h.counters().statusCounter, 3);
});

test('API expiry and malformed approval responses never reveal raw QR or report waiting', async () => {
  const expired = makeLinkPage({ preview: () => { throw { code: 410, message: exampleCode }; } });
  await expired.page.onShow();
  const { request } = await scanToModal(expired);
  await request;
  assert.equal(expired.page.data.ready, false);
  assert.match(expired.page.data.error, /二维码已失效/);
  assert.equal(expired.page.data.error.includes(exampleCode), false);
  const malformed = makeLinkPage({ approve: () => ({ approved: false, code: exampleCode }) });
  await malformed.page.onShow();
  const approval = await scanToModal(malformed);
  malformed.confirmModal(true);
  await approval.request;
  assert.equal(malformed.page.data.qrWaiting, false);
  assert.equal(malformed.page.data.ready, false);
  assert.equal(JSON.stringify(malformed.page.data).includes(exampleCode), false);
});

test('pending approval can be revoked and waiting state also expires', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  let { request } = await scanToModal(h);
  h.confirmModal(true);
  await request;
  assert.equal(h.page.data.qrWaiting, true);
  await h.page.onScanQr();
  await h.page.onGenerateCode();
  assert.equal(h.counters().scanCounter, 1);
  assert.equal(h.counters().pairCounter, 0);
  h.page.onRevoke();
  assert.equal(h.modal().title, '撤销待完成授权');
  h.confirmModal(true);
  await flush();
  assert.equal(h.counters().revokeCounter, 1);
  assert.equal(h.page.data.qrWaiting, false);
  ({ request } = await scanToModal(h));
  h.confirmModal(true);
  await request;
  assert.equal(h.page.data.qrWaiting, true);
  h.advance(300000);
  assert.equal(h.page.data.qrWaiting, false);
});

test('book settings only opens TripMap management for creator', () => {
  const navigations = [];
  const component = loadMiniFile('components/book-header/index.js', {
    '../../utils/api': {},
    '../../utils/capsule': {},
    '../../utils/util': {}
  }, { wx: { navigateTo: options => navigations.push(options.url) } });
  component.data.book = validBook;
  component.data.isCreator = false;
  component.onOpenTripMapLink();
  assert.deepEqual(navigations, []);
  component.data.isCreator = true;
  component.data.showSettingPopup = true;
  component.onOpenTripMapLink();
  assert.equal(component.data.showSettingPopup, false);
  assert.deepEqual(navigations, ['/pages/tripmapLink/index?bookId=17']);
  const app = JSON.parse(readFileSync(new URL('app.json', root)));
  assert.ok(app.pages.includes('pages/tripmapLink/index'));
  assert.match(readFileSync(new URL('components/book-header/index.wxml', root), 'utf8'),
    /wx:if="{{isCreator}}" title="关联 TripMap"[^>]*onOpenTripMapLink/);
});

test('generates one code despite double tap, copies explicitly and clears at expiry', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  assert.equal(h.page.data.ready, true);
  assert.equal(h.page.data.linked, false);
  const first = h.page.onGenerateCode();
  const second = h.page.onGenerateCode();
  await Promise.all([first, second]);
  assert.equal(h.counters().pairCounter, 1);
  assert.equal(h.page.data.pairCode, exampleCode);
  assert.deepEqual(h.clipboard, []);
  h.page.onCopyCode();
  assert.deepEqual(h.clipboard, [exampleCode]);
  h.advance(600000);
  assert.equal(h.page.data.pairCode, '');
  h.page.onCopyCode();
  assert.deepEqual(h.clipboard, [exampleCode]);
});

test('invalid code shape or expired grant is never displayed or copied', async () => {
  for (const result of [
    { code: 'invalid-short', expiresAt: '2027-02-28T10:10:00Z' },
    { code: exampleCode, expiresAt: '2027-02-28T09:59:00Z' }
  ]) {
    const h = makeLinkPage({ create: () => result });
    await h.page.onShow();
    await h.page.onGenerateCode();
    assert.equal(h.page.data.ready, false);
    assert.equal(h.page.data.pairCode, '');
    h.page.onCopyCode();
    assert.deepEqual(h.clipboard, []);
  }
});

test('refreshes live status on return, clears code in background, displays linked fields', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  await h.page.onGenerateCode();
  h.page.onHide();
  assert.equal(h.page.data.pairCode, '');
  assert.equal(h.page.data.expiresAtText, '');
  h.setStatus({ linked: true, tripName: '厦门三日游', lastSyncedAt: '2027-03-01T01:00:00Z' });
  await h.page.onShow();
  assert.equal(h.counters().statusCounter, 2);
  assert.equal(h.page.data.linked, true);
  assert.equal(h.page.data.tripName, '厦门三日游');
  const synced = new Date('2027-03-01T01:00:00Z');
  const pad = n => String(n).padStart(2, '0');
  assert.equal(h.page.data.lastSyncedAtText, `${synced.getFullYear()}-${pad(synced.getMonth() + 1)}-${pad(synced.getDate())} ${pad(synced.getHours())}:${pad(synced.getMinutes())}`);
  await h.page.onGenerateCode();
  assert.equal(h.counters().pairCounter, 1);
  h.page.onUnload();
});

test('late code response from an earlier visit never appears on reopened page', async () => {
  const pending = deferred();
  const h = makeLinkPage({ create: () => pending.promise });
  await h.page.onShow();
  const first = h.page.onGenerateCode();
  await flush();
  h.page.onHide();
  h.page.onShow();
  pending.resolve(h.response());
  await first;
  await flush();
  assert.equal(h.page.data.ready, true);
  assert.equal(h.page.data.pairCode, '');
  assert.equal(h.counters().statusCounter, 2);
  h.page.onCopyCode();
  assert.deepEqual(h.clipboard, []);
});

test('authorization denial, locked and undated books prevent code issuance', async () => {
  const denied = makeLinkPage({ status: { code: 403 } });
  await denied.page.onShow();
  assert.equal(denied.page.data.ready, false);
  assert.match(denied.page.data.error, /仅账本创建者/);
  await denied.page.onGenerateCode();
  denied.page.onRevoke();
  assert.equal(denied.counters().pairCounter, 0);
  assert.equal(denied.counters().revokeCounter, 0);
  for (const book of [{ ...validBook, isLocked: true }, { ...validBook, endDate: '' }]) {
    const h = makeLinkPage({ book });
    await h.page.onShow();
    await h.page.onGenerateCode();
    assert.equal(h.counters().pairCounter, 0);
  }
});

test('revoke requires confirmation and preserves book data while clearing active link', async () => {
  const h = makeLinkPage({ status: { linked: true, tripName: '厦门' } });
  await h.page.onShow();
  h.page.onRevoke();
  h.confirmModal(false);
  await flush();
  assert.equal(h.counters().revokeCounter, 0);
  assert.equal(h.page.data.linked, true);
  h.page.onRevoke();
  h.confirmModal(true);
  await flush();
  assert.equal(h.counters().revokeCounter, 1);
  assert.equal(h.page.data.linked, false);
  assert.equal(h.page.data.book.title, validBook.title);
  assert.deepEqual(h.toast, ['已撤销授权']);
});

test('unlinked state permits revoking outstanding code and clears it immediately', async () => {
  const h = makeLinkPage();
  await h.page.onShow();
  await h.page.onGenerateCode();
  h.page.onRevoke();
  h.confirmModal(true);
  await flush();
  assert.equal(h.counters().revokeCounter, 1);
  assert.equal(h.page.data.pairCode, '');
  h.page.onCopyCode();
  assert.deepEqual(h.clipboard, []);
});

test('failed issuance cannot keep an old code or allow further actions until refresh', async () => {
  let count = 0;
  const h = makeLinkPage({
    create: () => {
      if (++count === 1) return { code: exampleCode, expiresAt: '2027-02-28T10:10:00Z' };
      throw { code: 409, message: '账本已关联' };
    }
  });
  await h.page.onShow();
  await h.page.onGenerateCode();
  await h.page.onGenerateCode();
  assert.equal(h.page.data.pairCode, '');
  assert.equal(h.page.data.ready, false);
  assert.equal(h.page.data.error, '账本已关联');
  h.page.onCopyCode();
  assert.deepEqual(h.clipboard, []);
  h.setStatus({ linked: true, tripName: '厦门' });
  await h.page.refreshStatus();
  assert.equal(h.page.data.linked, true);
  assert.equal(h.page.data.ready, true);
});

function loadSchedulePage(api = {}, cacheMock = {}) {
  return loadMiniFile('pages/book/schedule/index.js', {
    '../../../utils/api': api,
    '../../../utils/cache': cacheMock,
    '../../../utils/util': {
      formatDateShort: date => date,
      formatAmount: amount => Number(amount).toFixed(2),
      dateToStr: date => date.toISOString().slice(0, 10),
      clampDate: date => date
    },
    '../../../utils/bookPage': bookPage
  });
}

test('schedule timeline, travelogue and map respect imported sort order, preserving legacy IDs', () => {
  const page = loadSchedulePage();
  const schedules = { groups: [
    { date: '2027-03-02', schedules: [
      { id: 19, sortOrder: null, period: '晚上', location: '手工晚餐', latitude: 25, longitude: 116, date: '2027-03-02' },
      { id: 8, sortOrder: 1, tripmapImported: true, startTime: '14:30', location: '景点 B', latitude: 24, longitude: 116, date: '2027-03-02' },
      { id: 12, sortOrder: 0, tripmapImported: true, startTime: '09:00', location: '景点 A', latitude: 23, longitude: 115, date: '2027-03-02' },
      { id: 3, period: '全天', location: '手工行程', latitude: 26, longitude: 116, date: '2027-03-02' },
    ] },
    { date: '2027-03-01', schedules: [{ id: 1, location: '首日', latitude: 23, longitude: 114, date: '2027-03-01' }] }
  ] };
  const ids = rows => Array.from(rows, s => s.id);
  page.applyData(validBook, schedules, { groups: [] });
  assert.deepEqual(ids(page.data.groupedSchedules[0].schedules), [12, 8, 3, 19]);
  assert.deepEqual(ids(page.data.travelogueDays[0].schedules), [12, 8, 3, 19]);
  assert.deepEqual(ids(page.data.mapStops), [1, 12, 8, 3, 19]);
  assert.equal(page.data.groupedSchedules[0].schedules[0].startTime, '09:00');
  assert.equal(page.data.groupedSchedules[0].schedules[2].period, '全天');
  assert.deepEqual(ids(schedules.groups[0].schedules), [19, 8, 12, 3], 'not mutating cache input');
  page.onScheduleEdit({ detail: { item: schedules.groups[0].schedules[1] } });
  assert.equal(page.data.editingTripMapImported, true);
  page.resetForm();
  assert.equal(page.data.editingTripMapImported, false);
});

test('schedule page refreshes after returning from another page or background', async () => {
  let refreshes = 0;
  const page = loadSchedulePage(
    { getBook: async () => validBook, getSchedules: async () => { refreshes++; return { groups: [] }; }, getBills: async () => ({ groups: [] }) },
    { keys: cache.keys, load: async (_page, sources, apply) => apply(...await Promise.all(sources.map(s => s.fetch()))) }
  );
  page.onLoad({ id: '17' });
  await page.onShow();
  await page.onShow();
  assert.equal(refreshes, 2);
});

test('schedule list and ticket templates display exact time with old period fallback', () => {
  const scheduleTemplate = readFileSync(new URL('pages/book/schedule/index.wxml', root), 'utf8');
  const itemTemplate = readFileSync(new URL('components/schedule-item/index.wxml', root), 'utf8');
  const ticketTemplate = readFileSync(new URL('pages/ticket/index.wxml', root), 'utf8');
  assert.match(scheduleTemplate, /selectedStop\.startTime \|\| selectedStop\.period/);
  assert.match(scheduleTemplate, /sch\.startTime \|\| sch\.period/);
  assert.match(scheduleTemplate, /editingTripMapImported/);
  assert.match(itemTemplate, /item\.startTime \|\| item\.period/);
  assert.match(itemTemplate, /item\.tripmapImported/);
  assert.match(ticketTemplate, /ticket\.startTime \|\| ticket\.period/);
});
