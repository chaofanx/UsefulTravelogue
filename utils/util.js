const dayjs = require('dayjs');

const WEEK_DAYS = ['星期天', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = dayjs(dateStr);
  if (!d.isValid()) return '';
  return `${d.month() + 1}月${d.date()}日 ${WEEK_DAYS[d.day()]}`;
}

function formatMonth(dateStr) {
  if (!dateStr) return '';
  const d = dayjs(dateStr);
  if (!d.isValid()) return '';
  return `${d.year()}年${d.month() + 1}月`;
}

function formatAmount(amount) {
  const num = Number(amount);
  return Number.isFinite(num) ? num.toFixed(2) : '0.00';
}

function getWeekDayCN(dateStr) {
  const d = dayjs(dateStr);
  return d.isValid() ? WEEK_DAYS[d.day()] : '';
}

function getAvatarText(name) {
  if (!name) return '';
  return name.charAt(0);
}

function formatDateShort(dateStr) {
  if (!dateStr) return '';
  const d = dayjs(dateStr);
  if (!d.isValid()) return '';
  return `${d.month() + 1}/${d.date()}`;
}

function dateToStr(d) {
  return dayjs(d).format('YYYY-MM-DD');
}

function formatDayOffset(offsetDays) {
  return dayjs().add(offsetDays, 'day').format('YYYY-MM-DD');
}

// 精简日期范围展示，如 "05.01 - 05.05"；跨年时显示两位年份
function formatDateRangeCompact(startDate, endDate) {
  if (!startDate && !endDate) return '';
  const s = startDate ? dayjs(startDate) : null;
  const e = endDate ? dayjs(endDate) : null;
  if (s && e && s.isValid() && e.isValid()) {
    if (s.isSame(e, 'day')) return s.format('MM.DD');
    if (s.year() === e.year()) {
      return `${s.format('MM.DD')} - ${e.format('MM.DD')}`;
    }
    return `${s.format('YY.MM.DD')} - ${e.format('YY.MM.DD')}`;
  }
  const single = s && s.isValid() ? s : e;
  return single && single.isValid() ? single.format('MM.DD') : (startDate || endDate);
}

function parseDateMs(dateStr) {
  if (!dateStr) return null;
  const d = dayjs(dateStr);
  return d.isValid() ? d.startOf('day').valueOf() : null;
}

function msToDateStr(ts) {
  if (!ts) return '';
  return dayjs(ts).format('YYYY-MM-DD');
}

// 将日期限制在 [min, max] 内（min/max 为空表示不限制）
function clampDate(d, min, max) {
  if (min && d < min) return min;
  if (max && d > max) return max;
  return d;
}

module.exports = {
  dateToStr,
  formatDayOffset,
  formatDateRangeCompact,
  parseDateMs,
  msToDateStr,
  clampDate,
  formatDate,
  formatMonth,
  formatAmount,
  getWeekDayCN,
  getAvatarText,
  formatDateShort
};
