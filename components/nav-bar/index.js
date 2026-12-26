const { getCapsuleInfo } = require('../../utils/capsule');

Component({
  options: {
    multipleSlots: true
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
    menuTop: 48,
    menuHeight: 32,
    capsuleLeft: 200
  },

  lifetimes: {
    attached() {
      const info = getCapsuleInfo();
      this.setData({
        menuTop: info.menuTopPx,
        menuHeight: info.menuHeightPx,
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
