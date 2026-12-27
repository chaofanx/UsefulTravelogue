const { formatAmount, formatDateRangeCompact } = require('../../utils/util');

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
    dateRangeText: '',
    totalAmountText: '0.00'
  },

  observers: {
    'book'(book) {
      if (!book) return;
      const dateRangeText = (book.startDate || book.endDate)
        ? formatDateRangeCompact(book.startDate, book.endDate)
        : (book.date || '');
      const totalAmountText = formatAmount(book.totalAmount || 0);
      this.setData({ dateRangeText, totalAmountText });
    }
  },

  methods: {
    onTap() {
      this.triggerEvent('cardtap', { book: this.data.book });
    }
  }
});
