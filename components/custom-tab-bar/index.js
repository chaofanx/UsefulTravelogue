Component({
  properties: {
    current: {
      type: String,
      value: 'bill'
    },
    bookId: {
      type: Number,
      value: 1
    }
  },

  data: {
    tabs: [
      { key: 'bill', label: '账单', icon: 'bill' },
      { key: 'schedule', label: '行程', icon: 'calendar' },
      { key: 'statistics', label: '分账', icon: 'chart-pie' }
    ]
  },

  methods: {
    onChange(e) {
      const key = e.detail && e.detail.value;
      if (key && key !== this.data.current) {
        this.triggerEvent('change', { key });
      }
    }
  }
});
