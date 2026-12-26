const CATEGORY_ICONS = {
  food: { name: 'fork', color: '#FF6B6B' },
  transport: { name: 'vehicle', color: '#38C172' },
  hotel: { name: 'sailing-hotel', color: '#4A90D9' },
  entertainment: { name: 'gamepad', color: '#FFD93D', stroke: '#D99A00' },
  ticket: { name: 'ticket', color: '#6C5CE7' },
  shopping: { name: 'shop', color: '#FF8C42' },
  other: { name: 'app', color: '#999999' }
};

Component({
  properties: {
    icon: {
      type: String,
      value: 'other'
    },
    size: {
      type: Number,
      value: 64
    },
    round: {
      type: Boolean,
      value: false
    }
  },

  data: {
    tIconName: 'app',
    iconColor: '#999999',
    iconSize: 36,
    bgColor: 'rgba(153, 153, 153, 0.14)',
    emoji: ''
  },

  lifetimes: {
    attached() {
      this.updateIcon();
    }
  },

  observers: {
    'icon, size'() {
      this.updateIcon();
    }
  },

  methods: {
    updateIcon() {
      const icon = this.data.icon;
      const info = CATEGORY_ICONS[icon];
      const iconSize = Math.round(this.data.size * 0.56);
      if (info) {
        this.setData({
          tIconName: info.name,
          iconColor: info.stroke || info.color,
          iconSize,
          bgColor: info.color + '20',
          emoji: ''
        });
        return;
      }
      // 不在映射表中的值视为自定义 emoji（「其他」分类可更换图标）
      this.setData({
        tIconName: icon ? '' : 'app',
        iconColor: '#999999',
        iconSize,
        bgColor: 'rgba(153, 153, 153, 0.14)',
        emoji: icon || ''
      });
    }
  }
});
