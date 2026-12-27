const { getCapsuleInfo } = require('../../utils/capsule');

Component({
  options: {
    multipleSlots: true,
    styleIsolation: 'apply-shared'
  },

  properties: {
    title: { type: String, value: '' },
    leftArrow: { type: Boolean, value: false },
    background: { type: String, value: '' },
    color: { type: String, value: '' },
    homePath: { type: String, value: '/pages/index/index' },
    placeholder: { type: Boolean, value: true },
    border: { type: Boolean, value: false },
    frosted: { type: Boolean, value: false }
  },

  data: {
    statusBarHeight: 44,
    navHeight: 86,
    menuTop: 48,
    menuHeight: 32,
    menuRight: 8,
    capsuleLeft: 200
  },

  lifetimes: {
    attached() {
      const info = getCapsuleInfo();
      const gap = Math.max(6, info.menuTopPx - info.statusBarHeight);
      this.setData({
        statusBarHeight: info.statusBarHeight,
        navHeight: info.menuTopPx + info.menuHeightPx + gap,
        menuTop: info.menuTopPx,
        menuHeight: info.menuHeightPx,
        menuRight: info.menuRightPx,
        capsuleLeft: info.capsuleLeft
      });
    }
  },

  methods: {
    onBack() {
      this.triggerEvent('back');
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack({ delta: 1 });
      } else {
        wx.reLaunch({ url: this.data.homePath });
      }
    }
  }
});
