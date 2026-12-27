Component({
  options: {
    styleIsolation: 'apply-shared'
  },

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
    onTabTap(e) {
      const { key } = e.currentTarget.dataset;
      if (key && key !== this.data.current) {
        this.triggerEvent('change', { key });
      }
    }
  }
});
