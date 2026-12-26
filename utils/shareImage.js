// 声明式海报 / 分享图生成工具：
// 优先使用页面内的 <poster-canvas>（基于 wxml-to-canvas），
// 不可用时自动回退到隐藏 Canvas 2D（#shareCanvas）。

const WIDTH = 500;
const HEIGHT = 400;
const FALLBACK_COLOR = '#4A90D9';

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadImage(url) {
  return new Promise((resolve, reject) => {
    wx.getImageInfo({
      src: url,
      success: res => resolve(res.path),
      fail: reject
    });
  });
}

function buildAppBrandPoster() {
  const wxml = `
    <view class="container">
      <text class="badge">✈️</text>
      <text class="title">好用旅记</text>
      <text class="subtitle">简单好用的多人记账、自动分账工具</text>
      <text class="features">旅行记账 · 自动分账 · 行程规划</text>
    </view>
  `;
  const style = {
    container: {
      width: WIDTH,
      height: HEIGHT,
      backgroundColor: '#38C172',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center'
    },
    badge: {
      width: WIDTH,
      height: 76,
      fontSize: 56,
      textAlign: 'center',
      color: '#FFFFFF'
    },
    title: {
      width: WIDTH,
      height: 64,
      fontSize: 44,
      fontWeight: 'bold',
      textAlign: 'center',
      color: '#FFFFFF',
      marginTop: 12
    },
    subtitle: {
      width: WIDTH,
      height: 38,
      fontSize: 22,
      textAlign: 'center',
      color: '#E8F8EF',
      marginTop: 10
    },
    features: {
      width: WIDTH,
      height: 32,
      fontSize: 18,
      textAlign: 'center',
      color: '#C8EFD9',
      marginTop: 14
    }
  };
  return { wxml, style };
}

function buildBookCoverPoster(book, localCoverPath) {
  const safeTitle = escapeXml(book.title || '旅行账本');
  const bg = book.coverColor || FALLBACK_COLOR;
  const imgBlock = localCoverPath
    ? `<image class="cover" src="${escapeXml(localCoverPath)}"></image>`
    : '';
  const wxml = `
    <view class="container">
      ${imgBlock}
      <view class="footer">
        <text class="title">${safeTitle}</text>
      </view>
    </view>
  `;
  const style = {
    container: {
      width: WIDTH,
      height: HEIGHT,
      backgroundColor: bg,
      position: 'relative',
      flexDirection: 'column',
      justifyContent: 'flex-end'
    },
    cover: {
      width: WIDTH,
      height: HEIGHT,
      position: 'absolute',
      top: 0,
      left: 0
    },
    footer: {
      width: WIDTH,
      height: 110,
      backgroundColor: 'rgba(0, 0, 0, 0.45)',
      paddingLeft: 28,
      paddingRight: 28,
      justifyContent: 'center'
    },
    title: {
      width: WIDTH - 56,
      height: 44,
      fontSize: 30,
      fontWeight: 'bold',
      color: '#FFFFFF'
    }
  };
  return { wxml, style };
}

function buildSettlementPoster(book, transfers, totalAmount) {
  const W = 600;
  const H = 760;
  const list = (transfers || []).slice(0, 8);
  const rowsXml = list.length > 0
    ? list.map(t => `
      <view class="row">
        <text class="rowText">${escapeXml(t.from)} → ${escapeXml(t.to)}</text>
        <text class="rowAmt">¥${Number(t.amount || 0).toFixed(2)}</text>
      </view>
    `).join('')
    : `<text class="empty">所有款项已结清</text>`;

  const dateText = book && book.startDate
    ? `${book.startDate} 至 ${book.endDate || book.startDate}`
    : ((book && book.date) || '');

  const wxml = `
    <view class="card">
      <view class="header">
        <text class="brand">好用旅记 · 智能分账方案</text>
        <text class="title">${escapeXml((book && book.title) || '旅行账本')}</text>
        <text class="date">${escapeXml(dateText)}</text>
      </view>
      <view class="body">
        <text class="sectionTitle">转账清单（共 ${(transfers || []).length} 笔）</text>
        ${rowsXml}
      </view>
      <view class="footer">
        <text class="totalLabel">账本总支出</text>
        <text class="totalVal">¥${escapeXml(totalAmount || '0.00')}</text>
      </view>
    </view>
  `;
  const style = {
    card: {
      width: W,
      height: H,
      backgroundColor: '#FFFFFF',
      flexDirection: 'column',
      borderRadius: 24
    },
    header: {
      width: W,
      height: 170,
      backgroundColor: '#38C172',
      flexDirection: 'column',
      justifyContent: 'center',
      paddingLeft: 36,
      paddingRight: 36
    },
    brand: { width: W - 72, height: 28, fontSize: 20, color: '#E8F8EF' },
    title: { width: W - 72, height: 50, fontSize: 36, fontWeight: 'bold', color: '#FFFFFF', marginTop: 8 },
    date: { width: W - 72, height: 28, fontSize: 18, color: '#E8F8EF', marginTop: 6 },
    body: {
      width: W,
      height: 460,
      flexDirection: 'column',
      paddingLeft: 36,
      paddingRight: 36,
      paddingTop: 28
    },
    sectionTitle: { width: W - 72, height: 34, fontSize: 22, fontWeight: 'bold', color: '#333333', marginBottom: 14 },
    row: {
      width: W - 72,
      height: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderColor: '#EEEEEE'
    },
    rowText: { width: 340, height: 30, fontSize: 22, color: '#222222' },
    rowAmt: { width: 160, height: 30, fontSize: 24, fontWeight: 'bold', color: '#38C172', textAlign: 'right' },
    empty: { width: W - 72, height: 60, fontSize: 24, color: '#888888', textAlign: 'center', marginTop: 80 },
    footer: {
      width: W,
      height: 130,
      backgroundColor: '#F3F3F3',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center'
    },
    totalLabel: { width: W, height: 26, fontSize: 18, color: '#666666', textAlign: 'center' },
    totalVal: { width: W, height: 48, fontSize: 36, fontWeight: 'bold', color: '#38C172', textAlign: 'center', marginTop: 6 }
  };
  return { wxml, style };
}

function buildTicketPoster(book, stops, summary) {
  const W = 600;
  const H = 820;
  const list = (stops || []).slice(0, 8);
  const stopsXml = list.length > 0
    ? list.map((s, idx) => `
      <view class="stopRow">
        <text class="stopIdx">${idx + 1}</text>
        <text class="stopName">${escapeXml(s.location)}</text>
        <text class="stopDate">${escapeXml(s.date)}</text>
      </view>
    `).join('')
    : `<text class="empty">暂无打卡地点</text>`;

  const wxml = `
    <view class="card">
      <view class="header">
        <text class="brand">好用旅记 · 旅程纪念票根</text>
        <text class="title">${escapeXml((book && book.title) || '美好旅程')}</text>
        <text class="range">${escapeXml((summary && summary.dateRange) || '')}</text>
      </view>
      <view class="stats">
        <view class="statItem">
          <text class="statVal">${escapeXml((summary && summary.days) || 0)}天</text>
          <text class="statLabel">行程天数</text>
        </view>
        <view class="statItem">
          <text class="statVal">${escapeXml((summary && summary.memberCount) || 0)}人</text>
          <text class="statLabel">同行伙伴</text>
        </view>
        <view class="statItem">
          <text class="statVal">¥${escapeXml((summary && summary.totalAmount) || '0')}</text>
          <text class="statLabel">总支出</text>
        </view>
      </view>
      <view class="stops">
        <text class="sectionTitle">打卡足迹（${(stops || []).length}站）</text>
        ${stopsXml}
      </view>
      <view class="footer">
        <text class="footerText">记录每一次美好旅程 · 好用旅记</text>
      </view>
    </view>
  `;
  const style = {
    card: { width: W, height: H, backgroundColor: '#FFFFFF', flexDirection: 'column', borderRadius: 24 },
    header: {
      width: W,
      height: 180,
      backgroundColor: '#FF7A45',
      flexDirection: 'column',
      justifyContent: 'center',
      paddingLeft: 36,
      paddingRight: 36
    },
    brand: { width: W - 72, height: 28, fontSize: 20, color: '#FFF2E8' },
    title: { width: W - 72, height: 54, fontSize: 38, fontWeight: 'bold', color: '#FFFFFF', marginTop: 8 },
    range: { width: W - 72, height: 28, fontSize: 18, color: '#FFF2E8', marginTop: 6 },
    stats: {
      width: W,
      height: 110,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      backgroundColor: '#FAFAFA'
    },
    statItem: { width: 170, height: 74, flexDirection: 'column', alignItems: 'center', justifyContent: 'center' },
    statVal: { width: 170, height: 36, fontSize: 26, fontWeight: 'bold', color: '#222222', textAlign: 'center' },
    statLabel: { width: 170, height: 24, fontSize: 16, color: '#888888', textAlign: 'center', marginTop: 4 },
    stops: { width: W, height: 450, flexDirection: 'column', paddingLeft: 36, paddingRight: 36, paddingTop: 24 },
    sectionTitle: { width: W - 72, height: 32, fontSize: 22, fontWeight: 'bold', color: '#333333', marginBottom: 12 },
    stopRow: { width: W - 72, height: 46, flexDirection: 'row', alignItems: 'center' },
    stopIdx: { width: 32, height: 28, fontSize: 18, fontWeight: 'bold', color: '#38C172' },
    stopName: { width: 350, height: 28, fontSize: 21, color: '#222222' },
    stopDate: { width: 140, height: 26, fontSize: 17, color: '#999999', textAlign: 'right' },
    empty: { width: W - 72, height: 60, fontSize: 22, color: '#888888', textAlign: 'center', marginTop: 80 },
    footer: { width: W, height: 80, backgroundColor: '#F3F3F3', alignItems: 'center', justifyContent: 'center' },
    footerText: { width: W, height: 28, fontSize: 18, color: '#888888', textAlign: 'center' }
  };
  return { wxml, style };
}

function getPosterComp(pageCtx, posterId = 'posterCanvas') {
  if (!pageCtx || typeof pageCtx.selectComponent !== 'function') return null;
  return pageCtx.selectComponent(`#${posterId}`);
}

// ===== Canvas 2D 回退实现 =====

function getCanvasNode(pageCtx, canvasId) {
  return new Promise((resolve, reject) => {
    wx.createSelectorQuery()
      .in(pageCtx)
      .select(`#${canvasId}`)
      .fields({ node: true })
      .exec(res => {
        if (res && res[0] && res[0].node) {
          resolve(res[0].node);
        } else {
          reject(new Error('分享图画布未就绪'));
        }
      });
  });
}

function loadImage(canvas, src) {
  return new Promise((resolve, reject) => {
    const img = canvas.createImage();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('封面图加载失败'));
    img.src = src;
  });
}

function canvasToTempFilePath(canvas) {
  return new Promise((resolve, reject) => {
    wx.canvasToTempFilePath({
      canvas,
      success: res => resolve(res.tempFilePath),
      fail: reject
    });
  });
}

function renderBookCoverFallback(pageCtx, book, localCoverPath, canvasId = 'shareCanvas') {
  let canvas;
  let ctx;
  return getCanvasNode(pageCtx, canvasId).then(node => {
    canvas = node;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    ctx = canvas.getContext('2d');
    if (!localCoverPath) return false;
    return loadImage(canvas, localCoverPath).then(img => {
      const scale = Math.max(WIDTH / img.width, HEIGHT / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
      return true;
    }).catch(() => false);
  }).then(drawn => {
    if (!drawn) {
      ctx.fillStyle = book.coverColor || FALLBACK_COLOR;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    const g = ctx.createLinearGradient(0, HEIGHT - 160, 0, HEIGHT);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, HEIGHT - 160, WIDTH, 160);
    ctx.font = 'bold 30px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'bottom';
    ctx.fillText(book.title || '', 24, HEIGHT - 24);
    return canvasToTempFilePath(canvas);
  });
}

function renderAppBrandFallback(pageCtx, canvasId = 'shareCanvas') {
  return getCanvasNode(pageCtx, canvasId).then(canvas => {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    g.addColorStop(0, '#38C172');
    g.addColorStop(1, '#45B7D1');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '64px sans-serif';
    ctx.fillText('✈️', WIDTH / 2, 118);
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText('好用旅记', WIDTH / 2, 196);
    ctx.font = '24px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText('简单好用的多人记账、自动分账工具', WIDTH / 2, 252);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('旅行记账 · 自动分账 · 行程规划', WIDTH / 2, 306);
    return canvasToTempFilePath(canvas);
  });
}

function renderSettlementFallback(pageCtx, book, transfers, totalAmount, canvasId = 'shareCanvas') {
  return getCanvasNode(pageCtx, canvasId).then(canvas => {
    canvas.width = 600;
    canvas.height = 760;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 600, 760);
    ctx.fillStyle = '#38C172';
    ctx.fillRect(0, 0, 600, 160);
    ctx.fillStyle = '#e8f8ef';
    ctx.font = '20px sans-serif';
    ctx.fillText('好用旅记 · 智能分账方案', 36, 56);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText((book && book.title) || '旅行账本', 36, 110);
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`转账清单（共 ${(transfers || []).length} 笔）`, 36, 210);
    (transfers || []).slice(0, 10).forEach((t, i) => {
      const y = 260 + i * 42;
      ctx.fillStyle = '#222222';
      ctx.font = '22px sans-serif';
      ctx.fillText(`${t.from} → ${t.to}`, 36, y);
      ctx.fillStyle = '#38C172';
      ctx.textAlign = 'right';
      ctx.fillText(`¥${Number(t.amount || 0).toFixed(2)}`, 564, y);
      ctx.textAlign = 'left';
    });
    ctx.fillStyle = '#f3f3f3';
    ctx.fillRect(0, 640, 600, 120);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#666666';
    ctx.font = '18px sans-serif';
    ctx.fillText('账本总支出', 300, 680);
    ctx.fillStyle = '#38C172';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText(`¥${totalAmount || '0.00'}`, 300, 728);
    return canvasToTempFilePath(canvas);
  });
}

function renderTicketFallback(pageCtx, book, stops, summary, canvasId = 'shareCanvas') {
  return getCanvasNode(pageCtx, canvasId).then(canvas => {
    canvas.width = 600;
    canvas.height = 820;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 600, 820);
    const g = ctx.createLinearGradient(0, 0, 600, 180);
    g.addColorStop(0, '#FF8C42');
    g.addColorStop(1, '#FF6B6B');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 600, 180);
    ctx.fillStyle = '#fff2e8';
    ctx.font = '20px sans-serif';
    ctx.fillText('好用旅记 · 旅程纪念票根', 36, 56);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText((book && book.title) || '美好旅程', 36, 114);
    ctx.font = '18px sans-serif';
    ctx.fillText((summary && summary.dateRange) || '', 36, 152);
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(0, 180, 600, 100);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#222222';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`${(summary && summary.days) || 0}天`, 100, 224);
    ctx.fillText(`${(summary && summary.memberCount) || 0}人`, 300, 224);
    ctx.fillText(`¥${(summary && summary.totalAmount) || '0'}`, 500, 224);
    ctx.fillStyle = '#888888';
    ctx.font = '16px sans-serif';
    ctx.fillText('行程天数', 100, 254);
    ctx.fillText('同行伙伴', 300, 254);
    ctx.fillText('总支出', 500, 254);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#333333';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`打卡足迹（${(stops || []).length}站）`, 36, 330);
    (stops || []).slice(0, 8).forEach((s, i) => {
      const y = 378 + i * 44;
      ctx.fillStyle = '#38C172';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`${i + 1}`, 36, y);
      ctx.fillStyle = '#222222';
      ctx.font = '20px sans-serif';
      ctx.fillText(s.location || '', 68, y);
      ctx.fillStyle = '#999999';
      ctx.textAlign = 'right';
      ctx.font = '17px sans-serif';
      ctx.fillText(s.date || '', 564, y);
      ctx.textAlign = 'left';
    });
    ctx.fillStyle = '#f3f3f3';
    ctx.fillRect(0, 740, 600, 80);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#888888';
    ctx.font = '18px sans-serif';
    ctx.fillText('记录每一次美好旅程 · 好用旅记', 300, 786);
    return canvasToTempFilePath(canvas);
  });
}

function generateShareImage(pageCtx, book, canvasId = 'shareCanvas') {
  book = book || {};
  const coverPromise = book.cover
    ? (/^https?:/.test(book.cover) ? downloadImage(book.cover) : Promise.resolve(book.cover)).catch(() => '')
    : Promise.resolve('');

  return coverPromise.then(localCoverPath => {
    const posterComp = getPosterComp(pageCtx);
    if (posterComp) {
      return posterComp.render(buildBookCoverPoster(book, localCoverPath))
        .catch(() => renderBookCoverFallback(pageCtx, book, localCoverPath, canvasId));
    }
    return renderBookCoverFallback(pageCtx, book, localCoverPath, canvasId);
  });
}

function generateAppShareImage(pageCtx, canvasId = 'shareCanvas') {
  const posterComp = getPosterComp(pageCtx);
  if (posterComp) {
    return posterComp.render(buildAppBrandPoster())
      .catch(() => renderAppBrandFallback(pageCtx, canvasId));
  }
  return renderAppBrandFallback(pageCtx, canvasId);
}

function generateSettlementPoster(pageCtx, book, transfers, totalAmount, canvasId = 'shareCanvas') {
  const posterComp = getPosterComp(pageCtx);
  if (posterComp) {
    return posterComp.render(buildSettlementPoster(book, transfers, totalAmount))
      .catch(() => renderSettlementFallback(pageCtx, book, transfers, totalAmount, canvasId));
  }
  return renderSettlementFallback(pageCtx, book, transfers, totalAmount, canvasId);
}

function generateTicketPoster(pageCtx, book, stops, summary, canvasId = 'shareCanvas') {
  const posterComp = getPosterComp(pageCtx);
  if (posterComp) {
    return posterComp.render(buildTicketPoster(book, stops, summary))
      .catch(() => renderTicketFallback(pageCtx, book, stops, summary, canvasId));
  }
  return renderTicketFallback(pageCtx, book, stops, summary, canvasId);
}

module.exports = {
  generateShareImage,
  generateAppShareImage,
  generateSettlementPoster,
  generateTicketPoster,
  buildAppBrandPoster,
  buildBookCoverPoster,
  buildSettlementPoster,
  buildTicketPoster
};
